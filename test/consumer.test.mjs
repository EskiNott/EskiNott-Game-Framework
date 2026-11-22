import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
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

test('two independent games can install one framework version and build their own content', async () => {
  const temporaryRoot = await realpath(tmpdir());
  const directory = await mkdtemp(join(temporaryRoot, 'eskinott-consumer-'));
  try {
    const publishedVersion = process.env.ESKINOTT_VERIFY_PUBLISHED_VERSION;
    const archive = publishedVersion ? undefined
      : JSON.parse(npm(root, 'pack', '--json', '--workspace', '@eskinott/game-framework', '--pack-destination', directory))[0];
    const frameworkVersion = publishedVersion ?? archive.version;
    const installerIds = new Set();
    for (const variant of ['offline', 'coop']) {
      const game = join(directory, variant);
      await cp(join(root, 'templates/game'), game, { recursive: true });
      const unconfigured = spawnSync(process.execPath, ['scripts/game-identity.mjs', '--check'], {
        cwd: game, encoding: 'utf8',
      });
      assert.equal(unconfigured.status, 1);
      assert.match(unconfigured.stderr, /before packaging/);
      if (variant === 'coop') {
        for (const source of ['game.ts', 'game.test.mjs', 'scene.ts']) {
          await cp(join(root, 'examples/coop', source), join(game, 'src', source));
        }
      }
      const manifestPath = join(game, 'package.json');
      const id = 'eskinott-' + variant + '-check';
      const title = variant === 'offline' ? 'EskiNott Offline Check' : 'EskiNott Steam Co-op Check';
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
      const packageForWindows = process.env.ESKINOTT_VERIFY_WINDOWS_PACKAGE === '1';
      if (packageForWindows) npm(game, 'run', 'package:win', '--', '--dir');
      else npm(game, 'run', 'build');
      const renderer = await readFile(join(game, 'out/renderer/index.html'), 'utf8');
      assert.match(renderer, /<script type="module"[^>]+src="\.\/assets\//);
      const lock = JSON.parse(locked);
      assert.equal(lock.packages['node_modules/@eskinott/game-framework'].version, frameworkVersion);
      if (packageForWindows) {
        const packageInfo = await readFile(join(game, 'release/win-unpacked/resources/app.asar'));
        assert.ok(packageInfo.length > 0);
        assert.ok((await readFile(join(game, 'release/win-unpacked/resources/app.asar.unpacked/node_modules',
          '@hagicode/steamworks.js/dist/win64/steam_api64.dll'))).length > 0);
        if (process.env.ESKINOTT_VERIFY_DESKTOP === '1') {
          const executable = join(game, 'release/win-unpacked', title + '.exe');
          const profile = join(directory, 'profile-' + variant);
          if (variant === 'offline') await verifyOfflineDesktop(executable, profile);
          else if (process.env.ESKINOTT_VERIFY_STEAM_APP_ID) {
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
