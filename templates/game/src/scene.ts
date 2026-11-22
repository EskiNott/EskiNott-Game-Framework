import type { GameState } from '@eskinott/game-framework/game';

export type Enemy = { x: number; z: number; health: number };
export const enemyHealth = 3;

export const level = {
  spawns: [{ x: -2.25, z: 0 }],
  walls: [
    { center: { x: 0, z: -3 }, size: { x: 8, z: 0.25 } },
    { center: { x: 0, z: 3 }, size: { x: 8, z: 0.25 } },
    { center: { x: -4, z: 0 }, size: { x: 0.25, z: 6 } },
    { center: { x: 4, z: 0 }, size: { x: 0.25, z: 6 } },
    { center: { x: 0, z: -0.95 }, size: { x: 0.3, z: 4 } },
  ],
  targets: [{ id: 'token', position: { x: 2, z: 0 } }],
};

export function readEnemy(value: unknown): Enemy | undefined {
  if (!value || typeof value !== 'object' || !('x' in value) || !('z' in value) || !('health' in value)) return;
  const { x, z, health } = value;
  if (typeof x !== 'number' || !Number.isFinite(x) || typeof z !== 'number' || !Number.isFinite(z)
    || typeof health !== 'number' || !Number.isInteger(health) || health < 0 || health > enemyHealth) return;
  return { x, z, health };
}

export const presentation = {
  objective: 'WASD to move · E to collect the token · F to attack',
  complete: 'Token collected',
  finished: (state: GameState) => state.collected === true,
  attack: { type: 'gameplay', action: 'attack' } as const,
  enemy: (state: GameState) => readEnemy(state.enemy),
};
