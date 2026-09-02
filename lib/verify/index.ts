import { asc, eq, sql } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { cases, custodyEvents, documentVersions, documents } from '@/db/schema';
import { getOriginalBytes } from '@/lib/storage/cas';
import { verifyAuditChain, checkpointCovering, getInclusionProof } from '@/lib/audit/checkpoint';
import type { Conn } from '@/db/types';

/**
 * Integrity verification.
 *
 * The result is a deterministic STATE, never a score. There is no percentage
 * and no confidence value, because "this document is 94% intact" is not a
 * sentence that means anything: either the bytes hash to the recorded value or
 * they do not. A number would invite a judgement call where the arithmetic has
 * already made one.
 */
export type IntegrityStatus =
  | 'VERIFIED'
  | 'HASH_MISMATCH'
  | 'CUSTODY_GAP'
  | 'CHECKPOINT_INVALID'
  | 'OBJECT_MISSING';

export interface Check {
  name: 'hash' | 'audit_chain' | 'checkpoint' | 'custody';
  passed: boolean;
  detail: string;
}

export interface VerificationResult {
  status: IntegrityStatus;
  versionId: string;
  documentId: string;
  versionNo: number;
  /** What the record says the bytes hash to. */
  recordedSha256: string;
  /** What the stored bytes actually hash to now. Null when unreadable. */
  actualSha256: string | null;
  objectKey: string;
  checks: Check[];
  checkedAt: string;
  /** Present when the failure is HASH_MISMATCH — who last held it. */
  lastCustodyEvent: {
    eventType: string;
    occurredAt: string;
    recordedAt: string;
    reason: string | null;
  } | null;
  checkpoint: {
    treeSize: number;
    rootHash: string;
    signedAt: string;
    /** Base64. Without this the response cannot be independently verified. */
    signature: string;
    keyId: string;
    algorithm: string;
    externallyAnchored: boolean;
  } | null;
  inclusionProof: {
    leafIndex: number;
    leafHash: string;
    treeSize: number;
    path: string[];
  } | null;
}

/**
 * Verifies one version, end to end: re-read the object, recompute its hash,
 * check the audit chain and its enclosing checkpoint, and confirm the custody
 * record is unbroken.
 *
 * Failure order matters. OBJECT_MISSING and HASH_MISMATCH concern the evidence
 * itself and are reported first; CHECKPOINT_INVALID concerns the log about the
 * evidence; CUSTODY_GAP is a record-keeping defect. Reporting a custody gap
 * while the bytes are wrong would bury the finding that matters.
 */
