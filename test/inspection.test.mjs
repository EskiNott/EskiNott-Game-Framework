import assert from 'node:assert/strict';
import test from 'node:test';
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

test('an unsuccessful live checkpoint identifies the failed step', async () => {
  await assert.rejects(
    inspectSession(open(), readScenario({ steps: [{ checkpoint: 'first' }, { ticks: 1 }] }), {
      checkpoint() { throw new Error('frame unavailable'); },
    }),
    { message: 'Step 1: frame unavailable' },
  );
});
