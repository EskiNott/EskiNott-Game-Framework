import { app, ipcMain, type BrowserWindow, type IpcMainEvent } from 'electron';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { rendererChannels, type FrameReport } from './renderer-client.js';
import { createWindow, fromGameWindow, loadWindow, type DesktopWindowOptions } from './desktop-window.js';
import { attachDesktopDevtools } from './devtools-desktop.js';
import { readScenario, type InspectionResult } from './inspection-browser.js';
import { readDesktopInspectionRequest, type CapturedFrame, type DesktopInspectionReport } from './inspection-process.js';

export interface RendererDesktopOptions extends DesktopWindowOptions {
  session: 'renderer';
  start?: unknown;
}

const saveLimit = 1024 * 1024;

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function startRendererDesktop(options: RendererDesktopOptions): void {
  const inspection = !app.isPackaged || options.allowPackagedInspection ? readDesktopInspectionRequest() : undefined;
  if (inspection) app.setPath('userData', inspection.profile);

  let window: BrowserWindow | undefined;
  let closeAcknowledged: ((error?: string) => void) | undefined;
  let closing = false;
  let quitting = false;
  let started = false;
  let finishing = false;
  let capturing = false;
  let timeout: NodeJS.Timeout | undefined;
  const frames: CapturedFrame[] = [];
  const errors: string[] = [];
  let result: InspectionResult | undefined;
  const devtools = attachDesktopDevtools({
    options,
    getGameWindow: () => window,
    isInspection: inspection !== undefined,
  });

  async function finish(error?: string) {
    if (!inspection || finishing) return;
    finishing = true;
    clearTimeout(timeout);
    error ??= errors[0];
    if (!result || frames.at(-1)?.checkpoint !== undefined || frames.length === 0) {
      error ??= 'Desktop inspection ended before the final frame was captured.';
    }
    try {
      const report: DesktopInspectionReport = error
        ? { ...result, frames, errors, error }
        : { ...result!, frames, errors };
      await writeFile(inspection.result, JSON.stringify(report));
    } catch (reportError) {
      error ??= errorMessage(reportError);
    }
    if (error) console.error(error);
    window?.destroy();
    app.exit(error ? 1 : 0);
  }

  function handle(name: string, action: (input: unknown) => unknown) {
    ipcMain.handle(name, (event, input: unknown) => {
      if (!fromGameWindow(window, event)) throw new Error('Game window required.');
      return action(input);
    });
  }

  function listen(name: string, action: (input: unknown) => void) {
    ipcMain.on(name, (event: IpcMainEvent, input: unknown) => {
      if (fromGameWindow(window, event)) action(input);
    });
  }

  handle(rendererChannels.start, async () => {
    if (started) throw new Error('The renderer session was already opened.');
    started = true;
    if (!inspection) return { start: options.start };
    const scenario = readScenario(JSON.parse(await readFile(inspection.scenario, 'utf8')));
    return { scenario, start: scenario.start };
  });

  const savePath = () => join(app.getPath('userData'), 'progress.json');
  handle(rendererChannels.readSave, async () => {
    try {
      return await readFile(savePath(), 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  });
  handle(rendererChannels.writeSave, async (contents) => {
    if (typeof contents !== 'string' || Buffer.byteLength(contents) > saveLimit) {
      throw new Error('Progress must be JSON under 1 MiB.');
    }
    JSON.parse(contents);
    const target = savePath();
    const staged = target + '.' + randomUUID() + '.tmp';
    try {
      await mkdir(dirname(target), { recursive: true });
      await writeFile(staged, contents, { flag: 'wx' });
      await rename(staged, target);
    } finally {
      await rm(staged, { force: true });
    }
  });

  handle(rendererChannels.capture, async (value) => {
    if (!inspection || finishing || !window) throw new Error('Live inspection is not active.');
    const frame = value as FrameReport | undefined;
    const expected = frames.length + 1;
    if (!frame || !Number.isSafeInteger(frame.revision) || frame.revision < 1
      || !Number.isSafeInteger(frame.tick) || frame.tick < 0
      || frame.snapshot === undefined || (frame.checkpoint !== undefined && typeof frame.checkpoint !== 'string')) {
      throw new Error('Invalid inspection frame.');
    }
    if (frame.revision < expected || capturing) return false;
    if (frame.revision !== expected || (expected > 1 && frames.at(-1)?.checkpoint === undefined)) {
      throw new Error('Unexpected inspection frame.');
    }
    capturing = true;
    try {
      const screenshot = await window.webContents.capturePage();
      if (screenshot.isEmpty()) throw new Error('The game window produced an empty screenshot.');
      const file = frame.checkpoint === undefined ? inspection.screenshot : inspection.frame(frame.revision);
      await writeFile(file, screenshot.toPNG());
      frames.push(frame);
      return true;
    } finally {
      capturing = false;
    }
  });
  listen(rendererChannels.complete, (value) => {
    if (!inspection) return;
    const final = frames.at(-1);
    if (!final || final.checkpoint !== undefined) {
      void finish('Desktop inspection ended before the final frame was captured.');
      return;
    }
    const captured: InspectionResult = {
      snapshot: final.snapshot,
      checkpoints: frames.slice(0, -1).map((frame) => ({
        name: frame.checkpoint!,
        snapshot: frame.snapshot,
      })),
    };
    if (!isDeepStrictEqual(value, captured)) {
      void finish('Inspection completion does not match the captured snapshots.');
      return;
    }
    result = captured;
    void finish();
  });
  listen(rendererChannels.fail, (value) => {
    const message = typeof value === 'string' ? value : 'Renderer session failed.';
    if (inspection) void finish(message);
    else console.error(message);
  });
  listen(rendererChannels.closed, (value) => {
    closeAcknowledged?.(typeof value === 'string' ? value : undefined);
  });

  async function closeWindow(gameWindow: BrowserWindow) {
    if (closing) return;
    closing = true;
    const acknowledgement = Promise.withResolvers<string | undefined>();
    closeAcknowledged = acknowledgement.resolve;
    const deadline = setTimeout(() => acknowledgement.resolve('Renderer session close timed out.'), 3_000);
    gameWindow.webContents.send(rendererChannels.close);
    const error = await acknowledgement.promise;
    clearTimeout(deadline);
    closeAcknowledged = undefined;
    if (error) console.error(error);
    if (!gameWindow.isDestroyed()) gameWindow.destroy();
  }

  async function openWindow() {
    if (window) return;
    started = false;
    closing = false;
    const gameWindow = createWindow(options, !inspection);
    window = gameWindow;
    if (!app.isPackaged && !inspection) {
      gameWindow.webContents.on('did-navigate', () => { started = false; });
    }
    gameWindow.on('close', (event) => {
      event.preventDefault();
      if (inspection) void finish('The game window closed during inspection.');
      else void closeWindow(gameWindow);
    });
    gameWindow.on('closed', () => {
      devtools.closeWorkbench();
      window = undefined;
    });
    gameWindow.webContents.on('console-message', ({ level, message }) => {
      if (inspection && level === 'error') errors.push(message);
    });
    gameWindow.webContents.on('render-process-gone', (_event, details) => {
      const error = 'Renderer exited: ' + details.reason;
      if (inspection) void finish(error);
      else {
        console.error(error);
        gameWindow.destroy();
      }
    });
    if (inspection) timeout = setTimeout(() => { void finish('Live desktop inspection timed out.'); }, 32_000);
    try {
      await loadWindow(gameWindow, options);
    } catch (error) {
      if (inspection) await finish(errorMessage(error));
      else { console.error(error); app.exit(1); }
    }
  }

  app.on('before-quit', (event) => {
    if (!window || finishing) return;
    event.preventDefault();
    quitting = true;
    if (inspection) void finish('The game closed during inspection.');
    else void closeWindow(window);
  });
  app.on('window-all-closed', () => {
    if (!inspection && (quitting || process.platform !== 'darwin')) app.quit();
  });
  app.on('will-quit', () => { devtools.close(); });
  app.on('activate', () => { if (!inspection && !quitting) void openWindow(); });
  void app.whenReady().then(openWindow).catch((error: unknown) => {
    if (inspection) void finish(errorMessage(error));
    else { console.error(error); app.exit(1); }
  });
}
