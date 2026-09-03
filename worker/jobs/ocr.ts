import { eq, sql } from 'drizzle-orm';
import { documentText, documentVersions, documents } from '@/db/schema';
import { getOriginalBytes } from '@/lib/storage/cas';
import { extractText, OcrUnavailableError } from '@/lib/ocr/client';
import type { Database } from '@/db/types';

/**
 * Text extraction.
 *
 * Runs here rather than in the upload request because a 40-page scan takes
 * minutes: work started in a request handler dies when the response is sent,
 * and the document would silently never become searchable.
 *
 * `document_text` is derived data — a conclusion about the object, not the
 * object — so it is mutable and re-runnable. The original bytes it was read
 * from are not, and are fetched by pinned version id so a re-run years later
 * reads exactly what was filed.
 */

export interface OcrJobData {
  versionId: string;
}

export interface OcrJobResult {
  status: 'extracted' | 'skipped' | 'unavailable';
  pages: number;
  characters: number;
  engine: string | null;
  detail: string;
}

/** Formats OCR cannot read. Audio and video are transcription, not this job. */
const OCR_CAPABLE = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/tiff',
  'image/gif',
  'text/plain',
]);

export async function runOcr(database: Database, data: OcrJobData): Promise<OcrJobResult> {
  const [version] = await database
    .select({
      id: documentVersions.id,
      objectKey: documentVersions.objectKey,
      objectVersionId: documentVersions.objectVersionId,
      mimeType: documentVersions.mimeType,
      title: documents.title,
    })
    .from(documentVersions)
    .innerJoin(documents, eq(documentVersions.documentId, documents.id))
    .where(eq(documentVersions.id, data.versionId))
    .limit(1);

  if (!version) {
    return { status: 'skipped', pages: 0, characters: 0, engine: null, detail: 'no such version' };
  }

  if (!OCR_CAPABLE.has(version.mimeType)) {
    return {
      status: 'skipped',
      pages: 0,
      characters: 0,
      engine: null,
      detail: `${version.mimeType} carries no extractable text layer`,
    };
  }

  const [existing] = await database
    .select({ count: sql<number>`count(*)::int` })
    .from(documentText)
    .where(eq(documentText.versionId, version.id));
  if ((existing?.count ?? 0) > 0) {
    return {
      status: 'skipped',
      pages: existing?.count ?? 0,
      characters: 0,
      engine: null,
      detail: 'text already extracted',
    };
  }

  const bytes = await getOriginalBytes(version.objectKey, version.objectVersionId);
  if (!bytes) {
    return {
      status: 'skipped',
      pages: 0,
      characters: 0,
      engine: null,
      detail: `object missing at ${version.objectKey}`,
    };
  }

  let result;
  try {
    result = await extractText(bytes, version.mimeType, `${version.id}`);
  } catch (error) {
    if (error instanceof OcrUnavailableError) {
      // Thrown, not swallowed: pg-boss retries, and a document that failed to
      // index must not be quietly treated as one containing no text.
      throw error;
    }
    throw error;
  }

  const pages = result.pages.filter((page) => page.content.trim().length > 0);
  if (pages.length === 0) {
    return {
      status: 'extracted',
      pages: 0,
      characters: 0,
      engine: result.engine,
      detail: 'no text found — likely a photograph or a blank scan',
    };
  }

  await database.insert(documentText).values(
    pages.map((page) => ({
      versionId: version.id,
      pageNo: page.pageNo,
      content: page.content,
      lang: page.lang,
    })),
  );

  return {
    status: 'extracted',
    pages: pages.length,
    characters: pages.reduce((sum, page) => sum + page.content.length, 0),
    engine: result.engine,
    detail: `${pages.length} page(s) via ${result.engine}`,
  };
}
