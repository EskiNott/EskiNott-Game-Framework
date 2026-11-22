import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSimulation, readSnapshot } from '@eskinott/game-framework/game';
import { runInspection } from '@eskinott/game-framework/inspection';
import { cameraMode } from './camera.ts';
import { game } from './game.ts';
import scenario from './scenario.json' with { type: 'json' };

test(`${cameraMode} checks shot occlusion, aim and hits in the authority`, async () => {
  const simulation = await createSimulation(game);
  simulation.join('local');
  try {
    const result = await runInspection(game.id, { ...simulation, dispatch: (command) => simulation.dispatch('local', command) }, scenario);
    assert.deepEqual(result.checkpoints.map(({ snapshot }) => snapshot.state.hits), [0, 0, 1, 3]);
    assert.equal(result.snapshot.state.camera, cameraMode);
    assert.deepEqual(readSnapshot(game, JSON.parse(JSON.stringify(result.snapshot))), result.snapshot);
  } finally {
    simulation.close();
  }
});
