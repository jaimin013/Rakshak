import { createServer } from 'node:http';
import PgBoss from 'pg-boss';

/**
 * The job runner. It is a separate long-lived process on purpose.
 *
 * Work started inside a Next.js request handler dies when the response is sent
 * — which for OCR of a 40-page scan means the document silently never becomes
 * searchable. Nothing here is invoked from a request; requests enqueue, this
 * process executes.
 *
 * Phase 0 registers the process, the queues and a health endpoint. The job
 * handlers themselves arrive in Phase 3 (merkle-checkpoint, outbox-publish) and
 * Phase 4 (ocr, embed).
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

  const boss = new PgBoss({
    connectionString,
    // pg-boss keeps its own tables out of the application schema, so a
    // `drizzle-kit push` can never collide with the job queue.
    schema: 'pgboss',
    retryLimit: 3,
    retryBackoff: true,
  });

  boss.on('error', (error: Error) => {
    console.error('[worker] pg-boss error:', error.message);
  });

  await boss.start();
  for (const queue of Object.values(QUEUES)) {
    await boss.createQueue(queue);
  }

  console.log(`[worker] started; queues: ${Object.values(QUEUES).join(', ')}`);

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
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((error: unknown) => {
  console.error('[worker] failed to start:', error);
  process.exit(1);
});
