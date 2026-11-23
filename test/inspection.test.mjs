import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { runInspection } from '@eskinott/game-framework/inspection';
import { inspectSession, readScenario } from '@eskinott/game-framework/inspection-browser';

function open() {
  let position = 0;
  let speed = 0;
  return {
    dispatch(value) { speed = value; },
    step() { position += speed; },
    snapshot() { return { position }; },
    close() {},
  };
}

test('live checkpoints see the same state as headless at their own tick', async () => {
  const scenario = { steps: [
    { dispatch: 2 }, { ticks: 3 }, { checkpoint: 'before' },
    { dispatch: -1 }, { ticks: 2 }, { checkpoint: 'after' },
  ] };
  const frames = [];
  const session = open();
  const result = await inspectSession(session, readScenario(scenario), {
    checkpoint: async (checkpoint, tick) => {
      await Promise.resolve();
      frames.push({ checkpoint, tick, state: session.snapshot() });
    },
  });
  assert.deepEqual(result, await runInspection(open, scenario));
  assert.deepEqual(frames, [
    { checkpoint: { name: 'before', snapshot: { position: 6 } }, tick: 3, state: { position: 6 } },
    { checkpoint: { name: 'after', snapshot: { position: 4 } }, tick: 5, state: { position: 4 } },
  ]);
});

test('inspection copies plain snapshots from another realm and validates their fields', async () => {
  const snapshot = runInNewContext('({ score: 2, map: { stage: 1 }, actors: [{ health: 3 }] })');
  const openGame = () => ({ ...open(), snapshot: () => snapshot });
  const scenario = { steps: [{ checkpoint: 'start' }] };
  const state = { score: 2, map: { stage: 1 }, actors: [{ health: 3 }] };
  assert.deepEqual(await runInspection(openGame, scenario), {
    checkpoints: [{ name: 'start', snapshot: state }],
    snapshot: state,
  });

  snapshot.actors[0].health = Infinity;
  const result = await runInspection(openGame, scenario);
  assert.match(result.error, /^Step 1: .*\$\.actors\[0\]\.health.*finite/);

  snapshot.map = runInNewContext('new Map()');
  assert.deepEqual(await runInspection(openGame, scenario), {
    error: 'Step 1: Invalid snapshot at $.map: expected a plain object.',
  });
});

test('an unsuccessful live checkpoint identifies the failed step', async () => {
  await assert.rejects(
    inspectSession(open(), readScenario({ steps: [{ checkpoint: 'first' }, { ticks: 1 }] }), {
      checkpoint() { throw new Error('frame unavailable'); },
    }),
    { message: 'Step 1: frame unavailable' },
  );
});

test('headless checkpoints and the final snapshot survive mutation and session close', async () => {
  const state = { position: { x: 0 } };
  const result = await runInspection(() => ({
    dispatch(x) { state.position.x = x; },
    snapshot() { return state; },
    close() { state.position.x = -1; },
  }), {
    steps: [{ dispatch: 3 }, { checkpoint: 'first' }, { dispatch: 4 }],
  });
  assert.equal(state.position.x, -1);
  assert.deepEqual(result, {
    checkpoints: [{ name: 'first', snapshot: { position: { x: 3 } } }],
    snapshot: { position: { x: 4 } },
  });
});

test('headless inspection closes a failed session and reports the failed step', async () => {
  let closed = false;
  const result = await runInspection(() => ({
    ...open(),
    dispatch() { throw new Error('bad input'); },
    async close() {
      await Promise.resolve();
      closed = true;
    },
  }), { steps: [{ dispatch: 3 }] });
  assert.equal(closed, true);
  assert.deepEqual(result, { error: 'Step 1: bad input' });
});

test('inspection rejects invalid snapshot values at their field paths', async () => {
  let closed = false;
  const openInvalid = () => ({
    ...open(),
    snapshot: () => ({ actors: [{ 'health.current': NaN }] }),
    close() { closed = true; },
  });
  const result = await runInspection(openInvalid, { steps: [{ checkpoint: 'first' }] });
  assert.match(result.error, /^Step 1: .*\$\.actors\[0\]\["health\.current"\].*finite/);
  assert.equal(closed, true);

  await assert.rejects(
    inspectSession({ ...open(), snapshot: () => ({ actor: { health: undefined } }) }, { steps: [] }),
    /\$\.actor\.health.*undefined/,
  );
});