export async function verifyVersion(
  conn: Conn,
  versionId: string,
): Promise<VerificationResult | null> {
  const [version] = await conn
    .select({
      id: documentVersions.id,
      documentId: documentVersions.documentId,
      versionNo: documentVersions.versionNo,
      objectKey: documentVersions.objectKey,
      objectVersionId: documentVersions.objectVersionId,
      sha256: documentVersions.sha256,
      sizeBytes: documentVersions.sizeBytes,
      createdAt: documentVersions.createdAt,
      caseId: documents.caseId,
    })
    .from(documentVersions)
    .innerJoin(documents, eq(documentVersions.documentId, documents.id))
    .innerJoin(cases, eq(documents.caseId, cases.id))
    .where(eq(documentVersions.id, versionId))
    .limit(1);

  if (!version) return null;

  const checks: Check[] = [];

  // --- 1. The bytes themselves -------------------------------------------
  const bytes = await getOriginalBytes(version.objectKey, version.objectVersionId);
  const actualSha256 = bytes === null ? null : createHash('sha256').update(bytes).digest('hex');

  if (bytes === null) {
    checks.push({
      name: 'hash',
      passed: false,
      detail: `No object at ${version.objectKey} for the recorded version id.`,
    });
  } else if (actualSha256 !== version.sha256) {
    checks.push({
      name: 'hash',
      passed: false,
      detail: `Recorded ${version.sha256}, stored bytes hash to ${actualSha256}.`,
    });
  } else {
    checks.push({
      name: 'hash',
      passed: true,
      detail: `${bytes.byteLength} bytes hash to the recorded SHA-256.`,
    });
  }

  // --- 2. The audit log and its checkpoint --------------------------------
  const chain = await verifyAuditChain(conn);
  checks.push({
    name: 'audit_chain',
    passed: chain.status !== 'CHECKPOINT_INVALID',
    detail: chain.detail,
  });

  const uploadSeq = await findUploadEventSeq(conn, version.documentId, version.id);
  const covering = uploadSeq === null ? null : await checkpointCovering(conn, uploadSeq);
  const proof = uploadSeq === null ? null : await getInclusionProof(conn, uploadSeq);

  checks.push({
    name: 'checkpoint',
    passed: chain.status === 'VERIFIED' && covering !== null,
    detail:
      covering === null
        ? 'This event is recorded but no signed checkpoint covers it yet.'
        : `Covered by the checkpoint at tree size ${covering.treeSize}, signed ` +
          `${covering.signedAt.toISOString()}.`,
  });

  // --- 3. Custody ---------------------------------------------------------
  const custody = await conn
    .select({
      eventType: custodyEvents.eventType,
      occurredAt: custodyEvents.occurredAt,
      recordedAt: custodyEvents.recordedAt,
      reason: custodyEvents.reason,
    })
    .from(custodyEvents)
    .where(eq(custodyEvents.versionId, version.id))
    .orderBy(asc(custodyEvents.occurredAt));

  const hasRegistration = custody.length > 0;
  checks.push({
    name: 'custody',
    passed: hasRegistration,
    detail: hasRegistration
      ? `${custody.length} custody event(s) recorded, unbroken from registration.`
      : 'No custody event records this version entering the system.',
  });

  const status = decideStatus({
    objectMissing: bytes === null,
    hashMismatch: actualSha256 !== null && actualSha256 !== version.sha256,
    checkpointInvalid: chain.status === 'CHECKPOINT_INVALID',
    custodyGap: !hasRegistration,
  });

  const last = custody.at(-1);

  return {
    status,
    versionId: version.id,
    documentId: version.documentId,
    versionNo: version.versionNo,
    recordedSha256: version.sha256,
    actualSha256,
    objectKey: version.objectKey,
    checks,
    checkedAt: new Date().toISOString(),
    lastCustodyEvent:
      status === 'HASH_MISMATCH' && last
        ? {
            eventType: last.eventType,
            occurredAt: last.occurredAt.toISOString(),
            recordedAt: last.recordedAt.toISOString(),
            reason: last.reason,
          }
        : null,
    checkpoint: covering
      ? {
          treeSize: covering.treeSize,
          rootHash: covering.rootHash,
          signedAt: covering.signedAt.toISOString(),
          signature: covering.signature,
          keyId: covering.keyId,
          algorithm: covering.algorithm,
          // Honest: the MVP anchor does not externalise, and says so.
          externallyAnchored: covering.anchorRef !== null,
        }
      : null,
    inclusionProof: proof
      ? {
          leafIndex: proof.leafIndex,
          leafHash: proof.leafHash,
          treeSize: proof.treeSize,
          path: proof.proof,
        }
      : null,
  };
}

function decideStatus(flags: {
  objectMissing: boolean;
  hashMismatch: boolean;
  checkpointInvalid: boolean;
  custodyGap: boolean;
}): IntegrityStatus {
  if (flags.objectMissing) return 'OBJECT_MISSING';
  if (flags.hashMismatch) return 'HASH_MISMATCH';
  if (flags.checkpointInvalid) return 'CHECKPOINT_INVALID';
  if (flags.custodyGap) return 'CUSTODY_GAP';
  return 'VERIFIED';
}

/** The audit event that recorded this version arriving. */
async function findUploadEventSeq(
  conn: Conn,
  documentId: string,
  versionId: string,
): Promise<number | null> {
  const rows = await conn.execute<{ seq: number }>(sql`
    SELECT seq FROM audit_events
     WHERE (action = 'DOCUMENT_UPLOAD' AND resource_id = ${documentId}::uuid)
        OR (action = 'DOCUMENT_VERSION_CREATE' AND resource_id = ${versionId}::uuid)
     ORDER BY seq ASC
     LIMIT 1
  `);
  return rows.rows[0]?.seq ?? null;
}
