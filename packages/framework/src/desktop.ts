import { app, BrowserWindow, ipcMain, type IpcMainEvent } from 'electron';
import { readFile, writeFile } from 'node:fs/promises';
import { createWindow, fromGameWindow, loadWindow, type DesktopWindowOptions } from './desktop-window.js';
import { attachDesktopDevtools, type DesktopDevtoolsOptions } from './devtools-desktop.js';
import { startRendererDesktop, type RendererDesktopOptions } from './renderer-desktop.js';
import { gameChannels } from './client.js';
import type { OpenGame } from './game.js';
import { inspectSession, readScenario, type InspectionResult } from './inspection.js';
import { readDesktopInspectionRequest, type DesktopInspectionReport } from './inspection-process.js';

export type { DesktopDevtoolsOptions };
export type { RendererDesktopOptions } from './renderer-desktop.js';

export interface DesktopOptions<State> extends DesktopWindowOptions {
  session?: 'main';
  open: OpenGame<State>;
  start?: unknown;
  stepMilliseconds?: number;
}

export function startDesktop<State>(options: DesktopOptions<State> | RendererDesktopOptions): void {
  if (options.session === 'renderer') {
    startRendererDesktop(options);
    return;
  }

  const { open, start, stepMilliseconds, allowPackagedInspection } = options;
  const inspection = !app.isPackaged || allowPackagedInspection ? readDesktopInspectionRequest() : undefined;
  if (inspection) app.setPath('userData', inspection.profile);

  let window: BrowserWindow | undefined;
  let timer: NodeJS.Timeout | undefined;
  let pending = Promise.resolve();
  let ending = false;
  let canQuit = false;
  let screenshotWritten = false;
  let scenarioResult: InspectionResult<State> | undefined;
  const rendererErrors: string[] = [];
  const devtools = attachDesktopDevtools({
    options,
    getGameWindow: () => window,
    isInspection: inspection !== undefined,
  });
  const opening = app.whenReady().then(async () => {
    const scenario = inspection ? readScenario(JSON.parse(await readFile(inspection.scenario, 'utf8'))) : undefined;
    const session = await open(scenario ? scenario.start : start);
    return { session, scenario };
  });

  function enqueue<Result>(operation: () => Result | Promise<Result>): Promise<Result> {
    if (ending) return Promise.reject(new Error('The game is closing.'));
    const result = pending.then(operation);
    pending = result.then(() => undefined, () => undefined);
    return result;
  }

  async function finish(failure?: unknown) {
    if (ending) return;
    ending = true;
    devtools.close();
    if (inspection && !screenshotWritten) {
      failure ??= new Error('Desktop inspection ended before the screenshot was written.');
    }
    clearInterval(timer);
    await pending;
    try {
      const opened = await opening.catch(() => undefined);
      await opened?.session.close();
    } catch (error) {
      failure ??= error;
    }
    if (inspection) {
      const report: DesktopInspectionReport<State> = failure === undefined && scenarioResult
        ? { ...scenarioResult, errors: rendererErrors }
        : { ...scenarioResult, errors: rendererErrors, error: String(failure instanceof Error ? failure.message : failure) };
      try {
        await writeFile(inspection.result, JSON.stringify(report));
      } catch (error) {
        failure ??= error;
      }
    }
    if (failure !== undefined) {
      console.error('Desktop game failed', failure);
      app.exit(1);
    } else {
      canQuit = true;
      app.quit();
    }
  }

  function finishQuit(event: Electron.Event) {
    if (canQuit) return;
    event.preventDefault();
    void finish();
  }
  if (inspection) app.on('before-quit', finishQuit);
  else app.on('will-quit', finishQuit);
  app.on('window-all-closed', () => {
    if (!inspection && process.platform !== 'darwin') app.quit();
  });

  void opening.then(async ({ session, scenario }) => {
    if (ending) return;
    function handle(channel: string, action: (input: unknown) => unknown) {
      ipcMain.handle(channel, (event, input: unknown) => {
        if (!fromGameWindow(window, event)) throw new Error('Game window required.');
        return enqueue(() => action(input));
      });
    }

    function publish() {
      if (window && !window.isDestroyed()) window.webContents.send(gameChannels.snapshot, session.snapshot());
    }

    handle(gameChannels.read, () => scenarioResult ? scenarioResult.snapshot : session.snapshot());
    handle(gameChannels.dispatch, async (input) => {
      if (inspection) throw new Error('Submit inputs through the inspection scenario.');
      await session.dispatch(input);
      publish();
    });

    if (inspection && scenario) {
      scenarioResult = await enqueue(() => inspectSession(session, scenario));
      if (ending) return;
      const frame = Promise.withResolvers<void>();
      const renderReady = (event: IpcMainEvent) => {
        if (fromGameWindow(window, event)) frame.resolve();
      };
      window = createWindow(options, false);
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
        await Promise.all([loadWindow(window, options), frame.promise]);
        if (ending) return;
        const screenshot = await window.webContents.capturePage();
        if (screenshot.isEmpty()) throw new Error('The game window produced an empty screenshot.');
        await writeFile(inspection.screenshot, screenshot.toPNG());
        screenshotWritten = true;
      } finally {
        clearTimeout(timeout);
        ipcMain.off(gameChannels.renderReady, renderReady);
      }
      await finish();
      return;
    }

    if (stepMilliseconds !== undefined) {
      const step = session.step?.bind(session);
      if (!step || !Number.isFinite(stepMilliseconds) || stepMilliseconds < 1 || stepMilliseconds > 2_147_483_647) {
        throw new Error('Scheduled stepping requires a game step and a valid interval.');
      }
      let stepping = false;
      timer = setInterval(() => {
        if (stepping) return;
        stepping = true;
        void enqueue(async () => {
          await step();
          publish();
        }).catch(finish).finally(() => { stepping = false; });
      }, stepMilliseconds);
    }

    const openWindow = () => {
      const created = createWindow(options, true);
      window = created;
      created.on('closed', () => {
        if (window === created) {
          devtools.closeWorkbench();
          window = undefined;
        }
      });
      return loadWindow(created, options);
    };
    await openWindow();
    app.on('activate', () => {
      if (!ending && BrowserWindow.getAllWindows().length === 0) void openWindow().catch(finish);
    });
  }).catch(finish);
}
