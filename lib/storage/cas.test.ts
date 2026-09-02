import { describe, expect, it } from 'vitest';
import { objectKeyFor, sha256OfBytes } from './cas';

describe('content addressing', () => {
  it('derives the key from the hash exactly as the CHECK constraint does', () => {
    const sha = 'a94a8fe5ccb19ba61c4c0873d391e987982fbbd3'.padEnd(64, '0');
    expect(objectKeyFor(sha)).toBe(`originals/a9/4a/${sha}`);
  });

  it('refuses anything that is not a lowercase hex sha256', () => {
    expect(() => objectKeyFor('too-short')).toThrow();
    expect(() => objectKeyFor('A'.repeat(64))).toThrow(); // uppercase
    expect(() => objectKeyFor('g'.repeat(64))).toThrow(); // not hex
  });

  it('sends a single changed byte to a different key', () => {
    const original = new TextEncoder().encode('Witness statement, page 1.');
    const tampered = new TextEncoder().encode('Witness statement, page 2.');

    const keyA = objectKeyFor(sha256OfBytes(original));
    const keyB = objectKeyFor(sha256OfBytes(tampered));

    // This is why tampering is structurally impossible rather than forbidden:
    // altered bytes cannot occupy the original's key.
    expect(keyA).not.toBe(keyB);
  });

  it('sends identical bytes to the same key, which is what makes dedup free', () => {
    const a = new TextEncoder().encode('FIR-AHM-2026-000142');
    const b = new TextEncoder().encode('FIR-AHM-2026-000142');
    expect(objectKeyFor(sha256OfBytes(a))).toBe(objectKeyFor(sha256OfBytes(b)));
  });
});
