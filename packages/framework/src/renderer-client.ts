import type { JsonValue } from './game.js';
import type { InspectionResult } from './inspection-browser.js';

export interface FrameReport<State = JsonValue> {
  revision: number;
  tick: number;
  snapshot: State;
  checkpoint?: string;
  metrics?: JsonValue;
}

export interface RendererSave {
  read(): Promise<string | null>;
  write(contents: string): Promise<void>;
}

export interface RendererBridge {
  start(): Promise<{ start: unknown; scenario?: unknown }>;
  capture(frame: FrameReport): Promise<boolean>;
  complete(result: InspectionResult): void;
  fail(message: string): void;
  onClose(callback: () => void): () => void;
  closed(message?: string): void;
  save: RendererSave;
}

declare global {
  interface Window {
    eskinottRenderer: RendererBridge;
  }
}

export const rendererChannels = {
  start: 'eskinott:renderer-start',
  capture: 'eskinott:renderer-capture',
  complete: 'eskinott:renderer-complete',
  fail: 'eskinott:renderer-fail',
  close: 'eskinott:renderer-close',
  closed: 'eskinott:renderer-closed',
  readSave: 'eskinott:read-progress',
  writeSave: 'eskinott:write-progress',
} as const;
