import type { GameCommand, GameSnapshot } from './game.js';

export interface GameView {
  readonly snapshot: GameSnapshot;
  readonly level?: string;
  readonly localId: string;
  readonly mode: 'offline' | 'host' | 'joining' | 'guest';
  readonly steam: boolean;
  readonly status: string;
}

export interface GameClient {
  read(): Promise<GameView>;
  subscribe(callback: (view: GameView) => void): () => void;
  dispatch(command: GameCommand): void;
  renderReady?(): void;
  save(): Promise<void>;
  load(): Promise<boolean>;
  enableSteam(): Promise<void>;
  host(): Promise<void>;
  invite(): Promise<void>;
  leave(): Promise<void>;
}

declare global {
  interface Window {
    eskinott: GameClient;
  }
}

export const localPlayerId = 'local';

export const gameChannels = {
  read: 'eskinott:read',
  dispatch: 'eskinott:dispatch',
  save: 'eskinott:save',
  load: 'eskinott:load',
  enableSteam: 'eskinott:enable-steam',
  host: 'eskinott:host',
  invite: 'eskinott:invite',
  leave: 'eskinott:leave',
  snapshot: 'eskinott:snapshot',
  renderReady: 'eskinott:render-ready',
} as const;
