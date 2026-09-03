import { isNull, sql } from 'drizzle-orm';
import type PgBoss from 'pg-boss';
import { outbox } from '@/db/schema';
import type { Database } from '@/db/types';

const BATCH_SIZE = 100;

/**
 * Drains the transactional outbox and turns its rows into jobs.
 *
 * This is how an upload reaches the worker. The upload transaction cannot
 * enqueue a pg-boss job directly — pg-boss holds its own pool, so that write
 * would land outside the transaction and could describe an upload that then
 * rolled back, or be lost when the process died a millisecond later. Instead
 * the transaction writes an outbox row alongside the audit row (invariant 4,
 * enforced by audit_events.outbox_id NOT NULL), and this job dispatches it
 * afterwards.
 *
 * The consequence is at-least-once delivery: a crash between enqueueing and
 * marking the row published replays it. Every handler is therefore idempotent —
 * `runOcr` and `runEmbed` both check for existing rows and skip.
 *
 * `FOR UPDATE SKIP LOCKED` lets several workers drain in parallel without
 * blocking each other or handing one row to two of them.
 *
 * No message broker: Postgres is the queue at this scale, and this function is
 * the only thing that would change if that stopped being true.
 */

interface OutboxRow extends Record<string, unknown> {
  id: string;
  topic: string;
  aggregate_id: string;
  payload: Record<string, unknown>;
}

export interface DispatchTarget {
  queue: string;
  data: Record<string, unknown>;
}

/**
 * Which job a topic produces. Ingest emits `audit.document_upload`, which
 * starts the OCR pipeline; embedding is chained from OCR's completion rather
 * than raced against it here, since it needs the text OCR writes.
 */
export function dispatchFor(row: OutboxRow, queues: { ocr: string }): DispatchTarget | null {
  switch (row.topic) {
    case 'audit.document_upload':
    case 'audit.document_version_create': {
      const versionId = row.payload['versionId'];
      if (typeof versionId !== 'string') return null;
      return { queue: queues.ocr, data: { versionId } };
    }
    default:
      // Most audit events are recorded for the log's sake and start no work.
      return null;
  }
}

export async function runOutboxPublish(
  database: Database,
  boss: PgBoss,
  queues: { ocr: string },
): Promise<{ published: number; dispatched: number }> {
  const claimed = await database.transaction(async (tx) => {
    const rows = await tx.execute<OutboxRow>(sql`
      SELECT id, topic, aggregate_id, payload FROM outbox
       WHERE published_at IS NULL
       ORDER BY created_at ASC
       LIMIT ${BATCH_SIZE}
       FOR UPDATE SKIP LOCKED
    `);
    return rows.rows;
  });

  if (claimed.length === 0) return { published: 0, dispatched: 0 };

  let dispatched = 0;
  const publishedIds: string[] = [];

  for (const row of claimed) {
    const target = dispatchFor(row, queues);
    if (target) {
      // Enqueued before the row is marked published, so a crash here replays
      // rather than loses. Handlers absorb the duplicate.
      await boss.send(target.queue, target.data);
      dispatched += 1;
    }
    publishedIds.push(row.id);
  }

  await database.execute(sql`
    UPDATE outbox
       SET published_at = now(), attempts = attempts + 1
     WHERE id = ANY(${sql`ARRAY[${sql.join(
       publishedIds.map((id) => sql`${id}`),
       sql`, `,
     )}]::uuid[]`})
  `);

  return { published: publishedIds.length, dispatched };
}

/** Rows still awaiting publication. Surfaced on /api/health. */
export async function outboxBacklog(database: Database): Promise<number> {
  const [row] = await database
    .select({ count: sql<number>`count(*)::int` })
    .from(outbox)
    .where(isNull(outbox.publishedAt));
  return row?.count ?? 0;
}
