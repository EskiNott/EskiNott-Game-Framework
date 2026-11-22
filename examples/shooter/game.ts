import { trait } from '@eskinott/game-framework/ecs';
import type { GameDefinition } from '@eskinott/game-framework/game';
import { createPlanarPlayer, Rapier } from '@eskinott/game-framework/physics';
import { cameraMode } from './camera.ts';
import { divider, eyeHeight, hitGoal, level, lookDirection, target } from './scene.ts';

type Progress = { hits: number };
type Aim = { yaw: number; pitch: number };
type View = Progress & Aim & { camera: typeof cameraMode };

const Range = trait({ hits: 0, yaw: 0, pitch: 0 });

function readProgress(value: unknown): Progress | undefined {
  if (!value || typeof value !== 'object' || !('hits' in value)) return;
  const { hits } = value;
  if (typeof hits === 'number' && Number.isInteger(hits) && hits >= 0 && hits <= hitGoal) return { hits };
}

function readAim(value: unknown): Aim | undefined {
  if (!value || typeof value !== 'object' || !('yaw' in value) || !('pitch' in value)) return;
  const { yaw, pitch } = value;
  if (typeof yaw === 'number' && Math.abs(yaw) <= Math.PI && typeof pitch === 'number' && Math.abs(pitch) <= 1.2) {
    return { yaw, pitch };
  }
}

export const game: GameDefinition<Progress, View> = {
  id: cameraMode,
  ...level,
  initialState: () => ({ hits: 0 }),
  readState: readProgress,
  interact: (progress) => progress,
  physics: {
    initialize(physics) {
      for (const box of [divider, target]) {
        physics.createCollider(Rapier.ColliderDesc.cuboid(box.width / 2, box.height / 2, box.depth / 2)
          .setTranslation(box.x, box.y, box.z).setSensor(box === target));
      }
    },
    createPlayer(spawn) {
      const controller = createPlanarPlayer(spawn);
      const range = spawn.world.queryFirst(Range)!;
      return {
        ...controller,
        step({ x, z }, seconds) {
          const { yaw } = range.get(Range)!;
          const sine = Math.sin(yaw);
          const cosine = Math.cos(yaw);
          controller.step({ x: x * cosine - z * sine, z: x * sine + z * cosine }, seconds);
        },
      };
    },
  },
  gameplay: {
    initialize: (world) => { world.spawn(Range); },
    commands: {
      aim({ world }, _player, payload) {
        const aim = readAim(payload);
        if (aim) world.queryFirst(Range)?.set(Range, aim);
      },
      shoot({ world, physics }, player, payload) {
        if (payload !== undefined) return;
        const range = world.queryFirst(Range)!;
        const { yaw, pitch, hits } = range.get(Range)!;
        if (hits === hitGoal) return;
        const origin = { ...player.position, y: (player.position.y ?? 0.4) + 1 };
        const ray = new Rapier.Ray(origin, lookDirection(yaw, pitch));
        const hit = physics.castRay(ray, 25, true, Rapier.QueryFilterFlags.ONLY_FIXED);
        if (hit?.collider.isSensor()) range.set(Range, { hits: hits + 1 });
      },
    },
  },
  snapshot: {
    write: (world) => ({ ...world.queryFirst(Range)!.get(Range)!, camera: cameraMode }),
    read(value) {
      const progress = readProgress(value);
      const aim = readAim(value);
      if (progress && aim && value && typeof value === 'object' && 'camera' in value && value.camera === cameraMode) {
        return { ...progress, ...aim, camera: cameraMode };
      }
    },
  },
  save: {
    write: (world) => ({ hits: world.queryFirst(Range)!.get(Range)!.hits }),
    restore: (world, progress) => { world.queryFirst(Range)?.set(Range, progress); },
  },
};

export const steamAppId: number | undefined = undefined;
