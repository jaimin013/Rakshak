import 'server-only';
import { desc, sql } from 'drizzle-orm';
import { db } from '@/db';
import { auditEvents } from '@/db/schema';
import { visibilityPredicate } from '@/lib/authz/predicate';
import { eventsAwaitingCheckpoint, latestCheckpoint, verifyAuditChain } from './checkpoint';
import type { Actor } from '@/lib/authz/types';

export interface AuditRow {
  seq: number;
  actorName: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  caseId: string | null;
  caseNumber: string | null;
  reason: string | null;
  ip: string | null;
  occurredAt: Date;
  leafHash: string;
  /** True once a signed checkpoint covers this event. */
  attested: boolean;
}

/**
 * The audit log, filtered by the same rule as everything else.
 *
 * An audit log is not exempt from invariant 5. An officer who could read every
 * audit row could reconstruct the existence of cases they are not on, the
 * classification of documents they cannot open, and who has been reading a
 * protected witness statement — which is a more complete picture than simply
 * being given the documents.
 *
 * So: case-scoped events are visible only for cases the actor can see, and
 * events with no case (logins, checkpoints) only for the actor themselves. The
 * one exception is deliberate and narrow — an actor always sees rows recording
 * their own actions, including denials, because a person is entitled to know
 * what has been recorded about them.
 */
export async function listAuditEvents(
  actor: Actor,
  options: { caseId?: string; limit?: number } = {},
): Promise<AuditRow[]> {
  const limit = Math.min(options.limit ?? 100, 500);
  const caseFilter = options.caseId
    ? sql`AND a.case_id = ${options.caseId}::uuid`
    : sql``;

  const checkpoint = await latestCheckpoint(db);
  const attestedThrough = checkpoint?.treeSize ?? 0;

  const rows = await db.execute<Omit<AuditRow, 'attested'>>(sql`
    SELECT
      a.seq                                        AS "seq",
      (SELECT u.name FROM users u WHERE u.id = a.actor_id) AS "actorName",
      a.action                                     AS "action",
      a.resource_type                              AS "resourceType",
      a.resource_id                                AS "resourceId",
      a.case_id                                    AS "caseId",
      (SELECT c.case_number FROM cases c WHERE c.id = a.case_id) AS "caseNumber",
      a.reason                                     AS "reason",
      a.ip                                         AS "ip",
      a.occurred_at                                AS "occurredAt",
      a.leaf_hash                                  AS "leafHash"
      FROM audit_events a
     WHERE (
       -- Own actions: a person may always see what was recorded about them.
       a.actor_id = ${actor.id}::uuid
       -- Or a case they are authorised on, by the ordinary predicate.
       OR (
         a.case_id IS NOT NULL
         AND EXISTS (
           SELECT 1 FROM cases c2
            WHERE c2.id = a.case_id
              AND (${visibilityPredicate(actor, sql`c2.id`)})
         )
       )
     )
     ${caseFilter}
     ORDER BY a.seq DESC
     LIMIT ${limit}
  `);

  return rows.rows.map((row) => ({ ...row, attested: row.seq <= attestedThrough }));
}

export interface AuditOverview {
  chainStatus: string;
  chainDetail: string;
  rootHash: string | null;
  treeSize: number | null;
  signedAt: Date | null;
  keyId: string | null;
  awaitingCheckpoint: number;
  externallyAnchored: boolean;
}

/** The header of the audit page: what the log's integrity currently is. */
export async function auditOverview(): Promise<AuditOverview> {
  const [chain, checkpoint, awaiting] = await Promise.all([
    verifyAuditChain(db),
    latestCheckpoint(db),
    eventsAwaitingCheckpoint(db),
  ]);

  return {
    chainStatus: chain.status,
    chainDetail: chain.detail,
    rootHash: checkpoint?.rootHash ?? null,
    treeSize: checkpoint?.treeSize ?? null,
    signedAt: checkpoint?.signedAt ?? null,
    keyId: checkpoint?.keyId ?? null,
    awaitingCheckpoint: awaiting,
    externallyAnchored: checkpoint?.anchorRef != null,
  };
}

/** Counts by action, for the filter chips. */
export async function auditActionCounts(
  actor: Actor,
  caseId?: string,
): Promise<Array<{ action: string; count: number }>> {
  const rows = await listAuditEvents(actor, { caseId, limit: 500 });
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.action, (counts.get(row.action) ?? 0) + 1);

  return [...counts.entries()]
    .map(([action, count]) => ({ action, count }))
    .sort((a, b) => b.count - a.count);
}

export { desc, auditEvents };
