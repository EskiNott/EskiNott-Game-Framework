import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { localPlayerId } from './client.js';
import { createSimulation, type GameDefinition, type GameState } from './game.js';

export async function openLocalGame<Progress extends GameState, View extends GameState = Progress>(
  game: GameDefinition<Progress, View>, saveRoot: string,
) {
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(game.id)) throw new Error('Invalid game ID.');
  const simulation = await createSimulation(game);
  try {
    simulation.join(localPlayerId);
  } catch (error) {
    simulation.close();
    throw error;
  }
  const directory = join(saveRoot, 'game-' + game.id);
  const file = join(directory, 'progress.json');
  let queued = Promise.resolve();
  let closed = false;

  function assertOpen() {
    if (closed) throw new Error('The local game has closed.');
  }

  function enqueue<Result>(operation: () => Promise<Result>): Promise<Result> {
    const result = queued.then(() => {
      assertOpen();
      return operation();
    });
    queued = result.then(() => undefined, () => undefined);
    return result;
  }

  return {
    dispatch(command: unknown) { simulation.dispatch(localPlayerId, command); },
    resetInput() { simulation.resetInput(localPlayerId); },
    step: simulation.step,
    snapshot: simulation.snapshot,
    close() {
      closed = true;
      simulation.close();
    },
    save() {
      return enqueue(async () => {
        const data = JSON.stringify({ version: 1, game: game.id, state: simulation.progress() });
        await mkdir(directory, { recursive: true });
        const temporary = join(directory, randomUUID() + '.tmp');
        try {
          await writeFile(temporary, data, { encoding: 'utf8', flag: 'wx' });
          await rename(temporary, file);
        } finally {
          await rm(temporary, { force: true });
        }
      });
    },
    load() {
      return enqueue(async () => {
        let text: string;
        try {
          text = await readFile(file, 'utf8');
        } catch (error) {
          if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return false;
          throw error;
        }
        assertOpen();
        const save: unknown = JSON.parse(text);
        if (!save || typeof save !== 'object' || !('version' in save) || save.version !== 1
          || !('game' in save) || save.game !== game.id || !('state' in save)) {
          throw new Error('Save is incompatible with this game.');
        }
        const progress = game.readState(save.state);
        if (!progress) throw new Error('Saved game data is invalid.');
        simulation.restore(progress);
        return true;
      });
    },
  };
}
