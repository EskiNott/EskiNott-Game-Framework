import { createSimulation, readSnapshot, type GameDefinition } from '@eskinott/game-framework/game';
import { openLocalGame } from '@eskinott/game-framework/local';

type Progress = { collected: boolean };
type View = { enemy: { health: number } };

export async function snapshotTypes(legacy: GameDefinition<Progress>, projected: GameDefinition<Progress, View>) {
  const defaultSimulation = await createSimulation(legacy);
  const projectedSimulation = await createSimulation(projected);
  const local = await openLocalGame(projected, '');

  // @ts-expect-error A distinct view requires a snapshot codec.
  const missingCodec: GameDefinition<Progress, View> = legacy;
  return {
    legacy: defaultSimulation.snapshot().state.collected,
    simulation: projectedSimulation.snapshot().state.enemy.health,
    local: local.snapshot().state.enemy.health,
    decoded: readSnapshot(projected, {})?.state.enemy.health,
    missingCodec,
  };
}
