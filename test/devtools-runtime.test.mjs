import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createDevWorkbenchRegistry,
  createReplayRecorder,
} from '@eskinott/game-framework/devtools';
import { runInspection } from '@eskinott/game-framework/inspection';

test('companion registration supports hot replacement and clean disposal without ghost entries', () => {
  const registry = createDevWorkbenchRegistry();
  const baseRows = [{ id: 'turret_a', hp: 100 }];
  const dispose = registry.registerCompanion('enemy-turret', {
    tables: [{ id: 'enemies', schema: { type: 'object' }, rows: baseRows }],
    tunings: [{
      id: 'turret',
      label: '炮台',
      fields: [{ key: 'turnSpeed', label: '转速', widget: 'slider', value: 2.5, min: 0.5, max: 10, step: 0.5 }],
    }],
    lookdev: [{
      id: 'laser',
      label: '激光',
      fields: [{ key: 'glow', label: '辉光', widget: 'slider', value: 1.2, min: 0, max: 4, step: 0.1 }],
    }],
    gizmos: [{ id: 'enemy-fov', label: '视野扇形', enabled: false }],
    commands: [{ name: 'spawn', summary: 'Spawn enemy', args: ['id', 'count'], run: (args) => `spawned:${args.join(',')}` }],
    gyms: [{ id: 'turret-range', category: 'AI', title: '炮台测试场', start: { gym: 'turret-range' } }],
    views: [{ id: 'turret-graph', title: '攻击波图', group: 'AI' }],
  });

  assert.equal(registry.listTables().length, 1);
  assert.equal(registry.listCommands().length, 1);
  assert.equal(registry.listGyms().length, 1);
  assert.equal(registry.listLookDev().length, 1);
  assert.equal(registry.listGizmos().length, 1);
  assert.equal(registry.listViews().length, 1);

  // Hot-replace the same companion id: old command/gym/overrides must disappear, and stale dispose must NOT wipe v2.
  registry.setTuningValue('turret', 'turnSpeed', 7);
  registry.registerCompanion('enemy-turret', {
    commands: [{ name: 'clear', summary: 'Clear enemies', run: () => 'cleared' }],
  });
  dispose(); // stale v1 disposer
  assert.equal(registry.listTables().length, 0);
  assert.equal(registry.listGyms().length, 0);
  assert.equal(registry.getDiff().length, 0);
  assert.deepEqual(registry.listCommands().map((c) => c.name), ['clear']);

  // LookDev + unknown field rejection + subscribe + replay total tick cap.
  let notifications = 0;
  const unsub = registry.subscribe(() => { notifications++; });
  registry.registerCompanion('lookdev-mod', {
    tables: [{ id: 'items', schema: { type: 'object', properties: { id: { type: 'string' }, cost: { type: 'number' } } }, rows: [{ id: 'item_a', cost: 10 }] }],
    lookdev: [{ id: 'bloom', label: 'Bloom', fields: [{ key: 'intensity', label: '强度', widget: 'slider', value: 1, min: 0, max: 3 }] }],
  });
  registry.setLookDevValue('bloom', 'intensity', 2.5);
  assert.equal(registry.getLookDevValues('bloom').intensity, 2.5);
  registry.resetLookDev('bloom');
  assert.equal(registry.getLookDevValues('bloom').intensity, 1);
  assert.throws(() => registry.setTableCell('items', 'item_a', 'unknown_field', 123), /unknown field/i);
  assert.ok(notifications >= 3);
  unsub();

  // commitTableBase clears diffs, updates base rows, and preserves companion ownership for dispose().
  const disposeOwned = registry.registerCompanion('owned-table-mod', {
    tables: [{ id: 'weapons', schema: { type: 'object', properties: { id: { type: 'string' }, dmg: { type: 'number' } } }, rows: [{ id: 'w_a', dmg: 10 }] }],
  });
  registry.setTableCell('weapons', 'w_a', 'dmg', 25);
  assert.equal(registry.getDiff().length, 1);
  registry.commitTableBase('weapons', registry.getTableRows('weapons'));
  assert.equal(registry.getDiff().length, 0);
  assert.equal(registry.getTableRows('weapons')[0].dmg, 25);
  disposeOwned();
  assert.equal(registry.listTables().some((t) => t.id === 'weapons'), false);

  const longRecorder = createReplayRecorder();
  for (let i = 0; i < 12; i++) longRecorder.recordTicks(3600);
  const longScenario = longRecorder.exportScenario();
  const total = longScenario.steps.reduce((sum, step) => sum + (step.ticks ?? 0), 0);
  assert.ok(total <= 36000);
});

