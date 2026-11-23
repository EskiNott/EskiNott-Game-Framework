import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { gameChannels, type GameClient } from './client.js';
import type { JsonValue } from './game.js';
import { rendererChannels, type RendererBridge } from './renderer-client.js';

const client: GameClient = {
  read: () => ipcRenderer.invoke(gameChannels.read),
  dispatch: (input) => ipcRenderer.invoke(gameChannels.dispatch, input),
  renderReady: () => ipcRenderer.send(gameChannels.renderReady),
  subscribe(callback) {
    const update = (_event: IpcRendererEvent, state: JsonValue) => callback(state);
    ipcRenderer.on(gameChannels.snapshot, update);
    return () => ipcRenderer.removeListener(gameChannels.snapshot, update);
  },
};

contextBridge.exposeInMainWorld('eskinott', client);

const renderer: RendererBridge = {
  start: () => ipcRenderer.invoke(rendererChannels.start),
  capture: (frame) => ipcRenderer.invoke(rendererChannels.capture, frame),
  complete: (result) => ipcRenderer.send(rendererChannels.complete, result),
  fail: (message) => ipcRenderer.send(rendererChannels.fail, message),
  onClose(callback) {
    const notify = () => callback();
    ipcRenderer.on(rendererChannels.close, notify);
    return () => ipcRenderer.removeListener(rendererChannels.close, notify);
  },
  closed: (message) => ipcRenderer.send(rendererChannels.closed, message),
  save: {
    read: () => ipcRenderer.invoke(rendererChannels.readSave),
    write: (contents) => ipcRenderer.invoke(rendererChannels.writeSave, contents),
  },
};

contextBridge.exposeInMainWorld('eskinottRenderer', renderer);
