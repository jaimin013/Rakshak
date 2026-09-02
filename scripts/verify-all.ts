import { asc, eq } from 'drizzle-orm';
import { createDb } from '@/db/pool';
import { documentVersions, documents } from '@/db/schema';
import { verifyVersion, type IntegrityStatus } from '@/lib/verify';
import { verifyAuditChain, latestCheckpoint } from '@/lib/audit/checkpoint';

/**
 * Re-reads every stored object, recomputes its hash, and reports a deterministic
 * state for each. Exits non-zero if anything is not VERIFIED, so it can be run
 * from cron or CI as a genuine integrity alarm rather than as a report nobody
 * reads.
 */
async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');

  const { pool, db } = createDb(url);
  try {
    const chain = await verifyAuditChain(db);
    const checkpoint = await latestCheckpoint(db);

    console.log('Audit log');
    console.log(`  ${chain.status}: ${chain.detail}`);
    if (checkpoint) {
      console.log(`  root      ${checkpoint.rootHash}`);
      console.log(`  signed    ${checkpoint.signedAt.toISOString()} by ${checkpoint.keyId}`);
      console.log(`  algorithm ${checkpoint.algorithm}`);
      console.log(
        `  anchored  ${checkpoint.anchorRef ?? 'locally signed only — not externally anchored'}`,
      );
    }
    if (chain.eventsSinceCheckpoint > 0) {
      console.log(`  ${chain.eventsSinceCheckpoint} event(s) recorded since, not yet attested`);
    }

    const versions = await db
      .select({ id: documentVersions.id, title: documents.title, versionNo: documentVersions.versionNo })
      .from(documentVersions)
      .innerJoin(documents, eq(documentVersions.documentId, documents.id))
      .orderBy(asc(documentVersions.createdAt));

    console.log(`\nStored objects (${versions.length})`);

    const tally = new Map<IntegrityStatus, number>();
    for (const version of versions) {
      const result = await verifyVersion(db, version.id);
      if (!result) continue;

      tally.set(result.status, (tally.get(result.status) ?? 0) + 1);
      const mark = result.status === 'VERIFIED' ? '✓' : '✗';
      console.log(`  ${mark} ${result.status.padEnd(18)} v${version.versionNo}  ${version.title}`);

      if (result.status !== 'VERIFIED') {
        for (const check of result.checks.filter((c) => !c.passed)) {
          console.log(`      ${check.name}: ${check.detail}`);
        }
      }
    }

    console.log('\nSummary');
    for (const [status, count] of [...tally].sort()) {
      console.log(`  ${status.padEnd(18)} ${count}`);
    }

    const failed = versions.length - (tally.get('VERIFIED') ?? 0);
    if (failed > 0 || chain.status === 'CHECKPOINT_INVALID') {
      console.log(`\n${failed} object(s) did not verify.`);
      process.exitCode = 1;
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
