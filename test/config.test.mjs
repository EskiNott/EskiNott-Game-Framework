import assert from 'node:assert/strict';
import { test } from 'node:test';
import config from '@eskinott/game-framework/config';

test('the production renderer permits Wasm compilation and restricts script execution', () => {
  const policy = config.renderer.plugins.find((plugin) => plugin.name === 'renderer-content-security-policy');
  assert.ok(policy, 'The renderer must include the policy plugin.');
  assert.equal(policy.apply, 'build');
  const meta = policy.transformIndexHtml().find((tag) => tag.attrs?.['http-equiv'] === 'Content-Security-Policy');
  assert.ok(meta, 'The production HTML must include a Content Security Policy.');
  const directives = new Map(meta.attrs.content.split(';').map((directive) => {
    const [name, ...sources] = directive.trim().split(/\s+/);
    return [name, sources];
  }));
  assert.deepEqual(directives.get('script-src'), ["'self'", "'wasm-unsafe-eval'"]);
});
