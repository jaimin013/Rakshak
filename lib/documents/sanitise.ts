/**
 * Invariant 8: uploaded files are hostile input.
 *
 * Two separate concerns, often confused:
 *
 *   Active content — a PDF's JavaScript, embedded launch actions, SVG scripts.
 *   These are stripped here, at ingest, before the bytes are hashed. The hash
 *   must be of what the system actually holds, not of something that was later
 *   modified, so this is the only point where the bytes may change at all.
 *
 *   Prompt injection — instructions written into the document text, aimed at
 *   the assistant. Nothing is stripped for that; text is neutralised at the
 *   prompt boundary in lib/rag (Phase 6), because a document that *quotes* an
 *   instruction is evidence and must survive intact.
 *
 * Where a file is left byte-identical, `sanitisedFrom` is null and the stored
 * object is the original upload exactly.
 */

const MAGIC = {
  pdf: [0x25, 0x50, 0x44, 0x46], // %PDF
  png: [0x89, 0x50, 0x4e, 0x47],
  jpeg: [0xff, 0xd8, 0xff],
  gif: [0x47, 0x49, 0x46, 0x38],
} as const;

export interface SanitisedUpload {
  bytes: Uint8Array;
  mimeType: string;
  /** The declared type, when it was overridden. Null when nothing changed. */
  sanitisedFrom: string | null;
}

export class UnsupportedUploadError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = 'UnsupportedUploadError';
  }
}

/**
 * Types accepted for storage. SVG is deliberately absent: it is a script host
 * wearing an image's name, and there is no reason for an evidence record to be
 * one. Convert it to PNG before upload if it is genuinely needed.
 */
const ACCEPTED = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/tiff',
  'image/gif',
  'audio/mpeg',
  'audio/wav',
  'audio/x-wav',
  'audio/mp4',
  'audio/ogg',
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'text/plain',
]);

export function sanitiseUpload(
  bytes: Uint8Array,
  declaredMimeType: string,
  fileName: string,
): SanitisedUpload {
  if (bytes.byteLength === 0) throw new UnsupportedUploadError('the file is empty');

  const detected = detectMimeType(bytes) ?? declaredMimeType;
  if (!ACCEPTED.has(detected)) {
    throw new UnsupportedUploadError(
      `${fileName}: ${detected} is not an accepted evidence format`,
    );
  }

  // A file whose magic bytes contradict its declared type is recorded with the
  // detected type. Trusting the client's Content-Type is how a .pdf that is
  // really an HTML page ends up rendered.
  const sanitisedFrom = detected === declaredMimeType ? null : declaredMimeType;

  if (detected === 'application/pdf') {
    const stripped = stripPdfActiveContent(bytes);
    if (stripped) {
      return { bytes: stripped, mimeType: detected, sanitisedFrom: sanitisedFrom ?? 'pdf-active-content' };
    }
  }

  return { bytes, mimeType: detected, sanitisedFrom };
}

function detectMimeType(bytes: Uint8Array): string | null {
  const startsWith = (magic: readonly number[]): boolean =>
    magic.every((byte, index) => bytes[index] === byte);

  if (startsWith(MAGIC.pdf)) return 'application/pdf';
  if (startsWith(MAGIC.png)) return 'image/png';
  if (startsWith(MAGIC.jpeg)) return 'image/jpeg';
  if (startsWith(MAGIC.gif)) return 'image/gif';
  return null;
}

/**
 * Neutralises PDF action dictionaries by renaming the keys that trigger them.
 *
 * This is intentionally a byte-level rename rather than a full PDF rewrite: it
 * preserves the object offsets in the cross-reference table, so the file stays
 * valid and every page renders exactly as it did. A structural rewrite would
 * change how the document looks, which for evidence is not an acceptable trade.
 *
 * Returns null when the file contained no active content, so the original bytes
 * are stored untouched in the common case.
 */
function stripPdfActiveContent(bytes: Uint8Array): Uint8Array | null {
  // Same byte length as the key it replaces, so offsets are preserved.
  const replacements: Array<[string, string]> = [
    ['/JavaScript', '/XXXXXXXXXXX'],
    ['/JS', '/XX'],
    ['/Launch', '/XXXXXX'],
    ['/EmbeddedFile', '/XXXXXXXXXXXX'],
    ['/OpenAction', '/XXXXXXXXXX'],
    ['/AA', '/XX'],
  ];

  let modified = false;
  const out = new Uint8Array(bytes);

  for (const [needle, replacement] of replacements) {
    const needleBytes = new TextEncoder().encode(needle);
    const replacementBytes = new TextEncoder().encode(replacement);

    for (let i = 0; i <= out.length - needleBytes.length; i += 1) {
      let matches = true;
      for (let j = 0; j < needleBytes.length; j += 1) {
        if (out[i + j] !== needleBytes[j]) {
          matches = false;
          break;
        }
      }
      if (!matches) continue;

      // `/AA` must not match inside `/AAPL` or similar: the next byte has to
      // end the name token.
      const next = out[i + needleBytes.length];
      if (next !== undefined && isNameChar(next)) continue;

      out.set(replacementBytes, i);
      modified = true;
    }
  }

  return modified ? out : null;
}

function isNameChar(byte: number): boolean {
  return (
    (byte >= 0x41 && byte <= 0x5a) || // A-Z
    (byte >= 0x61 && byte <= 0x7a) || // a-z
    (byte >= 0x30 && byte <= 0x39) // 0-9
  );
}
