import type { GameState } from '@eskinott/game-framework/game';

export const level = {
  spawns: [{ x: -2, z: 0 }],
  walls: [
    { center: { x: 0, z: -2.5 }, size: { x: 8, z: 0.25 } },
    { center: { x: 0, z: 2.5 }, size: { x: 8, z: 0.25 } },
    { center: { x: -4, z: 0 }, size: { x: 0.25, z: 5 } },
    { center: { x: 4, z: 0 }, size: { x: 0.25, z: 5 } },
  ],
  targets: [{ id: 'guide', position: { x: -2, z: -0.4 } }, { id: 'relic', position: { x: 1, z: 0 } }],
};

export const presentation = {
  objective: 'WASD to move · E to talk to the guide, retrieve the relic and bring it back',
  complete: 'Quest complete · Relic returned',
  finished: (state: GameState) => state.stage === 'complete',
};
