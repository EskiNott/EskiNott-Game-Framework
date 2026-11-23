import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openSteam } from '../packages/framework/dist/steam.js';

function mockSteam(context) {
  let pending;
  const calls = [];
  const requestLobby = () => pending.promise;
  context.mock.module('@hagicode/steamworks.js', {
    defaultExport: {
      SteamCallback: { GameLobbyJoinRequested: 1 },
      init: () => ({
        callback: { register: () => ({ disconnect: () => calls.push('disconnect invite') }) },
        localplayer: { getSteamId: () => ({ steamId64: 1n }) },
        matchmaking: { createLobby: requestLobby, joinLobby: requestLobby },
        networkingUtils: { initRelayNetworkAccess() {} },
        networkingSockets: {
          createListenSocketP2P: () => calls.push('open listener'),
          connectP2P: () => calls.push('connect socket'),
        },
      }),
      shutdown: () => calls.push('shutdown'),
    },
  });

  function enter(steam, action) {
    pending = Promise.withResolvers();
    return action === 'host' ? steam.host(2) : steam.join(3n);
  }

  function finishRequest() {
    pending.resolve({
      setData: () => true,
      getData: () => 'test-game',
      getOwner: () => ({ steamId64: 2n }),
      leave: () => calls.push('leave lobby'),
    });
  }

  return { calls, enter, finishRequest };
}

for (const action of ['host', 'join']) {
  test(`closing Steam releases a late ${action} lobby before SDK shutdown`, async (context) => {
    const { calls, enter, finishRequest } = mockSteam(context);
    const steam = openSteam(480, 'test-game', () => {});
    const entering = enter(steam, action);
    steam.close();
    steam.close();
    finishRequest();
    await assert.rejects(entering, /Steam transport has closed/);
    assert.deepEqual(calls, ['disconnect invite', 'leave lobby', 'shutdown']);
  });

  test(`leaving Steam cancels a pending ${action} without closing the adapter`, async (context) => {
    const { calls, enter, finishRequest } = mockSteam(context);
    const steam = openSteam(480, 'test-game', () => {});
    const entering = enter(steam, action);
    steam.leave();
    finishRequest();
    await assert.rejects(entering, /Steam lobby request was cancelled/);
    assert.deepEqual(calls, ['leave lobby']);
    assert.throws(() => steam.invite(), /Host a Steam session/);

    const retry = enter(steam, 'host');
    finishRequest();
    await retry;
    assert.deepEqual(calls, ['leave lobby', 'open listener']);
  });
}
