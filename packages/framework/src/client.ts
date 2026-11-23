import type { JsonValue } from './game.js';

export interface GameClient<State extends JsonValue = JsonValue> {
  read(): Promise<State>;
  subscribe(callback: (state: State) => void): () => void;
  dispatch(input: unknown): Promise<void>;
  renderReady(): void;
}

declare global {
  interface Window {
    eskinott: GameClient;
  }
}

export const gameChannels = {
  read: 'eskinott:read',
  dispatch: 'eskinott:dispatch',
  snapshot: 'eskinott:snapshot',
  renderReady: 'eskinott:render-ready',
} as const;
