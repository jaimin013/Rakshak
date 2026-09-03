import { eq, sql } from 'drizzle-orm';
import type { Database } from '@/db/types';
import { custodyEvents, documentVersions, documents } from '@/db/schema';
import { writeAuditEvent } from '@/lib/audit/write';
import { objectKeyFor, putOriginal } from '@/lib/storage/cas';
import { sanitiseUpload } from './sanitise';
import { satisfyByDocument } from '@/lib/bnss/deadlines';
import type { Actor } from '@/lib/authz/types';
import type { Classification } from '@/lib/authz/classification';

export type DocType = (typeof documents.docType.enumValues)[number];

export interface IngestInput {
  caseId: string;
  docType: DocType;
  title: string;
  classification: Classification;
  mimeType: string;
  fileName: string;
  bytes: Uint8Array;
  /** Valid time: when the document came into existence in the world. */
  occurredAt: Date;
  ip: string | null;
  userAgent: string | null;
}

export interface IngestResult {
  documentId: string;
  versionId: string;
  versionNo: number;
  sha256: string;
  objectKey: string;
  deduplicated: boolean;
  sanitisedFrom: string | null;
}

/**
 * The upload pipeline.
 *
 *   sanitise -> hash -> CAS lookup (dedup) -> write to MinIO under Object Lock
 *            -> insert version -> custody event -> audit event, all in ONE
 *               database transaction
 *
 * The object is written to MinIO *before* the transaction opens, on purpose.
 * An object with no database row is unreferenced garbage that the integrity
 * sweep can find and report; a database row with no object is a document that
 * claims to exist and cannot be produced in court. Given only one of those two
 * failures is possible, this is the one to choose.
 */
export async function ingestDocument(
  database: Database,
  actor: Actor,
  input: IngestInput,
): Promise<IngestResult> {
  // Invariant 8: uploaded files are hostile input. Active content is stripped
  // here, at ingest, before the bytes are ever hashed or stored — so the hash
  // is of what the system actually holds.
  const sanitised = sanitiseUpload(input.bytes, input.mimeType, input.fileName);

  const stored = await putOriginal(sanitised.bytes, sanitised.mimeType);
  if (stored.objectKey !== objectKeyFor(stored.sha256)) {
    throw new Error('storage returned a key that is not the content address');
  }

  return database.transaction(async (tx) => {
    const [document] = await tx
      .insert(documents)
      .values({
        caseId: input.caseId,
        docType: input.docType,
        title: input.title,
        classification: input.classification,
        status: 'ACTIVE',
        createdBy: actor.id,
      })
      .returning({ id: documents.id });
    if (!document) throw new Error('document insert returned no row');

    const [version] = await tx
      .insert(documentVersions)
      .values({
        documentId: document.id,
        versionNo: 1,
        parentVersionId: null,
        objectKey: stored.objectKey,
        objectVersionId: stored.objectVersionId,
        sha256: stored.sha256,
        mimeType: sanitised.mimeType,
        sizeBytes: stored.sizeBytes,
        createdBy: actor.id,
        isOriginal: true,
      })
      .returning({ id: documentVersions.id });
    if (!version) throw new Error('document_versions insert returned no row');

    await tx
      .update(documents)
      .set({ currentVersionId: version.id })
      .where(eq(documents.id, document.id));

    await tx.insert(custodyEvents).values({
      caseId: input.caseId,
      documentId: document.id,
      versionId: version.id,
      eventType: 'REGISTERED',
      toUser: actor.id,
      toOrg: actor.orgId,
      // Bitemporal: occurredAt is when the statement was taken, recordedAt
      // defaults to now — when the system learned of it. Both matter in court.
      occurredAt: input.occurredAt,
      reason: `Registered as ${input.docType.replace(/_/g, ' ').toLowerCase()}`,
    });

    // Filing a chargesheet is what discharges the chargesheet deadline.
    // Requiring a separate tick would leave the dashboard wrong until someone
    // remembered to make it right.
    const satisfied = await satisfyByDocument(
      tx,
      input.caseId,
      document.id,
      input.docType,
      input.occurredAt,
    );

    await writeAuditEvent(tx, {
      actorId: actor.id,
      action: 'DOCUMENT_UPLOAD',
      resourceType: 'DOCUMENT',
      resourceId: document.id,
      caseId: input.caseId,
      ip: input.ip,
      userAgent: input.userAgent,
      reason: null,
      payload: {
        versionId: version.id,
        sha256: stored.sha256,
        sizeBytes: stored.sizeBytes,
        mimeType: sanitised.mimeType,
        classification: input.classification,
        deduplicated: stored.deduplicated,
        sanitisedFrom: sanitised.sanitisedFrom,
        satisfiedDeadlines: satisfied,
      },
    });

    return {
      documentId: document.id,
      versionId: version.id,
      versionNo: 1,
      sha256: stored.sha256,
      objectKey: stored.objectKey,
      deduplicated: stored.deduplicated,
      sanitisedFrom: sanitised.sanitisedFrom,
    };
  });
}

