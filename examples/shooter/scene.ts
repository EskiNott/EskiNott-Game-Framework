import type { GameState } from '@eskinott/game-framework/game';

export const eyeHeight = 1.4;
export const target = { x: 0, y: eyeHeight, z: -5.9, width: 1.1, height: 1.3, depth: 0.3 };
export const divider = { x: 0, y: 1, z: -1.9, width: 1.2, height: 2, depth: 0.4 };
export const hitGoal = 3;

export const level = {
  spawns: [{ x: 0, y: 0.4, z: 2 }],
  walls: [
    { center: { x: 0, z: -7 }, size: { x: 10, z: 0.25 } },
    { center: { x: -5, z: -1.75 }, size: { x: 0.25, z: 10.5 } },
    { center: { x: 5, z: -1.75 }, size: { x: 0.25, z: 10.5 } },
    { center: { x: 0, z: 3.5 }, size: { x: 10, z: 0.25 } },
  ],
  targets: [],
};

export const presentation = {
  objective: 'WASD to move · Click the scene to aim · Click or press F to hit the target three times',
  complete: 'Range complete · Three hits recorded',
  finished: (state: GameState) => state.hits === hitGoal,
  reticle: true,
  attack: { type: 'gameplay', action: 'shoot' } as const,
};

export function lookDirection(yaw: number, pitch: number) {
  return { x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
}
