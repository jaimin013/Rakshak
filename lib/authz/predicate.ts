import { sql, type SQL } from 'drizzle-orm';
import { classificationLevel, CLASSIFICATIONS } from './classification';
import type { Actor } from './types';

/**
 * The same policy, expressed as a SQL predicate.
 *
 * Invariant 5: authorisation happens *before* retrieval. A list, a search or a
 * RAG context must never fetch rows and then drop the ones the user cannot see
 * — that leaks existence, result counts and ranking position, all of which are
 * information about documents the user was told nothing about.
 *
 * So this is a JOIN condition, not a filter. It is deliberately kept in the
 * same directory as `policy.ts`, and `predicate.test.ts` asserts the two agree
 * on every combination, because two implementations of one rule is exactly the
 * kind of thing that silently drifts apart.
 *
 * @param caseIdColumn   SQL reference to the case id on the row being filtered
 * @param classColumn    SQL reference to the classification, when filtering documents
 */
export function visibilityPredicate(
  actor: Actor,
  caseIdColumn: SQL,
  classColumn?: SQL,
): SQL {
  const clauses: SQL[] = [];

  if (!actor.isActive) return sql`false`;

  // Active case membership, or an unexpired break-glass grant on the case.
  clauses.push(sql`(
    EXISTS (
      SELECT 1 FROM case_members cm
       WHERE cm.case_id = ${caseIdColumn}
         AND cm.user_id = ${actor.id}::uuid
         AND cm.unassigned_at IS NULL
    )
    OR EXISTS (
      SELECT 1 FROM access_requests ar
       WHERE ar.user_id = ${actor.id}::uuid
         AND ar.status = 'GRANTED'
         AND ar.expires_at > now()
         AND ar.resource_id = ${caseIdColumn}
    )
  )`);

  // Jurisdiction, unless the actor's organisation is central.
  if (actor.jurisdiction !== '*') {
    clauses.push(sql`EXISTS (
      SELECT 1 FROM cases c
       WHERE c.id = ${caseIdColumn}
         AND c.jurisdiction = ${actor.jurisdiction}
    )`);
  }

  // Clearance. Expressed against the enum's declared order so the SQL and the
  // TypeScript scale cannot disagree about what "above CONFIDENTIAL" means.
  if (classColumn) {
    const visible = CLASSIFICATIONS.filter(
      (c) => classificationLevel(c) <= actor.clearanceLevel,
    );
    if (visible.length === 0) return sql`false`;
    clauses.push(
      sql`${classColumn} = ANY(ARRAY[${sql.join(
        visible.map((c) => sql`${c}`),
        sql`, `,
      )}]::classification[])`,
    );
  }

  return sql.join(clauses, sql` AND `);
}
