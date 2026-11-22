import { trait } from '@eskinott/game-framework/ecs';
import type { GameDefinition } from '@eskinott/game-framework/game';
import { Rapier } from '@eskinott/game-framework/physics';
import { floor, goalX, ledge, level } from './scene.ts';

type Progress = { reachedExit: boolean };
type View = Progress & { grounded: boolean };

const Jumper = trait({ id: '', requested: false, grounded: false });
const Exit = trait({ reachedExit: false });
const radius = 0.35;

function readState(value: unknown): Progress | undefined {
  if (value && typeof value === 'object' && 'reachedExit' in value && typeof value.reachedExit === 'boolean') {
    return { reachedExit: value.reachedExit };
  }
}

export const game: GameDefinition<Progress, View> = {
  id: 'side-scroller',
  ...level,
  initialState: () => ({ reachedExit: false }),
  readState,
  interact: (state) => state,
  physics: {
    initialize(physics) {
      for (const box of [floor, ledge]) {
        physics.createCollider(Rapier.ColliderDesc.cuboid(box.width / 2, box.height / 2, box.depth / 2)
          .setTranslation(box.x, box.y, box.z));
      }
    },
    createPlayer({ physics, world, id, position }) {
      const jumper = world.spawn(Jumper({ id }));
      const body = physics.createRigidBody(Rapier.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(position.x, position.y, position.z));
      const collider = physics.createCollider(Rapier.ColliderDesc.ball(radius), body);
      const controller = physics.createCharacterController(0.01);
      let speedY = 0;
      return {
        body,
        step({ x }, seconds) {
          const input = jumper.get(Jumper)!;
          if (input.requested && input.grounded) speedY = 7;
          speedY -= 17 * seconds;
          const delta = { x: x * 4 * seconds, y: speedY * seconds, z: 0 };
          controller.computeColliderMovement(collider, delta, Rapier.QueryFilterFlags.ONLY_FIXED);
          const movement = controller.computedMovement();
          const grounded = speedY <= 0 && controller.computedGrounded();
          if (grounded || (speedY > 0 && movement.y < delta.y - 0.001)) speedY = 0;
          const current = body.translation();
          body.setNextKinematicTranslation({ x: current.x + movement.x, y: current.y + movement.y, z: position.z });
          jumper.set(Jumper, { ...input, grounded, requested: false });
        },
        close() {
          physics.removeCharacterController(controller);
          jumper.destroy();
        },
      };
    },
  },
  gameplay: {
    initialize: (world) => { world.spawn(Exit); },
    commands: {
      jump({ world }, player, payload) {
        if (payload !== undefined) return;
        const jumper = world.query(Jumper).find((entity) => entity.get(Jumper)?.id === player.id);
        const input = jumper?.get(Jumper);
        if (input?.grounded) jumper?.set(Jumper, { ...input, requested: true });
      },
    },
    step({ world, players }) {
      if (players.some(({ position }) => position.x >= goalX)) world.queryFirst(Exit)?.set(Exit, { reachedExit: true });
    },
  },
  snapshot: {
    write: (world) => ({ reachedExit: world.queryFirst(Exit)?.get(Exit)?.reachedExit ?? false,
      grounded: world.queryFirst(Jumper)?.get(Jumper)?.grounded ?? false }),
    read(value) {
      const progress = readState(value);
      if (progress && value && typeof value === 'object' && 'grounded' in value && typeof value.grounded === 'boolean') {
        return { ...progress, grounded: value.grounded };
      }
    },
  },
  save: {
    write: (world) => world.queryFirst(Exit)?.get(Exit) ?? { reachedExit: false },
    restore: (world, progress) => { world.queryFirst(Exit)?.set(Exit, progress); },
  },
};

export const steamAppId: number | undefined = undefined;
