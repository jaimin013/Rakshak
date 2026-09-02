import { createServer } from 'node:http';
import PgBoss from 'pg-boss';
import { createDb } from '@/db/pool';
import { runMerkleCheckpoint } from './jobs/merkle-checkpoint';
import { runOutboxPublish } from './jobs/outbox-publish';

/**
 * The job runner. It is a separate long-lived process on purpose.
 *
 * Work started inside a Next.js request handler dies when the response is sent
 * — which for OCR of a 40-page scan means the document silently never becomes
 * searchable. Nothing here is invoked from a request: requests enqueue, this
 * process executes.
 */

export const QUEUES = {
  outboxPublish: 'outbox-publish',
  merkleCheckpoint: 'merkle-checkpoint',
  ocr: 'ocr',
  embed: 'embed',
  deadlineSweep: 'deadline-sweep',
  integritySweep: 'integrity-sweep',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is required');

  const everyNEvents = Number(process.env.CHECKPOINT_EVERY_N_EVENTS ?? 50);
  const { pool, db } = createDb(connectionString);

  const boss = new PgBoss({
    connectionString,
    // pg-boss keeps its own tables out of the application schema, so a
    // drizzle migration can never collide with the job queue.
    schema: 'pgboss',
  });

  boss.on('error', (error: Error) => console.error('[worker] pg-boss:', error.message));

  await boss.start();
  for (const queue of Object.values(QUEUES)) {
    await boss.createQueue(queue);
  }

  // --- Merkle checkpoints ---------------------------------------------------
  // Every five minutes, or sooner when the log has grown past the threshold.
  await boss.work(QUEUES.merkleCheckpoint, async () => {
    const result = await runMerkleCheckpoint(db, { everyNEvents });
    if (result.signed) console.log(`[merkle-checkpoint] ${result.detail}`);
  });
  await boss.schedule(QUEUES.merkleCheckpoint, '*/5 * * * *');

  // --- Transactional outbox -------------------------------------------------
  // The audit row and its outbox row commit together (invariant 4); this drains
  // the outbox afterwards. At-least-once, so consumers must be idempotent.
  await boss.work(QUEUES.outboxPublish, async () => {
    const published = await runOutboxPublish(db);
    if (published > 0) console.log(`[outbox-publish] published ${published} event(s)`);
  });
  await boss.schedule(QUEUES.outboxPublish, '* * * * *');

  console.log(`[worker] started; queues: ${Object.values(QUEUES).join(', ')}`);
  console.log(`[worker] checkpoint threshold: ${everyNEvents} events or 5 minutes`);

  const port = Number(process.env.WORKER_HEALTH_PORT ?? 8080);
  const server = createServer((req, res) => {
    if (req.url !== '/health') {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ status: 'up', queues: Object.values(QUEUES) }));
  });
  server.listen(port, () => console.log(`[worker] health endpoint on :${port}`));

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`[worker] ${signal} received, draining`);
    server.close();
    await boss.stop({ graceful: true, wait: true });
    await pool.end();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((error: unknown) => {
  console.error('[worker] failed to start:', error);
  process.exit(1);
});
