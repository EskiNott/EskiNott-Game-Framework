import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSimulation } from '@eskinott/game-framework/game';
import { game } from './game.ts';

test('the game moves a player and stops them at the west wall without Electron', async () => {
  const session = await createSimulation(game);
  try {
    session.join('player');
    const start = session.snapshot().players[0].position;
    session.dispatch('player', { type: 'move', direction: { x: -1, z: 0 } });
    for (let tick = 0; tick < 120; tick++) session.step();
    const position = session.snapshot().players[0].position;
    assert.ok(position.x < start.x - 1 && position.x > -4, 'player reached the wall and stayed inside');
  } finally {
    session.close();
  }
});

test('the offline level can be completed through the headless simulation', async () => {
  const session = await createSimulation(game);
  try {
    session.join('player');
    for (const [x, z, ticks] of [[0, 1, 34], [1, 0, 71], [0, -1, 34]]) {
      session.dispatch('player', { type: 'move', direction: { x, z } });
      for (let tick = 0; tick < ticks; tick++) session.step();
    }
    session.dispatch('player', { type: 'interact', target: 'token' });
    session.step();
    assert.equal(session.snapshot().state.collected, true);
  } finally {
    session.close();
  }
});
