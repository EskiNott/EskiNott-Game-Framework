import type { GameDefinition, GameState } from '@eskinott/game-framework/game';

export const presentation = {
  title: 'EskiNott Game',
  objective: 'WASD to move · E to collect the token',
  complete: 'Token collected',
  finished: (state: GameState) => state.collected === true,
};

export const steamAppId: number | undefined = undefined;

export const game: GameDefinition<{ collected: boolean }> = {
  id: 'eskinott-game',
  spawns: [{ x: -2.25, z: 0 }],
  walls: [
    { center: { x: 0, z: -3 }, size: { x: 8, z: 0.25 } },
    { center: { x: 0, z: 3 }, size: { x: 8, z: 0.25 } },
    { center: { x: -4, z: 0 }, size: { x: 0.25, z: 6 } },
    { center: { x: 4, z: 0 }, size: { x: 0.25, z: 6 } },
    { center: { x: 0, z: -0.95 }, size: { x: 0.3, z: 4 } },
  ],
  targets: [{ id: 'token', position: { x: 2, z: 0 } }],
  initialState: () => ({ collected: false }),
  readState(value) {
    if (value && typeof value === 'object' && 'collected' in value && typeof value.collected === 'boolean') {
      return { collected: value.collected };
    }
  },
  interact: (state, target) => target === 'token' ? { collected: true } : { ...state },
};
