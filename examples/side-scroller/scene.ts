import type { GameState } from '@eskinott/game-framework/game';

export const ledge = { x: -0.4, y: 0.35, z: 0, width: 1.05, height: 0.7, depth: 2.2 };
export const floor = { x: 0, y: -0.25, z: 0, width: 13, height: 0.5, depth: 2.6 };
export const goalX = 3.25;

export const level = {
  spawns: [{ x: -3, y: 0.42, z: 0 }],
  walls: [],
  targets: [],
};

export const presentation = {
  objective: 'A and D to move · Space to jump over the ledge',
  complete: 'You reached the exit',
  finished: (state: GameState) => state.reachedExit === true,
  actions: { Space: { type: 'gameplay', action: 'jump' } } as const,
};
