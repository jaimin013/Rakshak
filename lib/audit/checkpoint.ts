import { asc, gt, sql } from 'drizzle-orm';
import { auditEvents, merkleCheckpoints } from '@/db/schema';
import { inclusionProof, merkleRoot, verifyInclusionProof } from '@/lib/crypto/merkle';
import {
  SIGNATURE_ALGORITHM,
  keyId,
  signCheckpoint,
  verifyCheckpointSignature,
} from '@/lib/crypto/signing';
import { defaultAnchor } from '@/lib/crypto/anchor';
import { computeLeafHash } from './write';
import type { Conn, Database } from '@/db/types';

/**
 * Merkle checkpoints over the audit log.
 *
 * `audit_events.seq` is a bigserial, so leaf index i corresponds to seq i+1.
 * The tree is rebuilt from the stored leaves each time rather than maintained
 * incrementally in memory: at this scale it costs milliseconds, and it means a
 * checkpoint is always computed from what the database actually holds rather
 * than from a cached structure that could have drifted from it.
 */

export interface CheckpointRow {
  id: string;
  treeSize: number;
  rootHash: string;
  signedAt: Date;
  signature: string;
  keyId: string;
  algorithm: string;
  anchorRef: string | null;
}

/** Leaf hashes in log order, up to and including `treeSize`. */
export async function leafHashesUpTo(conn: Conn, treeSize: number): Promise<string[]> {
  const rows = await conn
    .select({ leafHash: auditEvents.leafHash })
    .from(auditEvents)
    .where(sql`${auditEvents.seq} <= ${treeSize}`)
    .orderBy(asc(auditEvents.seq));
  return rows.map((row) => row.leafHash);
}

export async function latestCheckpoint(conn: Conn): Promise<CheckpointRow | null> {
  const [row] = await conn
    .select()
    .from(merkleCheckpoints)
    .orderBy(sql`${merkleCheckpoints.treeSize} DESC`)
    .limit(1);
  return row ?? null;
}

/** The earliest checkpoint that covers `seq` — the one that attests to it. */
export async function checkpointCovering(
  conn: Conn,
  seq: number,
): Promise<CheckpointRow | null> {
  const [row] = await conn
    .select()
    .from(merkleCheckpoints)
    .where(sql`${merkleCheckpoints.treeSize} >= ${seq}`)
    .orderBy(asc(merkleCheckpoints.treeSize))
    .limit(1);
  return row ?? null;
}

export interface SignResult {
  created: boolean;
  treeSize: number;
  rootHash: string;
  reason: string;
}

/**
 * Signs a checkpoint over every audit event committed so far.
 *
 * Idempotent: if the log has not grown since the last checkpoint there is
 * nothing new to attest to, and re-signing the same tree would only add noise
 * to a table that cannot be pruned.
 */
export async function signNewCheckpoint(database: Database): Promise<SignResult> {
  return database.transaction(async (tx) => {
    // Serialise against concurrent signers. Two checkpoints at the same tree
    // size would violate the unique index anyway; this turns a crash into a wait.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('sakshya-checkpoint'))`);

    const [head] = await tx
      .select({ treeSize: sql<number>`coalesce(max(${auditEvents.seq}), 0)::int` })
      .from(auditEvents);
    const treeSize = head?.treeSize ?? 0;

    if (treeSize === 0) {
      return { created: false, treeSize: 0, rootHash: '', reason: 'the audit log is empty' };
    }

    const previous = await latestCheckpoint(tx);
    if (previous && previous.treeSize >= treeSize) {
      return {
        created: false,
        treeSize,
        rootHash: previous.rootHash,
        reason: `already checkpointed at tree size ${previous.treeSize}`,
      };
    }

    const leaves = await leafHashesUpTo(tx, treeSize);
    const rootHash = merkleRoot(leaves);
    const signedAt = new Date();
    const signature = signCheckpoint(treeSize, rootHash, signedAt);

    const anchorRef = await defaultAnchor().anchor(
      { treeSize, rootHash, signature, signedAt },
      tx,
    );

    await tx.insert(merkleCheckpoints).values({
      treeSize,
      rootHash,
      signedAt,
      signature,
      keyId: keyId(),
      algorithm: SIGNATURE_ALGORITHM,
      anchorRef,
    });

    return {
      created: true,
      treeSize,
      rootHash,
      reason: `signed ${treeSize - (previous?.treeSize ?? 0)} new event(s)`,
    };
  });
}

