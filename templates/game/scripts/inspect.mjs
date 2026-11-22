import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { captureDesktopInspection, runInspection } from '@eskinott/game-framework/inspection';
import { openLocalGame } from '@eskinott/game-framework/local';
import { readLevel } from '../src/levels.ts';

const root = fileURLToPath(new URL('..', import.meta.url));

async function inspectDesktop(directory, scenario, screenshot) {
  await access(join(root, 'out/main/index.js')).catch(() => {
    throw new Error('Build the game with npm run build before capturing a screenshot.');
  });
  await promisify(execFile)(process.execPath, [fileURLToPath(import.meta.resolve('electron/install.js'))], {
    windowsHide: true,
  });
  const { default: electron } = await import('electron');
  return captureDesktopInspection({ executable: electron, projectDirectory: root,
    temporaryDirectory: directory, scenario, screenshot });
}

async function inspect() {
  const [scenarioPath, flag, imagePath, ...extra] = process.argv.slice(2);
  if (!scenarioPath || (flag !== undefined && (flag !== '--screenshot' || !imagePath)) || extra.length) {
    throw new Error('Usage: npm run --silent inspect -- <scenario.json> [--screenshot <output.png>]');
  }
  const scenario = JSON.parse(await readFile(scenarioPath, 'utf8'));
  const game = readLevel(scenario?.level);
  const temporaryRoot = await realpath(tmpdir());
  const directory = await mkdtemp(join(temporaryRoot, 'eskinott-inspect-'));
  try {
    if (imagePath) return await inspectDesktop(directory, scenario, imagePath);
    const session = await openLocalGame(game, directory);
    try {
      return await runInspection(game.id, session, scenario);
    } finally {
      session.close();
    }
  } finally {
    if (dirname(await realpath(directory)) === temporaryRoot) {
      await rm(directory, { recursive: true, force: true, maxRetries: 3 });
    }
  }
}

try {
  const result = await inspect();
  process.stdout.write(JSON.stringify(result) + '\n');
  if ('error' in result || result.errors?.length) process.exitCode = 1;
} catch (error) {
  process.stdout.write(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }) + '\n');
  process.exitCode = 1;
}
