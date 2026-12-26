import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const { devDependencies } = read('package.json');
const manifest = 'packages/framework/package.json';
const { peerDependencies } = read(manifest);
const lock = read('package-lock.json');
const locked = lock.packages['packages/framework'].peerDependencies;
assert.deepEqual(locked, peerDependencies);
let changed = false;

for (const [name, range] of Object.entries(peerDependencies)) {
  const target = devDependencies[name];
  assert.match(target, /^\^?\d+\.\d+\.\d+$/);
  // Keep a compatible minimum for consumers of a stable major.
  if (range === target || (range.startsWith('^') && !range.startsWith('^0.') &&
      range.split('.')[0] === target.split('.')[0])) continue;
  locked[name] = peerDependencies[name] = target;
  changed = true;
}

if (changed) {
  const original = readFileSync(manifest, 'utf8');
  const updated = original.replace(/"peerDependencies": \{[^}]*\}/, () =>
    '"peerDependencies": ' + JSON.stringify(peerDependencies, null, 2).replaceAll('\n', '\n  '));
  assert.deepEqual(JSON.parse(updated).peerDependencies, peerDependencies);
  writeFileSync(manifest, updated);
  writeFileSync('package-lock.json', JSON.stringify(lock, null, 2) + '\n');
}
