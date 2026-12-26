import { Validator, type Schema } from '@cfworker/json-schema';
import type { JsonValue } from './game.js';
import { copyJson } from './json.js';

export type DataFieldWidget = 'slider' | 'number' | 'text' | 'toggle' | 'enum' | 'color' | 'vec3' | 'ref';

export interface DataFieldMeta {
  readonly label?: string;
  readonly group?: string;
  readonly widget?: DataFieldWidget;
  readonly ref?: string;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly description?: string;
}

export type DataSchema = Schema & {
  'x-eskinott'?: DataFieldMeta;
};

export type DataRow = Readonly<Record<string, JsonValue>> & { readonly id: string };

export interface AssetManifest {
  readonly schemaVersion: 1;
  readonly bindings: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

export interface DataValidationError {
  readonly table: string;
  readonly rowId?: string;
  readonly path: string;
  readonly message: string;
}

export interface DataValidationResult {
  readonly valid: boolean;
  readonly errors: readonly DataValidationError[];
}

export interface DataTableInput {
  readonly schema: DataSchema;
  readonly rows: unknown;
}

export interface ValidateAssetManifestOptions {
  readonly requiredIds?: readonly string[];
  readonly checkAssetExists?: (assetPath: string) => boolean;
}

export interface ValidateDataSetOptions {
  readonly tables: Readonly<Record<string, DataTableInput>>;
  readonly assetManifest?: unknown;
  readonly requiredEntityTables?: readonly string[];
  readonly checkAssetExists?: (assetPath: string) => boolean;
}

const canonicalIdPattern = /^[a-z][a-z0-9_]*$/;
const bannedAssetPathPattern = /(?:res:\/\/|uid:\/\/|(?:^|\/|\.\\|\.\.?\/)assets\/|\.(?:glb|gltf|png|jpe?g|webp|svg|wav|ogg|mp3|ttf|otf|woff2|wgsl|glsl|tscn)(?:$|[?#]))/i;
const windowsDrivePattern = /^[A-Za-z]:[\\/]/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function appendError(
  errors: DataValidationError[],
  table: string,
  path: string,
  message: string,
  rowId?: string,
) {
  errors.push(rowId === undefined ? { table, path, message } : { table, rowId, path, message });
}

function scanAssetPaths(
  value: JsonValue,
  table: string,
  path: string,
  rowId: string | undefined,
  errors: DataValidationError[],
) {
  if (typeof value === 'string') {
    if (bannedAssetPathPattern.test(value)) {
      appendError(
        errors,
        table,
        path,
        `Gameplay data table must not contain asset path "${value}". Use asset-manifest.json instead.`,
        rowId,
      );
    }
    return;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      scanAssetPaths(value[i], table, `${path}[${i}]`, rowId, errors);
    }
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      scanAssetPaths(item, table, `${path}.${key}`, rowId, errors);
    }
  }
}

function checkForeignKeys(
  schema: Schema | boolean | undefined,
  value: JsonValue,
  table: string,
  path: string,
  rowId: string | undefined,
  tableIds: ReadonlyMap<string, ReadonlySet<string>>,
  errors: DataValidationError[],
) {
  if (!schema || typeof schema === 'boolean') return;
  const meta = schema['x-eskinott'] as DataFieldMeta | undefined;
  const targetTable = meta?.ref;
  if (targetTable) {
    const validIds = tableIds.get(targetTable);
    const checkId = (candidate: JsonValue, candidatePath: string) => {
      if (typeof candidate !== 'string') return;
      if (!validIds || !validIds.has(candidate)) {
        appendError(
          errors,
          table,
          candidatePath,
          `Broken foreign key "${candidate}" referencing table "${targetTable}".`,
          rowId,
        );
      }
    };
    if (typeof value === 'string') checkId(value, path);
    else if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        checkId(value[i], `${path}[${i}]`);
      }
    }
  }
  if (schema.properties && isRecord(value)) {
    for (const [key, propSchema] of Object.entries(schema.properties)) {
      if (Object.hasOwn(value, key)) {
        checkForeignKeys(propSchema, value[key] as JsonValue, table, `${path}.${key}`, rowId, tableIds, errors);
      }
    }
  }
  if (schema.items && typeof schema.items === 'object' && !Array.isArray(schema.items) && Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      checkForeignKeys(schema.items, value[i], table, `${path}[${i}]`, rowId, tableIds, errors);
    }
  }
}

