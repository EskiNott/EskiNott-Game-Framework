import { execFileSync } from 'node:child_process';
import { copyFile, cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const template = join(root, 'templates/game');

export const examples = {
  offline: 'Token Chase',
  coop: 'Steam Switches',
  'side-scroller': 'Ledge Run',
  fps: 'First-Person Range',
  tps: 'Third-Person Range',
  rpg: 'Relic Quest',
};

export async function stageExample(variant, directory) {
  if (!Object.hasOwn(examples, variant)) throw new Error(`Unknown example ${variant}.`);
  await mkdir(directory);
  const generated = new Set(['.git', 'node_modules', 'out', 'release']);
  await cp(template, directory, {
    recursive: true,
    filter: (entry) => !generated.has(relative(template, entry).split(sep)[0]),
  });
  if (variant === 'offline') return;
  const shooter = variant === 'fps' || variant === 'tps';
  const source = join(root, 'examples', shooter ? 'shooter' : variant);
  const game = join(directory, 'src');
  for (const file of ['game.ts', 'game.test.mjs', 'scene.ts']) await copyFile(join(source, file), join(game, file));
  if (variant === 'rpg') {
    for (const file of ['level-variants.ts', 'camp.scenario.json']) await copyFile(join(source, file), join(game, file));
  }
  if (shooter || variant === 'side-scroller') {
    await copyFile(join(source, 'world.tsx'), join(game, 'renderer/src/world.tsx'));
  }
  if (shooter) {
    const scenario = JSON.parse(await readFile(join(source, 'scenario.json'), 'utf8'));
    await writeFile(join(game, 'scenario.json'), JSON.stringify({ level: variant, steps: scenario.steps }, null, 2) + '\n');
    await writeFile(join(game, 'camera.ts'), `export const cameraMode: 'fps' | 'tps' = '${variant}';\n`);
  } else {
    await copyFile(join(source, 'scenario.json'), join(game, 'scenario.json'));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [variant, destination, ...extra] = process.argv.slice(2);
    if (!destination || extra.length || !Object.hasOwn(examples, variant)) {
      throw new Error(`Usage: npm run create:example -- <${Object.keys(examples).join('|')}> <new directory>`);
    }
    const directory = resolve(destination);
    await mkdir(dirname(directory), { recursive: true });
    await stageExample(variant, directory);
    execFileSync(process.execPath, ['scripts/game-identity.mjs', `eskinott-${variant}`, examples[variant]], { cwd: directory });
    const archiveDirectory = join(directory, '.eskinott');
    await mkdir(archiveDirectory);
    const [archive] = JSON.parse(execFileSync(process.execPath, [process.env.npm_execpath, 'pack', '--json',
      '--workspace', '@eskinott/game-framework', '--pack-destination', archiveDirectory], { cwd: root, encoding: 'utf8' }));
    const manifestPath = join(directory, 'package.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
    manifest.dependencies['@eskinott/game-framework'] = `file:.eskinott/${archive.filename}`;
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
    process.stdout.write(directory + '\n');
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
