import { auditEvents, outbox } from '@/db/schema';
import { canonicalJson, sha256Hex, type JsonValue } from '@/lib/crypto/hash';
import type { Tx } from '@/db/types';

export type AuditAction = (typeof auditEvents.action.enumValues)[number];
export type ResourceType = (typeof auditEvents.resourceType.enumValues)[number];

export interface AuditEventInput {
  actorId: string | null;
  action: AuditAction;
  resourceType: ResourceType;
  resourceId: string | null;
  caseId: string | null;
  ip: string | null;
  userAgent: string | null;
  /** For denials, the policy rule. For break-glass, the stated justification. */
  reason: string | null;
  payload?: Record<string, JsonValue>;
}

export interface WrittenAuditEvent {
  seq: number;
  leafHash: string;
}

/**
 * Invariant 4: this only ever runs inside a transaction, and that transaction
 * is the same one that performs the access being recorded.
 *
 * It takes a `Tx`, never the pool — so there is no way to call it outside a
 * transaction by accident. The outbox row is inserted first because
 * `audit_events.outbox_id` is NOT NULL and foreign-keyed to it: the database
 * rejects an audit event that has no publication attached.
 *
 * The leaf hash is computed over the canonical JSON of the event's own fields,
 * so anyone holding the event can recompute it and check it against the Merkle
 * inclusion proof (Phase 3) without trusting this database.
 */
export async function writeAuditEvent(
  tx: Tx,
  input: AuditEventInput,
): Promise<WrittenAuditEvent> {
  const occurredAt = new Date();

  const [outboxRow] = await tx
    .insert(outbox)
    .values({
      aggregateType: input.resourceType,
      aggregateId: input.resourceId ?? 'SYSTEM',
      topic: `audit.${input.action.toLowerCase()}`,
      payload: {
        action: input.action,
        actorId: input.actorId,
        resourceId: input.resourceId,
        caseId: input.caseId,
        occurredAt: occurredAt.toISOString(),
        // Carried through so the outbox dispatcher can enqueue follow-on work
        // without re-querying — see worker/jobs/outbox-publish.ts.
        ...(input.payload?.['versionId'] !== undefined
          ? { versionId: input.payload['versionId'] }
          : {}),
      },
    })
    .returning({ id: outbox.id });

  if (!outboxRow) throw new Error('outbox insert returned no row');

  const leafHash = computeLeafHash({ ...input, occurredAt });

  const [row] = await tx
    .insert(auditEvents)
    .values({
      actorId: input.actorId,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      caseId: input.caseId,
      ip: input.ip,
      userAgent: input.userAgent,
      reason: input.reason,
      payload: input.payload ?? {},
      occurredAt,
      leafHash,
      outboxId: outboxRow.id,
    })
    .returning({ seq: auditEvents.seq, leafHash: auditEvents.leafHash });

  if (!row) throw new Error('audit_events insert returned no row');
  return row;
}

/**
 * The leaf preimage. Deliberately excludes `seq`: the sequence number is
 * assigned by the database after the hash is computed, and including it would
 * make the leaf unverifiable from the event's own content.
 */
export function computeLeafHash(event: AuditEventInput & { occurredAt: Date }): string {
  return sha256Hex(
    canonicalJson({
      action: event.action,
      actorId: event.actorId,
      caseId: event.caseId,
      ip: event.ip,
      occurredAt: event.occurredAt.toISOString(),
      payload: event.payload ?? {},
      reason: event.reason,
      resourceId: event.resourceId,
      resourceType: event.resourceType,
      userAgent: event.userAgent,
    }),
  );
}
