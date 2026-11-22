import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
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
    for (const variant of ['offline', 'coop']) {
      const game = join(directory, variant);
      await cp(join(root, 'templates/game'), game, { recursive: true });
      if (variant === 'coop') {
        for (const source of ['game.ts', 'game.test.mjs']) {
          await cp(join(root, 'examples/coop', source), join(game, 'src', source));
        }
      }
      const manifestPath = join(game, 'package.json');
      const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
      manifest.name = 'eskinott-' + variant + '-check';
      manifest.build.appId += '.' + variant;
      manifest.dependencies['@eskinott/game-framework'] = publishedVersion ?? `file:../${archive.filename}`;
      await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

      npm(game, 'install', '--no-audit', '--no-fund');
      npm(game, 'test');
      npm(game, 'run', 'build');
      const renderer = await readFile(join(game, 'out/renderer/index.html'), 'utf8');
      assert.match(renderer, /<script type="module"[^>]+src="\.\/assets\//);
      const lock = JSON.parse(await readFile(join(game, 'package-lock.json'), 'utf8'));
      assert.equal(lock.packages['node_modules/@eskinott/game-framework'].version, frameworkVersion);
      if (process.env.ESKINOTT_VERIFY_WINDOWS_PACKAGE === '1') {
        npm(game, 'exec', '--', 'electron-builder', '--win', '--x64', '--dir');
        const packageInfo = await readFile(join(game, 'release/win-unpacked/resources/app.asar'));
        assert.ok(packageInfo.length > 0);
        assert.ok((await readFile(join(game, 'release/win-unpacked/resources/app.asar.unpacked/node_modules',
          '@hagicode/steamworks.js/dist/win64/steam_api64.dll'))).length > 0);
        if (process.env.ESKINOTT_VERIFY_DESKTOP === '1') {
          const executable = join(game, 'release/win-unpacked/EskiNott Game.exe');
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
