import { app, BrowserWindow, ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gameChannels } from './client.js';
import { tickMilliseconds, type GameDefinition, type GameState } from './game.js';
import { runInspection } from './inspection.js';
import { openGameSession } from './session.js';
import { lobbyFromArguments, openSteam, prepareSteamOverlay } from './steam.js';

function createWindow(title: string, show = true): BrowserWindow {
  const window = new BrowserWindow({
    title,
    show,
    width: 1100,
    height: 720,
    minWidth: 640,
    minHeight: 500,
    backgroundColor: '#10161c',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(app.getAppPath(), 'out/preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: show,
    },
  });

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  const load = !app.isPackaged && devUrl
    ? window.loadURL(devUrl)
    : window.loadFile(join(app.getAppPath(), 'out/renderer/index.html'));

  void load.catch((error: unknown) => {
    console.error('Failed to load the application window', error);
    app.exit(1);
  });
  return window;
}

export function startDesktop<Progress extends GameState, View extends GameState = Progress>(
  title: string, game: GameDefinition<Progress, View>, steamAppId?: number, level = game.id,
): void {
  const inspection = !app.isPackaged ? process.env.ESKINOTT_INSPECTION_REQUEST : undefined;
  if (inspection) {
    app.setPath('userData', join(inspection, 'profile'));
    steamAppId = undefined;
  }
  let pendingLobby = lobbyFromArguments(process.argv);
  let joinLobby: ((lobby: bigint) => void) | undefined;
  let window: BrowserWindow | undefined;
  let steam: ReturnType<typeof openSteam> | undefined;
  let dispose = () => steam?.close();
  function requestJoin(lobby: bigint) {
    if (joinLobby) joinLobby(lobby);
    else pendingLobby = lobby;
  }
  if (steamAppId !== undefined) {
    if (!Number.isSafeInteger(steamAppId) || steamAppId <= 0) throw new Error('Invalid Steam App ID.');
    if (!app.requestSingleInstanceLock()) {
      app.quit();
      return;
    }
    try {
      prepareSteamOverlay();
    } catch (error) {
      console.warn('Could not prepare the Steam overlay', error);
    }
    try {
      steam = openSteam(steamAppId, game.id, requestJoin);
    } catch (error) {
      console.warn('Steam was unavailable at startup', error);
    }
    app.on('second-instance', (_event, argumentsList) => {
      const lobby = lobbyFromArguments(argumentsList);
      if (lobby !== undefined) requestJoin(lobby);
      if (window?.isMinimized()) window.restore();
      window?.focus();
    });
  }
  app.once('before-quit', () => dispose());
  void app.whenReady().then(async () => {
    const session = await openGameSession(game, join(app.getPath('userData'), 'saves'), steamAppId, steam);
    const fromGameWindow = (event: IpcMainEvent | IpcMainInvokeEvent) =>
      event.sender === window?.webContents && event.senderFrame === event.sender.mainFrame;

    const handle = (channel: string, action: () => unknown) => ipcMain.handle(channel, (event) => {
      if (!fromGameWindow(event)) throw new Error('Game window required.');
      return action();
    });
    handle(gameChannels.read, session.view);
    handle(gameChannels.save, session.save);
    handle(gameChannels.load, session.load);
    handle(gameChannels.enableSteam, session.enableSteam);
    handle(gameChannels.host, session.host);
    handle(gameChannels.invite, session.invite);
    handle(gameChannels.leave, session.leave);
    ipcMain.on(gameChannels.dispatch, (event, value: unknown) => {
      if (fromGameWindow(event)) session.dispatch(value);
    });
    if (steamAppId !== undefined) {
      joinLobby = (id) => {
        void session.join(id).catch((error: unknown) => console.error('Could not join the Steam lobby', error));
      };
      if (pendingLobby !== undefined) joinLobby(pendingLobby);
    }

    dispose = session.close;
    if (inspection) {
      const scenario = JSON.parse(await readFile(join(inspection, 'scenario.json'), 'utf8'));
      const result = await runInspection(level, { ...session, snapshot: () => session.view().snapshot }, scenario);
      const errors: string[] = [];
      const frame = Promise.withResolvers<void>();
      ipcMain.on(gameChannels.renderReady, (event) => {
        if (fromGameWindow(event)) frame.resolve();
      });
      window = createWindow(title, false);
      window.webContents.on('console-message', ({ level, message }) => {
        if (level === 'error') errors.push(message);
      });
      window.webContents.once('render-process-gone', (_event, details) => {
        frame.reject(new Error(`Renderer exited: ${details.reason}`));
      });
      const timeout = setTimeout(() => frame.reject(new Error('The game did not signal that a frame was ready.')), 15_000);
      try {
        await frame.promise;
        const screenshot = await window.webContents.capturePage();
        if (screenshot.isEmpty()) throw new Error('The game window produced an empty screenshot.');
        await writeFile(join(inspection, 'screenshot.png'), screenshot.toPNG());
        await writeFile(join(inspection, 'result.json'), JSON.stringify({ ...result, errors }));
        app.quit();
      } finally {
        clearTimeout(timeout);
      }
      return;
    }

    let steps = 0;
    const timer = setInterval(() => {
      session.step();
      if (++steps % 3 === 0 && window && !window.isDestroyed()) {
        window.webContents.send(gameChannels.snapshot, session.view());
      }
    }, tickMilliseconds);
    dispose = () => {
      clearInterval(timer);
      session.close();
    };

    window = createWindow(title);
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) window = createWindow(title);
    });
  }).catch(async (error: unknown) => {
    dispose();
    if (inspection) {
      await writeFile(join(inspection, 'result.json'), JSON.stringify({
        error: error instanceof Error ? error.message : String(error),
      })).catch(console.error);
    }
    console.error('Failed to start the desktop game', error);
    app.exit(1);
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
