import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSimulation, readSnapshot } from '@eskinott/game-framework/game';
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

test('the enemy pursues and only takes damage from a player in range', async () => {
  const simulation = await createSimulation(game);
  try {
    simulation.join('player');
    const start = simulation.snapshot().state.enemy;
    assert.equal(start.health, 3);

    const attack = { type: 'gameplay', action: 'attack' };
    simulation.dispatch('player', attack);
    simulation.step();
    assert.equal(simulation.snapshot().state.enemy.health, 3);

    for (let tick = 0; tick < 32; tick++) simulation.step();
    const chased = simulation.snapshot().state.enemy;
    assert.ok(chased.x < start.x - 0.5, 'the enemy moved toward the player');

    simulation.dispatch('player', attack);
    assert.equal(simulation.snapshot().state.enemy.health, 3, 'commands wait for the next tick');
    simulation.step();
    const snapshot = simulation.snapshot();
    assert.equal(snapshot.state.enemy.health, 2);
    assert.deepEqual(readSnapshot(game, JSON.parse(JSON.stringify(snapshot))), snapshot);
  } finally {
    simulation.close();
  }
});

test('the enemy demo requires valid enemy state in session snapshots', () => {
  const snapshot = { tick: 3, players: [], state: { collected: true, enemy: null } };
  assert.deepEqual(readSnapshot(game, snapshot), snapshot);
  assert.equal(readSnapshot(game, { ...snapshot, state: { collected: true } }), undefined);
  assert.equal(readSnapshot(game, { ...snapshot, state: { ...snapshot.state, enemy: {} } }), undefined);
});
