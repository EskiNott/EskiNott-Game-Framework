import assert from 'node:assert/strict';
import { test } from 'node:test';
import { game as enemyDemo } from '../templates/game/src/game.ts';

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

test('Steam custom commands run on the host and their results reach the guest', async () => {
  const inboxes = { host: [], guest: [] };
  const transport = (ownId) => ({
    ownId,
    host() {},
    join: () => 'host',
    leave() { inboxes[ownId].length = 0; },
    close() {},
    send(peer, message) {
      inboxes[peer].push({ peer: ownId, message: JSON.parse(JSON.stringify(message)) });
      return true;
    },
    poll: () => ({ disconnected: [], messages: inboxes[ownId].splice(0) }),
  });
  const { openGameSession } = await import('../packages/framework/dist/session.js');
  const host = await openGameSession(enemyDemo, '', 480, transport('host'));
  const guest = await openGameSession(enemyDemo, '', 480, transport('guest'));
  const attack = { type: 'gameplay', action: 'attack' };
  try {
    for (let tick = 0; tick < 32; tick++) host.step();
    host.dispatch(attack);
    host.step();
    assert.equal(host.view().snapshot.state.enemy.health, 2);

    await host.host();
    await guest.join(1n);
    guest.step();
    host.step();
    guest.step();
    assert.equal(guest.view().mode, 'guest');
    assert.equal(guest.view().snapshot.state.enemy.health, 3);
    for (let tick = 1; tick < 33; tick++) host.step();
    guest.step();

    guest.dispatch({ ...attack, payload: { player: 'host' } });
    for (let tick = 0; tick < 3; tick++) host.step();
    guest.step();
    assert.equal(guest.view().snapshot.state.enemy.health, 3);

    guest.dispatch(attack);
    for (let tick = 0; tick < 3; tick++) host.step();
    guest.step();
    assert.equal(host.view().snapshot.state.enemy.health, 2);
    assert.deepEqual(guest.view().snapshot, host.view().snapshot);

    host.leave();
    assert.equal(host.view().snapshot.state.enemy.health, 2);
  } finally {
    host.close();
    guest.close();
  }
});

test('closing during lobby creation cancels the pending Steam authority', async () => {
  const starting = Promise.withResolvers();
  const steam = { ownId: 'host', host: () => starting.promise, leave() {}, close() {} };
  const { openGameSession } = await import('../packages/framework/dist/session.js');
  const session = await openGameSession(enemyDemo, '', 480, steam);
  const hosting = session.host();
  session.close();
  starting.resolve();
  await assert.rejects(hosting, /session has closed/);
});

test('session switches discard pending inputs and preserve applied offline state', async () => {
  const steam = { ownId: 'host', host() {}, leave() {}, close() {} };
  const { openGameSession } = await import('../packages/framework/dist/session.js');
  const session = await openGameSession({
    ...enemyDemo,
    targets: [{ id: 'token', position: enemyDemo.spawns[0] }],
  }, '', 480, steam);
  const attack = { type: 'gameplay', action: 'attack' };
  try {
    for (let tick = 0; tick < 32; tick++) session.step();
    session.dispatch(attack);
    session.step();
    const offline = session.view().snapshot;
    assert.equal(offline.state.enemy.health, 2);

    session.dispatch(attack);
    session.dispatch({ type: 'interact', target: 'token' });
    session.dispatch({ type: 'move', direction: { x: 1, z: 0 } });
    await session.host();
    session.leave();
    session.step();

    const resumed = session.view().snapshot;
    assert.equal(resumed.state.enemy.health, 2);
    assert.equal(resumed.state.collected, false);
    assert.deepEqual(resumed.players, offline.players);
  } finally {
    session.close();
  }
});
