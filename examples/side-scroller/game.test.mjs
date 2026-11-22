import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSimulation, readSnapshot } from '@eskinott/game-framework/game';
import { runInspection } from '@eskinott/game-framework/inspection';
import { game } from './game.ts';
import scenario from './scenario.json' with { type: 'json' };

test('the custom player lands, jumps clear of the ledge, and reaches the exit', async () => {
  const simulation = await createSimulation(game);
  simulation.join('local');
  try {
    const result = await runInspection(game.id, { ...simulation, dispatch: (command) => simulation.dispatch('local', command) }, scenario);
    const [atLedge, airborne, atExit] = result.checkpoints.map(({ snapshot }) => snapshot);
    assert.equal(atLedge.state.grounded, true);
    assert.equal(airborne.state.grounded, false);
    assert.ok(airborne.players[0].position.y > 1.2);
    assert.equal(atExit.state.reachedExit, true);
    assert.equal(atExit.state.grounded, true);
    assert.deepEqual(readSnapshot(game, JSON.parse(JSON.stringify(result.snapshot))), result.snapshot);
    assert.equal(readSnapshot(game, { ...result.snapshot, players: [{ id: 'local', position: { x: 0, y: null, z: 0 } }] }), undefined);
  } finally {
    simulation.close();
  }
});
