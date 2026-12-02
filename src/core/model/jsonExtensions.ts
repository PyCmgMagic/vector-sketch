// Preserve inert JSON metadata without trusting it as editor state. Known fields
// always come from the validator; accessors and non-JSON extension values fail.
function objectEntries(value: unknown): [string, unknown][] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return [];
  const proto: unknown = Object.getPrototypeOf(value);
  if (proto !== null && Object.getPrototypeOf(proto) !== null) throw new Error('Non-JSON object');
  return Object.entries(Object.getOwnPropertyDescriptors(value))
    .filter(([, descriptor]) => descriptor.enumerable)
    .map(([key, descriptor]) => {
      if (!('value' in descriptor)) throw new Error('JSON metadata cannot contain accessors');
      return [key, descriptor.value];
    });
}

function arrayItem(value: unknown[], index: number): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
  if (!descriptor || !('value' in descriptor)) throw new Error('JSON arrays require data at every index');
  return descriptor.value;
}

function cloneJson(value: unknown, depth: number): unknown {
  if (depth > 64) throw new Error('JSON metadata is too deeply nested');
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (Array.isArray(value)) return Array.from({ length: value.length }, (_, i) => cloneJson(arrayItem(value, i), depth + 1));
  if (typeof value === 'object') {
    return Object.fromEntries(objectEntries(value)
      .filter(([, item]) => item !== undefined)
      .map(([key, item]) => [key, cloneJson(item, depth + 1)]));
  }
  throw new Error('Extension fields must contain JSON data');
}

export function preserveJsonExtensions<T>(raw: unknown, validated: T, depth = 0): T {
  if (depth > 64) throw new Error('Document is too deeply nested');
  if (Array.isArray(validated)) {
    const original = Array.isArray(raw) ? raw : [];
    return validated.map((item, i) => preserveJsonExtensions(arrayItem(original, i), item, depth + 1)) as T;
  }
  if (typeof validated !== 'object' || validated === null) return validated;
  const original = new Map(objectEntries(raw));
  const known = objectEntries(validated);
  const keys = new Set(known.map(([key]) => key));
  return Object.fromEntries([
    ...[...original].filter(([key, item]) => !keys.has(key) && item !== undefined)
      .map(([key, item]) => [key, cloneJson(item, depth + 1)]),
    ...known.map(([key, item]) => [key, preserveJsonExtensions(original.get(key), item, depth + 1)]),
  ]) as T;
}