export interface InclusionProofResult {
  seq: number;
  leafIndex: number;
  leafHash: string;
  treeSize: number;
  rootHash: string;
  proof: string[];
  signedAt: Date;
  signature: string;
  keyId: string;
  algorithm: string;
  anchorRef: string | null;
}

/**
 * The O(log n) audit path for one event, against the checkpoint that covers it.
 *
 * Returns null when no checkpoint covers the event yet — a recent event that
 * the worker has not reached. That is a real state and is reported as such
 * rather than as a failure: "not yet attested" and "attestation failed" are
 * very different claims.
 */
export async function getInclusionProof(
  conn: Conn,
  seq: number,
): Promise<InclusionProofResult | null> {
  const checkpoint = await checkpointCovering(conn, seq);
  if (!checkpoint) return null;

  const leaves = await leafHashesUpTo(conn, checkpoint.treeSize);
  const leafIndex = seq - 1;
  const leafHash = leaves[leafIndex];
  if (leafHash === undefined) return null;

  return {
    seq,
    leafIndex,
    leafHash,
    treeSize: checkpoint.treeSize,
    rootHash: checkpoint.rootHash,
    proof: inclusionProof(leaves, leafIndex),
    signedAt: checkpoint.signedAt,
    signature: checkpoint.signature,
    keyId: checkpoint.keyId,
    algorithm: checkpoint.algorithm,
    anchorRef: checkpoint.anchorRef,
  };
}

export type ChainStatus = 'VERIFIED' | 'CHECKPOINT_INVALID' | 'NOT_YET_CHECKPOINTED';

export interface ChainVerification {
  status: ChainStatus;
  detail: string;
  treeSize: number | null;
  rootHash: string | null;
  eventsSinceCheckpoint: number;
}

/**
 * Verifies the log against its latest checkpoint, three ways:
 *
 *   1. every stored event's leaf_hash still equals the hash of its own fields —
 *      catching a row edited in place
 *   2. the recomputed Merkle root matches the signed root — catching an
 *      inserted, removed or reordered row
 *   3. the signature over (treeSize, root, signedAt) verifies — catching a
 *      checkpoint fabricated without the key
 *
 * Any one alone is insufficient. Recomputing the root from tampered leaves
 * yields a consistent tree over the wrong data; checking the signature without
 * recomputing checks only that someone signed something.
 */
