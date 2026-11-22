import { readCommand, type GameCommand, type GameSnapshot } from './game.js';

export { captureDesktopInspection } from './inspection-process.js';

interface InspectionSession {
  dispatch(command: GameCommand): void;
  step(): void;
  snapshot(): GameSnapshot;
  save(): Promise<void>;
  load(): Promise<boolean>;
}

/** Run a level's scenario against its ordinary offline session at fixed ticks. */
export async function runInspection(level: string, session: InspectionSession, value: unknown) {
  if (!value || typeof value !== 'object' || !('level' in value) || value.level !== level) {
    throw new Error(`The scenario must select the loaded level (${level}).`);
  }
  if (!('steps' in value) || !Array.isArray(value.steps) || value.steps.length > 2000) {
    throw new Error('The scenario must supply up to 2000 steps.');
  }
  const checkpoints: { name: string; snapshot: GameSnapshot }[] = [];
  let ticks = 0;
  for (const [index, step] of value.steps.entries()) {
    try {
      if (!step || typeof step !== 'object' || Object.keys(step).length !== 1) throw new Error('Expected one operation.');
      if ('dispatch' in step) {
        const command = readCommand(step.dispatch);
        if (!command) throw new Error('Invalid game command.');
        session.dispatch(command);
      } else if ('ticks' in step) {
        const count = step.ticks;
        if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 1 || count > 3600 || ticks + count > 36_000) {
          throw new Error('Expected 1–3600 ticks per step and at most 36000 ticks per scenario.');
        }
        for (let tick = 0; tick < count; tick++) session.step();
        ticks += count;
      } else if ('checkpoint' in step && typeof step.checkpoint === 'string' && step.checkpoint.length > 0) {
        checkpoints.push({ name: step.checkpoint, snapshot: session.snapshot() });
      } else if ('save' in step && step.save === true) {
        await session.save();
      } else if ('load' in step && step.load === true) {
        if (!await session.load()) throw new Error('No saved progress.');
      } else {
        throw new Error('Expected dispatch, ticks, checkpoint, save, or load.');
      }
    } catch (error) {
      throw new Error(`Step ${index + 1}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
  }
  return { level, checkpoints, snapshot: session.snapshot() };
}
