import type { GameDefinition, GameState } from '@eskinott/game-framework/game';

type Switches = { west: string | null; east: string | null };

export const game: GameDefinition<Switches> = {
  id: 'eskinott-coop-check',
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
  initialState: () => ({ west: null, east: null }),
  readState(value) {
    if (value && typeof value === 'object' && 'west' in value && 'east' in value
      && (value.west === null || typeof value.west === 'string')
      && (value.east === null || typeof value.east === 'string')) {
      return { west: value.west, east: value.east };
    }
  },
  interact: (state, target, player) => ({ ...state, [target]: player }),
};

export const presentation = {
  title: 'EskiNott Co-op Check',
  objective: 'WASD to move · two players press E at different switches',
  complete: 'Both switches activated',
  finished: (state: GameState) => typeof state.west === 'string'
    && typeof state.east === 'string' && state.west !== state.east,
};

export const steamAppId: number | undefined = undefined;
