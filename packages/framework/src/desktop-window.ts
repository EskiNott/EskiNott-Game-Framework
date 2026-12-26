import { app, BrowserWindow, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron';
import { join } from 'node:path';
import type { DesktopDevtoolsOptions } from './devtools-desktop.js';

export interface DesktopWindowOptions {
  title: string;
  preload?: string;
  rendererFile?: string;
  allowPackagedInspection?: boolean;
  width?: number;
  height?: number;
  devtools?: DesktopDevtoolsOptions;
}

export function createWindow(options: DesktopWindowOptions, show: boolean): BrowserWindow {
  const window = new BrowserWindow({
    title: options.title,
    show,
    width: options.width ?? 1100,
    height: options.height ?? 720,
    useContentSize: options.width !== undefined || options.height !== undefined,
    minWidth: 640,
    minHeight: 500,
    backgroundColor: '#10161c',
    autoHideMenuBar: true,
    webPreferences: {
      preload: options.preload ?? join(app.getAppPath(), 'out/preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: show,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  return window;
}

export function loadWindow(window: BrowserWindow, options: DesktopWindowOptions): Promise<void> {
  const devUrl = process.env.ELECTRON_RENDERER_URL;
  return !app.isPackaged && devUrl
    ? window.loadURL(devUrl)
    : window.loadFile(options.rendererFile ?? join(app.getAppPath(), 'out/renderer/index.html'));
}

export function fromGameWindow(window: BrowserWindow | undefined, event: IpcMainEvent | IpcMainInvokeEvent): boolean {
  return event.sender === window?.webContents && event.senderFrame === event.sender.mainFrame;
}
