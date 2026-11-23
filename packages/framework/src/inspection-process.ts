import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, parse, resolve } from 'node:path';
import type { JsonValue } from './game.js';
import type { InspectionResult } from './inspection.js';
import type { FrameReport } from './renderer-client.js';

const requestDirectory = 'ESKINOTT_INSPECTION_REQUEST';

function inspectionFiles(directory: string) {
  return {
    profile: join(directory, 'profile'),
    scenario: join(directory, 'scenario.json'),
    result: join(directory, 'result.json'),
    screenshot: join(directory, 'screenshot.png'),
    frame: (revision: number) => join(directory, 'frame-' + revision + '.png'),
  };
}

export function readDesktopInspectionRequest() {
  const directory = process.env[requestDirectory];
  if (directory) return inspectionFiles(directory);
}

export type CapturedFrame<State = JsonValue> = FrameReport<State> & { screenshot?: string };

export type DesktopInspectionReport<State = JsonValue> = { errors: string[]; frames?: CapturedFrame<State>[] }
  & (InspectionResult<State> | Partial<InspectionResult<State>> & { error: string });

interface CaptureOptions {
  executable: string;
  args?: readonly string[];
  scenario: unknown;
  screenshot: string;
  checkpointDirectory?: string;
}

type CaptureResult = { errors: string[]; frames?: CapturedFrame[] }
  & (InspectionResult & { screenshot: string } | Partial<InspectionResult> & { error: string });

async function stopChild(child: ChildProcess) {
  const isRunning = () => child.pid !== undefined && child.exitCode === null && child.signalCode === null;
  for (const signal of ['SIGTERM', 'SIGKILL'] as const) {
    if (!isRunning()) return;
    const exited = once(child, 'exit', { signal: AbortSignal.timeout(3_000) });
    child.kill(signal);
    try {
      await exited;
      return;
    } catch (error) {
      if (signal === 'SIGKILL' && isRunning()) {
        throw new Error('Could not stop the desktop inspection process.', { cause: error });
      }
    }
  }
}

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
    const [exitCode] = await once(child, 'close', { signal: AbortSignal.timeout(45_000) }).catch((error: unknown) => {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('Desktop inspection timed out waiting for the application to exit.', { cause: error });
      }
      throw error;
    });
    const report: DesktopInspectionReport = JSON.parse(await readFile(files.result, 'utf8').catch(() => {
      throw new Error(`Desktop inspection ended with exit code ${exitCode}. ${stderr.trim()}`);
    }));
    const screenshot = resolve(options.screenshot);
    if (report.frames) {
      const directory = resolve(options.checkpointDirectory ?? join(dirname(screenshot), parse(screenshot).name + '-checkpoints'));
      await mkdir(directory, { recursive: true });
      for (const frame of report.frames) {
        if (frame.checkpoint === undefined) continue;
        if (!Number.isSafeInteger(frame.revision) || frame.revision < 1) throw new Error('Invalid reported frame revision.');
        frame.screenshot = join(directory, 'frame-' + frame.revision + '.png');
        await copyFile(files.frame(frame.revision), frame.screenshot);
      }
    }
    if ('error' in report) return report;
    if (exitCode !== 0) return { ...report, error: `Desktop inspection ended with exit code ${exitCode}.` };
    await mkdir(dirname(screenshot), { recursive: true });
    await copyFile(files.screenshot, screenshot);
    const final = report.frames?.at(-1);
    if (final?.checkpoint === undefined && final) final.screenshot = screenshot;
    return { ...report, screenshot };
  } finally {
    await stopChild(child);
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
