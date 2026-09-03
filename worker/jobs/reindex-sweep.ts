import { sql } from 'drizzle-orm';
import type PgBoss from 'pg-boss';
import type { Database } from '@/db/types';

/**
 * Finds documents that should be searchable and are not, and re-enqueues them.
 *
 * This exists because of a real failure observed during Phase 4. The embedding
 * model had not finished downloading when the first embed job ran; pg-boss
 * retried, exhausted its retries, and marked the job failed. Nothing was
 * broken, nothing alerted, and that document would have stayed invisible to
 * search forever — the worst kind of fault in an evidence system, because a
 * search that silently misses a document reads exactly like a search that
 * correctly found nothing.
 *
 * Retries alone do not fix this: any bounded retry eventually gives up, and the
 * outage that caused the failure may outlast it. What fixes it is a periodic
 * reconciliation between two facts already in the database — "this version has
 * extractable content" and "this version has chunks" — which converges no
 * matter how the job failed, how long the dependency was down, or whether the
 * worker was running at all when it happened.
 *
 * It consults `document_indexing` so it does not re-attempt verdicts already
 * reached. A corrupt PDF fails identically on every attempt; without that
 * memory the sweep would re-enqueue it every ten minutes forever, unbounded
 * work that grows with each bad upload and buries the real failures this job
 * exists to catch. Found exactly that way — two malformed test PDFs sat in
 * `retry` and would have done so indefinitely.
 *
 * Safe to run at any time: both handlers are idempotent and skip work already
 * done, so a sweep over a healthy system enqueues nothing.
 */

export interface ReindexSweepResult {
  needingOcr: number;
  needingEmbed: number;
  enqueued: number;
}

/** Formats with an extractable text layer. Audio and video are out of scope. */
const OCR_CAPABLE_SQL = sql`(
  'application/pdf', 'image/png', 'image/jpeg', 'image/tiff', 'image/gif', 'text/plain'
)`;

/**
 * Only sweep versions old enough that the normal path has had its chance —
 * otherwise the sweep races the pipeline it is meant to backstop and enqueues
 * duplicates of work already in flight.
 */
const GRACE_INTERVAL = sql`interval '10 minutes'`;

/**
 * A ceiling on sweep attempts, for failures that are neither clearly transient
 * nor clearly permanent. Past this the version stays visible in
 * `unindexedCount` as something needing a person, rather than consuming the
 * queue indefinitely.
 */
const MAX_ATTEMPTS = 12;

export async function runReindexSweep(
  database: Database,
  boss: PgBoss,
  queues: { ocr: string; embed: string },
  limit = 50,
): Promise<ReindexSweepResult> {
  const missingText = await database.execute<{ id: string }>(sql`
    SELECT dv.id
      FROM document_versions dv
      LEFT JOIN document_indexing di ON di.version_id = dv.id
     WHERE dv.mime_type IN ${OCR_CAPABLE_SQL}
       AND dv.created_at < now() - ${GRACE_INTERVAL}
       AND NOT EXISTS (SELECT 1 FROM document_text dt WHERE dt.version_id = dv.id)
       -- A settled verdict is not retried. UNREADABLE and NO_TEXT_LAYER are
       -- conclusions about immutable bytes: they will not change.
       AND (di.status IS NULL OR di.status = 'PENDING')
       AND coalesce(di.attempts, 0) < ${MAX_ATTEMPTS}
     ORDER BY dv.created_at DESC
     LIMIT ${limit}
  `);

  // Text extracted but never embedded — the exact shape of the failure above.
  const missingChunks = await database.execute<{ id: string }>(sql`
    SELECT dv.id
      FROM document_versions dv
      LEFT JOIN document_indexing di ON di.version_id = dv.id
     WHERE dv.created_at < now() - ${GRACE_INTERVAL}
       AND EXISTS (SELECT 1 FROM document_text dt WHERE dt.version_id = dv.id)
       AND NOT EXISTS (SELECT 1 FROM document_chunks dc WHERE dc.version_id = dv.id)
       AND coalesce(di.attempts, 0) < ${MAX_ATTEMPTS}
     ORDER BY dv.created_at DESC
     LIMIT ${limit}
  `);

  for (const row of missingText.rows) {
    await boss.send(queues.ocr, { versionId: row.id });
  }
  for (const row of missingChunks.rows) {
    await boss.send(queues.embed, { versionId: row.id });
  }

  return {
    needingOcr: missingText.rows.length,
    needingEmbed: missingChunks.rows.length,
    enqueued: missingText.rows.length + missingChunks.rows.length,
  };
}

/**
 * How many stored versions are not yet searchable. Surfaced on the worker's
 * health endpoint so the backlog is observable rather than merely eventual.
 */
export async function unindexedCount(database: Database): Promise<number> {
  const result = await database.execute<{ count: number }>(sql`
    SELECT count(*)::int AS count
      FROM document_versions dv
      LEFT JOIN document_indexing di ON di.version_id = dv.id
     WHERE dv.mime_type IN ${OCR_CAPABLE_SQL}
       AND NOT EXISTS (SELECT 1 FROM document_chunks dc WHERE dc.version_id = dv.id)
       AND coalesce(di.status, 'PENDING') NOT IN ('UNREADABLE', 'NO_TEXT_LAYER')
  `);
  return result.rows[0]?.count ?? 0;
}

/** Versions the pipeline has given up on. These need a person, not a retry. */
export async function stuckCount(database: Database): Promise<number> {
  const result = await database.execute<{ count: number }>(sql`
    SELECT count(*)::int AS count
      FROM document_indexing
     WHERE status = 'UNREADABLE' OR attempts >= ${MAX_ATTEMPTS}
  `);
  return result.rows[0]?.count ?? 0;
}
