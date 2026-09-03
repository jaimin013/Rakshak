'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { and, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/db';
import { caseMembers, cases, custodyEvents, users } from '@/db/schema';
import { writeAuditEvent } from '@/lib/audit/write';
import { authorize, loadCaseResource } from '@/lib/authz';
import { instantiateAtRegistration } from '@/lib/bnss/deadlines';
import { requestContext, requireActor } from '@/lib/auth/session';

/** Zod-validated at the boundary, per the project conventions. */
const createCaseSchema = z.object({
  caseNumber: z.string().trim().min(3).max(64),
  firId: z.string().trim().min(3).max(64),
  title: z.string().trim().min(3).max(200),
  policeStation: z.string().trim().min(2).max(120),
  jurisdiction: z.string().trim().min(2).max(120),
  offenceSections: z
    .string()
    .trim()
    .transform((raw) => raw.split(',').map((s) => s.trim()).filter(Boolean))
    .pipe(z.array(z.string().max(40)).max(20)),
  maxPunishmentYears: z.coerce.number().int().min(0).max(100),
  /** FIR registration instant — every BNSS deadline in Phase 7 counts from it. */
  openedAt: z.coerce.date(),
});

export type ActionResult = { ok: true } | { ok: false; error: string };

export async function createCase(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const actor = await requireActor();
  const context = await requestContext();

  const parsed = createCaseSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, error: first ? `${first.path.join('.')}: ${first.message}` : 'Invalid input' };
  }
  const input = parsed.data;

  if (actor.orgType !== 'POLICE') {
    return { ok: false, error: 'Only the investigating agency can register a case.' };
  }
  if (actor.jurisdiction !== '*' && actor.jurisdiction !== input.jurisdiction) {
    return {
      ok: false,
      error: `You operate in ${actor.jurisdiction} and cannot register a case in ${input.jurisdiction}.`,
    };
  }

  let newCaseId: string;
  try {
    newCaseId = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(cases)
        .values({ ...input, createdBy: actor.id })
        .returning({ id: cases.id });
      if (!created) throw new Error('case insert returned no row');

      // The registering officer is the first member. Without this the creator
      // could not read what they just created — which is correct, because
      // membership is the rule, and creation is not an exception to it.
      await tx.insert(caseMembers).values({
        caseId: created.id,
        userId: actor.id,
        role: 'INVESTIGATING_OFFICER',
      });

      await tx.insert(custodyEvents).values({
        caseId: created.id,
        eventType: 'REGISTERED',
        toUser: actor.id,
        toOrg: actor.orgId,
        occurredAt: input.openedAt,
        reason: `FIR ${input.firId} registered at ${input.policeStation}`,
      });

      // In the same transaction as the case: a case cannot exist without its
      // statutory clocks, so nobody has to remember to start them.
      await instantiateAtRegistration(tx, created.id, input.openedAt, input);

      await writeAuditEvent(tx, {
        actorId: actor.id,
        action: 'CASE_CREATE',
        resourceType: 'CASE',
        resourceId: created.id,
        caseId: created.id,
        ip: context.ip,
        userAgent: context.userAgent,
        reason: null,
        payload: { caseNumber: input.caseNumber, firId: input.firId },
      });

      return created.id;
    });
  } catch (error) {
    return { ok: false, error: describeDbError(error) };
  }

  revalidatePath('/cases');
  redirect(`/cases/${newCaseId}`);
}

const addMemberSchema = z.object({
  caseId: z.string().uuid(),
  email: z.string().email(),
  role: z.enum(['INVESTIGATING_OFFICER', 'SUPERVISOR', 'FORENSIC_EXAMINER', 'PROSECUTOR', 'OBSERVER']),
});

export async function addCaseMember(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const actor = await requireActor();
  const context = await requestContext();

  const parsed = addMemberSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: 'Invalid input' };
  const { caseId, email, role } = parsed.data;

  const resource = await loadCaseResource(db, caseId);
  if (!resource) return { ok: false, error: 'Case not found.' };

  const decision = await authorize(db, actor, 'case:add_member', resource);
  if (!decision.allowed) {
    await db.transaction(async (tx) => {
      await writeAuditEvent(tx, {
        actorId: actor.id,
        action: 'ACCESS_DENIED',
        resourceType: 'CASE',
        resourceId: caseId,
        caseId,
        ip: context.ip,
        userAgent: context.userAgent,
        reason: decision.rule,
        payload: { attemptedAction: 'case:add_member' },
      });
    });
    return { ok: false, error: decision.reason };
  }

  const [target] = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(eq(users.email, email.toLowerCase()))
    .limit(1);
  if (!target) return { ok: false, error: 'No user with that email address.' };

  const [existing] = await db
    .select({ id: caseMembers.id })
    .from(caseMembers)
    .where(
      and(
        eq(caseMembers.caseId, caseId),
        eq(caseMembers.userId, target.id),
        isNull(caseMembers.unassignedAt),
      ),
    )
    .limit(1);
  if (existing) return { ok: false, error: `${target.name} is already assigned to this case.` };

  await db.transaction(async (tx) => {
    await tx.insert(caseMembers).values({ caseId, userId: target.id, role });
    await writeAuditEvent(tx, {
      actorId: actor.id,
      action: 'CASE_MEMBER_ADD',
      resourceType: 'CASE',
      resourceId: caseId,
      caseId,
      ip: context.ip,
      userAgent: context.userAgent,
      reason: null,
      payload: { addedUserId: target.id, role },
    });
  });

  revalidatePath(`/cases/${caseId}`);
  return { ok: true };
}

function describeDbError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes('cases_fir_id_key')) return 'A case with that FIR ID already exists.';
  if (message.includes('cases_case_number_key')) return 'A case with that number already exists.';
  return 'Could not register the case.';
}
