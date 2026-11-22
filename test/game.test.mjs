import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { createSimulation } from '@eskinott/game-framework/game';
import { openLocalGame } from '@eskinott/game-framework/local';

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

test('the simulation owns its nested state across game rule calls', async () => {
  let ruleInput;
  let ruleOutput;
  const simulation = await createSimulation({
    ...game,
    targets: [{ id: 'key', position: { x: 0, z: 0 } }],
    initialState: () => ({ key: { uses: 0 } }),
    interact(state) {
      ruleInput = state;
      ruleOutput = { key: { uses: state.key.uses + 1 } };
      return ruleOutput;
    },
  });
  try {
    simulation.join('player');
    simulation.dispatch('player', { type: 'interact', target: 'key' });
    simulation.step();
    const snapshot = simulation.snapshot();
    ruleInput.key.uses = 10;
    ruleOutput.key.uses = 20;
    assert.deepEqual(simulation.snapshot(), snapshot);
    assert.deepEqual(snapshot.state, { key: { uses: 1 } });
  } finally {
    simulation.close();
  }
});

test('a new player reuses the vacant spawn while other players stay in place', async () => {
  const simulation = await createSimulation({
    ...game,
    spawns: [{ x: 0, z: 0 }, { x: 5, z: 0 }, { x: 10, z: 0 }],
  });
  try {
    for (const id of ['host', 'leaver', 'guest']) simulation.join(id);
    simulation.leave('leaver');
    simulation.join('replacement');
    assert.deepEqual(simulation.snapshot().players, [
      { id: 'host', position: { x: 0, z: 0 } },
      { id: 'guest', position: { x: 10, z: 0 } },
      { id: 'replacement', position: { x: 5, z: 0 } },
    ]);
  } finally {
    simulation.close();
  }
});
