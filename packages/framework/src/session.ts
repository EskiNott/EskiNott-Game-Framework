import { localPlayerId, type GameView } from './client.js';
import { createSimulation, readCommand, readSnapshot, type GameDefinition,
  type GameSnapshot, type GameState } from './game.js';
import { openLocalGame } from './local.js';
import { openSteam, SteamMessageTooLargeError } from './steam.js';

const protocolVersion = 1;

type Online<Progress extends GameState, View extends GameState> =
  | { mode: 'host'; simulation: Awaited<ReturnType<typeof createSimulation<Progress, View>>>; joined: Set<string> }
  | { mode: 'joining' | 'guest'; host: string; greeted: boolean; deadline: number; snapshot?: GameSnapshot<View> };

function readMessage(value: unknown) {
  if (!value || typeof value !== 'object' || !('version' in value) || value.version !== protocolVersion
    || !('type' in value)) return;
  if (value.type === 'hello') return { type: 'hello' } as const;
  if (value.type === 'command' && 'data' in value) return { type: 'command', data: value.data } as const;
  if (value.type === 'snapshot' && 'data' in value) return { type: 'snapshot', data: value.data } as const;
}

export async function openGameSession<Progress extends GameState, View extends GameState = Progress>(
  game: GameDefinition<Progress, View>, saveRoot: string, appId?: number, steam?: ReturnType<typeof openSteam>,
) {
  const local = await openLocalGame(game, saveRoot);
  let online: Online<Progress, View> | undefined;
  let changing = false;
  let closed = false;
  let status = steam ? 'Steam is ready for invitations.' : '';

  function assertOpen() {
    if (closed) throw new Error('The game session has closed.');
  }

  function resetSimulation() {
    const previous = online;
    online = undefined;
    local.resetInput();
    if (previous?.mode === 'host') previous.simulation.close();
  }

  function leave() {
    try {
      resetSimulation();
    } finally {
      steam?.leave();
    }
  }

  function enableSteam() {
    assertOpen();
    if (appId === undefined) throw new Error('This game has no Steam App ID configured.');
    steam ??= openSteam(appId, game.id, (lobby) => {
      void join(lobby).catch((error: unknown) => { status = String(error); });
    });
    status = 'Steam is ready for invitations.';
    return steam;
  }

  async function change(operation: () => Promise<void>) {
    assertOpen();
    if (changing) throw new Error('A Steam session change is already in progress.');
    changing = true;
    try {
      leave();
      await operation();
    } catch (error) {
      if (!closed) leave();
      throw error;
    } finally {
      changing = false;
    }
  }

  function join(lobby: bigint) {
    return change(async () => {
      const transport = enableSteam();
      const host = await transport.join(lobby);
      assertOpen();
      online = { mode: 'joining', host, greeted: false, deadline: Date.now() + 20_000 };
      status = 'Connecting to Steam host.';
    });
  }

  function stepHost(session: Extract<Online<Progress, View>, { mode: 'host' }>, transport: ReturnType<typeof openSteam>) {
    const { disconnected, messages } = transport.poll();
    for (const id of disconnected) {
      session.simulation.leave(id);
      session.joined.delete(id);
    }
    for (const { peer, message } of messages) {
      const data = readMessage(message);
      if (data?.type === 'hello' && !session.joined.has(peer)) {
        session.simulation.join(peer);
        session.joined.add(peer);
        transport.send(peer, { version: protocolVersion, type: 'snapshot', data: session.simulation.snapshot() }, true);
        status = 'Steam peer connected.';
      } else if (data?.type === 'command' && session.joined.has(peer)) {
        session.simulation.dispatch(peer, data.data);
      }
    }
    session.simulation.step();
    const snapshot = session.simulation.snapshot();
    if (snapshot.tick % 3 === 0) {
      for (const id of session.joined) {
        transport.send(id, { version: protocolVersion, type: 'snapshot', data: snapshot }, false);
      }
    }
  }

  function stepGuest(session: Exclude<Online<Progress, View>, { mode: 'host' }>, transport: ReturnType<typeof openSteam>) {
    const { disconnected, messages } = transport.poll();
    if (disconnected.includes(session.host) || Date.now() > session.deadline) {
      leave();
      status = 'No recent updates from the Steam host.';
      return;
    }
    if (!session.greeted) {
      session.greeted = transport.send(session.host, { version: protocolVersion, type: 'hello' }, true);
    }
    for (const { peer, message } of messages) {
      const data = readMessage(message);
      if (peer !== session.host || data?.type !== 'snapshot') continue;
      const snapshot = readSnapshot(game, data.data);
      if (!snapshot || (session.snapshot && snapshot.tick < session.snapshot.tick)) continue;
      session.snapshot = snapshot;
      session.deadline = Date.now() + 20_000;
      session.mode = 'guest';
      status = 'Connected to Steam host.';
    }
  }

  return {
    view(): GameView {
      const snapshot = online?.mode === 'host'
        ? online.simulation.snapshot()
        : online?.snapshot ?? local.snapshot();
      return {
        snapshot,
        localId: online && steam ? steam.ownId : localPlayerId,
        mode: online?.mode ?? 'offline',
        steam: appId !== undefined,
        status,
      };
    },
    dispatch(value: unknown) {
      if (closed || changing) return;
      if (!online) local.dispatch(value);
      else if (online.mode === 'host' && steam) online.simulation.dispatch(steam.ownId, value);
      else if (online.mode === 'guest') {
        const command = readCommand(value);
        if (!command) return;
        try {
          steam?.send(online.host, { version: protocolVersion, type: 'command', data: command }, true);
        } catch (error) {
          status = String(error);
        }
      }
    },
    step() {
      if (closed) return;
      if (!online || !steam) {
        local.step();
        return;
      }
      try {
        if (online.mode === 'host') stepHost(online, steam);
        else stepGuest(online, steam);
      } catch (error) {
        if (!(error instanceof SteamMessageTooLargeError)) leave();
        status = String(error);
      }
    },
    save() {
      if (online) throw new Error('Saving is available in a local session.');
      return local.save();
    },
    load() {
      if (online) throw new Error('Loading is available in a local session.');
      return local.load();
    },
    enableSteam() { enableSteam(); },
    host() {
      return change(async () => {
        const transport = enableSteam();
        await transport.host(Math.max(2, game.spawns.length));
        assertOpen();
        const simulation = await createSimulation(game);
        try {
          assertOpen();
          simulation.join(transport.ownId);
        } catch (error) {
          simulation.close();
          throw error;
        }
        online = { mode: 'host', simulation, joined: new Set() };
        status = 'Hosting a Steam session.';
      });
    },
    join,
    invite() {
      if (online?.mode !== 'host' || !steam) throw new Error('Host a Steam session first.');
      steam.invite();
    },
    leave() {
      assertOpen();
      if (changing) throw new Error('A Steam session change is already in progress.');
      leave();
      status = 'Local session.';
    },
    close() {
      if (closed) return;
      closed = true;
      try {
        resetSimulation();
      } finally {
        try {
          steam?.close();
        } finally {
          local.close();
        }
      }
    },
  };
}
