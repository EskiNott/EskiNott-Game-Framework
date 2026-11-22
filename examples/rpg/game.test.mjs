import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { runInspection } from '@eskinott/game-framework/inspection';
import { openLocalGame } from '@eskinott/game-framework/local';
import { game } from './game.ts';
import scenario from './scenario.json' with { type: 'json' };

test('the quest checks interaction range and restores progress in a new session', async () => {
  const temporaryRoot = await realpath(tmpdir());
  const directory = await mkdtemp(join(temporaryRoot, 'eskinott-rpg-'));
  try {
    const original = await openLocalGame(game, directory);
    try {
      const result = await runInspection(game.id, original, scenario);
      assert.deepEqual(result.checkpoints.map(({ snapshot }) => snapshot.state.stage),
        ['accepted', 'accepted', 'retrieved', 'complete']);
    } finally {
      original.close();
    }
    const reopened = await openLocalGame(game, directory);
    try {
      assert.equal(reopened.snapshot().state.stage, 'available');
      assert.equal(await reopened.load(), true);
      assert.equal(reopened.snapshot().state.stage, 'complete');
    } finally {
      reopened.close();
    }
  } finally {
    assert.equal(dirname(await realpath(directory)), temporaryRoot);
    await rm(directory, { recursive: true, force: true });
  }
});
