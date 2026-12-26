import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatCanonicalJson,
  validateAssetManifest,
  validateDataSet,
  validateDataTable,
} from '@eskinott/game-framework/devtools';

const weaponSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['id', 'damage', 'kind'],
  properties: {
    id: { type: 'string', 'x-eskinott': { label: 'ID', group: '基础属性' } },
    damage: {
      type: 'number',
      minimum: 1,
      maximum: 1000,
      'x-eskinott': { label: '伤害', group: '攻击', widget: 'slider', min: 1, max: 1000, step: 1 },
    },
    kind: {
      type: 'string',
      enum: ['beam', 'kinetic'],
      'x-eskinott': { label: '类型', group: '基础属性', widget: 'enum' },
    },
  },
};

const enemySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['id', 'hp', 'weaponId'],
  properties: {
    id: { type: 'string', 'x-eskinott': { label: 'ID', group: '基础属性' } },
    hp: { type: 'number', minimum: 1, 'x-eskinott': { label: '生命值', group: '基础属性', widget: 'slider' } },
    weaponId: {
      type: 'string',
      'x-eskinott': { label: '武器', group: '攻击', widget: 'ref', ref: 'weapons', description: '关联武器表' },
    },
    altWeaponIds: {
      type: 'array',
      items: { type: 'string' },
      'x-eskinott': { label: '备用武器', group: '攻击', ref: 'weapons' },
    },
    notes: { type: 'string' },
  },
};

test('valid multi-table dataset with foreign keys and asset manifest passes validation', () => {
  const result = validateDataSet({
    tables: {
      weapons: {
        schema: weaponSchema,
        rows: [{ id: 'laser_mk1', damage: 25, kind: 'beam' }],
      },
      enemies: {
        schema: enemySchema,
        rows: [{ id: 'turret_alpha', hp: 120, weaponId: 'laser_mk1', altWeaponIds: ['laser_mk1'] }],
      },
    },
    assetManifest: {
      schemaVersion: 1,
      bindings: {
        turret_alpha: { model: 'assets/models/turret.glb' },
        laser_mk1: { sfx: 'assets/audio/laser.wav' },
      },
    },
    requiredEntityTables: ['enemies', 'weapons'],
    checkAssetExists: () => true,
  });
  assert.deepEqual(result, { valid: true, errors: [] });
});

test('table validation reports missing fields, wrong types, enum violations, range bounds, and bad IDs', () => {
  const result = validateDataTable('weapons', weaponSchema, [
    { id: 'BadId', damage: 0, kind: 'plasma' },
    { id: 'ok_weapon', kind: 'beam' },
    { id: 'ok_weapon', damage: 10, kind: 'beam' },
  ]);
  assert.equal(result.valid, false);
  const messages = result.errors.map((error) => `${error.table}:${error.rowId ?? error.path}:${error.message}`);
  assert.ok(messages.some((m) => m.includes('BadId') && /snake_case|canonical/i.test(m)), messages.join('\n'));
  assert.ok(messages.some((m) => m.includes('damage') && /minimum|less than|1/i.test(m)), messages.join('\n'));
  assert.ok(messages.some((m) => m.includes('kind') && /enum|does not match any of/i.test(m)), messages.join('\n'));
  assert.ok(messages.some((m) => m.includes('ok_weapon') && /damage|required/i.test(m)), messages.join('\n'));
  assert.ok(messages.some((m) => m.includes('ok_weapon') && /duplicate/i.test(m)), messages.join('\n'));

  const badMetaSingle = validateDataTable('bad_meta', {
    type: 'object',
    properties: {
      id: { type: 'string' },
      x: { type: 'number', 'x-eskinott': { widget: 'not_a_widget', min: 5, max: 1 } },
    },
  }, [{ id: 'row_a', x: 2 }]);
  assert.equal(badMetaSingle.valid, false);
  assert.ok(badMetaSingle.errors.some((e) => /widget/i.test(e.message)));
  assert.ok(badMetaSingle.errors.some((e) => /min.*exceeds max/i.test(e.message)));
});

