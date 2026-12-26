import { app, BrowserWindow, ipcMain, type IpcMainEvent } from 'electron';
import { mkdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { devtoolsChannels, type DevtoolsWriteRequest } from './devtools-client.js';
import { fromGameWindow, type DesktopWindowOptions } from './desktop-window.js';
import { copyJson, formatCanonicalJson } from './json.js';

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
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

async function resolveWithExistingAncestor(targetPath: string): Promise<string> {
  const absolute = resolve(targetPath);
  const trailing: string[] = [];
  let cursor = absolute;
  for (;;) {
    try {
      const canonical = await realpath(cursor);
      return trailing.length === 0 ? canonical : join(canonical, ...trailing.reverse());
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT' && code !== 'ENOTDIR') throw error;
      const parent = dirname(cursor);
      if (parent === cursor) return absolute;
      trailing.push(cursor.slice(parent.length + (parent.endsWith(sep) ? 0 : 1)));
      cursor = parent;
    }
  }
}

function appendWorkbenchQuery(rawUrl: string): string {
  const url = new URL(rawUrl);
  url.searchParams.set('workbench', '1');
  return url.toString();
}

export function attachDesktopDevtools(params: {
  options: DesktopWindowOptions & { devtools?: DesktopDevtoolsOptions };
  getGameWindow: () => BrowserWindow | undefined;
  isInspection: boolean;
}): { closeWorkbench(): void; close(): void } {
  const config = params.options.devtools;
  if (app.isPackaged || params.isInspection || !config?.enabled) {
    return { closeWorkbench() {}, close() {} };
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
    const current = workbench;
    const wasOpen = current !== undefined;
    workbench = undefined;
    if (current && !current.isDestroyed()) {
      current.destroy();
    }
    if (wasOpen) {
      notifyWindowState(false);
    }
  }

  function hideWorkbench() {
    if (workbench && !workbench.isDestroyed()) {
      workbench.hide();
      notifyWindowState(false);
    }
  }

  function enqueueWrite<Result>(task: () => Promise<Result>): Promise<Result> {
    const next = pendingWrite.then(task);
    pendingWrite = next.then(() => undefined, () => undefined);
    return next;
  }

  async function writeAllowedJson(request: unknown): Promise<void> {
    if (!config?.validateWrite) {
      throw new Error('Devtools write-back requires a validateWrite callback.');
    }
    if (!request || typeof request !== 'object') {
      throw new Error('Invalid devtools write request.');
    }
    const { filePath, contents } = request as Partial<DevtoolsWriteRequest>;
    if (typeof filePath !== 'string' || filePath.length === 0) {
      throw new Error('Devtools write path must be a non-empty string.');
    }
    if (extname(filePath).toLowerCase() !== '.json') {
      throw new Error('Devtools write-back only permits .json files.');
    }
    if (typeof contents !== 'string' || Buffer.byteLength(contents, 'utf8') > maxWriteBytes) {
      throw new Error('Devtools write payload must be JSON under 4 MiB.');
    }
    const resolvedTarget = isAbsolute(filePath)
      ? resolve(filePath)
      : resolve(app.getAppPath(), filePath);
    if (!allowlist.some((root) => isInsideDirectory(resolvedTarget, root))) {
      throw new Error(`Devtools write path "${resolvedTarget}" is outside the configured allowlist.`);
    }
    const canonicalTarget = await resolveWithExistingAncestor(resolvedTarget);
    const canonicalRoots = await Promise.all(allowlist.map((root) => resolveWithExistingAncestor(root)));
    if (!canonicalRoots.some((root) => isInsideDirectory(canonicalTarget, root))) {
      throw new Error(`Devtools write path "${resolvedTarget}" resolves outside the configured allowlist.`);
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(contents);
    } catch (error) {
      throw new Error(`Invalid JSON for devtools write: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
    const checked = copyJson(parsed, '$', new Set(), 'JSON');
    await config.validateWrite(canonicalTarget, checked);
    const formatted = formatCanonicalJson(checked);
    const staged = `${canonicalTarget}.${randomUUID()}.tmp`;
    try {
      await mkdir(dirname(canonicalTarget), { recursive: true });
      await writeFile(staged, formatted, { encoding: 'utf8', flag: 'wx' });
      await rename(staged, canonicalTarget);
    } finally {
      await rm(staged, { force: true });
    }
  }

  async function openWorkbench(): Promise<void> {
    if (disposed) return;
    if (workbench && !workbench.isDestroyed()) {
      workbench.show?.();
      workbench.focus();
      notifyWindowState(true);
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
    try {
      const devUrl = config?.windowUrl ?? process.env.ELECTRON_RENDERER_URL;
      if (devUrl) {
        await created.loadURL(config?.windowUrl ?? appendWorkbenchQuery(devUrl));
      } else {
        await created.loadFile(
          config?.windowFile ?? params.options.rendererFile ?? join(app.getAppPath(), 'out/renderer/index.html'),
          { query: { workbench: '1' } },
        );
      }
    } catch (error) {
      if (workbench === created) {
        workbench = undefined;
        if (!created.isDestroyed()) created.destroy();
      }
      throw error;
    }
    if (disposed || workbench !== created || created.isDestroyed()) return;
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
  ipcMain.handle(devtoolsChannels.hideWindow, async (event) => {
    if (!isAuthorized(event)) throw new Error('Authorized game or workbench window required.');
    hideWorkbench();
  });
  ipcMain.handle(devtoolsChannels.closeWindow, async (event) => {
    if (!isAuthorized(event)) throw new Error('Authorized game or workbench window required.');
    closeWorkbench();
  });
  ipcMain.on(devtoolsChannels.toGame, onToGame);
  ipcMain.on(devtoolsChannels.toWorkbench, onToWorkbench);

  return {
    closeWorkbench,
    close() {
      if (disposed) return;
      disposed = true;
      closeWorkbench();
      ipcMain.removeHandler(devtoolsChannels.writeData);
      ipcMain.removeHandler(devtoolsChannels.openWindow);
      ipcMain.removeHandler(devtoolsChannels.hideWindow);
      ipcMain.removeHandler(devtoolsChannels.closeWindow);
      ipcMain.removeListener(devtoolsChannels.toGame, onToGame);
      ipcMain.removeListener(devtoolsChannels.toWorkbench, onToWorkbench);
    },
  };
}
