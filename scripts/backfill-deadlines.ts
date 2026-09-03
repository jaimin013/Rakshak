import { asc } from 'drizzle-orm';
import { createDb } from '@/db/pool';
import { cases } from '@/db/schema';
import { backfillCase, listDeadlines } from '@/lib/bnss/deadlines';

/**
 * Creates statutory deadlines for cases registered before the clock existed.
 * Idempotent — the unique index on (case_id, rule_code) makes a re-run a no-op.
 */
async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');

  const { pool, db } = createDb(url);
  try {
    const all = await db
      .select({ id: cases.id, caseNumber: cases.caseNumber })
      .from(cases)
      .orderBy(asc(cases.openedAt));

    for (const record of all) {
      const created = await db.transaction((tx) => backfillCase(tx, record.id));
      const deadlines = await listDeadlines(db, record.id);
      console.log(`${record.caseNumber}: ${created} rule(s) applicable, ${deadlines.length} row(s)`);
      for (const deadline of deadlines) {
        console.log(
          `   ${deadline.status.padEnd(9)} ${deadline.basisSection.padEnd(18)} ` +
            `${deadline.description} (${deadline.daysRemaining}d)`,
        );
      }
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
