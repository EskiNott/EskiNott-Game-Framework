import type { GameSession, JsonValue, OpenGame } from '@eskinott/game-framework/game';
import { runInspection } from '@eskinott/game-framework/inspection';

interface Snapshot {
  value: number;
  history: readonly number[];
}

export async function snapshotTypes(open: OpenGame<Snapshot>): Promise<number | undefined> {
  const result = await runInspection(open, { steps: [] });
  if ('error' in result) return;
  return result.snapshot.value + (result.checkpoints[0]?.snapshot.value ?? 0);
}

export function genericSnapshot<State extends JsonValue>(state: State): ReturnType<GameSession<State>['snapshot']> {
  return state;
}
