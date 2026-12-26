import type { GameSession, JsonValue, OpenGame } from './game.js';
import { copyJson } from './json.js';

export interface Scenario {
  start?: unknown;
  steps: unknown[];
}

export interface InspectionResult<State = JsonValue> {
  snapshot: State;
  checkpoints: { name: string; snapshot: State }[];
}

export function readScenario(value: unknown): Scenario {
  if (!value || typeof value !== 'object' || !('steps' in value)
    || !Array.isArray(value.steps) || value.steps.length > 2000) {
    throw new Error('The scenario must supply up to 2000 steps.');
  }
  return { start: 'start' in value ? value.start : undefined, steps: value.steps };
}

export interface InspectionObservers<State> {
  tick?(tick: number): void | Promise<void>;
  checkpoint?(checkpoint: InspectionResult<State>['checkpoints'][number], tick: number): void | Promise<void>;
}

export async function inspectSession<State>(
  session: GameSession<State>, { steps }: Scenario, observers?: InspectionObservers<State>,
): Promise<InspectionResult<State>> {
  const checkpoints: InspectionResult<State>['checkpoints'] = [];
  const snapshot = () => copyJson(session.snapshot(), '$', new Set()) as State;
  let ticks = 0;
  for (const [index, step] of steps.entries()) {
    try {
      if (!step || typeof step !== 'object' || Object.keys(step).length !== 1) throw new Error('Expected one operation.');
      if ('dispatch' in step) {
        await session.dispatch(step.dispatch);
      } else if ('ticks' in step) {
        if (!session.step) throw new Error('This game does not support explicit stepping.');
        const count = step.ticks;
        if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 1 || count > 3600 || ticks + count > 36_000) {
          throw new Error('Expected 1–3600 ticks per step and at most 36000 ticks per scenario.');
        }
        for (let tick = 0; tick < count; tick++) {
          await session.step();
          ticks++;
          if (observers?.tick) await observers.tick(ticks);
        }
      } else if ('checkpoint' in step && typeof step.checkpoint === 'string' && step.checkpoint.length > 0) {
        const checkpoint = { name: step.checkpoint, snapshot: snapshot() };
        if (observers?.checkpoint) await observers.checkpoint(checkpoint, ticks);
        checkpoints.push(checkpoint);
      } else if ('save' in step && step.save === true) {
        if (!session.save) throw new Error('This game does not support saving.');
        await session.save();
      } else if ('load' in step && step.load === true) {
        if (!session.load) throw new Error('This game does not support loading.');
        if (!await session.load()) throw new Error('No saved progress.');
      } else {
        throw new Error('Expected dispatch, ticks, checkpoint, save, or load.');
      }
    } catch (error) {
      throw new Error(`Step ${index + 1}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
  }
  return { checkpoints, snapshot: snapshot() };
}

/** Open a fresh game for the scenario and release it even if an operation fails. */
export async function runInspection<State>(
  open: OpenGame<State>, value: unknown,
): Promise<InspectionResult<State> | { error: string }> {
  let session: GameSession<State> | undefined;
  let result: InspectionResult<State> | { error: string };
  try {
    const scenario = readScenario(value);
    session = await open(scenario.start);
    result = await inspectSession(session, scenario);
  } catch (error) {
    result = { error: error instanceof Error ? error.message : String(error) };
  }
  try {
    await session?.close();
  } catch (error) {
    if (!('error' in result)) return { error: error instanceof Error ? error.message : String(error) };
  }
  return result;
}
