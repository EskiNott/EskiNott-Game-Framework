import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { release, version } from 'node:os';
import { basename, join, resolve } from 'node:path';

const [candidatePath, workPath, evidencePath] = process.argv.slice(2);
assert.ok(candidatePath && workPath && evidencePath,
  'Usage: node scripts/verify-desktop-candidate.mjs <candidate directory> <fresh checkout path> <evidence directory>');
const candidateDir = resolve(candidatePath);
const evidence = resolve(evidencePath);
const platform = process.platform;
assert.ok(['win32', 'darwin', 'linux'].includes(platform), 'Desktop acceptance requires Windows, macOS, or Linux.');
assert.ok(!/microsoft/i.test(release()), 'Desktop acceptance requires native Linux.');

const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));
const candidate = await readJson(join(candidateDir, 'candidate.json'));
assert.match(candidate.source, /^[0-9a-f]{40}$/);
assert.match(candidate.consumer, /^[0-9a-f]{40}$/);
assert.equal(candidate.filename, basename(candidate.filename));
assert.match(candidate.filename, /^eskinott-game-framework-[\w.-]+\.tgz$/);
const archive = join(candidateDir, candidate.filename);
const bytes = await readFile(archive);
const sha256 = (data) => createHash('sha256').update(data).digest('hex');
assert.equal(sha256(bytes), candidate.sha256);
assert.equal('sha512-' + createHash('sha512').update(bytes).digest('base64'), candidate.integrity);

const run = (command, args, options) => execFileSync(command, args, { stdio: 'inherit', ...options });
run('git', ['clone', '--branch', 'main', join(candidateDir, 'ion-range.bundle'), resolve(workPath)]);
const work = await realpath(workPath);
const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: work, encoding: 'utf8' }).trim();
assert.equal(head, candidate.consumer);

const manifest = await readJson(join(work, 'package.json'));
const localArchive = 'vendor/' + candidate.filename;
await mkdir(join(work, 'vendor'), { recursive: true });
await copyFile(archive, join(work, localArchive));
const lockPath = join(work, 'package-lock.json');

const env = { ...process.env, CSC_IDENTITY_AUTO_DISCOVERY: 'false', ESKINOTT_TRAINING_OFFLINE: '1' };
const npm = (...args) => {
  // npm.cmd requires a shell on Windows. All arguments come from this script.
  if (platform === 'win32') run('cmd.exe', ['/d', '/c', 'npm', ...args], { cwd: work, env });
  else run('npm', args, { cwd: work, env });
};
npm('install', '--package-lock-only', '--ignore-scripts', './' + localArchive);
const lock = await readJson(lockPath);
const locked = lock.packages['node_modules/@eskinott/game-framework'];
assert.equal(locked.version, candidate.version);
assert.equal(locked.resolved, 'file:' + localArchive);
assert.equal(locked.integrity, candidate.integrity);
npm('ci');
npm('test');
npm('run', 'package');
const output = join(work, 'release');
const product = manifest.build.productName;
const suffix = process.arch === 'x64' ? '' : '-' + process.arch;
const macBundle = join(output, 'mac' + suffix, product + '.app');
const executable = platform === 'win32' ? join(output, 'win' + suffix + '-unpacked', product + '.exe')
  : platform === 'darwin' ? join(macBundle, 'Contents', 'MacOS', product)
  : join(output, 'linux' + suffix + '-unpacked', manifest.name);
const resources = platform === 'darwin' ? join(macBundle, 'Contents', 'Resources') : join(executable, '..', 'resources');
const asar = join(resources, 'app.asar');
const files = execFileSync(process.execPath, [
  join(work, 'node_modules/@electron/asar/bin/asar.js'), 'list', asar,
], { encoding: 'utf8' }).replaceAll('\\', '/').split(/\r?\n/);
for (const asset of [
  /^\/out\/renderer\/assets\/RobotExpressive-.*\.glb$/,
  /^\/out\/renderer\/assets\/noto-sans-sc-.*\.woff2$/,
  /^\/LICENSES\/RobotExpressive\.txt$/,
  /^\/LICENSES\/Noto-Sans-SC-OFL\.txt$/,
]) {
  assert.ok(files.some((file) => asset.test(file)), 'Missing packaged asset or license matching ' + asset);
}
env.ESKINOTT_TRAINING_EXECUTABLE = executable;
npm('run', 'inspect');
npm('run', 'check:play');

