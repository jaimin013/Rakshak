'use server';

import { revalidatePath } from 'next/cache';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/db';
import { accessRequests, documents } from '@/db/schema';
import { writeAuditEvent } from '@/lib/audit/write';
import { requestContext, requireActor } from '@/lib/auth/session';

/**
 * Break-glass access.
 *
 * The policy already honours an active grant (see policy.ts); this is the path
 * that creates and approves one. Without it the mechanism was policy and tests
 * with nothing able to trigger it — which is exactly the kind of feature that
 * looks present and is not.
 *
 * Three properties make it an exception rather than a bypass:
 *
 *   A reason is mandatory, enforced by a CHECK constraint, not by the form.
 *   Emergency access whose justification can be left blank is just access.
 *
 *   It expires. The grant carries expires_at and `authorize()` compares it
 *   against the database clock in SQL, so it lapses on its own rather than
 *   waiting for someone to remember to revoke it.
 *
 *   Someone else must grant it. A person cannot approve their own request, so
 *   the record always names two people — which is what makes it reviewable.
 */

/** Long enough to act on an emergency, short enough to be an exception. */
const MAX_GRANT_HOURS = 24;
const DEFAULT_GRANT_HOURS = 4;

export type BreakGlassResult = { ok: true; id: string } | { ok: false; error: string };

const requestSchema = z.object({
  documentId: z.string().uuid(),
  /** Deliberately long. A reason of "urgent" explains nothing to a reviewer. */
  reason: z.string().trim().min(30).max(1000),
});

export async function requestBreakGlass(
  _prev: BreakGlassResult | null,
  formData: FormData,
): Promise<BreakGlassResult> {
  const actor = await requireActor();
  const context = await requestContext();

  const parsed = requestSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    return {
      ok: false,
      error:
        'State why this access is needed, in at least thirty characters. The reason is ' +
        'recorded permanently and read by whoever reviews the request.',
    };
  }
  const { documentId, reason } = parsed.data;

  const [document] = await db
    .select({ id: documents.id, caseId: documents.caseId })
    .from(documents)
    .where(eq(documents.id, documentId))
    .limit(1);
  if (!document) return { ok: false, error: 'Document not found.' };

  const [existing] = await db
    .select({ id: accessRequests.id })
    .from(accessRequests)
    .where(
      and(
        eq(accessRequests.userId, actor.id),
        eq(accessRequests.resourceId, documentId),
        eq(accessRequests.status, 'PENDING'),
      ),
    )
    .limit(1);
  if (existing) return { ok: false, error: 'You already have a request pending on this document.' };

  const id = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(accessRequests)
      .values({
        userId: actor.id,
        resourceType: 'DOCUMENT',
        resourceId: documentId,
        reason,
        status: 'PENDING',
      })
      .returning({ id: accessRequests.id });
    if (!created) throw new Error('access_requests insert returned no row');

    await writeAuditEvent(tx, {
      actorId: actor.id,
      action: 'BREAK_GLASS_REQUEST',
      resourceType: 'DOCUMENT',
      resourceId: documentId,
      caseId: document.caseId,
      ip: context.ip,
      userAgent: context.userAgent,
      reason,
      payload: { requestId: created.id },
    });

    return created.id;
  });

  revalidatePath('/access-requests');
  return { ok: true, id };
}

const grantSchema = z.object({
  requestId: z.string().uuid(),
  hours: z.coerce.number().int().min(1).max(MAX_GRANT_HOURS).default(DEFAULT_GRANT_HOURS),
});

export async function grantBreakGlass(
  _prev: BreakGlassResult | null,
  formData: FormData,
): Promise<BreakGlassResult> {
  const actor = await requireActor();
  const context = await requestContext();

  const parsed = grantSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: 'Invalid input.' };
  const { requestId, hours } = parsed.data;

  const [request] = await db
    .select({
      id: accessRequests.id,
      userId: accessRequests.userId,
      resourceId: accessRequests.resourceId,
      status: accessRequests.status,
      caseId: documents.caseId,
    })
    .from(accessRequests)
    .leftJoin(documents, eq(accessRequests.resourceId, documents.id))
    .where(eq(accessRequests.id, requestId))
    .limit(1);

  if (!request) return { ok: false, error: 'Request not found.' };
  if (request.status !== 'PENDING') return { ok: false, error: 'That request is not pending.' };

  // Nobody approves their own emergency. The grant must name two people, or it
  // is a self-service override wearing the language of oversight.
  if (request.userId === actor.id) {
    return { ok: false, error: 'You cannot grant your own break-glass request.' };
  }

  // Only the investigating agency approves access to its case records.
  if (actor.orgType !== 'POLICE') {
    return {
      ok: false,
      error: 'Break-glass access is granted by the investigating agency.',
    };
  }

  const expiresAt = new Date(Date.now() + hours * 3_600_000);

  await db.transaction(async (tx) => {
    await tx
      .update(accessRequests)
      .set({ status: 'GRANTED', grantedBy: actor.id, grantedAt: new Date(), expiresAt })
      .where(eq(accessRequests.id, requestId));

    await writeAuditEvent(tx, {
      actorId: actor.id,
      action: 'BREAK_GLASS_GRANT',
      resourceType: 'DOCUMENT',
      resourceId: request.resourceId,
      caseId: request.caseId,
      ip: context.ip,
      userAgent: context.userAgent,
      reason: `Granted to ${request.userId} until ${expiresAt.toISOString()}`,
      payload: { requestId, grantedTo: request.userId, expiresAt: expiresAt.toISOString(), hours },
    });
  });

  revalidatePath('/access-requests');
  return { ok: true, id: requestId };
}

export async function denyBreakGlass(
  _prev: BreakGlassResult | null,
  formData: FormData,
): Promise<BreakGlassResult> {
  const actor = await requireActor();
  const context = await requestContext();

  const requestId = z.string().uuid().safeParse(formData.get('requestId'));
  if (!requestId.success) return { ok: false, error: 'Invalid input.' };

  const [request] = await db
    .select({ id: accessRequests.id, userId: accessRequests.userId, resourceId: accessRequests.resourceId })
    .from(accessRequests)
    .where(and(eq(accessRequests.id, requestId.data), eq(accessRequests.status, 'PENDING')))
    .limit(1);
  if (!request) return { ok: false, error: 'That request is not pending.' };

  await db.transaction(async (tx) => {
    await tx
      .update(accessRequests)
      .set({ status: 'DENIED', grantedBy: actor.id, grantedAt: new Date() })
      .where(eq(accessRequests.id, requestId.data));

    await writeAuditEvent(tx, {
      actorId: actor.id,
      action: 'ACCESS_DENIED',
      resourceType: 'DOCUMENT',
      resourceId: request.resourceId,
      caseId: null,
      ip: context.ip,
      userAgent: context.userAgent,
      reason: 'BREAK_GLASS_DENIED',
      payload: { requestId: requestId.data, requestedBy: request.userId },
    });
  });

  revalidatePath('/access-requests');
  return { ok: true, id: requestId.data };
}
