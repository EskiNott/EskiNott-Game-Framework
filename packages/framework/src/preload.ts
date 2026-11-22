import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { gameChannels, type GameClient, type GameView } from './client.js';

const client: GameClient = {
  read: () => ipcRenderer.invoke(gameChannels.read),
  dispatch: (command) => ipcRenderer.send(gameChannels.dispatch, command),
  renderReady: () => ipcRenderer.send(gameChannels.renderReady),
  save: () => ipcRenderer.invoke(gameChannels.save),
  load: () => ipcRenderer.invoke(gameChannels.load),
  enableSteam: () => ipcRenderer.invoke(gameChannels.enableSteam),
  host: () => ipcRenderer.invoke(gameChannels.host),
  invite: () => ipcRenderer.invoke(gameChannels.invite),
  leave: () => ipcRenderer.invoke(gameChannels.leave),
  subscribe(callback) {
    const update = (_event: IpcRendererEvent, view: GameView) => callback(view);
    ipcRenderer.on(gameChannels.snapshot, update);
    return () => ipcRenderer.removeListener(gameChannels.snapshot, update);
  },
};

contextBridge.exposeInMainWorld('eskinott', client);
