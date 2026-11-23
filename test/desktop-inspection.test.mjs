import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { rendererChannels } from '../packages/framework/dist/renderer-client.js';

test('renderer-owned desktop inspection reports only current captures and enforces its deadline', async (context) => {
  const app = Object.assign(new EventEmitter(), { isPackaged: true, getAppPath: () => '.', setPath() {} });
  const ipcMain = new EventEmitter();
  const handlers = new Map();
  ipcMain.handle = (channel, handler) => handlers.set(channel, handler);
  let loaded;
  let windowContents;
  let captures;

  class BrowserWindow extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), {
      mainFrame: {},
      setWindowOpenHandler() {},
      capturePage() {
        const pixels = Buffer.from('frame ' + ++captures);
        return { isEmpty: () => false, toPNG: () => pixels };
      },
    });
    async loadFile() {
      windowContents = this.webContents;
      loaded.resolve();
    }
    destroy() { this.emit('closed'); }
  }

  context.mock.module('electron', { namedExports: { app, BrowserWindow, ipcMain } });
  const { startDesktop } = await import('@eskinott/game-framework/desktop');

  async function openInspection(subtest) {
    const request = await mkdtemp(join(tmpdir(), 'eskinott-inspection-test-'));
    subtest.after(() => rm(request, { recursive: true, force: true }));
    await writeFile(join(request, 'scenario.json'), JSON.stringify({
      steps: [{ ticks: 1 }, { checkpoint: 'first' }, { ticks: 1 }],
    }));
    const previousRequest = process.env.ESKINOTT_INSPECTION_REQUEST;
    process.env.ESKINOTT_INSPECTION_REQUEST = request;
    subtest.after(() => {
      if (previousRequest === undefined) delete process.env.ESKINOTT_INSPECTION_REQUEST;
      else process.env.ESKINOTT_INSPECTION_REQUEST = previousRequest;
      ipcMain.removeAllListeners();
      app.removeAllListeners();
      handlers.clear();
    });
    loaded = Promise.withResolvers();
    const exited = Promise.withResolvers();
    captures = 0;
    app.whenReady = async () => {};
    app.exit = exited.resolve;
    startDesktop({ session: 'renderer', title: 'Inspection test', allowPackagedInspection: true });
    await loaded.promise;
    const event = { sender: windowContents, senderFrame: windowContents.mainFrame };
    return {
      capture: (frame) => handlers.get(rendererChannels.capture)(event, frame),
      complete: (result) => ipcMain.emit(rendererChannels.complete, event, result),
      exit: exited.promise,
      report: async () => JSON.parse(await readFile(join(request, 'result.json'), 'utf8')),
      screenshot: (file) => readFile(join(request, file), 'utf8'),
    };
  }

  await context.test('an older frame cannot satisfy the next capture', async (subtest) => {
    const inspection = await openInspection(subtest);
    const first = { revision: 1, tick: 1, checkpoint: 'first', snapshot: { value: 2 } };
    const final = { revision: 2, tick: 2, snapshot: { value: 4 } };
    const result = { checkpoints: [{ name: 'first', snapshot: first.snapshot }], snapshot: final.snapshot };
    assert.equal(await inspection.capture(first), true);
    assert.equal(await inspection.capture(first), false);
    assert.equal(await inspection.capture(final), true);
    inspection.complete(result);
    assert.equal(await inspection.exit, 0);
    assert.deepEqual(await inspection.report(), { ...result, frames: [first, final], errors: [] });
    assert.equal(await inspection.screenshot('frame-1.png'), 'frame 1');
    assert.equal(await inspection.screenshot('screenshot.png'), 'frame 2');
  });

  await context.test('the host reports a renderer timeout before the launcher stops waiting',
    { timeout: 5_000 }, async (subtest) => {
      subtest.mock.timers.enable({ apis: ['setTimeout'] });
      subtest.mock.method(console, 'error', () => {});
      const inspection = await openInspection(subtest);
      // The launcher stops waiting at 45 seconds.
      subtest.mock.timers.tick(44_000);
      assert.equal(await inspection.exit, 1);
      assert.deepEqual(await inspection.report(), {
        frames: [], errors: [], error: 'Live desktop inspection timed out.',
      });
    });
});
