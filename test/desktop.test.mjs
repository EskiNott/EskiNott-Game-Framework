import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import { gameChannels } from '@eskinott/game-framework/client';

test('cancelling desktop quit keeps the game playable until a confirmed quit', async (context) => {
  const app = new EventEmitter();
  const loaded = Promise.withResolvers();
  const handlers = new Map();
  let acceptsUnload = false;
  let gameWindow;
  let exited = false;

  function allows(eventName) {
    const event = new Event(eventName, { cancelable: true });
    app.emit(eventName, event);
    return !event.defaultPrevented;
  }

  app.isPackaged = true;
  app.whenReady = async () => {};
  app.getAppPath = () => '.';
  app.quit = () => {
    if (!allows('before-quit') || (gameWindow && !acceptsUnload)) return;
    gameWindow = undefined;
    if (allows('will-quit')) exited = true;
  };

  class BrowserWindow extends EventEmitter {
    webContents = Object.assign(new EventEmitter(), {
      mainFrame: {},
      setWindowOpenHandler() {},
      send() {},
    });
    constructor() { super(); gameWindow = this; }
    isDestroyed() { return false; }
    async loadFile() { loaded.resolve(); }
  }

  context.mock.module('electron', {
    namedExports: { app, BrowserWindow, ipcMain: { handle: (name, handle) => handlers.set(name, handle) } },
  });
  const { startDesktop } = await import('@eskinott/game-framework/desktop');
  const closing = Promise.withResolvers();
  let closeCount = 0;
  let value = 0;
  startDesktop({
    title: 'Test game',
    open: () => ({
      dispatch(next) { value = next; },
      snapshot() { return { value }; },
      close() {
        closeCount++;
        return closing.promise;
      },
    }),
  });
  await loaded.promise;
  const sender = gameWindow.webContents;
  const invoke = (channel, input) => handlers.get(channel)({ sender, senderFrame: sender.mainFrame }, input);

  app.quit();
  await setImmediate();
  assert.equal(exited, false);
  await invoke(gameChannels.dispatch, 7);
  assert.deepEqual(await invoke(gameChannels.read), { value: 7 });
  assert.equal(closeCount, 0);

  acceptsUnload = true;
  app.quit();
  app.quit();
  await setImmediate();
  assert.equal(closeCount, 1);
  assert.equal(exited, false);
  closing.resolve();
  await setImmediate();
  assert.equal(exited, true);
  assert.equal(closeCount, 1);
});