export async function verifyAuditChain(conn: Conn): Promise<ChainVerification> {
  const checkpoint = await latestCheckpoint(conn);

  const [head] = await conn
    .select({ max: sql<number>`coalesce(max(${auditEvents.seq}), 0)::int` })
    .from(auditEvents);
  const headSeq = head?.max ?? 0;

  if (!checkpoint) {
    return {
      status: 'NOT_YET_CHECKPOINTED',
      detail:
        headSeq === 0
          ? 'The audit log is empty.'
          : `${headSeq} event(s) recorded, none checkpointed yet.`,
      treeSize: null,
      rootHash: null,
      eventsSinceCheckpoint: headSeq,
    };
  }

  const events = await conn
    .select()
    .from(auditEvents)
    .where(sql`${auditEvents.seq} <= ${checkpoint.treeSize}`)
    .orderBy(asc(auditEvents.seq));

  for (const event of events) {
    const recomputed = computeLeafHash({
      actorId: event.actorId,
      action: event.action,
      resourceType: event.resourceType,
      resourceId: event.resourceId,
      caseId: event.caseId,
      ip: event.ip,
      userAgent: event.userAgent,
      reason: event.reason,
      payload: event.payload as Record<string, never>,
      occurredAt: event.occurredAt,
    });
    if (recomputed !== event.leafHash) {
      return {
        status: 'CHECKPOINT_INVALID',
        detail:
          `Audit event ${event.seq} no longer hashes to its recorded leaf. ` +
          'Its stored fields have been altered.',
        treeSize: checkpoint.treeSize,
        rootHash: checkpoint.rootHash,
        eventsSinceCheckpoint: headSeq - checkpoint.treeSize,
      };
    }
  }

  const recomputedRoot = merkleRoot(events.map((event) => event.leafHash));
  if (recomputedRoot !== checkpoint.rootHash) {
    return {
      status: 'CHECKPOINT_INVALID',
      detail:
        `The log recomputes to ${recomputedRoot.slice(0, 16)}… but the checkpoint at ` +
        `tree size ${checkpoint.treeSize} signed ${checkpoint.rootHash.slice(0, 16)}…. ` +
        'Events have been inserted, removed or reordered.',
      treeSize: checkpoint.treeSize,
      rootHash: checkpoint.rootHash,
      eventsSinceCheckpoint: headSeq - checkpoint.treeSize,
    };
  }

  // A key mismatch and a bad signature are different findings and must not be
  // reported as one. "Signature invalid" reads as tampering; the far more
  // likely cause is that this process loaded a different key, and saying so is
  // the difference between an investigation and a five-minute fix.
  let currentKeyId: string;
  try {
    currentKeyId = keyId();
  } catch (error) {
    return {
      status: 'CHECKPOINT_INVALID',
      detail:
        `The checkpoint at tree size ${checkpoint.treeSize} was signed by ${checkpoint.keyId}, ` +
        `but no signing key is available to check it. ${(error as Error).message}`,
      treeSize: checkpoint.treeSize,
      rootHash: checkpoint.rootHash,
      eventsSinceCheckpoint: headSeq - checkpoint.treeSize,
    };
  }

  if (currentKeyId !== checkpoint.keyId) {
    return {
      status: 'CHECKPOINT_INVALID',
      detail:
        `The checkpoint was signed by key ${checkpoint.keyId}, but this process holds ` +
        `${currentKeyId}. The log itself recomputes correctly — this is a key ` +
        'configuration problem, not evidence of tampering.',
      treeSize: checkpoint.treeSize,
      rootHash: checkpoint.rootHash,
      eventsSinceCheckpoint: headSeq - checkpoint.treeSize,
    };
  }

  if (
    !verifyCheckpointSignature(
      checkpoint.treeSize,
      checkpoint.rootHash,
      checkpoint.signedAt,
      checkpoint.signature,
    )
  ) {
    return {
      status: 'CHECKPOINT_INVALID',
      detail:
        `The checkpoint signature does not verify, though it claims key ${checkpoint.keyId} ` +
        'and the log recomputes to the signed root. The signature has been altered.',
      treeSize: checkpoint.treeSize,
      rootHash: checkpoint.rootHash,
      eventsSinceCheckpoint: headSeq - checkpoint.treeSize,
    };
  }

  return {
    status: 'VERIFIED',
    detail:
      `${checkpoint.treeSize} event(s) attested by a checkpoint signed ` +
      `${checkpoint.signedAt.toISOString()}.`,
    treeSize: checkpoint.treeSize,
    rootHash: checkpoint.rootHash,
    eventsSinceCheckpoint: headSeq - checkpoint.treeSize,
  };
}

/** Re-exported so a verifier can check a proof without importing the tree code. */
export { verifyInclusionProof };

/** Count of events recorded after the newest checkpoint. */
export async function eventsAwaitingCheckpoint(conn: Conn): Promise<number> {
  const checkpoint = await latestCheckpoint(conn);
  const [row] = await conn
    .select({ count: sql<number>`count(*)::int` })
    .from(auditEvents)
    .where(gt(auditEvents.seq, checkpoint?.treeSize ?? 0));
  return row?.count ?? 0;
}
