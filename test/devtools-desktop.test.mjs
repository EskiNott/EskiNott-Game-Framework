import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { devtoolsChannels } from '@eskinott/game-framework/devtools';

test('desktop devtools bridge enforces triple gate, allowlisted write-back, and detached window sync', async (context) => {
  const app = Object.assign(new EventEmitter(), {
    isPackaged: false,
    getAppPath: () => '.',
    setPath() {},
    whenReady: async () => {},
    quit() {},
    exit() {},
  });
  const ipcMain = new EventEmitter();
  const handlers = new Map();
  ipcMain.handle = (channel, handler) => handlers.set(channel, handler);
  ipcMain.removeHandler = (channel) => handlers.delete(channel);
  let windows = [];

  class BrowserWindow extends EventEmitter {
    destroyed = false;
    focusCount = 0;
    sent = [];
    webPreferences;
    webContents;

    constructor(config) {
      super();
      this.webPreferences = config.webPreferences;
      this.webContents = Object.assign(new EventEmitter(), {
        mainFrame: {},
        setWindowOpenHandler() {},
        send: (channel, payload) => { this.sent.push({ channel, payload }); },
      });
      windows.push(this);
    }

    isDestroyed() { return this.destroyed; }
    show() {}
    hide() {}
    focus() { this.focusCount++; }
    async loadFile() {}
    async loadURL() {}
    destroy() {
      if (this.destroyed) return;
      this.destroyed = true;
      this.emit('closed');
    }
  }

  context.mock.module('electron', { namedExports: { app, BrowserWindow, ipcMain } });
  const { startDesktop } = await import('@eskinott/game-framework/desktop');

  function resetMock(subtest, isPackaged) {
    app.isPackaged = isPackaged;
    windows = [];
    subtest.after(() => {
      for (const win of [...windows]) {
        win.emit('close', { preventDefault() {} });
        win.destroy();
      }
      ipcMain.removeAllListeners();
      app.removeAllListeners();
      handlers.clear();
      windows = [];
    });
  }

  await context.test('devtools IPC stays disabled when packaged', async (subtest) => {
    resetMock(subtest, true);
    const temp = await mkdtemp(join(tmpdir(), 'eskinott-dev-disabled-'));
    subtest.after(() => rm(temp, { recursive: true, force: true }));

    startDesktop({
      session: 'renderer',
      title: 'Packaged test',
      devtools: { enabled: true, writeAllowlist: [temp] },
    });
    await new Promise((resolve) => setImmediate(resolve));
    for (const channel of Object.values(devtoolsChannels)) {
      assert.equal(handlers.has(channel), false, `Handler ${channel} must not register when packaged`);
      assert.equal(ipcMain.listenerCount(channel), 0, `Listener ${channel} must not register when packaged`);
    }
  });

  await context.test('devtools IPC stays disabled when not explicitly opted in', async (subtest) => {
    resetMock(subtest, false);
    startDesktop({ session: 'renderer', title: 'Opt-out test' });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(handlers.has(devtoolsChannels.writeData), false);
    assert.equal(handlers.has(devtoolsChannels.openWindow), false);
  });

  await context.test('devtools IPC stays disabled during live desktop inspection', async (subtest) => {
    subtest.mock.timers.enable({ apis: ['setTimeout'] });
    subtest.mock.method(console, 'error', () => {});
    resetMock(subtest, false);
    const temp = await mkdtemp(join(tmpdir(), 'eskinott-dev-inspect-'));
    subtest.after(() => rm(temp, { recursive: true, force: true }));
    await writeFile(join(temp, 'scenario.json'), JSON.stringify({ steps: [] }));
    const previous = process.env.ESKINOTT_INSPECTION_REQUEST;
    process.env.ESKINOTT_INSPECTION_REQUEST = temp;
    subtest.after(() => {
      if (previous === undefined) delete process.env.ESKINOTT_INSPECTION_REQUEST;
      else process.env.ESKINOTT_INSPECTION_REQUEST = previous;
    });

    startDesktop({
      session: 'renderer',
      title: 'Inspection test',
      devtools: { enabled: true, writeAllowlist: [temp] },
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(handlers.has(devtoolsChannels.writeData), false);
    assert.equal(handlers.has(devtoolsChannels.openWindow), false);
  });

  await context.test('dev write-back enforces allowlist, validation, canonical JSON formatting, and sender checks', async (subtest) => {
    resetMock(subtest, false);
    const dataDir = await mkdtemp(join(tmpdir(), 'eskinott-dev-data-'));
    const outsideDir = await mkdtemp(join(tmpdir(), 'eskinott-dev-outside-'));
    subtest.after(async () => {
      await rm(dataDir, { recursive: true, force: true });
      await rm(outsideDir, { recursive: true, force: true });
    });
    const targetFile = join(dataDir, 'tables', 'enemies.json');
    const outsideFile = join(outsideDir, 'secret.json');
    await writeFile(outsideFile, '{"keep":true}\n');

    startDesktop({
      session: 'renderer',
      title: 'Dev write test',
      devtools: {
        enabled: true,
        writeAllowlist: [dataDir],
        validateWrite: (_filePath, data) => {
          if (!Array.isArray(data) || data.some((row) => typeof row?.hp !== 'number' || row.hp <= 0)) {
            throw new Error('Enemy hp must be positive.');
          }
        },
      },
    });
    await new Promise((resolve) => setImmediate(resolve));
    const gameWindow = windows[0];
    assert.ok(gameWindow);
    const fromGame = { sender: gameWindow.webContents, senderFrame: gameWindow.webContents.mainFrame };
    const fromOther = { sender: {}, senderFrame: {} };
    const writeData = handlers.get(devtoolsChannels.writeData);
    assert.equal(typeof writeData, 'function');

    await writeData(fromGame, {
      filePath: targetFile,
      contents: JSON.stringify([{ hp: 120, id: 'turret_a' }]),
    });
    assert.equal(
      await readFile(targetFile, 'utf8'),
      '[\n  {\n    "hp": 120,\n    "id": "turret_a"\n  }\n]\n',
    );

    await assert.rejects(
      () => writeData(fromGame, { filePath: targetFile, contents: JSON.stringify([{ hp: -1, id: 'turret_a' }]) }),
      /Enemy hp must be positive/,
    );
    assert.equal(
      await readFile(targetFile, 'utf8'),
      '[\n  {\n    "hp": 120,\n    "id": "turret_a"\n  }\n]\n',
    );

    await assert.rejects(
      () => writeData(fromGame, { filePath: join(dataDir, 'notes.txt'), contents: '{}' }),
      /\.json/i,
    );

    await assert.rejects(
      () => writeData(fromGame, { filePath: join(dataDir, '..', 'escape.json'), contents: '{}' }),
      /allowlist/i,
    );
    await assert.rejects(
      () => writeData(fromGame, { filePath: outsideFile, contents: '{}' }),
      /allowlist/i,
    );
    assert.equal(await readFile(outsideFile, 'utf8'), '{"keep":true}\n');

    await assert.rejects(
      () => writeData(fromOther, { filePath: targetFile, contents: '[]' }),
      /authorized|window required/i,
    );
  });

  await context.test('detached workbench window forwards messages bidirectionally and cleans up with the game window', async (subtest) => {
    resetMock(subtest, false);
    startDesktop({
      session: 'renderer',
      title: 'Dev window test',
      devtools: { enabled: true },
    });
    await new Promise((resolve) => setImmediate(resolve));
    const gameWindow = windows[0];
    const fromGame = { sender: gameWindow.webContents, senderFrame: gameWindow.webContents.mainFrame };
    const openWorkbench = handlers.get(devtoolsChannels.openWindow);

    await openWorkbench(fromGame);
    assert.equal(windows.length, 2);
    const bench = windows[1];
    assert.equal(bench.webPreferences.contextIsolation, true);
    assert.equal(bench.webPreferences.nodeIntegration, false);
    assert.equal(bench.webPreferences.sandbox, true);
    await openWorkbench(fromGame);
    assert.equal(windows.length, 2);
    assert.equal(bench.focusCount, 1);

    const fromBench = { sender: bench.webContents, senderFrame: bench.webContents.mainFrame };
    const rogue = { sender: {}, senderFrame: {} };

    ipcMain.emit(devtoolsChannels.toGame, rogue, { type: 'rogue' });
    ipcMain.emit(devtoolsChannels.toGame, fromBench, { type: 'set', value: 42 });
    assert.deepEqual(
      gameWindow.sent.filter((m) => m.channel === devtoolsChannels.toGame),
      [{ channel: devtoolsChannels.toGame, payload: { type: 'set', value: 42 } }],
    );

    ipcMain.emit(devtoolsChannels.toWorkbench, fromGame, { type: 'telemetry', fps: 60 });
    assert.deepEqual(
      bench.sent.filter((m) => m.channel === devtoolsChannels.toWorkbench),
      [{ channel: devtoolsChannels.toWorkbench, payload: { type: 'telemetry', fps: 60 } }],
    );

    const hideWorkbench = handlers.get(devtoolsChannels.hideWindow);
    await hideWorkbench(fromGame);
    assert.equal(bench.isDestroyed(), false);
    assert.ok(gameWindow.sent.some((m) => m.channel === devtoolsChannels.windowState && m.payload?.open === false));

    // closeWindow must ALSO notify windowState({ open: false }) before clearing the window.
    gameWindow.sent.length = 0;
    const closeWorkbench = handlers.get(devtoolsChannels.closeWindow);
    await closeWorkbench(fromGame);
    assert.equal(bench.isDestroyed(), true);
    assert.deepEqual(
      gameWindow.sent.filter((m) => m.channel === devtoolsChannels.windowState),
      [{ channel: devtoolsChannels.windowState, payload: { open: false } }],
    );

    await openWorkbench(fromGame);
    const bench2 = windows[2];
    assert.equal(bench2.isDestroyed(), false);
    gameWindow.destroy();
    assert.equal(bench2.isDestroyed(), true);
  });

  await context.test('relative write-back resolves against app.getAppPath() rather than process.cwd()', async (subtest) => {
    resetMock(subtest, false);
    const appDir = await mkdtemp(join(tmpdir(), 'eskinott-dev-appdir-'));
    const dataDir = join(appDir, 'data');
    const prevGetAppPath = app.getAppPath;
    app.getAppPath = () => appDir;
    subtest.after(async () => {
      app.getAppPath = prevGetAppPath;
      await rm(appDir, { recursive: true, force: true });
    });

    startDesktop({
      session: 'renderer',
      title: 'Relative path test',
      devtools: {
        enabled: true,
        writeAllowlist: [dataDir],
        validateWrite: () => {},
      },
    });
    await new Promise((resolve) => setImmediate(resolve));
    const gameWindow = windows[0];
    const fromGame = { sender: gameWindow.webContents, senderFrame: gameWindow.webContents.mainFrame };
    await handlers.get(devtoolsChannels.writeData)(fromGame, {
      filePath: 'data/tables/rel.json',
      contents: JSON.stringify([{ id: 'ok_a' }]),
    });
    assert.equal(await readFile(join(dataDir, 'tables', 'rel.json'), 'utf8'), '[\n  {\n    "id": "ok_a"\n  }\n]\n');
  });

  await context.test('write-back rejects missing validateWrite and main-session closes detached workbench', async (subtest) => {
    resetMock(subtest, false);
    const dataDir = await mkdtemp(join(tmpdir(), 'eskinott-dev-novalidate-'));
    subtest.after(() => rm(dataDir, { recursive: true, force: true }));

    startDesktop({
      title: 'Main session test',
      open: () => ({ dispatch() {}, snapshot: () => ({ ok: true }), close() {} }),
      devtools: { enabled: true, writeAllowlist: [dataDir] },
    });
    await new Promise((resolve) => setImmediate(resolve));
    const gameWindow = windows[0];
    const fromGame = { sender: gameWindow.webContents, senderFrame: gameWindow.webContents.mainFrame };
    await assert.rejects(
      () => handlers.get(devtoolsChannels.writeData)(fromGame, {
        filePath: join(dataDir, 'a.json'),
        contents: '{}',
      }),
      /validateWrite/i,
    );
    await handlers.get(devtoolsChannels.openWindow)(fromGame);
    const bench = windows[1];
    assert.equal(bench.isDestroyed(), false);
    gameWindow.destroy();
    assert.equal(bench.isDestroyed(), true);
  });
});
