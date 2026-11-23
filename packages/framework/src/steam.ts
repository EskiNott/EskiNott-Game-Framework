import { createRequire } from 'node:module';
import type { matchmaking, networkingSockets } from '@hagicode/steamworks.js';
import type { JsonValue } from './game.js';

const require = createRequire(import.meta.url);
const maxMessageBytes = 32 * 1024;
const virtualPort = 0;
const sendFlag = { unreliable: 0, reliable: 8 };

export class SteamMessageTooLargeError extends Error {}

function binding(): typeof import('@hagicode/steamworks.js') {
  let sdkPath: string;
  try {
    sdkPath = require.resolve('@hagicode/steamworks.js');
  } catch (error) {
    throw new Error('Install @hagicode/steamworks.js in the game project to use Steam.', { cause: error });
  }
  return require(sdkPath);
}

export function prepareSteamOverlay(): void {
  binding().electronEnableSteamOverlay();
}

export function lobbyFromArguments(argumentsList: readonly string[]): bigint | undefined {
  const index = argumentsList.indexOf('+connect_lobby');
  const value = index >= 0 ? argumentsList[index + 1] : undefined;
  return value && /^\d{1,20}$/.test(value) ? BigInt(value) : undefined;
}

export function openSteam(appId: number, gameId: string, onInvite: (lobby: bigint) => void) {
  if (!Number.isInteger(appId) || appId <= 0 || appId > 0xffffffff) throw new Error('Invalid Steam App ID.');
  const sdk = binding();
  const client = sdk.init(appId);
  const { NetworkingConnectionState, ListenSocketEventKind } = client.networkingSockets;
  const ownId = client.localplayer.getSteamId().steamId64.toString();
  client.networkingUtils.initRelayNetworkAccess();
  const invite = client.callback.register(sdk.SteamCallback.GameLobbyJoinRequested, (event) => {
    onInvite(event.lobby_steam_id);
  });

  let lobby: matchmaking.Lobby | undefined;
  let listener: networkingSockets.ListenSocket | undefined;
  const peers = new Map<string, networkingSockets.Connection>();
  let pendingLobby: { cancelled: boolean } | undefined;
  let closed = false;

  function leave() {
    if (pendingLobby) pendingLobby.cancelled = true;
    for (const connection of peers.values()) connection.close();
    peers.clear();
    listener?.close();
    listener = undefined;
    lobby?.leave();
    lobby = undefined;
  }

  function isLobbyMember(id: string): boolean {
    return lobby?.getMembers().some((member) => member.steamId64.toString() === id) ?? false;
  }

  async function enterLobby<Result>(
    request: () => Promise<matchmaking.Lobby>, activate: (entered: matchmaking.Lobby) => Result,
  ): Promise<Result> {
    if (closed) throw new Error('The Steam transport has closed.');
    if (pendingLobby) throw new Error('A Steam lobby request is already in progress.');
    leave();
    const entry = { cancelled: false };
    pendingLobby = entry;
    try {
      const entered = await request();
      if (entry.cancelled) {
        entered.leave();
        throw new Error(closed ? 'The Steam transport has closed.' : 'The Steam lobby request was cancelled.');
      }
      lobby = entered;
      return activate(entered);
    } catch (error) {
      if (!entry.cancelled) leave();
      throw error;
    } finally {
      pendingLobby = undefined;
      if (closed) sdk.shutdown();
    }
  }

  return {
    ownId,
    host(maxPlayers: number) {
      if (!Number.isInteger(maxPlayers) || maxPlayers < 1) {
        return Promise.reject(new Error('Invalid Steam lobby capacity.'));
      }
      return enterLobby(() => client.matchmaking.createLobby(0, maxPlayers), (entered) => {
        listener = client.networkingSockets.createListenSocketP2P(virtualPort);
        if (!entered.setData('eskinott-game', gameId)) throw new Error('Could not set Steam lobby game ID.');
      });
    },
    join(lobbyId: bigint) {
      return enterLobby(() => client.matchmaking.joinLobby(lobbyId), (entered) => {
        if (entered.getData('eskinott-game') !== gameId) throw new Error('Steam lobby is for a different game.');
        const owner = entered.getOwner().steamId64;
        if (owner.toString() === ownId) throw new Error('The Steam host left the lobby.');
        peers.set(owner.toString(), client.networkingSockets.connectP2P(owner, virtualPort));
        return owner.toString();
      });
    },
    invite() {
      if (!lobby || !listener) throw new Error('Host a Steam session before inviting a friend.');
      lobby.openInviteDialog();
    },
    send(peer: string, message: JsonValue, reliable: boolean) {
      const connection = peers.get(peer);
      if (connection?.getInfo().state !== NetworkingConnectionState.Connected) return false;
      const data = Buffer.from(JSON.stringify(message));
      if (data.length > maxMessageBytes) throw new SteamMessageTooLargeError('Steam game message exceeds 32 KiB.');
      connection.send(data, reliable ? sendFlag.reliable : sendFlag.unreliable);
      return true;
    },
    poll() {
      const messages: { peer: string; message: unknown }[] = [];
      const disconnected: string[] = [];
      for (let count = 0; listener && count < 32; count++) {
        const event = listener.tryReceiveEvent();
        if (!event) break;
        const id = event.steamId64?.toString();
        if (event.kind === ListenSocketEventKind.Connecting) {
          if (id && isLobbyMember(id) && !peers.has(id)) event.accept();
          else event.reject();
        } else if (event.kind === ListenSocketEventKind.Connected) {
          const connection = event.takeConnection();
          if (id && isLobbyMember(id) && !peers.has(id)) peers.set(id, connection);
          else connection.close();
        }
      }
      for (const [peer, connection] of peers) {
        const state = connection.getInfo().state;
        if (state === NetworkingConnectionState.None || state === NetworkingConnectionState.ClosedByPeer
          || state === NetworkingConnectionState.ProblemDetectedLocally) {
          connection.close();
          peers.delete(peer);
          disconnected.push(peer);
          continue;
        }
        if (state !== NetworkingConnectionState.Connected) continue;
        for (const packet of connection.receive(16)) {
          if (packet.length > maxMessageBytes) continue;
          try {
            messages.push({ peer, message: JSON.parse(packet.toString('utf8')) });
          } catch {
            // Drop malformed transport messages before delivering them to the game.
          }
        }
      }
      return { disconnected, messages };
    },
    leave,
    close() {
      if (closed) return;
      closed = true;
      try {
        invite.disconnect();
      } finally {
        try {
          leave();
        } finally {
          // The SDK services outstanding lobby requests until they settle.
          if (!pendingLobby) sdk.shutdown();
        }
      }
    },
  };
}
