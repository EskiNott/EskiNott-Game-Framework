import assert from 'node:assert/strict';
import { test } from 'node:test';

test('movement sent while Steam starts cannot resume after leaving the lobby', async (context) => {
  const starting = Promise.withResolvers();
  const steam = { ownId: 'host', host: () => starting.promise, leave() {}, close() {} };
  context.mock.module(new URL('../packages/framework/dist/steam.js', import.meta.url), {
    namedExports: { openSteam: () => steam, SteamMessageTooLargeError: class extends Error {} },
  });
  const { openGameSession } = await import('../packages/framework/dist/session.js');
  const session = await openGameSession({
    id: 'session-check',
    spawns: [{ x: 0, z: 0 }],
    walls: [],
    targets: [],
    initialState: () => ({}),
    readState: () => ({}),
    interact: (state) => state,
  }, '', 480);
  try {
    const hosting = session.host();
    session.dispatch({ type: 'move', direction: { x: 1, z: 0 } });
    session.step();
    starting.resolve();
    await hosting;
    session.dispatch({ type: 'move', direction: { x: 0, z: 0 } });
    session.leave();
    session.step();
    assert.deepEqual(session.view().snapshot.players[0].position, { x: 0, z: 0 });
  } finally {
    session.close();
  }
});
