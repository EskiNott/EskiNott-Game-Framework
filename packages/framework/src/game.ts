import RAPIER, { type World as PhysicsWorld } from '@dimforge/rapier3d-compat';
import { createWorld, type World } from 'koota';
import { playerElevation, wallHeight } from './geometry.js';
import { createPlanarPlayer, type GamePhysics, type PlayerController } from './physics.js';

export type Point = Readonly<{ x: number; z: number }>;
export type Position = Point & Readonly<{ y?: number }>;
type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type GameState = Record<string, JsonValue>;

interface GameRules<Progress extends GameState> {
  readonly id: string;
  readonly spawns: readonly Position[];
  readonly walls: readonly { center: Point; size: Point }[];
  readonly targets: readonly { id: string; position: Position }[];
  readonly physics?: GamePhysics;
  initialState(): Progress;
  readState(value: unknown): Progress | undefined;
  interact(state: Readonly<Progress>, target: string, player: string): Progress;
  readonly gameplay?: {
    initialize?(world: World): void;
    readonly commands?: Readonly<Record<string, GameplayCommandHandler>>;
    step?(frame: GameplayFrame): void;
  };
  readonly save?: {
    write(world: World, progress: Readonly<Progress>): Progress;
    restore(world: World, progress: Readonly<Progress>): void;
  };
}

interface SnapshotCodec<Progress extends GameState, View extends GameState> {
  write(world: World, progress: Readonly<Progress>): View;
  read(value: unknown): View | undefined;
}

// A game can use its progress as the view only if it satisfies the declared view type.
export type GameDefinition<Progress extends GameState, View extends GameState = Progress> = GameRules<Progress> & (
  { readonly snapshot: SnapshotCodec<Progress, View> }
  | ([Progress] extends [View] ? { readonly snapshot?: never } : never)
);

export interface GamePlayer {
  id: string;
  position: Position;
}

export interface GameplayFrame {
  readonly world: World;
  readonly physics: PhysicsWorld;
  readonly players: readonly Readonly<GamePlayer>[];
  readonly deltaSeconds: number;
}

type GameplayCommand = { type: 'gameplay'; action: string; payload?: JsonValue };
type GameplayCommandHandler = (frame: GameplayFrame, player: Readonly<GamePlayer>, payload: unknown) => void;

export type GameCommand =
  | { type: 'move'; direction: Point }
  | { type: 'interact'; target: string }
  | GameplayCommand;

export interface GameSnapshot<State extends GameState = GameState> {
  tick: number;
  state: State;
  players: GamePlayer[];
}

export const tickMilliseconds = 1000 / 60;
const maxGameplayCommandsPerPlayer = 16;

function isPoint(value: unknown): value is Point {
  if (!value || typeof value !== 'object' || !('x' in value) || !('z' in value)) return false;
  return typeof value.x === 'number' && Number.isFinite(value.x)
    && typeof value.z === 'number' && Number.isFinite(value.z);
}

export function readSnapshot<Progress extends GameState, View extends GameState = Progress>(
  game: GameDefinition<Progress, View>, value: unknown,
): GameSnapshot<View> | undefined {
  if (!value || typeof value !== 'object' || !('tick' in value) || typeof value.tick !== 'number'
    || !Number.isSafeInteger(value.tick) || value.tick < 0 || !('state' in value)
    || !('players' in value) || !Array.isArray(value.players)) return;
  const state = game.snapshot ? game.snapshot.read(value.state) : game.readState(value.state);
  if (!state) return;
  const players: GamePlayer[] = [];
  for (const player of value.players) {
    if (!player || typeof player !== 'object' || typeof player.id !== 'string' || !isPoint(player.position)) return;
    const { x, z } = player.position;
    if ('y' in player.position) {
      const { y } = player.position;
      if (typeof y !== 'number' || !Number.isFinite(y)) return;
      players.push({ id: player.id, position: { x, y, z } });
    } else {
      players.push({ id: player.id, position: { x, z } });
    }
  }
  return { tick: value.tick, state: state as View, players };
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
  if (value.type === 'gameplay' && 'action' in value && typeof value.action === 'string'
    && value.action.length > 0 && value.action.length <= 128) {
    if (!('payload' in value) || value.payload === undefined) return { type: 'gameplay', action: value.action };
    try {
      const encoded = JSON.stringify(value.payload);
      if (encoded !== undefined) return { type: 'gameplay', action: value.action, payload: JSON.parse(encoded) };
    } catch {
      // The same payload must work over the Steam JSON transport.
    }
  }
}

interface Player {
  controller: PlayerController;
  spatial: boolean;
  spawnIndex: number;
  direction: Point;
  target?: string;
  commands: GameplayCommand[];
}

let physicsReady: Promise<void> | undefined;

