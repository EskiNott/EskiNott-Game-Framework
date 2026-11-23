import type { GameSession, JsonValue } from './game.js';
import { inspectSession, readScenario } from './inspection-browser.js';
import type { RendererSave } from './renderer-client.js';

export type { RendererSave } from './renderer-client.js';

export interface RendererView {
  advance?(): void | Promise<void>;
  draw?(): void | JsonValue | Promise<void | JsonValue>;
  close?(): void | Promise<void>;
}

export interface RendererGameOptions<Session extends GameSession> {
  open(start: unknown, save: RendererSave): Session | Promise<Session>;
  mount(session: Session, options: { inspecting: boolean }): RendererView | Promise<RendererView>;
}

interface WebGpuFrameDevice {
  queue: { onSubmittedWorkDone(): Promise<void> };
}

/** Call the fence after rendering to wait for the device's submitted work. */
export function createWebGpuFrameFence(device: WebGpuFrameDevice | undefined): () => Promise<void> {
  if (!device) throw new Error('The WebGPU device is unavailable.');
  return () => device.queue.onSubmittedWorkDone();
}

function painted(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

export async function startRendererGame<Session extends GameSession>(
  options: RendererGameOptions<Session>,
): Promise<void> {
  const bridge = window.eskinottRenderer;
  let session: Session | undefined;
  let view: RendererView | undefined;
  let stopping: Promise<void> | undefined;
  let unsubscribe = () => {};
  const opening = (async () => {
    const startup = await bridge.start();
    session = await options.open(startup.start, bridge.save);
    view = await options.mount(session, { inspecting: startup.scenario !== undefined });
    return { session, view, scenario: startup.scenario };
  })();

  function close() {
    return stopping ??= (async () => {
      await opening.catch(() => undefined);
      unsubscribe();
      try {
        await view?.close?.();
      } finally {
        await session?.close();
      }
    })();
  }

  unsubscribe = bridge.onClose(() => {
    void close().then(() => bridge.closed(), (error: unknown) => bridge.closed(message(error)));
  });

  try {
    const game = await opening;
    if (game.scenario === undefined || stopping) return;
    if (!game.view.draw) throw new Error('Live inspection requires the game view to draw each frame.');
    const draw = game.view.draw.bind(game.view);
    let revision = 0;
    let tick = 0;
    async function capture(snapshot: JsonValue, checkpoint?: string) {
      const metrics = await draw();
      await document.fonts.ready;
      await painted();
      if (!await bridge.capture({ revision: ++revision, tick, snapshot, checkpoint, metrics: metrics ?? undefined })) {
        throw new Error('The inspection frame was rejected.');
      }
    }
    const result = await inspectSession(game.session, readScenario(game.scenario), {
      async tick(count) {
        tick = count;
        await game.view.advance?.();
      },
      checkpoint: (checkpoint) => capture(checkpoint.snapshot, checkpoint.name),
    });
    await capture(result.snapshot);
    await close();
    bridge.complete(result);
  } catch (error) {
    await close().catch(() => undefined);
    bridge.fail(message(error));
    throw error;
  }
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
