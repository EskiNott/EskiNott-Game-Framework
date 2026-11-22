import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openSteam } from '../packages/framework/dist/steam.js';

test('closing Steam releases a late lobby before SDK shutdown without opening a socket', async (context) => {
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

  for (const action of ['host', 'join']) {
    calls.length = 0;
    pending = Promise.withResolvers();
    const steam = openSteam(480, 'test-game', () => {});
    const entering = action === 'host' ? steam.host(2) : steam.join(3n);
    steam.close();
    steam.close();
    pending.resolve({
      setData: () => true,
      getData: () => 'test-game',
      getOwner: () => ({ steamId64: 2n }),
      leave: () => calls.push('leave lobby'),
    });
    await assert.rejects(entering, /Steam transport has closed/);
    assert.deepEqual(calls, ['disconnect invite', 'leave lobby', 'shutdown']);
  }
});
