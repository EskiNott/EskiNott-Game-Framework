import type { JsonValue } from './game.js';
import type { DataFieldWidget, DataRow, DataSchema } from './devtools-data.js';
import type { Scenario } from './inspection-browser.js';
import { copyJson } from './json.js';

export interface TableRegistration {
  readonly id: string;
  readonly label?: string;
  readonly schema: DataSchema;
  readonly rows: readonly DataRow[];
  readonly filePath?: string;
  onChange?(rows: DataRow[]): void;
}

export interface TuningField {
  readonly key: string;
  readonly label: string;
  readonly widget: DataFieldWidget;
  readonly value: JsonValue;
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  readonly options?: readonly string[];
  readonly description?: string;
}

export interface TuningGroupRegistration {
  readonly id: string;
  readonly label: string;
  readonly fields: readonly TuningField[];
  onChange?(values: Record<string, JsonValue>): void;
}

export interface GizmoRegistration {
  readonly id: string;
  readonly label: string;
  readonly enabled: boolean;
  onChange?(enabled: boolean): void;
}

export interface CommandRegistration {
  readonly name: string;
  readonly summary: string;
  readonly args?: readonly string[];
  run(args: readonly string[]): unknown | Promise<unknown>;
}

export interface GymRegistration {
  readonly id: string;
  readonly category: string;
  readonly title: string;
  readonly start?: JsonValue;
  onSelect?(start: JsonValue | undefined): void | Promise<void>;
  onReset?(): void | Promise<void>;
}

export interface CustomViewRegistration {
  readonly id: string;
  readonly title: string;
  readonly group?: string;
}

export interface CompanionContribution {
  readonly tables?: readonly TableRegistration[];
  readonly tunings?: readonly TuningGroupRegistration[];
  readonly lookdev?: readonly TuningGroupRegistration[];
  readonly gizmos?: readonly GizmoRegistration[];
  readonly commands?: readonly CommandRegistration[];
  readonly gyms?: readonly GymRegistration[];
  readonly views?: readonly CustomViewRegistration[];
}

export type OverlayKind = 'table' | 'tuning' | 'lookdev';

export interface OverlayDiffEntry {
  readonly kind: OverlayKind;
  readonly groupId: string;
  readonly rowId?: string;
  readonly field: string;
  readonly base: JsonValue;
  readonly value: JsonValue;
}

export interface ResetFieldTarget {
  readonly kind: OverlayKind;
  readonly groupId: string;
  readonly rowId?: string;
  readonly field: string;
}

interface OwnedEntry {
  readonly companionId: string;
  readonly token: symbol;
}

interface StoredTable extends OwnedEntry {
  readonly registration: TableRegistration;
  readonly baseRows: DataRow[];
}

interface StoredTuning extends OwnedEntry {
  readonly registration: TuningGroupRegistration;
  readonly baseValues: Record<string, JsonValue>;
}

interface StoredGizmo extends OwnedEntry {
  readonly registration: GizmoRegistration;
  enabled: boolean;
}

interface StoredValue<T> extends OwnedEntry {
  readonly value: T;
}

export interface DevWorkbenchRegistry {
  registerCompanion(companionId: string, contribution: CompanionContribution): () => void;
  listTables(): TableRegistration[];
  listTunings(): TuningGroupRegistration[];
  listLookDev(): TuningGroupRegistration[];
  listGizmos(): { id: string; label: string; enabled: boolean }[];
  listCommands(): { name: string; summary: string; args: readonly string[] }[];
  listGyms(): { id: string; category: string; title: string; start?: JsonValue }[];
  listViews(): CustomViewRegistration[];
  getTableRows(tableId: string): DataRow[];
  commitTableBase(tableId: string, rows: readonly DataRow[]): void;
  setTableCell(tableId: string, rowId: string, field: string, value: JsonValue): void;
  getTuningValues(groupId: string): Record<string, JsonValue>;
  setTuningValue(groupId: string, field: string, value: JsonValue): void;
  getLookDevValues(groupId: string): Record<string, JsonValue>;
  setLookDevValue(groupId: string, field: string, value: JsonValue): void;
  setGizmoEnabled(gizmoId: string, enabled: boolean): void;
  getDiff(): OverlayDiffEntry[];
  resetField(target: ResetFieldTarget): void;
  resetTable(tableId: string): void;
  resetTuning(groupId: string): void;
  resetLookDev(groupId: string): void;
  resetAll(): void;
  runCommand(name: string, args?: readonly string[]): Promise<unknown>;
  selectGym(id: string): Promise<void>;
  resetGym(id: string): Promise<void>;
  subscribe(listener: () => void): () => void;
}

