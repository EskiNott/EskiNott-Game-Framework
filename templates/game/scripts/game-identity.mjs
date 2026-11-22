import { readFile, writeFile } from 'node:fs/promises';

const manifestPath = new URL('../package.json', import.meta.url);
const lockPath = new URL('../package-lock.json', import.meta.url);
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
const templateId = 'eskinott-game';
const [id, title, ...extra] = process.argv.slice(2);

if (id === '--check') {
  if (manifest.name === templateId || manifest.build.appId === 'com.eskinott.game') {
    throw new Error('Run npm run configure -- <unique-game-id> "Game Title" before packaging.');
  }
} else {
  if (!id || id === templateId || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)
    || !title?.trim() || /[<>:"/\\|?*]/.test(title) || extra.length) {
    throw new Error('Usage: npm run configure -- <unique-game-id> "Game Title"');
  }
  const lock = await readFile(lockPath, 'utf8').then(JSON.parse, (error) => {
    if (error.code !== 'ENOENT') throw error;
  });
  manifest.name = id;
  manifest.build.appId = 'com.eskinott.game.' + id;
  manifest.build.productName = title.trim();
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  if (lock) {
    lock.name = id;
    lock.packages[''].name = id;
    await writeFile(lockPath, JSON.stringify(lock, null, 2) + '\n');
  }
}