export async function createSimulation<Progress extends GameState, View extends GameState = Progress>(
  game: GameDefinition<Progress, View>,
) {
  if (!game.spawns.length) throw new Error('The game must have a player spawn.');
  await (physicsReady ??= RAPIER.init());
  let progress = structuredClone(game.initialState());
  const ecs = createWorld();
  const world = new RAPIER.World(game.physics?.gravity ?? { x: 0, y: 0, z: 0 });
  world.timestep = tickMilliseconds / 1000;
  const players = new Map<string, Player>();
  const stopped = { x: 0, z: 0 };
  const gameplay = game.gameplay;
  let tick = 0;
  let closed = false;

  function readPlayers(): GamePlayer[] {
    return [...players].map(([id, player]) => {
      const { x, y, z } = player.controller.body.translation();
      return { id, position: player.spatial ? { x, y, z } : { x, z } };
    });
  }

  function leave(id: string) {
    const player = players.get(id);
    if (!player) return;
    players.delete(id);
    try {
      player.controller.close?.();
    } finally {
      world.removeRigidBody(player.controller.body);
    }
  }

  function close() {
    if (closed) return;
    closed = true;
    const errors: unknown[] = [];
    for (const id of players.keys()) {
      try { leave(id); } catch (error) { errors.push(error); }
    }
    try {
      ecs.destroy();
    } finally {
      world.free();
    }
    if (errors.length) throw new AggregateError(errors, 'Player controllers failed to close.');
  }

  try {
    for (const wall of game.walls) {
      world.createCollider(
        RAPIER.ColliderDesc.cuboid(wall.size.x / 2, wallHeight / 2, wall.size.z / 2)
          .setTranslation(wall.center.x, wallHeight / 2, wall.center.z),
      );
    }
    game.physics?.initialize?.(world);
    world.step();
    gameplay?.initialize?.(ecs);
  } catch (error) {
    close();
    throw error;
  }

  return {
    join(id: string) {
      if (players.has(id)) return;
      const occupiedSpawns = new Set([...players.values()].map((player) => player.spawnIndex));
      const freeSpawn = game.spawns.findIndex((_spawn, index) => !occupiedSpawns.has(index));
      const spawnIndex = freeSpawn < 0 ? players.size % game.spawns.length : freeSpawn;
      const spawn = game.spawns[spawnIndex];
      const context = { id, world: ecs, physics: world, position: { ...spawn, y: spawn.y ?? playerElevation } };
      const controller = game.physics?.createPlayer ? game.physics.createPlayer(context) : createPlanarPlayer(context);
      players.set(id, {
        controller,
        spatial: game.physics?.createPlayer !== undefined || spawn.y !== undefined,
        spawnIndex,
        direction: stopped,
        commands: [],
      });
    },
    leave,
    resetInput(id: string) {
      const player = players.get(id);
      if (!player) return;
      player.direction = stopped;
      player.target = undefined;
      player.commands.length = 0;
    },
    dispatch(id: string, value: unknown) {
      const player = players.get(id);
      if (!player) return;
      const command = readCommand(value);
      if (!command) return;
      if (command.type === 'move') player.direction = command.direction;
      else if (command.type === 'interact') player.target = command.target;
      else if (gameplay?.commands && Object.hasOwn(gameplay.commands, command.action)
        && player.commands.length < maxGameplayCommandsPerPlayer) {
        player.commands.push(command);
      }
    },
    step() {
      for (const player of players.values()) {
        player.controller.step(player.direction, world.timestep);
      }
      world.step();
      for (const [id, player] of players) {
        if (player.target === undefined) continue;
        const target = game.targets.find((candidate) => candidate.id === player.target);
        player.target = undefined;
        const position = player.controller.body.translation();
        if (target && Math.hypot(target.position.x - position.x, target.position.z - position.z,
          (target.position.y ?? position.y) - position.y) <= 0.8) {
          progress = structuredClone(game.interact(structuredClone(progress), target.id, id));
        }
      }
      if (gameplay) {
        const frame: GameplayFrame = { world: ecs, physics: world, players: readPlayers(), deltaSeconds: world.timestep };
        for (const player of frame.players) {
          const commands = players.get(player.id)?.commands.splice(0) ?? [];
          for (const { action, payload } of commands) gameplay.commands?.[action]?.(frame, player, payload);
        }
        gameplay.step?.(frame);
      }
      tick++;
    },
    snapshot(): GameSnapshot<View> {
      const state = game.snapshot ? game.snapshot.write(ecs, structuredClone(progress)) : progress;
      return { tick, state: structuredClone(state) as View, players: readPlayers() };
    },
    progress() {
      const saved = game.save ? game.save.write(ecs, structuredClone(progress)) : progress;
      return structuredClone(saved);
    },
    restore(savedProgress: Progress) {
      game.save?.restore(ecs, structuredClone(savedProgress));
      progress = structuredClone(savedProgress);
    },
    close,
  };
}