const reports = join(work, 'evidence');
const play = await readJson(join(reports, 'playwright.json'));
const inspection = await readJson(join(reports, 'inspection.json'));
assert.equal(play.frameworkTarballSha256, candidate.sha256);
assert.equal(play.platform, platform);
assert.equal(play.packaged, true);
assert.equal(play.backend, 'webgpu');
assert.equal(play.offlineRequested, true);
assert.deepEqual(play.remoteRequests, []);
assert.equal(play.archiveSha256, sha256(await readFile(asar)));
assert.ok(inspection.frames?.length && inspection.checkpoints?.length);
assert.ok(inspection.frames.every(({ metrics }) => metrics?.backend === 'webgpu'));

const { PNG } = createRequire(join(work, 'package.json'))('pngjs');
async function imageAt(checkpoint) {
  const frame = inspection.frames.find((frame) => frame.checkpoint === checkpoint);
  assert.ok(frame, 'Missing checkpoint ' + checkpoint);
  return PNG.sync.read(await readFile(frame.screenshot));
}

function matchingPixels(image, [left, top, right, bottom], matches) {
  const { width, height, data } = image;
  let count = 0;
  for (let y = Math.floor(top * height); y < Math.floor(bottom * height); y++) {
    for (let x = Math.floor(left * width); x < Math.floor(right * width); x++) {
      const offset = (y * width + x) * 4;
      if (matches(data[offset], data[offset + 1], data[offset + 2])) count++;
    }
  }
  return count / (width * height);
}

const operator = await imageAt('extraction-beacon');
const gold = matchingPixels(operator, [0.405, 0.50, 0.50, 0.695],
  (r, g, b) => r > 130 && g > 95 && b < g * 0.75);
assert.ok(gold > 0.003, 'The golden operator model must be visible at its starting position.');

const peak = await imageAt('impact-peak');
const end = await imageAt('impact-end');
const brightSparks = (image) => [[0.393, 0.45, 0.43, 0.54], [0.527, 0.45, 0.562, 0.555]]
  .reduce((count, region) => count + matchingPixels(image, region,
    (r, g, b) => Math.min(r, g, b) > 175 && Math.max(r, g, b) - Math.min(r, g, b) < 60), 0);
assert.ok(brightSparks(peak) - brightSparks(end) > 0.00008,
  'Expected visible bright sparks around the reactor at impact peak.');

await mkdir(evidence, { recursive: true });
const screenshots = new Set(inspection.frames.map(({ screenshot }) => screenshot));
for (const screenshot of screenshots) await copyFile(screenshot, join(evidence, basename(screenshot)));
for (const frame of inspection.frames) frame.screenshot = basename(frame.screenshot);
inspection.screenshot = basename(inspection.screenshot);
await writeFile(join(evidence, 'inspection.json'), JSON.stringify(inspection, null, 2) + '\n');
for (const file of await readdir(reports)) {
  if (file.endsWith('.png') || file === 'playwright.json') await copyFile(join(reports, file), join(evidence, file));
}
await writeFile(join(evidence, 'acceptance.json'), JSON.stringify({
  candidate, platform, os: { release: release(), version: version(), arch: process.arch },
  adapter: inspection.frames.at(-1).metrics,
  gpu: play.gpu,
  app: { version: play.version, electron: play.electron, archiveSha256: play.archiveSha256 },
  offlinePlay: play.completed,
  lockfileSha256: sha256(await readFile(lockPath)),
}, null, 2) + '\n');
console.log('Desktop candidate passed on ' + platform + '. Evidence is in ' + evidence);
