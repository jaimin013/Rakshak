import PgBoss from 'pg-boss';
import { createDb } from '@/db/pool';
import { runReindexSweep, unindexedCount } from '@/worker/jobs/reindex-sweep';

/**
 * Runs the reindex sweep once, immediately.
 *
 * The worker runs this every ten minutes on its own; this is the operator's
 * version for when a dependency has just come back and waiting is pointless.
 */
async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');

  const { db, pool } = createDb(url);
  const boss = new PgBoss({ connectionString: url, schema: 'pgboss' });
  await boss.start();

  try {
    console.log(`before: ${await unindexedCount(db)} version(s) not yet searchable`);
    const result = await runReindexSweep(db, boss, { ocr: 'ocr', embed: 'embed' });
    console.log(
      `enqueued: ${result.needingOcr} for OCR, ${result.needingEmbed} for embedding`,
    );
    if (result.enqueued === 0) console.log('nothing to repair');
  } finally {
    await boss.stop({ graceful: false });
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
