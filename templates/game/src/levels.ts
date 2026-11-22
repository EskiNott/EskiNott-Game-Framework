import { game } from './game.ts';
import { additionalLevels } from './level-variants.ts';

const levels: Readonly<Record<string, typeof game>> = {
  [game.id]: game,
  ...Object.fromEntries(additionalLevels.map((level) => [level.id, level])),
};

export function readLevel(id: unknown): typeof game {
  if (typeof id !== 'string' || !Object.hasOwn(levels, id)) {
    throw new Error(`Choose an available level (${Object.keys(levels).join(', ')}).`);
  }
  return levels[id];
}
