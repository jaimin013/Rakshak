import { env } from '@/lib/env';

/**
 * Client for the Python OCR sidecar.
 *
 * The sidecar holds no credentials, sees no case metadata and cannot reach the
 * database. That containment is deliberate: OCR runs over hostile input
 * (invariant 8), so it gets the smallest blast radius the architecture allows.
 * What comes back is text, and text is data — never instruction.
 */

export interface OcrPage {
  pageNo: number;
  content: string;
  lang: string;
}

export interface OcrResult {
  engine: 'surya' | 'tesseract' | 'pdf-text';
  pages: OcrPage[];
}

/** The sidecar could not be reached, or failed in a way that may pass. Retry. */
export class OcrUnavailableError extends Error {
  constructor(detail: string) {
    super(`OCR sidecar unavailable: ${detail}`);
    this.name = 'OcrUnavailableError';
  }
}

/**
 * The file itself cannot be read — corrupt, truncated, or a format no engine
 * can open. Distinct from OcrUnavailableError because retrying is pointless:
 * the answer is a property of the bytes, and the bytes are immutable.
 */
export class OcrUnreadableError extends Error {
  constructor(detail: string) {
    super(`Document cannot be read: ${detail}`);
    this.name = 'OcrUnreadableError';
  }
}

/** A scan of a long charge sheet is genuinely slow; this is not a hot path. */
const OCR_TIMEOUT_MS = 10 * 60 * 1000;

/**
 * Is this status the sidecar's verdict on the file, or a report of its own
 * trouble?
 *
 * The distinction decides whether retrying can ever help. A 415 says "I cannot
 * read these bytes" — and the bytes are immutable, so the answer is the same on
 * every future attempt. A 503 says "not right now", which may pass.
 *
 * 429 sits on the 4xx side of the range but is about the sidecar's load rather
 * than the file, so it is treated as transient.
 */
export function isAboutTheFile(status: number): boolean {
  if (status === 429) return false;
  return status >= 400 && status < 500;
}

export async function extractText(
  bytes: Uint8Array,
  mimeType: string,
  fileName: string,
  languages: string[] = ['eng', 'hin', 'guj'],
): Promise<OcrResult> {
  const form = new FormData();
  form.append('file', new Blob([bytes as BlobPart], { type: mimeType }), fileName);
  form.append('languages', languages.join(','));

  let response: Response;
  try {
    response = await fetch(`${env().OCR_URL}/ocr`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(OCR_TIMEOUT_MS),
    });
  } catch (error) {
    throw new OcrUnavailableError((error as Error).message);
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    const message = `HTTP ${response.status} ${detail.slice(0, 200)}`;
    throw isAboutTheFile(response.status)
      ? new OcrUnreadableError(message)
      : new OcrUnavailableError(message);
  }

  const body = (await response.json()) as {
    engine: OcrResult['engine'];
    pages: Array<{ page_no: number; content: string; lang: string }>;
  };

  return {
    engine: body.engine,
    pages: body.pages.map((page) => ({
      pageNo: page.page_no,
      content: normaliseText(page.content),
      lang: page.lang,
    })),
  };
}

/**
 * Unicode bidirectional control characters.
 *
 * These matter more than they look. U+202E RIGHT-TO-LEFT OVERRIDE and its
 * relatives make text *render* in an order that differs from its byte order,
 * so a passage can display to a reader as an exoneration while indexing and
 * hashing as an accusation — or the reverse. In a legal record that is an
 * attack, not a formatting quirk.
 */
const BIDI_CONTROLS = /[\u202A-\u202E\u2066-\u2069\u200E\u200F\u061C]/g;

/** C0 and C1 control codes, except tab (\u0009) and newline (\u000A). */
const CONTROL_CODES = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g;

/**
 * Normalises extracted text for storage and indexing.
 *
 * Only characters that cannot appear in a document a person can read are
 * removed. Nothing else is stripped: language, spelling, and even
 * instruction-shaped sentences survive verbatim, because a document that
 * *quotes* an instruction is evidence. Neutralising that is the job of the
 * prompt boundary in lib/rag, not of the ingest pipeline.
 */
export function normaliseText(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(BIDI_CONTROLS, '')
    .replace(CONTROL_CODES, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function ocrHealth(): Promise<{ ok: boolean; engines: string[] }> {
  try {
    const response = await fetch(`${env().OCR_URL}/health`, {
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return { ok: false, engines: [] };
    const body = (await response.json()) as { engines?: Record<string, boolean> };
    const engines = Object.entries(body.engines ?? {})
      .filter(([, available]) => available)
      .map(([name]) => name);
    return { ok: engines.length > 0, engines };
  } catch {
    return { ok: false, engines: [] };
  }
}
