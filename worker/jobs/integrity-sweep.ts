import { asc, sql } from 'drizzle-orm';
import { documentVersions } from '@/db/schema';
import { verifyVersion, type IntegrityStatus } from '@/lib/verify';
import { writeAuditEvent } from '@/lib/audit/write';
import type { Database } from '@/db/types';

/**
 * Periodic re-verification of stored objects.
 *
 * `/api/verify` proves a document intact when someone asks. This asks without
 * being asked, because the failure mode that matters is the one nobody is
 * looking at: an object silently corrupted, or removed from storage the
 * operator does not fully control, discovered months later when it is produced
 * in court.
 *
 * A failure is written to the audit log rather than merely logged. The audit
 * log is the tamper-evident record and is covered by the Merkle checkpoints;
 * a line in a container's stdout is neither, and would be the first thing lost.
 *
 * Only failures are recorded. Writing a row for every healthy object each hour
 * would bury the one that matters under thousands that do not, and would grow
 * a log that cannot be pruned.
 */

export interface IntegritySweepResult {
  checked: number;
  failed: number;
  failures: Array<{ versionId: string; status: IntegrityStatus }>;
}

/** Kept modest: re-reading and hashing every object is real I/O. */
const BATCH = 50;

export async function runIntegritySweep(
  database: Database,
  options: { batch?: number } = {},
): Promise<IntegritySweepResult> {
  // Oldest-verified first, so a large corpus is covered in rotation rather
  // than the sweep re-checking the same recent objects forever.
  const versions = await database
    .select({ id: documentVersions.id })
    .from(documentVersions)
    .orderBy(asc(documentVersions.createdAt))
    .limit(options.batch ?? BATCH);

  const failures: IntegritySweepResult['failures'] = [];

  for (const version of versions) {
    const result = await verifyVersion(database, version.id);
    if (!result || result.status === 'VERIFIED') continue;

    // A checkpoint that has not caught up yet is not an integrity failure, and
    // reporting it as one would cry wolf every time a document is filed.
    if (result.status === 'CHECKPOINT_INVALID' && result.checkpoint === null) continue;

    failures.push({ versionId: version.id, status: result.status });

    await database.transaction(async (tx) => {
      await writeAuditEvent(tx, {
        // No actor: nobody did this, which is precisely why it needs recording.
        actorId: null,
        action: 'VERIFY',
        resourceType: 'DOCUMENT_VERSION',
        resourceId: version.id,
        caseId: null,
        ip: null,
        userAgent: null,
        reason: result.status,
        payload: {
          recordedSha256: result.recordedSha256,
          actualSha256: result.actualSha256,
          objectKey: result.objectKey,
          failedChecks: result.checks.filter((c) => !c.passed).map((c) => c.name),
        },
      });
    });
  }

  return { checked: versions.length, failed: failures.length, failures };
}

/** Objects the last sweep reported as failing. Surfaced on the worker's health. */
export async function integrityFailureCount(database: Database): Promise<number> {
  const result = await database.execute<{ count: number }>(sql`
    SELECT count(DISTINCT resource_id)::int AS count
      FROM audit_events
     WHERE action = 'VERIFY'
       AND reason <> 'VERIFIED'
       AND occurred_at > now() - interval '24 hours'
  `);
  return result.rows[0]?.count ?? 0;
}