function pointerToPath(basePath: string, instanceLocation: string): string {
  if (!instanceLocation || instanceLocation === '#') return basePath;
  const suffix = instanceLocation
    .replace(/^#/, '')
    .split('/')
    .filter(Boolean)
    .map((segment) => {
      const decoded = segment.replace(/~1/g, '/').replace(/~0/g, '~');
      return /^\d+$/.test(decoded) ? `[${decoded}]` : /^[A-Za-z_$][\w$]*$/.test(decoded) ? `.${decoded}` : `[${JSON.stringify(decoded)}]`;
    })
    .join('');
  return basePath + suffix;
}

export function validateDataTable(
  tableId: string,
  schema: DataSchema,
  rows: unknown,
): DataValidationResult {
  const errors: DataValidationError[] = [];
  let copiedRows: JsonValue;
  try {
    copiedRows = copyJson(rows, '$', new Set(), `data table "${tableId}"`);
  } catch (error) {
    appendError(errors, tableId, '$', error instanceof Error ? error.message : String(error));
    return { valid: false, errors };
  }
  if (!Array.isArray(copiedRows)) {
    appendError(errors, tableId, '$', 'Data table must be an array of row objects.');
    return { valid: false, errors };
  }

  const validator = new Validator(schema, '2020-12', false);
  const seenIds = new Set<string>();

  for (let index = 0; index < copiedRows.length; index++) {
    const row = copiedRows[index];
    const rowPath = `$[${index}]`;
    if (row === null || typeof row !== 'object' || Array.isArray(row)) {
      appendError(errors, tableId, rowPath, 'Table row must be a plain object.');
      continue;
    }

    const rawId = row.id;
    let rowId: string | undefined;
    if (typeof rawId !== 'string' || !canonicalIdPattern.test(rawId)) {
      appendError(
        errors,
        tableId,
        `${rowPath}.id`,
        `Row id "${String(rawId)}" must be a canonical lowercase snake_case identifier.`,
        typeof rawId === 'string' ? rawId : undefined,
      );
    } else {
      rowId = rawId;
      if (seenIds.has(rowId)) {
        appendError(errors, tableId, `${rowPath}.id`, `Duplicate row id "${rowId}".`, rowId);
      } else {
        seenIds.add(rowId);
      }
    }

    const schemaResult = validator.validate(row);
    for (const unit of schemaResult.errors) {
      appendError(errors, tableId, pointerToPath(rowPath, unit.instanceLocation), unit.error, rowId);
    }

    scanAssetPaths(row, tableId, rowPath, rowId, errors);
  }

  return { valid: errors.length === 0, errors };
}

export function validateAssetManifest(
  manifest: unknown,
  options: ValidateAssetManifestOptions = {},
): DataValidationResult {
  const errors: DataValidationError[] = [];
  const table = 'asset-manifest';
  let copied: JsonValue;
  try {
    copied = copyJson(manifest, '$', new Set(), 'asset manifest');
  } catch (error) {
    appendError(errors, table, '$', error instanceof Error ? error.message : String(error));
    return { valid: false, errors };
  }
  if (!isRecord(copied)) {
    appendError(errors, table, '$', 'Asset manifest must be a plain object.');
    return { valid: false, errors };
  }
  if (copied.schemaVersion !== 1) {
    appendError(errors, table, '$.schemaVersion', 'Asset manifest schemaVersion must be 1.');
  }
  if (!isRecord(copied.bindings)) {
    appendError(errors, table, '$.bindings', 'Asset manifest bindings must be a plain object.');
    return { valid: false, errors };
  }

  const boundIds = new Set<string>();
  for (const [entityId, entry] of Object.entries(copied.bindings)) {
    const entryPath = `$.bindings.${entityId}`;
    if (!canonicalIdPattern.test(entityId)) {
      appendError(errors, table, entryPath, `Entity id "${entityId}" must be lowercase snake_case.`, entityId);
    }
    boundIds.add(entityId);
    if (!isRecord(entry)) {
      appendError(errors, table, entryPath, 'Asset binding entry must be a plain object.', entityId);
      continue;
    }
    for (const [slot, assetPath] of Object.entries(entry)) {
      const slotPath = `${entryPath}.${slot}`;
      if (typeof assetPath !== 'string' || assetPath.length === 0) {
        appendError(errors, table, slotPath, 'Asset path must be a non-empty string.', entityId);
        continue;
      }
      if (/uid:\/\//i.test(assetPath)) {
        appendError(errors, table, slotPath, `Asset path "${assetPath}" must not use uid:// handles.`, entityId);
        continue;
      }
      const normalized = assetPath.replaceAll('\\', '/');
      if (
        normalized.startsWith('/') ||
        windowsDrivePattern.test(normalized) ||
        normalized.split('/').includes('..')
      ) {
        appendError(
          errors,
          table,
          slotPath,
          `Asset path "${assetPath}" must be a relative project path without traversal.`,
          entityId,
        );
        continue;
      }
      if (options.checkAssetExists && !options.checkAssetExists(assetPath)) {
        appendError(errors, table, slotPath, `Asset file "${assetPath}" does not exist.`, entityId);
      }
    }
  }

  if (options.requiredIds) {
    for (const requiredId of options.requiredIds) {
      if (!boundIds.has(requiredId)) {
        appendError(
          errors,
          table,
          `$.bindings.${requiredId}`,
          `Missing asset binding for entity "${requiredId}".`,
          requiredId,
        );
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

export function validateDataSet(options: ValidateDataSetOptions): DataValidationResult {
  const errors: DataValidationError[] = [];
  const tableIds = new Map<string, Set<string>>();

  for (const [tableId, table] of Object.entries(options.tables)) {
    const result = validateDataTable(tableId, table.schema, table.rows);
    errors.push(...result.errors);
    const ids = new Set<string>();
    if (Array.isArray(table.rows)) {
      for (const row of table.rows) {
        if (isRecord(row) && typeof row.id === 'string' && canonicalIdPattern.test(row.id)) {
          ids.add(row.id);
        }
      }
    }
    tableIds.set(tableId, ids);
  }

  for (const [tableId, table] of Object.entries(options.tables)) {
    if (!Array.isArray(table.rows)) continue;
    for (let index = 0; index < table.rows.length; index++) {
      let row: JsonValue;
      try {
        row = copyJson(table.rows[index], `$[${index}]`, new Set(), `data table "${tableId}"`);
      } catch {
        continue;
      }
      const rowId = isRecord(row) && typeof row.id === 'string' ? row.id : undefined;
      checkForeignKeys(table.schema, row, tableId, `$[${index}]`, rowId, tableIds, errors);
    }
  }

  if (options.assetManifest !== undefined) {
    const requiredIds: string[] = [];
    for (const tableId of options.requiredEntityTables ?? []) {
      const ids = tableIds.get(tableId);
      if (!ids) {
        appendError(errors, 'asset-manifest', '$.bindings', `Required entity table "${tableId}" is missing.`);
        continue;
      }
      for (const id of ids) requiredIds.push(id);
    }
    const manifestResult = validateAssetManifest(options.assetManifest, {
      requiredIds,
      checkAssetExists: options.checkAssetExists,
    });
    errors.push(...manifestResult.errors);
  }

  return { valid: errors.length === 0, errors };
}

export { formatCanonicalJson } from './json.js';
