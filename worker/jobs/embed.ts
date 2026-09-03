import { asc, eq, sql } from 'drizzle-orm';
import { documentChunks, documentText } from '@/db/schema';
import { recordState } from './ocr';
import { chunkPages } from '@/lib/ai/chunk';
import { embedTexts, toVectorLiteral } from '@/lib/ai/embeddings';
import type { Database } from '@/db/types';

/**
 * Chunk and embed extracted text.
 *
 * Runs after OCR, on the text rather than the object. Like `document_text`,
 * `document_chunks` is derived data: it can be rebuilt from the original at any
 * time, which is what makes changing the chunking strategy or the embedding
 * model an operation rather than a data loss.
 */

export interface EmbedJobData {
  versionId: string;
}

export interface EmbedJobResult {
  status: 'embedded' | 'skipped';
  chunks: number;
  detail: string;
}

/**
 * Batch size for the embedding call.
 *
 * Deliberately modest: the target machine is CPU-only, and a batch of 200 makes
 * a single job hold the model for minutes while nothing else can run. Sixteen
 * keeps each call short enough that the queue stays responsive.
 */
const EMBED_BATCH = 16;

export async function runEmbed(database: Database, data: EmbedJobData): Promise<EmbedJobResult> {
  const [existing] = await database
    .select({ count: sql<number>`count(*)::int` })
    .from(documentChunks)
    .where(eq(documentChunks.versionId, data.versionId));

  if ((existing?.count ?? 0) > 0) {
    return {
      status: 'skipped',
      chunks: existing?.count ?? 0,
      detail: 'already embedded',
    };
  }

  const pages = await database
    .select({ pageNo: documentText.pageNo, content: documentText.content })
    .from(documentText)
    .where(eq(documentText.versionId, data.versionId))
    .orderBy(asc(documentText.pageNo));

  if (pages.length === 0) {
    return { status: 'skipped', chunks: 0, detail: 'no extracted text to embed' };
  }

  const chunks = chunkPages(pages);
  if (chunks.length === 0) {
    return { status: 'skipped', chunks: 0, detail: 'text produced no chunks' };
  }

  for (let offset = 0; offset < chunks.length; offset += EMBED_BATCH) {
    const batch = chunks.slice(offset, offset + EMBED_BATCH);
    const vectors = await embedTexts(batch.map((chunk) => chunk.content));

    await database.insert(documentChunks).values(
      batch.map((chunk, index) => {
        const vector = vectors[index];
        if (!vector) throw new Error(`no embedding for chunk ${chunk.chunkNo}`);
        return {
          versionId: data.versionId,
          pageNo: chunk.pageNo,
          chunkNo: chunk.chunkNo,
          content: chunk.content,
          embedding: sql`${toVectorLiteral(vector)}::vector`,
        };
      }),
    );
  }

  await recordState(database, data.versionId, {
    status: 'INDEXED',
    lastError: null,
    pageCount: pages.length,
    chunkCount: chunks.length,
  });

  return {
    status: 'embedded',
    chunks: chunks.length,
    detail: `${chunks.length} chunk(s) across ${pages.length} page(s)`,
  };
}
