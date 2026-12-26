import type { JsonValue } from './game.js';

function invalidValue(label: string, path: string, reason: string): never {
  throw new Error(`Invalid ${label} at ${path}: ${reason}.`);
}

function isPlainRecord(value: object): boolean {
  const prototype: object | null = Object.getPrototypeOf(value);
  if (prototype === null || prototype === Object.prototype) return true;
  if (Object.getPrototypeOf(prototype) !== null) return false;

  const constructor: unknown = Object.getOwnPropertyDescriptor(prototype, 'constructor')?.value;
  return typeof constructor === 'function'
    && Function.prototype.toString.call(constructor) === Function.prototype.toString.call(Object)
    && constructor.prototype === prototype;
}

export function copyJson(
  value: unknown,
  path = '$',
  ancestors: Set<object> = new Set(),
  label = 'snapshot',
): JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) invalidValue(label, path, 'expected a finite number');
    return value === 0 ? 0 : value;
  }
  if (typeof value !== 'object') invalidValue(label, path, `unexpected ${typeof value}`);
  if (ancestors.has(value)) invalidValue(label, path, 'circular reference');
  const array = Array.isArray(value);
  if (!array && !isPlainRecord(value)) {
    invalidValue(label, path, 'expected a plain object');
  }

  ancestors.add(value);
  try {
    const keys = Reflect.ownKeys(value);
    if (array && keys.length !== value.length + 1) {
      invalidValue(label, path, 'expected a dense array with no extra properties');
    }
    const copy: JsonValue[] | Record<string, JsonValue> = array ? [] : {};
    for (const key of keys) {
      if (typeof key !== 'string') invalidValue(label, path, `unexpected symbol key ${String(key)}`);
      if (array && key === 'length') continue;
      const index = Number(key);
      const arrayIndex = array && Number.isInteger(index) && index >= 0 && index < value.length && String(index) === key;
      const propertyPath = arrayIndex ? `${path}[${key}]` : /^[A-Za-z_$][\w$]*$/.test(key)
        ? `${path}.${key}` : `${path}[${JSON.stringify(key)}]`;
      const property = Object.getOwnPropertyDescriptor(value, key);
      if ((array && !arrayIndex) || !property?.enumerable || !('value' in property)) {
        invalidValue(label, propertyPath, 'expected an enumerable JSON data property');
      }
      const item = copyJson(property.value, propertyPath, ancestors, label);
      Object.defineProperty(copy, key, { value: item, enumerable: true, writable: true, configurable: true });
    }
    return copy;
  } finally {
    ancestors.delete(value);
  }
}

function sortKeys(value: JsonValue): JsonValue {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(sortKeys);
  const record = value as Record<string, JsonValue>;
  const sorted: Record<string, JsonValue> = {};
  for (const key of Object.keys(record).sort()) {
    sorted[key] = sortKeys(record[key]);
  }
  return sorted;
}

export function formatCanonicalJson(value: unknown): string {
  const checked = copyJson(value, '$', new Set(), 'JSON');
  return JSON.stringify(sortKeys(checked), null, 2) + '\n';
}
