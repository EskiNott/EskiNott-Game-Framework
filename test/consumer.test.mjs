import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { examples, stageExample } from '../scripts/create-example.mjs';
import { verifyOfflineDesktop, verifySteamDesktop } from './desktop-smoke.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

function npm(cwd, ...args) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return execFileSync(process.execPath, [process.env.npm_execpath, ...args], {
    cwd,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
}

async function verifyDesktopInspectionFailures(game, rendererPath, renderer, screenshot, expected) {
  const inspect = () => {
    const child = spawnSync(process.execPath, ['scripts/inspect.mjs', 'src/scenario.json', '--screenshot', screenshot], {
      cwd: game, encoding: 'utf8', windowsHide: true, timeout: 60_000,
    });
    assert.equal(child.status, 1, child.stderr || String(child.error));
    const report = JSON.parse(child.stdout);
    assert.deepEqual(report.snapshot, expected.snapshot);
    assert.deepEqual(report.checkpoints, expected.checkpoints);
    return report;
  };
  const message = 'Inspection fixture failed before its first frame';
  try {
    await writeFile(rendererPath, `<html><script>console.error(${JSON.stringify(message)})</script></html>`);
    const beforeFrame = inspect();
    assert.match(beforeFrame.error, /frame was ready/);
    assert.ok(beforeFrame.errors.includes(message));

    await rm(rendererPath);
    const missingPage = inspect();
    assert.match(missingPage.error, /ERR_FILE_NOT_FOUND/);
  } finally {
    await writeFile(rendererPath, renderer);
  }
}

test('independent 3D games install the same framework and exercise their scenarios', async () => {
  const temporaryRoot = await realpath(tmpdir());
  const directory = await mkdtemp(join(temporaryRoot, 'eskinott-consumer-'));
  try {
    const publishedVersion = process.env.ESKINOTT_VERIFY_PUBLISHED_VERSION;
    const archive = publishedVersion ? undefined
      : JSON.parse(npm(root, 'pack', '--json', '--workspace', '@eskinott/game-framework', '--pack-destination', directory))[0];
    const frameworkVersion = publishedVersion ?? archive.version;
    const installerIds = new Set();
    for (const [variant, title] of Object.entries(examples)) {
      const game = join(directory, variant);
      await stageExample(variant, game);
      const unconfigured = spawnSync(process.execPath, ['scripts/game-identity.mjs', '--check'], {
        cwd: game, encoding: 'utf8',
      });
      assert.equal(unconfigured.status, 1);
      assert.match(unconfigured.stderr, /before packaging/);
      const manifestPath = join(game, 'package.json');
      const id = 'eskinott-' + variant + '-check';
      npm(game, 'run', 'configure', '--', id, title);
      const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
      assert.equal(manifest.name, id);
      assert.equal(manifest.build.productName, title);
      assert.ok(!installerIds.has(manifest.build.appId));
      installerIds.add(manifest.build.appId);
      manifest.dependencies['@eskinott/game-framework'] = publishedVersion ?? `file:../${archive.filename}`;
      await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

      npm(game, 'install', '--no-audit', '--no-fund');
      const lockPath = join(game, 'package-lock.json');
      const locked = await readFile(lockPath, 'utf8');
      npm(game, 'run', 'configure', '--', id, title);
      assert.equal(await readFile(lockPath, 'utf8'), locked);
      npm(game, 'test');
      const scenario = JSON.parse(await readFile(join(game, 'src/scenario.json'), 'utf8'));
      const inspection = JSON.parse(npm(game, 'run', '--silent', 'inspect', '--', 'src/scenario.json'));
      assert.equal(inspection.level, scenario.level);
      assert.deepEqual(inspection.checkpoints.map(({ name }) => name), scenario.steps.flatMap((step) => step.checkpoint ?? []));
      if (variant === 'offline') {
        const invalidPath = join(game, 'invalid-scenario.json');
        await writeFile(invalidPath, JSON.stringify({ level: inspection.level, steps: [{ ticks: -1 }] }));
        const invalid = spawnSync(process.execPath, ['scripts/inspect.mjs', invalidPath], { cwd: game, encoding: 'utf8' });
        assert.equal(invalid.status, 1);
        assert.match(JSON.parse(invalid.stdout).error, /^Step 1:/);
      }
      const packageForWindows = process.env.ESKINOTT_VERIFY_WINDOWS_PACKAGE === '1';
      if (packageForWindows) npm(game, 'run', 'package:win', '--', '--dir');
      else npm(game, 'run', 'build');
      const rendererPath = join(game, 'out/renderer/index.html');
      const renderer = await readFile(rendererPath, 'utf8');
      assert.match(renderer, /<script type="module"[^>]+src="\.\/assets\//);
      const lock = JSON.parse(locked);
      assert.equal(lock.packages['node_modules/@eskinott/game-framework'].version, frameworkVersion);
      if (variant === 'rpg') {
        const camp = JSON.parse(npm(game, 'run', '--silent', 'inspect', '--', 'src/camp.scenario.json'));
        assert.equal(camp.level, 'relic-camp');
        assert.ok(Math.abs(camp.snapshot.players[0].position.x + 1.4) < 0.00001);
        if (process.env.ESKINOTT_VERIFY_DESKTOP === '1') {
          const desktop = JSON.parse(npm(game, 'run', '--silent', 'inspect', '--', 'src/camp.scenario.json',
            '--screenshot', join(directory, 'relic-camp.png')));
          assert.equal(desktop.level, camp.level);
          assert.deepEqual(desktop.snapshot, camp.snapshot);
        }
      }
      if (process.env.ESKINOTT_VERIFY_DESKTOP === '1' && variant !== 'coop') {
        const screenshot = join(directory, variant + '.png');
        const desktop = JSON.parse(npm(game, 'run', '--silent', 'inspect', '--', 'src/scenario.json', '--screenshot', screenshot));
        assert.deepEqual(desktop.snapshot, inspection.snapshot);
        assert.deepEqual(desktop.checkpoints, inspection.checkpoints);
        assert.deepEqual(desktop.errors, []);
        const png = await readFile(screenshot);
        assert.equal(png.subarray(1, 4).toString('ascii'), 'PNG');
        assert.ok(png.readUInt32BE(16) >= 640 && png.readUInt32BE(20) >= 500);
        if (variant === 'offline') {
          await verifyDesktopInspectionFailures(game, rendererPath, renderer, join(directory, 'invalid-renderer.png'), inspection);
        }
      }
      if (packageForWindows) {
        const packageInfo = await readFile(join(game, 'release/win-unpacked/resources/app.asar'));
        assert.ok(packageInfo.length > 0);
        assert.ok((await readFile(join(game, 'release/win-unpacked/resources/app.asar.unpacked/node_modules',
          '@hagicode/steamworks.js/dist/win64/steam_api64.dll'))).length > 0);
        if (process.env.ESKINOTT_VERIFY_DESKTOP === '1') {
          const executable = join(game, 'release/win-unpacked', title + '.exe');
          const profile = join(directory, 'profile-' + variant);
          if (variant === 'offline') await verifyOfflineDesktop(executable, profile);
          else if (variant === 'coop' && process.env.ESKINOTT_VERIFY_STEAM_APP_ID) {
            await verifySteamDesktop(executable, profile, process.env.ESKINOTT_VERIFY_STEAM_APP_ID);
          }
        }
      }
    }
  } finally {
    assert.equal(dirname(await realpath(directory)), temporaryRoot);
    await rm(directory, { recursive: true, force: true, maxRetries: 3 });
  }
});
