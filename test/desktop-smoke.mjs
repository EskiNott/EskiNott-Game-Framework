import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';

async function until(check, matches, message, milliseconds = 10_000) {
  const deadline = Date.now() + milliseconds;
  let observed;
  while (Date.now() < deadline) {
    observed = await check();
    if (matches(observed)) return observed;
    await delay(50);
  }
  throw new Error(message + ' Last observed value: ' + JSON.stringify(observed));
}

async function runDesktop(executable, profile, steamAppId, check) {
  const env = { ...process.env };
  delete env.ESKINOTT_STEAM_APP_ID;
  if (steamAppId) env.ESKINOTT_STEAM_APP_ID = steamAppId;
  const app = spawn(executable, [
    '--remote-debugging-port=0',
    '--remote-debugging-address=127.0.0.1',
    '--enable-unsafe-swiftshader',
    '--user-data-dir=' + profile,
  ], { env, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  let log = '';
  app.stderr.on('data', (data) => { log += data; });
  app.on('error', (error) => { log += String(error); });
  const closed = new Promise((resolve) => app.once('close', resolve));
  let websocket;
  try {
    const page = await until(async () => {
      const port = log.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/)?.[1];
      if (port) {
        const pages = await fetch('http://127.0.0.1:' + port + '/json/list').then((result) => result.json());
        return pages.find(({ type, url }) => type === 'page' && url.startsWith('file:'));
      }
      if (app.exitCode !== null) throw new Error('Game exited before a window opened.');
    }, Boolean, 'Packaged game window did not appear.');
    websocket = new WebSocket(page.webSocketDebuggerUrl);
    await once(websocket, 'open', { signal: AbortSignal.timeout(5000) });
    let id = 0;
    async function evaluate(expression) {
      const incoming = once(websocket, 'message', { signal: AbortSignal.timeout(10_000) });
      websocket.send(JSON.stringify({
        id: ++id,
        method: 'Runtime.evaluate',
        params: { expression, awaitPromise: true, returnByValue: true },
      }));
      const [{ data }] = await incoming;
      const response = JSON.parse(data);
      if (response.error || response.result?.exceptionDetails) throw new Error(JSON.stringify(response));
      return response.result.result.value;
    }
    await until(
      () => evaluate('Boolean(window.eskinott && document.querySelector("canvas")?.getContext("webgl2")?.drawingBufferWidth)'),
      Boolean, 'Packaged game did not render a WebGL scene.',
    );
    await check(evaluate);
  } catch (error) {
    throw new Error(`${error.message}\n${log}`, { cause: error });
  } finally {
    websocket?.close();
    app.kill();
    await Promise.race([closed, delay(3_000)]);
  }
}

export async function verifyOfflineDesktop(executable, profile) {
  await runDesktop(executable, profile, undefined, async (evaluate) => {
    const readView = () => evaluate('window.eskinott.read()');
    assert.equal((await readView()).steam, false);
    await until(readView, ({ snapshot }) => {
      const { x, z } = snapshot.players[0].position;
      const enemy = snapshot.state.enemy;
      return enemy?.health === 3 && Math.hypot(enemy.x - x, enemy.z - z) < 1;
    }, 'The enemy did not pursue the player.');
    await evaluate('window.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyF" }))');
    await until(readView, ({ snapshot }) => snapshot.state.enemy.health === 2, 'The attack key did not damage the enemy.');
    const position = async () => (await readView()).snapshot.players[0].position;
    const move = (x, z) => evaluate(`window.eskinott.dispatch({type:"move", direction:{x:${x},z:${z}}})`);
    await move(1, 0);
    await until(position, ({ x }) => x > -0.65, 'Player did not reach the wall.');
    await delay(200);
    assert.ok((await position()).x < -0.3, 'Player stayed on the near side of the wall.');
    await move(-1, 0);
    await until(position, ({ x }) => x < -1, 'Player did not move away from the wall.');
    await move(0, 1);
    await until(position, ({ z }) => z > 1.65, 'Player did not reach the gap.');
    await move(1, 0);
    await until(position, ({ x }) => x > 1.85, 'Player did not clear the wall.');
    await move(0, -1);
    await until(position, ({ z }) => z < 0.15, 'Player did not reach the token.');
    await move(0, 0);
    await evaluate('window.eskinott.dispatch({type:"interact", target:"token"})');
    await until(readView, (view) => view.snapshot.state.collected, 'Token was not collected.');
    await evaluate('window.eskinott.save()');
  });
  await runDesktop(executable, profile, undefined, async (evaluate) => {
    assert.equal(await evaluate('window.eskinott.load()'), true);
    const view = await evaluate('window.eskinott.read()');
    assert.equal(view.snapshot.state.collected, true);
  });
}

export async function verifySteamDesktop(executable, profile, steamAppId) {
  await runDesktop(executable, profile, steamAppId, async (evaluate) => {
    assert.equal((await evaluate('window.eskinott.read()')).status, 'Steam is ready for invitations.');
    await evaluate('window.eskinott.host()');
    const view = await evaluate('window.eskinott.read()');
    assert.equal(view.mode, 'host');
    await evaluate('window.eskinott.leave()');
  });
}
