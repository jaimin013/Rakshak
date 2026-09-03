import { eq, sql } from 'drizzle-orm';
import { documentIndexing, documentText, documentVersions, documents } from '@/db/schema';
import { getOriginalBytes } from '@/lib/storage/cas';
import { extractText, OcrUnreadableError } from '@/lib/ocr/client';
import type { Database } from '@/db/types';

/**
 * Text extraction.
 *
 * Runs here rather than in the upload request because a 40-page scan takes
 * minutes: work started in a request handler dies when the response is sent,
 * and the document would silently never become searchable.
 *
 * `document_text` is derived data — a conclusion about the object, not the
 * object — so it is mutable and re-runnable. The original bytes it reads are
 * not, and are fetched by pinned version id, so a re-run years later sees
 * exactly what was filed.
 */

export interface OcrJobData {
  versionId: string;
}

export interface OcrJobResult {
  status: 'extracted' | 'skipped' | 'no_text' | 'unreadable';
  pages: number;
  characters: number;
  engine: string | null;
  detail: string;
}

/** Formats OCR can read. Audio and video are transcription, a different job. */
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
    await recordState(database, version.id, {
      status: 'NO_TEXT_LAYER',
      lastError: null,
      pageCount: 0,
    });
    return {
      status: 'no_text',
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
    // Transient by assumption: the object may be unreachable rather than gone,
    // and /api/verify is what adjudicates OBJECT_MISSING. Throwing lets the
    // job retry rather than recording a verdict this job is not entitled to.
    throw new Error(`object unreadable at ${version.objectKey}`);
  }

  let result;
  try {
    result = await extractText(bytes, version.mimeType, version.id);
  } catch (error) {
    if (error instanceof OcrUnreadableError) {
      // A property of the bytes, and the bytes are immutable — so this answer
      // will not change. Recorded as final so pg-boss stops retrying and
      // reindex-sweep stops re-enqueueing it every ten minutes forever.
      await recordState(database, version.id, {
        status: 'UNREADABLE',
        lastError: error.message.slice(0, 500),
        pageCount: 0,
      });
      return {
        status: 'unreadable',
        pages: 0,
        characters: 0,
        engine: null,
        detail: error.message,
      };
    }
    // Anything else may pass: rethrow so the job retries and, if the outage
    // outlasts the retries, the sweep picks it up later.
    await bumpAttempts(database, version.id, (error as Error).message);
    throw error;
  }

  const pages = result.pages.filter((page) => page.content.trim().length > 0);

  if (pages.length === 0) {
    await recordState(database, version.id, {
      status: 'NO_TEXT_LAYER',
      lastError: null,
      engine: result.engine,
      pageCount: 0,
    });
    return {
      status: 'no_text',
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

  await recordState(database, version.id, {
    status: 'EXTRACTED',
    lastError: null,
    engine: result.engine,
    pageCount: pages.length,
  });

  return {
    status: 'extracted',
    pages: pages.length,
    characters: pages.reduce((sum, page) => sum + page.content.length, 0),
    engine: result.engine,
    detail: `${pages.length} page(s) via ${result.engine}`,
  };
}

interface StateUpdate {
  status: 'PENDING' | 'EXTRACTED' | 'INDEXED' | 'NO_TEXT_LAYER' | 'UNREADABLE';
  lastError: string | null;
  engine?: string | null;
  pageCount?: number;
  chunkCount?: number;
}

export async function recordState(
  database: Database,
  versionId: string,
  update: StateUpdate,
): Promise<void> {
  await database
    .insert(documentIndexing)
    .values({
      versionId,
      status: update.status,
      attempts: 1,
      lastError: update.lastError,
      engine: update.engine ?? null,
      pageCount: update.pageCount ?? 0,
      chunkCount: update.chunkCount ?? 0,
    })
    .onConflictDoUpdate({
      target: documentIndexing.versionId,
      set: {
        status: update.status,
        attempts: sql`${documentIndexing.attempts} + 1`,
        lastError: update.lastError,
        ...(update.engine !== undefined ? { engine: update.engine } : {}),
        ...(update.pageCount !== undefined ? { pageCount: update.pageCount } : {}),
        ...(update.chunkCount !== undefined ? { chunkCount: update.chunkCount } : {}),
        updatedAt: new Date(),
      },
    });
}

async function bumpAttempts(
  database: Database,
  versionId: string,
  error: string,
): Promise<void> {
  await database
    .insert(documentIndexing)
    .values({ versionId, status: 'PENDING', attempts: 1, lastError: error.slice(0, 500) })
    .onConflictDoUpdate({
      target: documentIndexing.versionId,
      set: {
        attempts: sql`${documentIndexing.attempts} + 1`,
        lastError: error.slice(0, 500),
        updatedAt: new Date(),
      },
    });
}
