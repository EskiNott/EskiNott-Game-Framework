import { app, BrowserWindow, ipcMain, type IpcMainEvent } from 'electron';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { devtoolsChannels, type DevtoolsWriteRequest } from './devtools-client.js';
import { fromGameWindow, type DesktopWindowOptions } from './desktop-window.js';
import { formatCanonicalJson } from './json.js';

export interface DesktopDevtoolsOptions {
  readonly enabled: boolean;
  readonly writeAllowlist?: readonly string[];
  readonly validateWrite?: (filePath: string, data: unknown) => void | Promise<void>;
  readonly windowTitle?: string;
  readonly windowPreload?: string;
  readonly windowFile?: string;
  readonly windowUrl?: string;
  readonly width?: number;
  readonly height?: number;
}

const maxWriteBytes = 4 * 1024 * 1024;

function isInsideDirectory(target: string, root: string): boolean {
  const rel = relative(root, target);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

export function attachDesktopDevtools(params: {
  options: DesktopWindowOptions & { devtools?: DesktopDevtoolsOptions };
  getGameWindow: () => BrowserWindow | undefined;
  isInspection: boolean;
}): { close(): void } {
  const config = params.options.devtools;
  if (app.isPackaged || params.isInspection || !config?.enabled) {
    return { close() {} };
  }

  const allowlist = (config.writeAllowlist ?? []).map((dir) => resolve(dir));
  let workbench: BrowserWindow | undefined;
  let pendingWrite = Promise.resolve();
  let disposed = false;

  const isAuthorized = (event: IpcMainEvent | Electron.IpcMainInvokeEvent) =>
    fromGameWindow(params.getGameWindow(), event) || fromGameWindow(workbench, event);

  function notifyWindowState(open: boolean) {
    const game = params.getGameWindow();
    if (game && !game.isDestroyed()) {
      game.webContents.send(devtoolsChannels.windowState, { open });
    }
  }

  function closeWorkbench() {
    if (workbench && !workbench.isDestroyed()) {
      workbench.destroy();
    }
    workbench = undefined;
  }

  function enqueueWrite<Result>(task: () => Promise<Result>): Promise<Result> {
    const next = pendingWrite.then(task);
    pendingWrite = next.then(() => undefined, () => undefined);
    return next;
  }

  async function writeAllowedJson(request: unknown): Promise<void> {
    if (!request || typeof request !== 'object') {
      throw new Error('Invalid devtools write request.');
    }
    const { filePath, contents } = request as Partial<DevtoolsWriteRequest>;
    if (typeof filePath !== 'string' || filePath.length === 0) {
      throw new Error('Devtools write path must be a non-empty string.');
    }
    if (typeof contents !== 'string' || Buffer.byteLength(contents, 'utf8') > maxWriteBytes) {
      throw new Error('Devtools write payload must be JSON under 4 MiB.');
    }
    const target = resolve(filePath);
    if (!allowlist.some((root) => isInsideDirectory(target, root))) {
      throw new Error(`Devtools write path "${target}" is outside the configured allowlist.`);
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(contents);
    } catch (error) {
      throw new Error(`Invalid JSON for devtools write: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
    const formatted = formatCanonicalJson(parsed);
    if (config?.validateWrite) {
      await config.validateWrite(target, JSON.parse(formatted));
    }
    const staged = `${target}.${randomUUID()}.tmp`;
    try {
      await mkdir(dirname(target), { recursive: true });
      await writeFile(staged, formatted, { encoding: 'utf8', flag: 'wx' });
      await rename(staged, target);
    } finally {
      await rm(staged, { force: true });
    }
  }

  async function openWorkbench(): Promise<void> {
    if (disposed) return;
    if (workbench && !workbench.isDestroyed()) {
      workbench.focus();
      return;
    }
    const created = new BrowserWindow({
      title: config?.windowTitle ?? `${params.options.title} — Dev Workbench`,
      show: true,
      width: config?.width ?? 980,
      height: config?.height ?? 720,
      minWidth: 520,
      minHeight: 420,
      backgroundColor: '#11161c',
      autoHideMenuBar: true,
      webPreferences: {
        preload: config?.windowPreload ?? params.options.preload ?? join(app.getAppPath(), 'out/preload/index.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });
    workbench = created;
    created.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    created.webContents.on('will-navigate', (event) => event.preventDefault());
    created.once('closed', () => {
      if (workbench === created) {
        workbench = undefined;
        notifyWindowState(false);
      }
    });
    const devUrl = config?.windowUrl ?? process.env.ELECTRON_RENDERER_URL;
    if (devUrl) {
      const url = config?.windowUrl ?? (devUrl.includes('?') ? `${devUrl}&workbench=1` : `${devUrl}?workbench=1`);
      await created.loadURL(url);
    } else {
      await created.loadFile(config?.windowFile ?? params.options.rendererFile ?? join(app.getAppPath(), 'out/renderer/index.html'));
    }
    notifyWindowState(true);
  }

  const onToGame = (event: IpcMainEvent, payload: unknown) => {
    if (!fromGameWindow(workbench, event)) return;
    const game = params.getGameWindow();
    if (game && !game.isDestroyed()) game.webContents.send(devtoolsChannels.toGame, payload);
  };
  const onToWorkbench = (event: IpcMainEvent, payload: unknown) => {
    if (!fromGameWindow(params.getGameWindow(), event)) return;
    if (workbench && !workbench.isDestroyed()) workbench.webContents.send(devtoolsChannels.toWorkbench, payload);
  };

  ipcMain.handle(devtoolsChannels.writeData, async (event, request: unknown) => {
    if (!isAuthorized(event)) throw new Error('Authorized game or workbench window required.');
    return enqueueWrite(() => writeAllowedJson(request));
  });
  ipcMain.handle(devtoolsChannels.openWindow, async (event) => {
    if (!isAuthorized(event)) throw new Error('Authorized game or workbench window required.');
    return openWorkbench();
  });
  ipcMain.handle(devtoolsChannels.closeWindow, async (event) => {
    if (!isAuthorized(event)) throw new Error('Authorized game or workbench window required.');
    closeWorkbench();
  });
  ipcMain.on(devtoolsChannels.toGame, onToGame);
  ipcMain.on(devtoolsChannels.toWorkbench, onToWorkbench);

  return {
    close() {
      if (disposed) return;
      disposed = true;
      closeWorkbench();
      ipcMain.removeHandler(devtoolsChannels.writeData);
      ipcMain.removeHandler(devtoolsChannels.openWindow);
      ipcMain.removeHandler(devtoolsChannels.closeWindow);
      ipcMain.removeListener(devtoolsChannels.toGame, onToGame);
      ipcMain.removeListener(devtoolsChannels.toWorkbench, onToWorkbench);
    },
  };
}
