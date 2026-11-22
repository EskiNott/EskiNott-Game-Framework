import { game } from './game.ts';

export const additionalLevels: readonly (typeof game)[] = [
  { ...game, id: 'relic-camp', spawns: [{ x: -1.4, z: 0 }] },
];
