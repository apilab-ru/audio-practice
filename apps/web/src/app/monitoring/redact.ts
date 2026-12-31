/** Match UUIDs, except the song IDs in song addresses. */
const PRIVATE_ID = /(?<!songs\/)\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\b/gi;
const QUERY = /\?[\w.%-]+=[^\s"'#]*/g;
const ELEMENT_TEXT = /\[(?:aria-label|title|alt|name)="[^"]*"\]/g;

/** Match the attributes that hold address parameters or the browser version. */
const PRIVATE_KEY = /^(?:query\..+|(?:url|http)\.query|query_string|user_agent\.original)$/;

/** Keep song IDs, and the build IDs that connect an error to its source map. */
const KEPT_KEY = /(?:^|\.)(?:songId|debug_id|debug_meta)$/;

/** Remove address parameters, private IDs, and element labels from a text. */
export function redactText(text: string): string {
  return text.replace(QUERY, '').replace(PRIVATE_ID, '[id]').replace(ELEMENT_TEXT, '');
}

/** Copy plain monitoring data without private values. */
export function redact<T>(value: T): T {
  if (typeof value === 'string') return redactText(value) as T;

  if (Array.isArray(value)) return value.map((item) => redact(item)) as T;

  if (!isPlainObject(value)) return value;

  const entries = Object.entries(value)
    .filter(([key]) => !PRIVATE_KEY.test(key))
    .map(([key, item]) => [key, KEPT_KEY.test(key) ? item : redact(item)]);

  return Object.fromEntries(entries) as T;
}

/** Exclude class instances, which must keep their identity. */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;

  const prototype: unknown = Object.getPrototypeOf(value);

  return prototype === Object.prototype || prototype === null;
}
