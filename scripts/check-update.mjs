import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

const candidate = process.argv[2];
assert.match(candidate, /^[a-f0-9]{40}$/);
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' });
const files = git('diff', '--name-only', '-z', 'HEAD', candidate).split('\0').filter(Boolean);
assert.ok(files.length);
const workflows = files.every(path => /^\.github\/workflows\/[\w-]+\.yml$/.test(path));

for (const path of files) {
  assert.match(git('ls-tree', candidate, '--', path), /^100644 blob /);
  if (workflows) {
    const normalize = ref => git('show', ref + ':' + path)
      .replace(/^(\s*- uses: actions\/[\w-]+@v)\d+(?:\.\d+){0,2}$/gm, '$1');
    assert.equal(normalize('HEAD'), normalize(candidate), path);
    continue;
  }
  if (path === 'package-lock.json') continue;
  assert.ok(['package.json', 'packages/framework/package.json'].includes(path), path);
  const before = JSON.parse(git('show', 'HEAD:' + path));
  const after = JSON.parse(git('show', candidate + ':' + path));
  const key = path === 'package.json' ? 'devDependencies' : 'peerDependencies';
  for (const [name, version] of Object.entries(after[key])) {
    assert.ok(Object.hasOwn(before[key], name));
    assert.match(version, /^\^?\d+\.\d+\.\d+$/);
    before[key][name] = version;
  }
  assert.deepEqual(after, before);
}