export interface ReviseInput {
  documentId: string;
  caseId: string;
  mimeType: string;
  fileName: string;
  bytes: Uint8Array;
  /** Mandatory. The schema refuses a version beyond the first without one. */
  changeReason: string;
  occurredAt: Date;
  ip: string | null;
  userAgent: string | null;
}

/**
 * A revision creates version N+1. It never touches the stored object of version
 * N — that object stays in the vault under Object Lock, reachable forever by
 * its own hash. The version graph is therefore a real history, not a log of
 * edits to one mutable file.
 */
export async function reviseDocument(
  database: Database,
  actor: Actor,
  input: ReviseInput,
): Promise<IngestResult> {
  const sanitised = sanitiseUpload(input.bytes, input.mimeType, input.fileName);
  const stored = await putOriginal(sanitised.bytes, sanitised.mimeType);

  return database.transaction(async (tx) => {
    const [parent] = await tx
      .select({
        id: documentVersions.id,
        versionNo: documentVersions.versionNo,
        sha256: documentVersions.sha256,
      })
      .from(documentVersions)
      .where(eq(documentVersions.documentId, input.documentId))
      .orderBy(sql`${documentVersions.versionNo} DESC`)
      .limit(1);
    if (!parent) throw new Error('document has no existing version');

    if (parent.sha256 === stored.sha256) {
      throw new Error(
        'these are the same bytes as the current version — a revision must change something',
      );
    }

    const [version] = await tx
      .insert(documentVersions)
      .values({
        documentId: input.documentId,
        versionNo: parent.versionNo + 1,
        parentVersionId: parent.id,
        objectKey: stored.objectKey,
        objectVersionId: stored.objectVersionId,
        sha256: stored.sha256,
        mimeType: sanitised.mimeType,
        sizeBytes: stored.sizeBytes,
        createdBy: actor.id,
        changeReason: input.changeReason,
        isOriginal: false,
      })
      .returning({ id: documentVersions.id, versionNo: documentVersions.versionNo });
    if (!version) throw new Error('document_versions insert returned no row');

    await tx
      .update(documents)
      .set({ currentVersionId: version.id })
      .where(eq(documents.id, input.documentId));

    await tx.insert(custodyEvents).values({
      caseId: input.caseId,
      documentId: input.documentId,
      versionId: version.id,
      eventType: 'VERSION_CREATED',
      fromUser: actor.id,
      toUser: actor.id,
      toOrg: actor.orgId,
      occurredAt: input.occurredAt,
      reason: input.changeReason,
    });

    await writeAuditEvent(tx, {
      actorId: actor.id,
      action: 'DOCUMENT_VERSION_CREATE',
      resourceType: 'DOCUMENT_VERSION',
      resourceId: version.id,
      caseId: input.caseId,
      ip: input.ip,
      userAgent: input.userAgent,
      reason: input.changeReason,
      payload: {
        versionId: version.id,
        documentId: input.documentId,
        versionNo: version.versionNo,
        parentVersionId: parent.id,
        sha256: stored.sha256,
        supersededSha256: parent.sha256,
      },
    });

    return {
      documentId: input.documentId,
      versionId: version.id,
      versionNo: version.versionNo,
      sha256: stored.sha256,
      objectKey: stored.objectKey,
      deduplicated: stored.deduplicated,
      sanitisedFrom: sanitised.sanitisedFrom,
    };
  });
}