test('memory overlays apply live, track diffs, and reset cleanly without mutating base data', () => {
  const registry = createDevWorkbenchRegistry();
  const baseRows = [{ id: 'turret_a', hp: 100, speed: 3 }];
  const applied = [];

  registry.registerCompanion('core', {
    tables: [{
      id: 'enemies',
      schema: { type: 'object' },
      rows: baseRows,
      onChange: (rows) => applied.push({ kind: 'table', rows }),
    }],
    tunings: [{
      id: 'camera',
      label: '相机',
      fields: [{ key: 'fov', label: 'FOV', widget: 'slider', value: 45, min: 30, max: 90, step: 1 }],
      onChange: (values) => applied.push({ kind: 'tuning', values }),
    }],
    gizmos: [{ id: 'colliders', label: '碰撞盒', enabled: false }],
  });

  registry.setTableCell('enemies', 'turret_a', 'hp', 250);
  registry.setTableCell('enemies', 'turret_a', 'speed', 6);
  registry.setTuningValue('camera', 'fov', 60);
  registry.setGizmoEnabled('colliders', true);

  assert.equal(baseRows[0].hp, 100);
  assert.equal(registry.getTableRows('enemies')[0].hp, 250);
  assert.equal(registry.getTuningValues('camera').fov, 60);
  assert.equal(registry.listGizmos()[0].enabled, true);

  const diff = registry.getDiff();
  assert.equal(diff.length, 3);
  assert.deepEqual(
    diff.find((entry) => entry.kind === 'table' && entry.field === 'hp'),
    { kind: 'table', groupId: 'enemies', rowId: 'turret_a', field: 'hp', base: 100, value: 250 },
  );
  assert.deepEqual(
    diff.find((entry) => entry.kind === 'tuning' && entry.field === 'fov'),
    { kind: 'tuning', groupId: 'camera', field: 'fov', base: 45, value: 60 },
  );

  // Reset single cell leaves other overrides intact.
  registry.resetField({ kind: 'table', groupId: 'enemies', rowId: 'turret_a', field: 'hp' });
  assert.equal(registry.getTableRows('enemies')[0].hp, 100);
  assert.equal(registry.getTableRows('enemies')[0].speed, 6);

  // Reset table restores remaining table overrides while keeping tuning.
  registry.resetTable('enemies');
  assert.equal(registry.getTableRows('enemies')[0].speed, 3);
  assert.equal(registry.getTuningValues('camera').fov, 60);

  // Reset all clears tuning and restores base values.
  registry.resetAll();
  assert.equal(registry.getDiff().length, 0);
  assert.equal(registry.getTuningValues('camera').fov, 45);
  assert.ok(applied.length >= 4);
});

test('console commands and gyms execute registered hooks and report unknown identifiers', async () => {
  const registry = createDevWorkbenchRegistry();
  let resetCount = 0;
  let activeStart;
  registry.registerCompanion('gym', {
    commands: [{ name: 'heal', summary: 'Heal player', args: ['amount'], run: (args) => Number(args[0]) }],
    gyms: [{
      id: 'combat',
      category: 'Combat',
      title: '战斗木桩',
      start: { arena: 'combat', dummyHp: 500 },
      onSelect: (start) => { activeStart = start; },
      onReset: () => { resetCount++; },
    }],
  });

  assert.equal(await registry.runCommand('heal', ['40']), 40);
  await assert.rejects(() => registry.runCommand('nope', []), /unknown command/i);

  await registry.selectGym('combat');
  assert.deepEqual(activeStart, { arena: 'combat', dummyHp: 500 });
  await registry.resetGym('combat');
  assert.equal(resetCount, 1);
  await assert.rejects(() => registry.selectGym('missing'), /unknown gym/i);
});

test('replay recorder exports deterministic inspection scenario accepted by runInspection', async () => {
  const recorder = createReplayRecorder({ maxEntries: 5 });
  recorder.setStart({ speed: 2, gym: 'linear' });
  recorder.setOverrides({ tuning: { player: { speed: 3 } } });
  // Push 7 items so the ring buffer trims the oldest 2 entries.
  recorder.recordDispatch({ type: 'noop', n: 1 });
  recorder.recordDispatch({ type: 'noop', n: 2 });
  recorder.recordDispatch({ type: 'move', dir: 1 });
  recorder.recordTicks(4);
  recorder.recordCheckpoint('mid');
  recorder.recordDispatch({ type: 'move', dir: -1 });
  recorder.recordTicks(2);

  const scenario = recorder.exportScenario();
  assert.deepEqual(scenario.start, {
    speed: 2,
    gym: 'linear',
    overrides: { tuning: { player: { speed: 3 } } },
  });
  assert.equal(scenario.steps.length, 5);

  const openGame = (start) => {
    const baseSpeed = start?.overrides?.tuning?.player?.speed ?? 1;
    let position = 0;
    let dir = 0;
    return {
      dispatch(cmd) { if (cmd.type === 'move') dir = cmd.dir; },
      step() { position += dir * baseSpeed; },
      snapshot() { return { position }; },
      close() {},
    };
  };

  const result = await runInspection(openGame, scenario);
  assert.deepEqual(result, {
    checkpoints: [{ name: 'mid', snapshot: { position: 12 } }],
    snapshot: { position: 6 },
  });
});
