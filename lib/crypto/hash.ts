import { createHash } from 'node:crypto';

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export function sha256Hex(data: string | Buffer | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

/**
 * Deterministic JSON: object keys sorted, no insignificant whitespace.
 *
 * Audit leaf hashes must be reproducible by a third party months later from the
 * event's fields alone. If the serialisation depended on key insertion order,
 * the same event would hash differently depending on which code path wrote it,
 * and every inclusion proof would be unverifiable.
 *
 * Undefined values are dropped, matching JSON.stringify. NaN and Infinity are
 * rejected rather than silently becoming null.
 */
export function canonicalJson(value: JsonValue): string {
  return JSON.stringify(canonicalise(value));
}

function canonicalise(value: JsonValue): JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new TypeError(`canonicalJson: ${value} is not representable in JSON`);
    }
    return value;
  }

  if (Array.isArray(value)) return value.map(canonicalise);

  const out: Record<string, JsonValue> = {};
  for (const key of Object.keys(value).sort()) {
    const entry = value[key];
    if (entry === undefined) continue;
    out[key] = canonicalise(entry);
  }
  return out;
}
