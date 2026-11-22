import RAPIER, { type Collider, type RigidBody } from '@dimforge/rapier3d-compat';
import { playerElevation, playerRadius, wallHeight } from './geometry.js';

export type Point = Readonly<{ x: number; z: number }>;
type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type GameState = Record<string, JsonValue>;

export interface GameDefinition<State extends GameState> {
  readonly id: string;
  readonly spawns: readonly Point[];
  readonly walls: readonly { center: Point; size: Point }[];
  readonly targets: readonly { id: string; position: Point }[];
  initialState(): State;
  readState(value: unknown): State | undefined;
  interact(state: Readonly<State>, target: string, player: string): State;
}

export type GameCommand =
  | { type: 'move'; direction: Point }
  | { type: 'interact'; target: string };

export interface GameSnapshot<State extends GameState = GameState> {
  tick: number;
  state: State;
  players: { id: string; position: Point }[];
}

export const tickMilliseconds = 1000 / 60;

function isPoint(value: unknown): value is Point {
  if (!value || typeof value !== 'object' || !('x' in value) || !('z' in value)) return false;
  return typeof value.x === 'number' && Number.isFinite(value.x)
    && typeof value.z === 'number' && Number.isFinite(value.z);
}

export function readSnapshot<State extends GameState>(
  game: GameDefinition<State>, value: unknown,
): GameSnapshot<State> | undefined {
  if (!value || typeof value !== 'object' || !('tick' in value) || typeof value.tick !== 'number'
    || !Number.isSafeInteger(value.tick) || value.tick < 0 || !('state' in value)
    || !('players' in value) || !Array.isArray(value.players)) return;
  const state = game.readState(value.state);
  if (!state) return;
  const players: GameSnapshot<State>['players'] = [];
  for (const player of value.players) {
    if (!player || typeof player !== 'object' || typeof player.id !== 'string' || !isPoint(player.position)) return;
    players.push({ id: player.id, position: { x: player.position.x, z: player.position.z } });
  }
  return { tick: value.tick, state, players };
}

export function readCommand(value: unknown): GameCommand | undefined {
  if (!value || typeof value !== 'object' || !('type' in value)) return;
  if (value.type === 'move' && 'direction' in value && isPoint(value.direction)) {
    const { x, z } = value.direction;
    if (Math.abs(x) <= 1 && Math.abs(z) <= 1) return { type: 'move', direction: { x, z } };
  }
  if (value.type === 'interact' && 'target' in value && typeof value.target === 'string' && value.target.length <= 128) {
    return { type: 'interact', target: value.target };
  }
}

interface Player {
  body: RigidBody;
  collider: Collider;
  spawnIndex: number;
  direction: Point;
  target?: string;
}

let physicsReady: Promise<void> | undefined;

export async function createSimulation<State extends GameState>(game: GameDefinition<State>) {
  if (!game.spawns.length) throw new Error('The game must have a player spawn.');
  await (physicsReady ??= RAPIER.init());
  const world = new RAPIER.World({ x: 0, y: 0, z: 0 });
  world.timestep = tickMilliseconds / 1000;
  const controller = world.createCharacterController(0.01);
  const players = new Map<string, Player>();
  const stopped = { x: 0, z: 0 };
  let state = structuredClone(game.initialState());
  let tick = 0;

  for (const wall of game.walls) {
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(wall.size.x / 2, wallHeight / 2, wall.size.z / 2)
        .setTranslation(wall.center.x, wallHeight / 2, wall.center.z),
    );
  }
  world.step();

  return {
    join(id: string) {
      if (players.has(id)) return;
      const occupiedSpawns = new Set([...players.values()].map((player) => player.spawnIndex));
      const freeSpawn = game.spawns.findIndex((_spawn, index) => !occupiedSpawns.has(index));
      const spawnIndex = freeSpawn < 0 ? players.size % game.spawns.length : freeSpawn;
      const spawn = game.spawns[spawnIndex];
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(spawn.x, playerElevation, spawn.z));
      players.set(id, {
        body,
        collider: world.createCollider(RAPIER.ColliderDesc.ball(playerRadius), body),
        spawnIndex,
        direction: stopped,
      });
    },
    leave(id: string) {
      const player = players.get(id);
      if (!player) return;
      world.removeRigidBody(player.body);
      players.delete(id);
    },
    dispatch(id: string, command: GameCommand) {
      const player = players.get(id);
      if (!player) return;
      if (command.type === 'move') player.direction = command.direction;
      else player.target = command.target;
    },
    step() {
      for (const player of players.values()) {
        const { x, z } = player.direction;
        const distance = Math.max(1, Math.hypot(x, z));
        const speed = 3.6 * world.timestep / distance;
        controller.computeColliderMovement(
          player.collider, { x: x * speed, y: 0, z: z * speed }, RAPIER.QueryFilterFlags.ONLY_FIXED,
        );
        const change = controller.computedMovement();
        const current = player.body.translation();
        player.body.setNextKinematicTranslation({ x: current.x + change.x, y: playerElevation, z: current.z + change.z });
      }
      world.step();
      for (const [id, player] of players) {
        if (player.target === undefined) continue;
        const target = game.targets.find((candidate) => candidate.id === player.target);
        player.target = undefined;
        const position = player.body.translation();
        if (target && Math.hypot(target.position.x - position.x, target.position.z - position.z) <= 0.8) {
          state = structuredClone(game.interact(structuredClone(state), target.id, id));
        }
      }
      tick++;
    },
    snapshot(): GameSnapshot<State> {
      return {
        tick,
        state: structuredClone(state),
        players: [...players].map(([id, player]) => {
          const { x, z } = player.body.translation();
          return { id, position: { x, z } };
        }),
      };
    },
    restore(progress: State) {
      state = structuredClone(progress);
    },
    close() {
      world.free();
    },
  };
}
