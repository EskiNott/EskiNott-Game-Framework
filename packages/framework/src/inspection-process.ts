import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { runInspection } from './inspection.js';

const requestDirectory = 'ESKINOTT_INSPECTION_REQUEST';
const requestLevel = 'ESKINOTT_INSPECTION_LEVEL';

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
  if (directory) return { ...inspectionFiles(directory), level: process.env[requestLevel] };
}

type ScenarioResult = Awaited<ReturnType<typeof runInspection>>;
export type DesktopInspectionReport = { errors: string[] } & (ScenarioResult | Partial<ScenarioResult> & { error: string });

export async function captureDesktopInspection(options: {
  executable: string;
  projectDirectory: string;
  temporaryDirectory: string;
  scenario: { level: string };
  screenshot: string;
}) {
  const { executable, projectDirectory, temporaryDirectory, scenario } = options;
  const files = inspectionFiles(temporaryDirectory);
  await mkdir(files.profile);
  await writeFile(files.scenario, JSON.stringify(scenario));
  const env: NodeJS.ProcessEnv = { ...process.env, [requestDirectory]: temporaryDirectory, [requestLevel]: scenario.level };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_RENDERER_URL;
  const child = spawn(executable, [projectDirectory, '--enable-unsafe-swiftshader'], {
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
    if (exitCode !== 0) throw new Error(`Desktop inspection ended with exit code ${exitCode}.`);
    const screenshot = resolve(options.screenshot);
    await mkdir(dirname(screenshot), { recursive: true });
    await copyFile(files.screenshot, screenshot);
    return { ...report, screenshot };
  } finally {
    if (child.exitCode === null && child.signalCode === null && child.pid) {
      child.kill();
      await once(child, 'close', { signal: AbortSignal.timeout(3_000) }).catch(() => {});
    }
  }
}
