import { app, BrowserWindow, ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gameChannels } from './client.js';
import { tickMilliseconds, type GameDefinition, type GameState } from './game.js';
import { runInspection } from './inspection.js';
import { readDesktopInspectionRequest, type DesktopInspectionReport } from './inspection-process.js';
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
  return window;
}

function loadWindow(window: BrowserWindow): Promise<void> {
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  return !app.isPackaged && devUrl
    ? window.loadURL(devUrl)
    : window.loadFile(join(app.getAppPath(), 'out/renderer/index.html'));
}

export function desktopInspectionLevel(): string | undefined {
  if (!app.isPackaged) return readDesktopInspectionRequest()?.level;
}

export function startDesktop<Progress extends GameState, View extends GameState = Progress>(
  title: string, game: GameDefinition<Progress, View>, steamAppId?: number, level = game.id,
): void {
  const inspection = !app.isPackaged ? readDesktopInspectionRequest() : undefined;
  if (inspection) {
    app.setPath('userData', inspection.profile);
    steamAppId = undefined;
  }
  let pendingLobby = lobbyFromArguments(process.argv);
  let joinLobby: ((lobby: bigint) => void) | undefined;
  let window: BrowserWindow | undefined;
  let steam: ReturnType<typeof openSteam> | undefined;
  let dispose = () => steam?.close();
  let scenarioResult: Awaited<ReturnType<typeof runInspection>> | undefined;
  const rendererErrors: string[] = [];
  async function failStartup(error: unknown) {
    if (inspection) {
      const report: DesktopInspectionReport = {
        ...scenarioResult,
        error: error instanceof Error ? error.message : String(error),
        errors: rendererErrors,
      };
      await writeFile(inspection.result, JSON.stringify(report)).catch(console.error);
    }
    try { dispose(); } catch (cleanupError) { console.error('Failed to close the game session', cleanupError); }
    console.error('Failed to start the desktop game', error);
    app.exit(1);
  }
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
    dispose = session.close;
    const view = () => ({ ...session.view(), level });
    const fromGameWindow = (event: IpcMainEvent | IpcMainInvokeEvent) =>
      event.sender === window?.webContents && event.senderFrame === event.sender.mainFrame;

    const handle = (channel: string, action: () => unknown) => ipcMain.handle(channel, (event) => {
      if (!fromGameWindow(event)) throw new Error('Game window required.');
      return action();
    });
    handle(gameChannels.read, view);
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

    if (inspection) {
      const scenario = JSON.parse(await readFile(inspection.scenario, 'utf8'));
      scenarioResult = await runInspection(level, { ...session, snapshot: () => session.view().snapshot }, scenario);
      const frame = Promise.withResolvers<void>();
      const renderReady = (event: IpcMainEvent) => {
        if (fromGameWindow(event)) frame.resolve();
      };
      window = createWindow(title, false);
      window.webContents.on('console-message', ({ level, message }) => {
        if (level === 'error') rendererErrors.push(message);
      });
      window.webContents.once('render-process-gone', (_event, details) => {
        frame.reject(new Error(`Renderer exited: ${details.reason}`));
      });
      window.once('closed', () => frame.reject(new Error('The game window closed before a frame was ready.')));
      ipcMain.on(gameChannels.renderReady, renderReady);
      const timeout = setTimeout(() => frame.reject(new Error('The game did not signal that a frame was ready.')), 15_000);
      try {
        await Promise.all([loadWindow(window), frame.promise]);
        const screenshot = await window.webContents.capturePage();
        if (screenshot.isEmpty()) throw new Error('The game window produced an empty screenshot.');
        await writeFile(inspection.screenshot, screenshot.toPNG());
        await writeFile(inspection.result, JSON.stringify({ ...scenarioResult, errors: rendererErrors }));
        app.quit();
      } finally {
        clearTimeout(timeout);
        ipcMain.off(gameChannels.renderReady, renderReady);
      }
      return;
    }

    let steps = 0;
    const timer = setInterval(() => {
      session.step();
      if (++steps % 3 === 0 && window && !window.isDestroyed()) {
        window.webContents.send(gameChannels.snapshot, view());
      }
    }, tickMilliseconds);
    dispose = () => {
      clearInterval(timer);
      session.close();
    };

    const openWindow = () => {
      window = createWindow(title);
      return loadWindow(window);
    };
    await openWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) void openWindow().catch(failStartup);
    });
  }).catch(failStartup);

  app.on('window-all-closed', () => {
    if (!inspection && process.platform !== 'darwin') app.quit();
  });
}
