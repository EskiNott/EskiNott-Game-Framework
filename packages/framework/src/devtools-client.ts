export interface DevtoolsWriteRequest {
  readonly filePath: string;
  readonly contents: string;
}

export interface DevtoolsWindowState {
  readonly open: boolean;
}

export interface DevtoolsBridge {
  writeData(request: DevtoolsWriteRequest): Promise<void>;
  openWindow(): Promise<void>;
  hideWindow(): Promise<void>;
  closeWindow(): Promise<void>;
  sendToGame(payload: unknown): void;
  sendToWorkbench(payload: unknown): void;
  onFromGame(callback: (payload: unknown) => void): () => void;
  onFromWorkbench(callback: (payload: unknown) => void): () => void;
  onWindowState(callback: (state: DevtoolsWindowState) => void): () => void;
}

declare global {
  interface Window {
    eskinottDevtools?: DevtoolsBridge;
  }
}

export const devtoolsChannels = {
  writeData: 'eskinott:dev-write-data',
  openWindow: 'eskinott:dev-open-window',
  hideWindow: 'eskinott:dev-hide-window',
  closeWindow: 'eskinott:dev-close-window',
  toGame: 'eskinott:dev-to-game',
  toWorkbench: 'eskinott:dev-to-workbench',
  windowState: 'eskinott:dev-window-state',
} as const;
