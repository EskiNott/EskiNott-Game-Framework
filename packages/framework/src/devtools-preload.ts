import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { devtoolsChannels, type DevtoolsBridge, type DevtoolsWindowState } from './devtools-client.js';

export function exposeDevtoolsBridge(): void {
  const bridge: DevtoolsBridge = {
    writeData: (request) => ipcRenderer.invoke(devtoolsChannels.writeData, request),
    openWindow: () => ipcRenderer.invoke(devtoolsChannels.openWindow),
    hideWindow: () => ipcRenderer.invoke(devtoolsChannels.hideWindow),
    closeWindow: () => ipcRenderer.invoke(devtoolsChannels.closeWindow),
    sendToGame: (payload) => ipcRenderer.send(devtoolsChannels.toGame, payload),
    sendToWorkbench: (payload) => ipcRenderer.send(devtoolsChannels.toWorkbench, payload),
    onFromGame(callback) {
      const listener = (_event: IpcRendererEvent, payload: unknown) => callback(payload);
      ipcRenderer.on(devtoolsChannels.toWorkbench, listener);
      return () => ipcRenderer.removeListener(devtoolsChannels.toWorkbench, listener);
    },
    onFromWorkbench(callback) {
      const listener = (_event: IpcRendererEvent, payload: unknown) => callback(payload);
      ipcRenderer.on(devtoolsChannels.toGame, listener);
      return () => ipcRenderer.removeListener(devtoolsChannels.toGame, listener);
    },
    onWindowState(callback) {
      const listener = (_event: IpcRendererEvent, state: DevtoolsWindowState) => callback(state);
      ipcRenderer.on(devtoolsChannels.windowState, listener);
      return () => ipcRenderer.removeListener(devtoolsChannels.windowState, listener);
    },
  };
  contextBridge.exposeInMainWorld('eskinottDevtools', bridge);
}
