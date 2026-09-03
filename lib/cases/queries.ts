import 'server-only';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { db } from '@/db';
import { caseMembers, cases, documents, users } from '@/db/schema';
import { visibilityPredicate } from '@/lib/authz/predicate';
import type { Actor } from '@/lib/authz/types';

/**
 * Correlated subqueries below write their outer references as explicit
 * qualified identifiers — `"cases"."id"` — rather than interpolating the
 * Drizzle column.
 *
 * This is not style. Interpolating `${cases.id}` renders as the bare `"id"`
 * when the outer query has a single table, and inside a subquery over
 * `documents d` that bare name binds to `d.id`. The condition silently becomes
 * `d.case_id = d.id`, which is never true, and every count returns zero. It is
 * a correctness bug that produces a plausible number rather than an error:
 * found only by noticing a case list reporting "0 documents" beside a case
 * holding nine.
 */

export interface CaseSummary {
  id: string;
  caseNumber: string;
  firId: string;
  title: string;
  policeStation: string;
  jurisdiction: string;
  status: string;
  offenceSections: string[];
  maxPunishmentYears: number;
  openedAt: Date;
  documentCount: number;
  role: string | null;
}

/**
 * Invariant 5: the visibility predicate is inside this query, not applied to
 * its results.
 *
 * The document count is computed over the same predicate, so a case shows the
 * number of documents *this actor* may see — never the true total, which would
 * disclose the existence of records above their clearance.
 */
export async function listCases(actor: Actor): Promise<CaseSummary[]> {
  const predicate = visibilityPredicate(actor, sql`"cases"."id"`);

  return db
    .select({
      id: cases.id,
      caseNumber: cases.caseNumber,
      firId: cases.firId,
      title: cases.title,
      policeStation: cases.policeStation,
      jurisdiction: cases.jurisdiction,
      status: cases.status,
      offenceSections: cases.offenceSections,
      maxPunishmentYears: cases.maxPunishmentYears,
      openedAt: cases.openedAt,
      documentCount: sql<number>`(
        SELECT count(*)::int FROM documents d
         WHERE d.case_id = "cases"."id"
           AND d.status <> 'INGESTING'
           AND (${visibilityPredicate(actor, sql`d.case_id`, sql`d.classification`)})
      )`,
      role: sql<string | null>`(
        SELECT cm.role FROM case_members cm
         WHERE cm.case_id = "cases"."id" AND cm.user_id = ${actor.id}::uuid
           AND cm.unassigned_at IS NULL
         LIMIT 1
      )`,
    })
    .from(cases)
    .where(predicate)
    .orderBy(desc(cases.openedAt));
}

export interface CaseDetail extends CaseSummary {
  createdByName: string;
  members: Array<{ userId: string; name: string; role: string; rank: string }>;
}

/** Returns null when the case does not exist *or* the actor may not see it —
 *  deliberately the same answer, so a 404 does not confirm existence. */
export async function getCase(actor: Actor, caseId: string): Promise<CaseDetail | null> {
  const [summary] = await db
    .select({
      id: cases.id,
      caseNumber: cases.caseNumber,
      firId: cases.firId,
      title: cases.title,
      policeStation: cases.policeStation,
      jurisdiction: cases.jurisdiction,
      status: cases.status,
      offenceSections: cases.offenceSections,
      maxPunishmentYears: cases.maxPunishmentYears,
      openedAt: cases.openedAt,
      createdByName: users.name,
      documentCount: sql<number>`(
        SELECT count(*)::int FROM documents d
         WHERE d.case_id = "cases"."id"
           AND d.status <> 'INGESTING'
           AND (${visibilityPredicate(actor, sql`d.case_id`, sql`d.classification`)})
      )`,
      role: sql<string | null>`(
        SELECT cm.role FROM case_members cm
         WHERE cm.case_id = "cases"."id" AND cm.user_id = ${actor.id}::uuid
           AND cm.unassigned_at IS NULL LIMIT 1
      )`,
    })
    .from(cases)
    .innerJoin(users, eq(cases.createdBy, users.id))
    .where(and(eq(cases.id, caseId), visibilityPredicate(actor, sql`"cases"."id"`)))
    .limit(1);

  if (!summary) return null;

  const members = await db
    .select({
      userId: users.id,
      name: users.name,
      role: caseMembers.role,
      rank: users.rank,
    })
    .from(caseMembers)
    .innerJoin(users, eq(caseMembers.userId, users.id))
    .where(and(eq(caseMembers.caseId, caseId), isNull(caseMembers.unassignedAt)))
    .orderBy(caseMembers.assignedAt);

  return { ...summary, members };
}

export async function countVisibleDocuments(actor: Actor, caseId: string): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(documents)
    .where(
      and(
        eq(documents.caseId, caseId),
        visibilityPredicate(actor, sql`${documents.caseId}`, sql`${documents.classification}`),
      ),
    );
  return row?.count ?? 0;
}
