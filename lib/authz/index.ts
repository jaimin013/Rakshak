import { and, eq, isNull, or, sql } from 'drizzle-orm';
import type { Conn } from '@/db/types';
import { accessRequests, caseMembers, cases, documents, organizations, users } from '@/db/schema';
import { evaluate } from './policy';
import type { Action, Actor, Decision, PolicyContext, Resource } from './types';

export * from './types';
export * from './classification';
export { evaluate } from './policy';

/**
 * The only path to a document.
 *
 * Nothing else in the codebase decides access. Route handlers, Server Actions,
 * search and RAG all funnel through here, so there is exactly one place where
 * the rules live and exactly one place that has to be right.
 *
 * A denial is not silent: the caller is expected to pass the decision to
 * `writeAuditEvent` as an ACCESS_DENIED event with `decision.rule` as the
 * reason. `authorize` itself does not write, because it must be callable inside
 * a read transaction and from the search predicate builder.
 */
export async function authorize(
  conn: Conn,
  actor: Actor,
  action: Action,
  resource: Resource,
): Promise<Decision> {
  const context = await loadContext(conn, actor, resource);
  return evaluate(actor, action, resource, context);
}

async function loadContext(conn: Conn, actor: Actor, resource: Resource): Promise<PolicyContext> {
  const caseId = resource.kind === 'case' ? resource.id : resource.caseId;

  const [membership] = await conn
    .select({ role: caseMembers.role })
    .from(caseMembers)
    .where(
      and(
        eq(caseMembers.caseId, caseId),
        eq(caseMembers.userId, actor.id),
        // Active membership only. Unassignment is recorded, never deleted, so
        // this predicate is what makes a past assignment stop granting access.
        isNull(caseMembers.unassignedAt),
      ),
    )
    .limit(1);

  const [grant] = await conn
    .select({ id: accessRequests.id })
    .from(accessRequests)
    .where(
      and(
        eq(accessRequests.userId, actor.id),
        eq(accessRequests.status, 'GRANTED'),
        // Expiry is enforced here, in SQL, against the database clock — not by
        // a sweep job that might not have run yet.
        sql`${accessRequests.expiresAt} > now()`,
        or(
          eq(accessRequests.resourceId, resource.id),
          and(eq(accessRequests.resourceType, 'CASE'), eq(accessRequests.resourceId, caseId)),
        ),
      ),
    )
    .limit(1);

  return {
    isCaseMember: membership !== undefined,
    caseRole: membership?.role ?? null,
    activeBreakGlassId: grant?.id ?? null,
  };
}

/** Loads the actor's authorisation-relevant attributes. */
export async function loadActor(conn: Conn, userId: string): Promise<Actor | null> {
  const [row] = await conn
    .select({
      id: users.id,
      orgId: users.orgId,
      orgType: organizations.type,
      clearanceLevel: users.clearanceLevel,
      jurisdiction: organizations.jurisdiction,
      isActive: users.isActive,
    })
    .from(users)
    .innerJoin(organizations, eq(users.orgId, organizations.id))
    .where(eq(users.id, userId))
    .limit(1);

  return row ?? null;
}

/** Loads a document as a policy resource, or null if it does not exist. */
export async function loadDocumentResource(
  conn: Conn,
  documentId: string,
): Promise<Extract<Resource, { kind: 'document' }> | null> {
  const [row] = await conn
    .select({
      id: documents.id,
      caseId: documents.caseId,
      classification: documents.classification,
      jurisdiction: cases.jurisdiction,
    })
    .from(documents)
    .innerJoin(cases, eq(documents.caseId, cases.id))
    .where(eq(documents.id, documentId))
    .limit(1);

  return row ? { kind: 'document', ...row } : null;
}

export async function loadCaseResource(
  conn: Conn,
  caseId: string,
): Promise<Extract<Resource, { kind: 'case' }> | null> {
  const [row] = await conn
    .select({ id: cases.id, jurisdiction: cases.jurisdiction })
    .from(cases)
    .where(eq(cases.id, caseId))
    .limit(1);

  return row ? { kind: 'case', ...row } : null;
}
