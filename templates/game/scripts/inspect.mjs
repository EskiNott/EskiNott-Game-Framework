import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, copyFile, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { runInspection } from '@eskinott/game-framework/inspection';
import { openLocalGame } from '@eskinott/game-framework/local';
import { game } from '../src/game.ts';

const root = fileURLToPath(new URL('..', import.meta.url));

async function inspectDesktop(directory, scenario, screenshot) {
  await access(join(root, 'out/main/index.js')).catch(() => {
    throw new Error('Build the game with npm run build before capturing a screenshot.');
  });
  await mkdir(join(directory, 'profile'));
  await writeFile(join(directory, 'scenario.json'), JSON.stringify(scenario));
  await promisify(execFile)(process.execPath, [fileURLToPath(import.meta.resolve('electron/install.js'))], {
    windowsHide: true,
  });
  const { default: electron } = await import('electron');
  const env = { ...process.env, ESKINOTT_INSPECTION_REQUEST: directory };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_RENDERER_URL;
  const child = spawn(electron, [root, '--enable-unsafe-swiftshader'], {
    env, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true,
  });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (data) => { stderr = (stderr + data).slice(-8000); });
  try {
    const [exitCode] = await once(child, 'close', { signal: AbortSignal.timeout(45_000) });
    const result = await readFile(join(directory, 'result.json'), 'utf8').then(JSON.parse, () => {
      throw new Error(`Desktop inspection ended with exit code ${exitCode}. ${stderr.trim()}`);
    });
    if (result.error) throw new Error(result.error);
    if (exitCode !== 0) throw new Error(`Desktop inspection ended with exit code ${exitCode}.`);
    await mkdir(dirname(screenshot), { recursive: true });
    await copyFile(join(directory, 'screenshot.png'), screenshot);
    return { ...result, screenshot };
  } finally {
    if (child.exitCode === null && child.signalCode === null && child.pid) {
      child.kill();
      await once(child, 'close', { signal: AbortSignal.timeout(3_000) }).catch(() => {});
    }
  }
}

async function inspect() {
  const [scenarioPath, flag, imagePath, ...extra] = process.argv.slice(2);
  if (!scenarioPath || (flag !== undefined && (flag !== '--screenshot' || !imagePath)) || extra.length) {
    throw new Error('Usage: npm run --silent inspect -- <scenario.json> [--screenshot <output.png>]');
  }
  const scenario = JSON.parse(await readFile(scenarioPath, 'utf8'));
  const temporaryRoot = await realpath(tmpdir());
  const directory = await mkdtemp(join(temporaryRoot, 'eskinott-inspect-'));
  try {
    if (imagePath) return await inspectDesktop(directory, scenario, resolve(imagePath));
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
  if (result.errors?.length) process.exitCode = 1;
} catch (error) {
  process.stderr.write(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }) + '\n');
  process.exitCode = 1;
}
