import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { createSimulation } from '@eskinott/game-framework/game';
import { openLocalGame } from '@eskinott/game-framework/local';
import { game as cooperativeGame, presentation } from '../examples/coop/game.ts';

const game = {
  id: 'collision-check',
  spawns: [{ x: 0, z: 0 }],
  walls: [{ center: { x: 2, z: 0 }, size: { x: 0.5, z: 4 } }],
  targets: [{ id: 'key', position: { x: 1, z: 0 } }],
  initialState: () => ({ key: false }),
  readState: (value) => typeof value?.key === 'boolean' ? { key: value.key } : undefined,
  interact: (state, target) => target === 'key' ? { key: true } : state,
};

test('a player reaches an object but cannot walk through a wall without a game window', async () => {
  const session = await createSimulation(game);
  try {
    session.join('player');
    session.dispatch('player', { type: 'move', direction: { x: 1, z: 0 } });
    for (let tick = 0; tick < 120; tick++) session.step();
    const position = session.snapshot().players[0].position;
    assert.ok(position.x > 1 && position.x < 1.75, 'stopped at the near side of the wall');
    session.dispatch('player', { type: 'interact', target: 'key' });
    session.step();
    assert.deepEqual(session.snapshot().state, { key: true });
  } finally {
    session.close();
  }
});

test('a new local game can load progress saved in an earlier session', async () => {
  const temporaryRoot = await realpath(tmpdir());
  const directory = await mkdtemp(join(temporaryRoot, 'eskinott-save-'));
  try {
    const first = await openLocalGame(game, directory);
    try {
      first.dispatch({ type: 'move', direction: { x: 1, z: 0 } });
      for (let tick = 0; tick < 16; tick++) first.step();
      first.dispatch({ type: 'interact', target: 'key' });
      first.step();
      await first.save();
    } finally {
      first.close();
    }

    const second = await openLocalGame(game, directory);
    try {
      const loaded = second.load();
      const saved = second.save();
      assert.equal(await loaded, true);
      await saved;
      assert.deepEqual(second.snapshot().state, { key: true });
    } finally {
      second.close();
    }
    const third = await openLocalGame(game, directory);
    try {
      assert.equal(await third.load(), true);
      assert.deepEqual(third.snapshot().state, { key: true });
    } finally {
      third.close();
    }
  } finally {
    assert.equal(dirname(await realpath(directory)), temporaryRoot);
    await rm(directory, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('two players must activate different switches on the same authority', async () => {
  const session = await createSimulation(cooperativeGame);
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
