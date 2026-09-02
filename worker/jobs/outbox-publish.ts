import { asc, isNull, sql } from 'drizzle-orm';
import { outbox } from '@/db/schema';
import type { Database } from '@/db/types';

const BATCH_SIZE = 100;

/**
 * Drains the transactional outbox.
 *
 * The outbox row was committed in the same transaction as the change it
 * describes (invariant 4), so it cannot be lost and it cannot describe a change
 * that was rolled back. Publication happens afterwards and is therefore
 * at-least-once: a crash between publishing and marking leaves the row to be
 * republished, so every consumer must be idempotent.
 *
 * `FOR UPDATE SKIP LOCKED` lets several workers drain in parallel without
 * either blocking each other or handing the same row to two of them.
 *
 * There is no message broker here on purpose. The spec rules out Kafka and
 * friends, and at this scale Postgres is the queue; the shape of this function
 * is what would change if that ever stopped being true, and nothing else.
 */
export async function runOutboxPublish(database: Database): Promise<number> {
  return database.transaction(async (tx) => {
    const claimed = await tx.execute<{ id: string; topic: string }>(sql`
      SELECT id, topic FROM outbox
       WHERE published_at IS NULL
       ORDER BY created_at ASC
       LIMIT ${BATCH_SIZE}
       FOR UPDATE SKIP LOCKED
    `);

    if (claimed.rows.length === 0) return 0;

    const ids = claimed.rows.map((row) => row.id);
    await tx.execute(sql`
      UPDATE outbox
         SET published_at = now(), attempts = attempts + 1
       WHERE id = ANY(${sql`ARRAY[${sql.join(ids.map((id) => sql`${id}`), sql`, `)}]::uuid[]`})
    `);

    return claimed.rows.length;
  });
}

/** Rows still awaiting publication. Surfaced on /api/health. */
export async function outboxBacklog(database: Database): Promise<number> {
  const [row] = await database
    .select({ count: sql<number>`count(*)::int` })
    .from(outbox)
    .where(isNull(outbox.publishedAt))
    .orderBy(asc(outbox.createdAt));
  return row?.count ?? 0;
}
