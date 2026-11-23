import type { GameSession, JsonValue, OpenGame } from './game.js';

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

function invalidSnapshot(path: string, reason: string): never {
  throw new Error(`Invalid snapshot at ${path}: ${reason}.`);
}

function isPlainRecord(value: object): boolean {
  const prototype: object | null = Object.getPrototypeOf(value);
  if (prototype === null || prototype === Object.prototype) return true;
  if (Object.getPrototypeOf(prototype) !== null) return false;

  const constructor: unknown = Object.getOwnPropertyDescriptor(prototype, 'constructor')?.value;
  return typeof constructor === 'function'
    && Function.prototype.toString.call(constructor) === Function.prototype.toString.call(Object)
    && constructor.prototype === prototype;
}

function copyJson(value: unknown, path: string, ancestors: Set<object>): JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) invalidSnapshot(path, 'expected a finite number');
    return value === 0 ? 0 : value;
  }
  if (typeof value !== 'object') invalidSnapshot(path, `unexpected ${typeof value}`);
  if (ancestors.has(value)) invalidSnapshot(path, 'circular reference');
  const array = Array.isArray(value);
  if (!array && !isPlainRecord(value)) {
    invalidSnapshot(path, 'expected a plain object');
  }

  ancestors.add(value);
  try {
    const keys = Reflect.ownKeys(value);
    if (array && keys.length !== value.length + 1) {
      invalidSnapshot(path, 'expected a dense array with no extra properties');
    }
    const copy: JsonValue[] | Record<string, JsonValue> = array ? [] : {};
    for (const key of keys) {
      if (typeof key !== 'string') invalidSnapshot(path, `unexpected symbol key ${String(key)}`);
      if (array && key === 'length') continue;
      const index = Number(key);
      const arrayIndex = array && Number.isInteger(index) && index >= 0 && index < value.length && String(index) === key;
      const propertyPath = arrayIndex ? `${path}[${key}]` : /^[A-Za-z_$][\w$]*$/.test(key)
        ? `${path}.${key}` : `${path}[${JSON.stringify(key)}]`;
      const property = Object.getOwnPropertyDescriptor(value, key);
      if ((array && !arrayIndex) || !property?.enumerable || !('value' in property)) {
        invalidSnapshot(propertyPath, 'expected an enumerable JSON data property');
      }
      const item = copyJson(property.value, propertyPath, ancestors);
      Object.defineProperty(copy, key, { value: item, enumerable: true, writable: true, configurable: true });
    }
    return copy;
  } finally {
    ancestors.delete(value);
  }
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
