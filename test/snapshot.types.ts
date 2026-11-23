import type { OpenGame } from '@eskinott/game-framework/game';
import { runInspection } from '@eskinott/game-framework/inspection';

export async function snapshotTypes(open: OpenGame<{ value: number }>): Promise<number | undefined> {
  const result = await runInspection(open, { steps: [] });
  if ('error' in result) return;
  return result.snapshot.value + (result.checkpoints[0]?.snapshot.value ?? 0);
}
