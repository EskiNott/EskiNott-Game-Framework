import assert from 'node:assert/strict';
import { test } from 'node:test';
import config from '@eskinott/game-framework/config';

test('the production renderer permits Wasm compilation and restricts script execution', () => {
  const tags = config.renderer.plugins
    .filter((plugin) => plugin.apply === 'build')
    .flatMap((plugin) => plugin.transformIndexHtml());
  const meta = tags.find((tag) => tag.attrs?.['http-equiv'] === 'Content-Security-Policy');
  assert.ok(meta, 'The production HTML must include a Content Security Policy.');
  const directives = new Map(meta.attrs.content.split(';').map((directive) => {
    const [name, ...sources] = directive.trim().split(/\s+/);
    return [name, sources];
  }));
  assert.deepEqual(directives.get('script-src'), ["'self'", "'wasm-unsafe-eval'"]);
});
