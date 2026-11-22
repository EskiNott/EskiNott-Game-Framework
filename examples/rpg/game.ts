import type { GameDefinition } from '@eskinott/game-framework/game';
import { level } from './scene.ts';

type Progress = { stage: 'available' | 'accepted' | 'retrieved' | 'complete' };

export const game: GameDefinition<Progress> = {
  id: 'rpg',
  ...level,
  initialState: () => ({ stage: 'available' }),
  readState(value) {
    if (!value || typeof value !== 'object' || !('stage' in value)) return;
    const { stage } = value;
    if (stage === 'available' || stage === 'accepted' || stage === 'retrieved' || stage === 'complete') return { stage };
  },
  interact(progress, target) {
    if (target === 'guide' && progress.stage === 'available') return { stage: 'accepted' };
    if (target === 'relic' && progress.stage === 'accepted') return { stage: 'retrieved' };
    if (target === 'guide' && progress.stage === 'retrieved') return { stage: 'complete' };
    return progress;
  },
};

export const steamAppId: number | undefined = undefined;
