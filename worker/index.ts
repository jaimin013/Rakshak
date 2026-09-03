import { createServer } from 'node:http';
import PgBoss from 'pg-boss';
import { createDb } from '@/db/pool';
import { runMerkleCheckpoint } from './jobs/merkle-checkpoint';
import { outboxBacklog, runOutboxPublish } from './jobs/outbox-publish';
import { runOcr, type OcrJobData } from './jobs/ocr';
import { runEmbed, type EmbedJobData } from './jobs/embed';
import { runReindexSweep, stuckCount, unindexedCount } from './jobs/reindex-sweep';
import { runDeadlineSweep } from './jobs/deadline-sweep';
import { integrityFailureCount, runIntegritySweep } from './jobs/integrity-sweep';

/**
 * The job runner. It is a separate long-lived process on purpose.
 *
 * Work started inside a Next.js request handler dies when the response is sent
 * — which for OCR of a 40-page scan means the document silently never becomes
 * searchable. Nothing here is invoked from a request: requests commit an outbox
 * row, and this process turns those into jobs.
 */

export const QUEUES = {
  outboxPublish: 'outbox-publish',
  merkleCheckpoint: 'merkle-checkpoint',
  ocr: 'ocr',
  embed: 'embed',
  reindexSweep: 'reindex-sweep',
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
    // pg-boss keeps its own tables out of the application schema, so a drizzle
    // migration can never collide with the job queue.
    schema: 'pgboss',
    // Exponential backoff, because the dependency that failed a job (Ollama
    // loading a model, the OCR sidecar restarting) is usually back shortly.
    // Retries are still bounded — reindex-sweep is what makes the pipeline
    // converge when the outage outlasts them.
    retryLimit: 5,
    retryDelay: 30,
    retryBackoff: true,
  });

  boss.on('error', (error: Error) => console.error('[worker] pg-boss:', error.message));

  await boss.start();
  for (const queue of Object.values(QUEUES)) {
    await boss.createQueue(queue);
  }

  // --- Transactional outbox -------------------------------------------------
  // The bridge between a request and this process. The upload transaction wrote
  // the outbox row alongside its audit row; this turns it into an OCR job.
  await boss.work(QUEUES.outboxPublish, async () => {
    const result = await runOutboxPublish(db, boss, { ocr: QUEUES.ocr });
    if (result.published > 0) {
      console.log(
        `[outbox] published ${result.published}, dispatched ${result.dispatched} job(s)`,
      );
    }
  });
  await boss.schedule(QUEUES.outboxPublish, '* * * * *');

  // --- OCR ------------------------------------------------------------------
  // Chains into embedding on success: embedding reads the text OCR writes, so
  // the two cannot be enqueued together.
  await boss.work<OcrJobData>(
    QUEUES.ocr,
    { batchSize: 1 },
    async ([job]) => {
      if (!job) return;
      const result = await runOcr(db, job.data);
      console.log(`[ocr] ${job.data.versionId}: ${result.status} — ${result.detail}`);

      if (result.status === 'extracted' && result.pages > 0) {
        await boss.send(QUEUES.embed, { versionId: job.data.versionId } satisfies EmbedJobData);
      }
    },
  );

  // --- Embeddings -----------------------------------------------------------
  await boss.work<EmbedJobData>(
    QUEUES.embed,
    { batchSize: 1 },
    async ([job]) => {
      if (!job) return;
      const result = await runEmbed(db, job.data);
      console.log(`[embed] ${job.data.versionId}: ${result.status} — ${result.detail}`);
    },
  );

  // --- Reindex sweep --------------------------------------------------------
  // The backstop. Reconciles "has extractable content" against "has chunks"
  // and re-enqueues the difference, so a document cannot stay silently
  // unsearchable because a job failed while a dependency was down.
  await boss.work(QUEUES.reindexSweep, async () => {
    const result = await runReindexSweep(db, boss, { ocr: QUEUES.ocr, embed: QUEUES.embed });
    if (result.enqueued > 0) {
      console.log(
        `[reindex] re-enqueued ${result.needingOcr} for OCR, ${result.needingEmbed} for embedding`,
      );
    }
  });
  await boss.schedule(QUEUES.reindexSweep, '*/10 * * * *');

  // --- BNSS statutory clock -------------------------------------------------
  // Hourly, so a transition is dated to the hour. Every change is audited:
  // "became breached at 14:00" is the record a default-bail application turns
  // on, and it cannot be reconstructed later from the current state alone.
  await boss.work(QUEUES.deadlineSweep, async () => {
    const result = await runDeadlineSweep(db);
    if (result.transitioned > 0) {
      console.log(
        `[deadlines] ${result.transitioned} transition(s) across ${result.examined} deadline(s)` +
          (result.breached > 0 ? `, ${result.breached} newly BREACHED` : ''),
      );
    }
  });
  await boss.schedule(QUEUES.deadlineSweep, '0 * * * *');

  // --- Integrity sweep ------------------------------------------------------
  // Re-reads stored objects and recomputes their hashes without being asked.
  // The failure that matters is the one nobody is looking at, and a failure
  // found in court is found too late.
  await boss.work(QUEUES.integritySweep, async () => {
    const result = await runIntegritySweep(db);
    if (result.failed > 0) {
      console.error(
        `[integrity] ${result.failed} of ${result.checked} FAILED: ` +
          result.failures.map((f) => `${f.versionId.slice(0, 8)}=${f.status}`).join(', '),
      );
    }
  });
  await boss.schedule(QUEUES.integritySweep, '30 * * * *');

  // --- Merkle checkpoints ---------------------------------------------------
  await boss.work(QUEUES.merkleCheckpoint, async () => {
    const result = await runMerkleCheckpoint(db, { everyNEvents });
    if (result.signed) console.log(`[checkpoint] ${result.detail}`);
  });
  await boss.schedule(QUEUES.merkleCheckpoint, '*/5 * * * *');

  console.log(`[worker] started; queues: ${Object.values(QUEUES).join(', ')}`);
  console.log(`[worker] checkpoint threshold: ${everyNEvents} events or 5 minutes`);
  console.log(
    `[worker] at start: outbox backlog ${await outboxBacklog(db)}, ` +
      `${await unindexedCount(db)} version(s) not yet searchable, ` +
      `${await stuckCount(db)} needing attention`,
  );

  const port = Number(process.env.WORKER_HEALTH_PORT ?? 8080);
  const server = createServer((req, res) => {
    if (req.url !== '/health') {
      res.writeHead(404).end();
      return;
    }
    void Promise.all([
      outboxBacklog(db),
      unindexedCount(db),
      stuckCount(db),
      integrityFailureCount(db),
    ]).then(([backlog, unindexed, stuck, integrityFailures]) => {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            status: 'up',
            queues: Object.values(QUEUES),
            outboxBacklog: backlog,
            // Awaiting indexing, and expected to get there on its own.
            unindexedVersions: unindexed,
            // Given up on. These need a person, not another retry.
            needsAttention: stuck,
            // Objects that failed re-verification in the last 24 hours.
            integrityFailures,
          }),
        );
    });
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
