import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSimulation } from '@eskinott/game-framework/game';
import { game, presentation } from './game.ts';

test('two players must activate different switches on the same authority', async () => {
  const session = await createSimulation(game);
  try {
    for (const player of ['host', 'guest']) {
      session.join(player);
      session.dispatch(player, { type: 'move', direction: { x: 0, z: -1 } });
    }
    for (let tick = 0; tick < 30; tick++) session.step();
    session.dispatch('host', { type: 'interact', target: 'west' });
    session.step();
    assert.equal(presentation.finished(session.snapshot().state), false);
    session.dispatch('guest', { type: 'interact', target: 'east' });
    session.step();
    assert.equal(presentation.finished(session.snapshot().state), true);
  } finally {
    session.close();
  }
});