test('dataset validation catches broken foreign keys and asset paths embedded in gameplay tables', () => {
  const result = validateDataSet({
    tables: {
      weapons: {
        schema: weaponSchema,
        rows: [{ id: 'laser_mk1', damage: 20, kind: 'beam' }],
      },
      enemies: {
        schema: enemySchema,
        rows: [
          {
            id: 'turret_broken',
            hp: 80,
            weaponId: 'missing_weapon',
            altWeaponIds: ['ghost_weapon'],
            notes: 'assets/models/turret.glb',
          },
          {
            id: 'turret_res',
            hp: 80,
            weaponId: 'laser_mk1',
            notes: 'res://scenes/turret.tscn',
          },
        ],
      },
    },
  });
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.table === 'enemies' && e.rowId === 'turret_broken' && e.path.includes('weaponId') && /missing_weapon/.test(e.message)));
  assert.ok(result.errors.some((e) => e.table === 'enemies' && e.rowId === 'turret_broken' && e.path.includes('altWeaponIds[0]') && /ghost_weapon/.test(e.message)));
  assert.ok(result.errors.some((e) => e.table === 'enemies' && e.rowId === 'turret_broken' && e.path.includes('notes') && /asset path/i.test(e.message)));
  assert.ok(result.errors.some((e) => e.table === 'enemies' && e.rowId === 'turret_res' && e.path.includes('notes') && /asset path/i.test(e.message)));
});

test('asset manifest rejects uid handles, traversal paths, missing entity bindings, and missing files', () => {
  const result = validateAssetManifest(
    {
      schemaVersion: 1,
      bindings: {
        turret_alpha: {
          model: 'uid://12345',
          texture: '../outside.png',
          audio: 'assets/audio/missing.wav',
        },
      },
    },
    {
      requiredIds: ['turret_alpha', 'laser_mk1'],
      checkAssetExists: (assetPath) => assetPath !== 'assets/audio/missing.wav',
    },
  );
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((e) => e.path.includes('turret_alpha.model') && /uid/i.test(e.message)));
  assert.ok(result.errors.some((e) => e.path.includes('turret_alpha.texture') && /relative|traversal|\.\./i.test(e.message)));
  assert.ok(result.errors.some((e) => e.path.includes('turret_alpha.audio') && /missing|exist/i.test(e.message)));
  assert.ok(result.errors.some((e) => e.path.includes('laser_mk1') && /missing|binding/i.test(e.message)));

  const extraBad = validateAssetManifest({
    schemaVersion: 1,
    bindings: {
      turret_a: { a: 'res://foo', b: 'file:///tmp/x', c: 'C:relative.glb' },
    },
  });
  assert.equal(extraBad.valid, false);
  assert.equal(extraBad.errors.length, 3);

  const winSlashAndMeta = validateDataSet({
    tables: {
      items: {
        schema: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            note: { type: 'string' },
            badRef: { type: 'string', 'x-eskinott': { widget: 'invalid_widget', min: 10, max: 2, ref: 'nope' } },
          },
        },
        rows: [{ id: 'item_a', note: 'assets\\raw\\readme.txt' }],
      },
    },
    requiredEntityTables: ['items'],
  });
  assert.equal(winSlashAndMeta.valid, false);
  assert.ok(winSlashAndMeta.errors.some((e) => /asset path/i.test(e.message)));
  assert.ok(winSlashAndMeta.errors.some((e) => /widget/i.test(e.message)));
  assert.ok(winSlashAndMeta.errors.some((e) => /min.*exceeds max/i.test(e.message)));
  assert.ok(winSlashAndMeta.errors.some((e) => /unknown table "nope"/i.test(e.message)));
  assert.ok(winSlashAndMeta.errors.some((e) => /Asset manifest is required/i.test(e.message)));
});

test('formatCanonicalJson sorts keys deterministically with 2-space indentation and rejects non-JSON values', () => {
  const output = formatCanonicalJson({ z: 1, a: { d: 4, b: 2 }, list: [{ y: 1, x: 2 }] });
  assert.equal(output, '{\n  "a": {\n    "b": 2,\n    "d": 4\n  },\n  "list": [\n    {\n      "x": 2,\n      "y": 1\n    }\n  ],\n  "z": 1\n}\n');
  assert.throws(() => formatCanonicalJson({ bad: NaN }), /finite/);
  const circular = {};
  circular.self = circular;
  assert.throws(() => formatCanonicalJson(circular), /circular/);
});

test('pure game entry stays loadable without devtools dependencies', async () => {
  const game = await import('@eskinott/game-framework/game');
  assert.equal(typeof game, 'object');
});