function cloneJson<T extends JsonValue>(value: T): T {
  return copyJson(value, '$', new Set(), 'devtools value') as T;
}

function jsonEquals(a: JsonValue, b: JsonValue): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  const aArray = Array.isArray(a);
  if (aArray !== Array.isArray(b)) return false;
  if (aArray) {
    const bArr = b as readonly JsonValue[];
    return a.length === bArr.length && a.every((item, index) => jsonEquals(item, bArr[index]));
  }
  const aObj = a as Record<string, JsonValue>;
  const bObj = b as Record<string, JsonValue>;
  const aKeys = Object.keys(aObj);
  const bKeys = Object.keys(bObj);
  return aKeys.length === bKeys.length
    && aKeys.every((key) => Object.hasOwn(bObj, key) && jsonEquals(aObj[key], bObj[key]));
}

function cloneRows(rows: readonly DataRow[]): DataRow[] {
  return rows.map((row) => cloneJson(row));
}

function deleteOwned<T extends OwnedEntry>(
  map: Map<string, T>,
  companionId: string,
  onDelete?: (id: string) => void,
) {
  for (const [id, entry] of map) {
    if (entry.companionId === companionId) {
      map.delete(id);
      onDelete?.(id);
    }
  }
}

export function createDevWorkbenchRegistry(): DevWorkbenchRegistry {
  const tables = new Map<string, StoredTable>();
  const tunings = new Map<string, StoredTuning>();
  const lookdev = new Map<string, StoredTuning>();
  const gizmos = new Map<string, StoredGizmo>();
  const commands = new Map<string, StoredValue<CommandRegistration>>();
  const gyms = new Map<string, StoredValue<GymRegistration>>();
  const views = new Map<string, StoredValue<CustomViewRegistration>>();
  const activeTokens = new Map<string, symbol>();

  const tableOverlays = new Map<string, Map<string, Map<string, JsonValue>>>();
  const tuningOverlays = new Map<string, Map<string, JsonValue>>();
  const lookdevOverlays = new Map<string, Map<string, JsonValue>>();
  const listeners = new Set<() => void>();

  function notify() {
    for (const listener of listeners) listener();
  }

  function removeCompanion(companionId: string) {
    deleteOwned(tables, companionId, (id) => tableOverlays.delete(id));
    deleteOwned(tunings, companionId, (id) => tuningOverlays.delete(id));
    deleteOwned(lookdev, companionId, (id) => lookdevOverlays.delete(id));
    deleteOwned(gizmos, companionId);
    deleteOwned(commands, companionId);
    deleteOwned(gyms, companionId);
    deleteOwned(views, companionId);
  }

  function getTableRows(tableId: string): DataRow[] {
    const stored = tables.get(tableId);
    if (!stored) throw new Error(`Unknown data table "${tableId}".`);
    const rowsOverlay = tableOverlays.get(tableId);
    return stored.baseRows.map((baseRow) => {
      const copy: Record<string, JsonValue> = { ...cloneJson(baseRow) };
      const fields = rowsOverlay?.get(baseRow.id);
      if (fields) {
        for (const [field, value] of fields) copy[field] = cloneJson(value);
      }
      return copy as DataRow;
    });
  }

  function getGroupValues(
    store: Map<string, StoredTuning>,
    overlays: Map<string, Map<string, JsonValue>>,
    groupId: string,
    kindLabel: string,
  ): Record<string, JsonValue> {
    const stored = store.get(groupId);
    if (!stored) throw new Error(`Unknown ${kindLabel} group "${groupId}".`);
    const result: Record<string, JsonValue> = {};
    const overlay = overlays.get(groupId);
    for (const [key, base] of Object.entries(stored.baseValues)) {
      result[key] = overlay?.has(key) ? cloneJson(overlay.get(key)!) : cloneJson(base);
    }
    return result;
  }

  function updateOverlayEntry(
    overlay: Map<string, JsonValue> | undefined,
    field: string,
    next: JsonValue,
    base: JsonValue | undefined,
    create: () => Map<string, JsonValue>,
    cleanup: () => void,
  ) {
    if (base !== undefined && jsonEquals(next, base)) {
      overlay?.delete(field);
      if (overlay && overlay.size === 0) cleanup();
    } else {
      const target = overlay ?? create();
      target.set(field, next);
    }
  }

  function setGroupValue(
    store: Map<string, StoredTuning>,
    overlays: Map<string, Map<string, JsonValue>>,
    groupId: string,
    field: string,
    value: JsonValue,
    kindLabel: string,
  ) {
    const stored = store.get(groupId);
    if (!stored) throw new Error(`Unknown ${kindLabel} group "${groupId}".`);
    if (!Object.hasOwn(stored.baseValues, field)) {
      throw new Error(`Unknown ${kindLabel} field "${groupId}.${field}".`);
    }
    updateOverlayEntry(
      overlays.get(groupId),
      field,
      cloneJson(value),
      stored.baseValues[field],
      () => {
        const created = new Map<string, JsonValue>();
        overlays.set(groupId, created);
        return created;
      },
      () => { overlays.delete(groupId); },
    );
    stored.registration.onChange?.(getGroupValues(store, overlays, groupId, kindLabel));
    notify();
  }

  function registerGroupMap(
    companionId: string,
    token: symbol,
    store: Map<string, StoredTuning>,
    overlays: Map<string, Map<string, JsonValue>>,
    groups: readonly TuningGroupRegistration[] | undefined,
  ) {
    for (const group of groups ?? []) {
      overlays.delete(group.id);
      const baseValues: Record<string, JsonValue> = {};
      for (const field of group.fields) {
        baseValues[field.key] = cloneJson(field.value);
      }
      store.set(group.id, { companionId, token, registration: group, baseValues });
    }
  }

  function collectGroupDiff(
    kind: 'tuning' | 'lookdev',
    store: Map<string, StoredTuning>,
    overlays: Map<string, Map<string, JsonValue>>,
    diff: OverlayDiffEntry[],
  ) {
    for (const [groupId, overlay] of overlays) {
      const stored = store.get(groupId);
      if (!stored) continue;
      for (const [field, value] of overlay) {
        if (!Object.hasOwn(stored.baseValues, field)) continue;
        diff.push({
          kind,
          groupId,
          field,
          base: cloneJson(stored.baseValues[field]),
          value: cloneJson(value),
        });
      }
    }
  }

  function resetGroup(
    store: Map<string, StoredTuning>,
    overlays: Map<string, Map<string, JsonValue>>,
    groupId: string,
    kindLabel: string,
  ) {
    if (!overlays.delete(groupId)) return;
    const stored = store.get(groupId);
    if (stored) stored.registration.onChange?.(getGroupValues(store, overlays, groupId, kindLabel));
    notify();
  }

  return {
    registerCompanion(companionId, contribution) {
      const token = Symbol(companionId);
      activeTokens.set(companionId, token);
      removeCompanion(companionId);
      for (const table of contribution.tables ?? []) {
        tableOverlays.delete(table.id);
        tables.set(table.id, { companionId, token, registration: table, baseRows: cloneRows(table.rows) });
      }
      registerGroupMap(companionId, token, tunings, tuningOverlays, contribution.tunings);
      registerGroupMap(companionId, token, lookdev, lookdevOverlays, contribution.lookdev);
      for (const gizmo of contribution.gizmos ?? []) {
        gizmos.set(gizmo.id, { companionId, token, registration: gizmo, enabled: gizmo.enabled });
      }
      for (const command of contribution.commands ?? []) {
        commands.set(command.name, { companionId, token, value: command });
      }
      for (const gym of contribution.gyms ?? []) {
        gyms.set(gym.id, { companionId, token, value: gym });
      }
      for (const view of contribution.views ?? []) {
        views.set(view.id, { companionId, token, value: view });
      }
      notify();
      return () => {
        if (activeTokens.get(companionId) !== token) return;
        activeTokens.delete(companionId);
        removeCompanion(companionId);
        notify();
      };
    },
    listTables: () => [...tables.values()].map((entry) => entry.registration),
    listTunings: () => [...tunings.values()].map((entry) => entry.registration),
    listLookDev: () => [...lookdev.values()].map((entry) => entry.registration),
    listGizmos: () => [...gizmos.values()].map((entry) => ({
      id: entry.registration.id,
      label: entry.registration.label,
      enabled: entry.enabled,
    })),
    listCommands: () => [...commands.values()].map(({ value }) => ({
      name: value.name,
      summary: value.summary,
      args: value.args ?? [],
    })),
    listGyms: () => [...gyms.values()].map(({ value }) => ({
      id: value.id,
      category: value.category,
      title: value.title,
      ...(value.start === undefined ? {} : { start: cloneJson(value.start) }),
    })),
    listViews: () => [...views.values()].map(({ value }) => value),
    getTableRows,
    commitTableBase(tableId, rows) {
      const stored = tables.get(tableId);
      if (!stored) throw new Error(`Unknown data table "${tableId}".`);
      tables.set(tableId, { ...stored, baseRows: cloneRows(rows) });
      tableOverlays.delete(tableId);
      notify();
    },
    setTableCell(tableId, rowId, field, value) {
      const stored = tables.get(tableId);
      if (!stored) throw new Error(`Unknown data table "${tableId}".`);
      const baseRow = stored.baseRows.find((row) => row.id === rowId);
      if (!baseRow) throw new Error(`Unknown row "${rowId}" in table "${tableId}".`);
      if (field === 'id') throw new Error('Row id cannot be modified via overlay.');
      const knownProps = stored.registration.schema.properties;
      if (!Object.hasOwn(baseRow, field) && !(knownProps && Object.hasOwn(knownProps, field))) {
        throw new Error(`Unknown field "${field}" in table "${tableId}".`);
      }
      let rowsOverlay = tableOverlays.get(tableId);
      updateOverlayEntry(
        rowsOverlay?.get(rowId),
        field,
        cloneJson(value),
        baseRow[field],
        () => {
          if (!rowsOverlay) {
            rowsOverlay = new Map();
            tableOverlays.set(tableId, rowsOverlay);
          }
          const rowMap = new Map<string, JsonValue>();
          rowsOverlay.set(rowId, rowMap);
          return rowMap;
        },
        () => {
          rowsOverlay?.delete(rowId);
          if (rowsOverlay && rowsOverlay.size === 0) tableOverlays.delete(tableId);
        },
      );
      stored.registration.onChange?.(getTableRows(tableId));
      notify();
    },
    getTuningValues: (groupId) => getGroupValues(tunings, tuningOverlays, groupId, 'tuning'),
    setTuningValue: (groupId, field, value) =>
      setGroupValue(tunings, tuningOverlays, groupId, field, value, 'tuning'),
    getLookDevValues: (groupId) => getGroupValues(lookdev, lookdevOverlays, groupId, 'lookdev'),
    setLookDevValue: (groupId, field, value) =>
      setGroupValue(lookdev, lookdevOverlays, groupId, field, value, 'lookdev'),
    setGizmoEnabled(gizmoId, enabled) {
      const stored = gizmos.get(gizmoId);
      if (!stored) throw new Error(`Unknown gizmo "${gizmoId}".`);
      stored.enabled = enabled;
      stored.registration.onChange?.(enabled);
      notify();
    },
    getDiff() {
      const diff: OverlayDiffEntry[] = [];
      for (const [tableId, rowsOverlay] of tableOverlays) {
        const stored = tables.get(tableId);
        if (!stored) continue;
        for (const [rowId, fields] of rowsOverlay) {
          const baseRow = stored.baseRows.find((row) => row.id === rowId);
          if (!baseRow) continue;
          for (const [field, value] of fields) {
            diff.push({
              kind: 'table',
              groupId: tableId,
              rowId,
              field,
              base: cloneJson(baseRow[field] ?? null),
              value: cloneJson(value),
            });
          }
        }
      }
      collectGroupDiff('tuning', tunings, tuningOverlays, diff);
      collectGroupDiff('lookdev', lookdev, lookdevOverlays, diff);
      return diff;
    },
    resetField(target) {
      if (target.kind === 'table') {
        if (!target.rowId) return;
        const rowsOverlay = tableOverlays.get(target.groupId);
        const rowMap = rowsOverlay?.get(target.rowId);
        if (!rowMap?.delete(target.field)) return;
        if (rowMap.size === 0) rowsOverlay!.delete(target.rowId);
        if (rowsOverlay!.size === 0) tableOverlays.delete(target.groupId);
        tables.get(target.groupId)?.registration.onChange?.(getTableRows(target.groupId));
        notify();
        return;
      }
      const store = target.kind === 'tuning' ? tunings : lookdev;
      const overlays = target.kind === 'tuning' ? tuningOverlays : lookdevOverlays;
      const overlay = overlays.get(target.groupId);
      if (!overlay?.delete(target.field)) return;
      if (overlay.size === 0) overlays.delete(target.groupId);
      const stored = store.get(target.groupId);
      if (stored) stored.registration.onChange?.(getGroupValues(store, overlays, target.groupId, target.kind));
      notify();
    },
    resetTable(tableId) {
      if (!tableOverlays.delete(tableId)) return;
      const stored = tables.get(tableId);
      if (stored) stored.registration.onChange?.(getTableRows(tableId));
      notify();
    },
    resetTuning: (groupId) => resetGroup(tunings, tuningOverlays, groupId, 'tuning'),
    resetLookDev: (groupId) => resetGroup(lookdev, lookdevOverlays, groupId, 'lookdev'),
    resetAll() {
      const affectedTables = [...tableOverlays.keys()];
      const affectedTunings = [...tuningOverlays.keys()];
      const affectedLookDev = [...lookdevOverlays.keys()];
      tableOverlays.clear();
      tuningOverlays.clear();
      lookdevOverlays.clear();
      for (const id of affectedTables) tables.get(id)?.registration.onChange?.(getTableRows(id));
      for (const id of affectedTunings) {
        tunings.get(id)?.registration.onChange?.(getGroupValues(tunings, tuningOverlays, id, 'tuning'));
      }
      for (const id of affectedLookDev) {
        lookdev.get(id)?.registration.onChange?.(getGroupValues(lookdev, lookdevOverlays, id, 'lookdev'));
      }
      notify();
    },
    async runCommand(name, args = []) {
      const entry = commands.get(name);
      if (!entry) throw new Error(`Unknown command "${name}".`);
      return entry.value.run(args);
    },
    async selectGym(id) {
      const entry = gyms.get(id);
      if (!entry) throw new Error(`Unknown gym "${id}".`);
      await entry.value.onSelect?.(entry.value.start === undefined ? undefined : cloneJson(entry.value.start));
    },
    async resetGym(id) {
      const entry = gyms.get(id);
      if (!entry) throw new Error(`Unknown gym "${id}".`);
      await entry.value.onReset?.();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export interface ReplayRecorderOptions {
  readonly maxEntries?: number;
}

export interface ReplayRecorder {
  setStart(start: JsonValue | undefined): void;
  setOverrides(overrides: JsonValue | undefined): void;
  recordDispatch(input: unknown): void;
  recordTicks(count: number): void;
  recordCheckpoint(name: string): void;
  clear(): void;
  exportScenario(): Scenario;
}

const maxScenarioTicks = 36_000;

export function createReplayRecorder(options: ReplayRecorderOptions = {}): ReplayRecorder {
  const maxEntries = options.maxEntries ?? 500;
  if (!Number.isSafeInteger(maxEntries) || maxEntries < 1 || maxEntries > 2000) {
    throw new Error('Replay recorder maxEntries must be an integer between 1 and 2000.');
  }
  let start: JsonValue | undefined;
  let overrides: JsonValue | undefined;
  const steps: Record<string, JsonValue>[] = [];

  function totalTicks(): number {
    let sum = 0;
    for (const step of steps) {
      if (typeof step.ticks === 'number') sum += step.ticks;
    }
    return sum;
  }

  function pushStep(step: Record<string, JsonValue>) {
    steps.push(step);
    while (steps.length > maxEntries || totalTicks() > maxScenarioTicks) {
      steps.shift();
    }
  }

  return {
    setStart(nextStart) {
      start = nextStart === undefined ? undefined : cloneJson(nextStart);
    },
    setOverrides(nextOverrides) {
      overrides = nextOverrides === undefined ? undefined : cloneJson(nextOverrides);
    },
    recordDispatch(input) {
      pushStep({ dispatch: copyJson(input, '$', new Set(), 'dispatch') });
    },
    recordTicks(count) {
      if (!Number.isSafeInteger(count) || count < 1 || count > 3600) {
        throw new Error('Recorded ticks must be an integer between 1 and 3600.');
      }
      pushStep({ ticks: count });
    },
    recordCheckpoint(name) {
      if (!name) throw new Error('Checkpoint name must be non-empty.');
      pushStep({ checkpoint: name });
    },
    clear() {
      steps.length = 0;
    },
    exportScenario() {
      let combinedStart: JsonValue | undefined;
      if (start !== undefined && overrides !== undefined) {
        if (start !== null && typeof start === 'object' && !Array.isArray(start)) {
          combinedStart = { ...cloneJson(start), overrides: cloneJson(overrides) };
        } else {
          combinedStart = { value: cloneJson(start), overrides: cloneJson(overrides) };
        }
      } else if (overrides !== undefined) {
        combinedStart = { overrides: cloneJson(overrides) };
      } else if (start !== undefined) {
        combinedStart = cloneJson(start);
      }
      return {
        ...(combinedStart === undefined ? {} : { start: combinedStart }),
        steps: steps.map((step) => cloneJson(step)),
      };
    },
  };
}
