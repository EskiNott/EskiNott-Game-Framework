import type { GameDefinition } from '@eskinott/game-framework/game';
import { level } from './scene.ts';

export { presentation } from './scene.ts';

type Switches = { west: string | null; east: string | null };

function readSwitches(value: unknown): Switches | undefined {
  if (value && typeof value === 'object' && 'west' in value && 'east' in value
    && (value.west === null || typeof value.west === 'string')
    && (value.east === null || typeof value.east === 'string')) {
    return { west: value.west, east: value.east };
  }
}

export const game: GameDefinition<Switches, Switches> = {
  id: 'eskinott-coop-check',
  ...level,
  initialState: () => ({ west: null, east: null }),
  readState: readSwitches,
  interact: (state, target, player) => ({ ...state, [target]: player }),
  snapshot: {
    write: (_world, { west, east }) => ({ west, east }),
    read: readSwitches,
  },
};

export const steamAppId: number | undefined = undefined;
