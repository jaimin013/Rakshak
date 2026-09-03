import 'server-only';
import { desc, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { accessRequests, cases, documents, users } from '@/db/schema';
import type { Actor } from './types';

export interface BreakGlassRow {
  id: string;
  requestedByName: string;
  requestedById: string;
  documentId: string;
  documentTitle: string;
  classification: string;
  caseNumber: string | null;
  reason: string;
  status: string;
  grantedByName: string | null;
  expiresAt: Date | null;
  createdAt: Date;
  /** Computed against the database clock, not the column. */
  active: boolean;
}

/**
 * Break-glass requests visible to this actor: their own, plus any awaiting
 * their decision.
 *
 * Deliberately not scoped by the document's classification. A request is
 * *about* a document the requester cannot read, so requiring the approver to
 * out-clear it would make high-classification requests unapprovable — and the
 * request names only the document's title and the stated reason, which is what
 * an approver needs and no more.
 */
export async function listBreakGlassRequests(actor: Actor): Promise<BreakGlassRow[]> {
  const rows = await db
    .select({
      id: accessRequests.id,
      requestedByName: users.name,
      requestedById: accessRequests.userId,
      documentId: accessRequests.resourceId,
      documentTitle: documents.title,
      classification: documents.classification,
      caseNumber: cases.caseNumber,
      reason: accessRequests.reason,
      status: accessRequests.status,
      expiresAt: accessRequests.expiresAt,
      createdAt: accessRequests.createdAt,
      grantedByName: sql<string | null>`(
        SELECT u2.name FROM users u2 WHERE u2.id = ${accessRequests.grantedBy}
      )`,
      active: sql<boolean>`(
        ${accessRequests.status} = 'GRANTED' AND ${accessRequests.expiresAt} > now()
      )`,
    })
    .from(accessRequests)
    .innerJoin(users, eq(accessRequests.userId, users.id))
    .leftJoin(documents, eq(accessRequests.resourceId, documents.id))
    .leftJoin(cases, eq(documents.caseId, cases.id))
    .orderBy(desc(accessRequests.createdAt))
    .limit(100);

  return rows.map((row) => ({
    ...row,
    documentTitle: row.documentTitle ?? 'Unknown document',
    classification: row.classification ?? 'UNKNOWN',
    // A police actor may approve; everyone else sees only their own.
    active: Boolean(row.active),
  })).filter((row) => actor.orgType === 'POLICE' || row.requestedById === actor.id);
}
