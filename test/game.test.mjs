import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { trait } from '@eskinott/game-framework/ecs';
import { createSimulation } from '@eskinott/game-framework/game';
import { nearestInteractionTarget } from '@eskinott/game-framework/geometry';
import { openLocalGame } from '@eskinott/game-framework/local';
import { game as enemyDemo } from '../templates/game/src/game.ts';

const game = {
  id: 'collision-check',
  spawns: [{ x: 0, z: 0 }],
  walls: [{ center: { x: 2, z: 0 }, size: { x: 0.5, z: 4 } }],
  targets: [{ id: 'key', position: { x: 1, z: 0 } }],
  initialState: () => ({ key: false }),
  readState: (value) => typeof value?.key === 'boolean' ? { key: value.key } : undefined,
  interact: (state, target) => target === 'key' ? { key: true } : state,
};

test('starting a game with a failing controller releases its simulation world', async () => {
  const failure = new Error('the controller could not start');
  const failingGame = { ...game, physics: { createPlayer() { throw failure; } } };
  for (let attempt = 0; attempt < 17; attempt++) {
    await assert.rejects(openLocalGame(failingGame, '.'), failure);
  }
  const healthy = await openLocalGame(game, '.');
  try {
    assert.equal(healthy.snapshot().players.length, 1);
  } finally {
    healthy.close();
  }
});

test('the rendered interaction selection and authority agree on the target floor', async () => {
  const targets = [
    { id: 'lower', position: { x: 0, y: 0.4, z: 0 } },
    { id: 'upper', position: { x: 0.1, y: 4, z: 0 } },
  ];
  const simulation = await createSimulation({ ...game, spawns: [{ x: 0, y: 4, z: 0 }], targets,
    interact: (_state, target) => ({ key: target === 'upper' }) });
  try {
    simulation.join('player');
    const position = simulation.snapshot().players[0].position;
    assert.equal(nearestInteractionTarget(position, targets)?.id, 'upper');
    assert.equal(nearestInteractionTarget(position, targets.slice(0, 1)), undefined);
    simulation.dispatch('player', { type: 'interact', target: 'lower' });
    simulation.step();
    assert.equal(simulation.snapshot().state.key, false);
    simulation.dispatch('player', { type: 'interact', target: 'upper' });
    simulation.step();
    assert.equal(simulation.snapshot().state.key, true);
  } finally {
    simulation.close();
  }
});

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

test('the enemy demo loads legacy progress and saves without transient ECS state', async () => {
  const temporaryRoot = await realpath(tmpdir());
  const directory = await mkdtemp(join(temporaryRoot, 'eskinott-save-'));
  try {
    const legacySave = { version: 1, game: enemyDemo.id, state: { collected: true } };
    const saveDirectory = join(directory, 'game-' + enemyDemo.id);
    const save = join(saveDirectory, 'progress.json');
    await mkdir(saveDirectory);
    await writeFile(save, JSON.stringify(legacySave));

    const game = await openLocalGame(enemyDemo, directory);
    try {
      for (let tick = 0; tick < 32; tick++) game.step();
      game.dispatch({ type: 'gameplay', action: 'attack' });
      game.step();
      assert.equal(await game.load(), true);
      assert.equal(game.snapshot().state.collected, true);
      assert.equal(game.snapshot().state.enemy.health, 2);
      await game.save();
      assert.deepEqual(JSON.parse(await readFile(save, 'utf8')), legacySave);
    } finally {
      game.close();
    }

    const reopened = await openLocalGame(enemyDemo, directory);
    try {
      assert.equal(await reopened.load(), true);
      assert.equal(reopened.snapshot().state.collected, true);
      assert.equal(reopened.snapshot().state.enemy.health, 3);
    } finally {
      reopened.close();
    }
  } finally {
    assert.equal(dirname(await realpath(directory)), temporaryRoot);
    await rm(directory, { recursive: true, force: true, maxRetries: 3 });
  }
});

test('a game can persist progress earned through a custom ECS command', async () => {
  const Score = trait({ points: 0 });
  const scoringGame = {
    ...game,
    initialState: () => ({ points: 0 }),
    readState: (value) => Number.isSafeInteger(value?.points) ? { points: value.points } : undefined,
    interact: (progress) => progress,
    gameplay: {
      initialize: (world) => world.spawn(Score),
      commands: {
        'score.award'({ world }, _player, payload) {
          if (typeof payload?.points === 'number') {
            world.query(Score).updateEach(([score]) => { score.points += payload.points; });
          }
        },
      },
    },
    snapshot: {
      write: (world) => ({ visibleScore: world.queryFirst(Score).get(Score).points }),
      read: (value) => Number.isSafeInteger(value?.visibleScore) ? { visibleScore: value.visibleScore } : undefined,
    },
    save: {
      write: (world) => world.queryFirst(Score).get(Score),
      restore: (world, progress) => world.queryFirst(Score).set(Score, progress),
    },
  };
  const temporaryRoot = await realpath(tmpdir());
  const directory = await mkdtemp(join(temporaryRoot, 'eskinott-save-'));
  try {
    const first = await openLocalGame(scoringGame, directory);
    try {
      const payload = { points: 10 };
      first.dispatch({ type: 'gameplay', action: 'score.award', payload });
      payload.points = 99;
      first.step();
      await first.save();
    } finally {
      first.close();
    }
    const second = await openLocalGame(scoringGame, directory);
    try {
      assert.deepEqual(second.snapshot().state, { visibleScore: 0 });
      assert.equal(await second.load(), true);
      assert.deepEqual(second.snapshot().state, { visibleScore: 10 });
    } finally {
      second.close();
    }

    const closing = await openLocalGame(scoringGame, directory);
    const loading = closing.load();
    await Promise.resolve();
    closing.close();
    await assert.rejects(loading, /The local game has closed/);
  } finally {
    assert.equal(dirname(await realpath(directory)), temporaryRoot);
    await rm(directory, { recursive: true, force: true, maxRetries: 3 });
  }
});
