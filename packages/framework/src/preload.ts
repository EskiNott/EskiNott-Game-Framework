import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { gameChannels, type GameClient } from './client.js';
import type { JsonValue } from './game.js';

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
