import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import type { JsonValue } from './game.js';
import type { InspectionResult } from './inspection.js';

const requestDirectory = 'ESKINOTT_INSPECTION_REQUEST';

function inspectionFiles(directory: string) {
  return {
    profile: join(directory, 'profile'),
    scenario: join(directory, 'scenario.json'),
    result: join(directory, 'result.json'),
    screenshot: join(directory, 'screenshot.png'),
  };
}

export function readDesktopInspectionRequest() {
  const directory = process.env[requestDirectory];
  if (directory) return inspectionFiles(directory);
}

export type DesktopInspectionReport<State extends JsonValue = JsonValue> = { errors: string[] }
  & (InspectionResult<State> | Partial<InspectionResult<State>> & { error: string });

interface CaptureOptions {
  executable: string;
  args?: readonly string[];
  scenario: unknown;
  screenshot: string;
}

type CaptureResult = { errors: string[] }
  & (InspectionResult & { screenshot: string } | Partial<InspectionResult> & { error: string });

async function captureWindow(options: CaptureOptions, directory: string): Promise<CaptureResult> {
  const files = inspectionFiles(directory);
  await mkdir(files.profile);
  await writeFile(files.scenario, JSON.stringify(options.scenario));
  const env: NodeJS.ProcessEnv = { ...process.env, [requestDirectory]: directory };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_RENDERER_URL;
  const child = spawn(options.executable, [...(options.args ?? []), '--enable-unsafe-swiftshader'], {
    env, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true,
  });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (data: string) => { stderr = (stderr + data).slice(-8000); });
  try {
    const [exitCode] = await once(child, 'close', { signal: AbortSignal.timeout(45_000) });
    const report: DesktopInspectionReport = JSON.parse(await readFile(files.result, 'utf8').catch(() => {
      throw new Error(`Desktop inspection ended with exit code ${exitCode}. ${stderr.trim()}`);
    }));
    if ('error' in report) return report;
    if (exitCode !== 0) return { ...report, error: `Desktop inspection ended with exit code ${exitCode}.` };
    const screenshot = resolve(options.screenshot);
    await mkdir(dirname(screenshot), { recursive: true });
    await copyFile(files.screenshot, screenshot);
    return { ...report, screenshot };
  } finally {
    if (child.exitCode === null && child.signalCode === null && child.pid) {
      const closed = once(child, 'close', { signal: AbortSignal.timeout(3_000) });
      child.kill();
      await closed.catch(() => {});
    }
  }
}

export async function captureDesktopInspection(options: CaptureOptions): Promise<CaptureResult> {
  let directory: string | undefined;
  let result: CaptureResult;
  try {
    directory = await mkdtemp(join(tmpdir(), 'eskinott-inspection-'));
    result = await captureWindow(options, directory);
  } catch (error) {
    result = { errors: [], error: error instanceof Error ? error.message : String(error) };
  }
  try {
    if (directory) await rm(directory, { recursive: true, force: true, maxRetries: 3 });
  } catch (error) {
    if (!('error' in result)) return { ...result, error: `Could not remove the inspection profile: ${error}` };
  }
  return result;
}
