import type { GameState } from '@eskinott/game-framework/game';

export const level = {
  spawns: [{ x: -2.25, z: 1 }, { x: 2.25, z: 1 }],
  walls: [
    { center: { x: 0, z: -3 }, size: { x: 8, z: 0.25 } },
    { center: { x: 0, z: 3 }, size: { x: 8, z: 0.25 } },
    { center: { x: -4, z: 0 }, size: { x: 0.25, z: 6 } },
    { center: { x: 4, z: 0 }, size: { x: 0.25, z: 6 } },
    { center: { x: 0, z: 0.5 }, size: { x: 0.25, z: 3.5 } },
  ],
  targets: [
    { id: 'west', position: { x: -2.25, z: -1 } },
    { id: 'east', position: { x: 2.25, z: -1 } },
  ],
};

export const presentation = {
  objective: 'WASD to move · two players press E at different switches',
  complete: 'Both switches activated',
  finished: (state: GameState) => typeof state.west === 'string'
    && typeof state.east === 'string' && state.west !== state.east,
};
