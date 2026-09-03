import 'server-only';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import {
  cases,
  custodyEvents,
  documentChunks,
  documentIndexing,
  documentText,
  documentVersions,
  documents,
  users,
} from '@/db/schema';
import { visibilityPredicate } from '@/lib/authz/predicate';
import type { Actor } from '@/lib/authz/types';
import type { Classification } from '@/lib/authz/classification';

/**
 * Correlated subqueries below write their outer references as explicit
 * qualified identifiers — `"documents"."id"` — rather than interpolating the
 * Drizzle column.
 *
 * This is not style. Interpolating `${cases.id}` renders as the bare `"id"`
 * when the outer query has a single table, and inside a subquery over
 * `document_versions dv` that bare name binds to `d.id`. The condition silently becomes
 * `dv.document_id = dv.id`, which is never true, and every count returns zero. It is
 * a correctness bug that produces a plausible number rather than an error:
 * found only by noticing a count that was plausible and wrong.
 */

export interface DocumentSummary {
  id: string;
  caseId: string;
  docType: string;
  title: string;
  classification: Classification;
  status: string;
  createdAt: Date;
  createdByName: string;
  versionCount: number;
  currentVersionId: string | null;
  currentVersionNo: number | null;
  currentSha256: string | null;
  sizeBytes: number | null;
  mimeType: string | null;
}

/**
 * Invariant 5: the clearance and membership predicate is a WHERE clause here,
 * not a filter over the result. A PROTECTED_WITNESS statement is not merely
 * hidden from someone below clearance 3 — it is not in the result set, so it
 * cannot affect a count, a page total or a sort position.
 */
export async function listDocuments(actor: Actor, caseId: string): Promise<DocumentSummary[]> {
  return db
    .select({
      id: documents.id,
      caseId: documents.caseId,
      docType: documents.docType,
      title: documents.title,
      classification: documents.classification,
      status: documents.status,
      createdAt: documents.createdAt,
      createdByName: users.name,
      currentVersionId: documents.currentVersionId,
      versionCount: sql<number>`(
        SELECT count(*)::int FROM document_versions dv WHERE dv.document_id = "documents"."id"
      )`,
      currentVersionNo: sql<number | null>`(
        SELECT dv.version_no FROM document_versions dv WHERE dv.id = "documents"."current_version_id"
      )`,
      currentSha256: sql<string | null>`(
        SELECT dv.sha256 FROM document_versions dv WHERE dv.id = "documents"."current_version_id"
      )`,
      sizeBytes: sql<number | null>`(
        SELECT dv.size_bytes FROM document_versions dv WHERE dv.id = "documents"."current_version_id"
      )`,
      mimeType: sql<string | null>`(
        SELECT dv.mime_type FROM document_versions dv WHERE dv.id = "documents"."current_version_id"
      )`,
    })
    .from(documents)
    .innerJoin(users, eq(documents.createdBy, users.id))
    .where(
      and(
        eq(documents.caseId, caseId),
        visibilityPredicate(actor, sql`"documents"."case_id"`, sql`"documents"."classification"`),
      ),
    )
    .orderBy(desc(documents.createdAt));
}

export interface VersionNode {
  id: string;
  versionNo: number;
  parentVersionId: string | null;
  sha256: string;
  objectKey: string;
  objectVersionId: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: Date;
  createdByName: string;
  changeReason: string | null;
  isOriginal: boolean;
}

export interface DocumentDetail extends DocumentSummary {
  jurisdiction: string;
  caseNumber: string;
  versions: VersionNode[];
  custody: CustodyEntry[];
  /** Text extraction and embedding state for the current version. */
  indexing: IndexingState;
}

/**
 * Where the current version is in the pipeline.
 *
 * Reported honestly rather than as a spinner that always resolves: a
 * photograph with no text layer is `no_text`, not a perpetual "processing",
 * and a document awaiting the worker says so.
 */
export interface IndexingState {
  pages: number;
  chunks: number;
  languages: string[];
  status: 'indexed' | 'text_only' | 'pending' | 'no_text' | 'unreadable';
  /** Set when the pipeline gave up, so the page can say why. */
  lastError: string | null;
}

export interface CustodyEntry {
  id: string;
  eventType: string;
  fromUserName: string | null;
  toUserName: string | null;
  occurredAt: Date;
  recordedAt: Date;
  reason: string | null;
  versionNo: number | null;
}

/** Null when the document does not exist *or* the actor may not see it. */
export async function getDocument(
  actor: Actor,
  documentId: string,
): Promise<DocumentDetail | null> {
  const [record] = await db
    .select({
      id: documents.id,
      caseId: documents.caseId,
      docType: documents.docType,
      title: documents.title,
      classification: documents.classification,
      status: documents.status,
      createdAt: documents.createdAt,
      createdByName: users.name,
      currentVersionId: documents.currentVersionId,
      jurisdiction: cases.jurisdiction,
      caseNumber: cases.caseNumber,
      versionCount: sql<number>`(
        SELECT count(*)::int FROM document_versions dv WHERE dv.document_id = "documents"."id"
      )`,
      currentVersionNo: sql<number | null>`(
        SELECT dv.version_no FROM document_versions dv WHERE dv.id = "documents"."current_version_id"
      )`,
      currentSha256: sql<string | null>`(
        SELECT dv.sha256 FROM document_versions dv WHERE dv.id = "documents"."current_version_id"
      )`,
      sizeBytes: sql<number | null>`(
        SELECT dv.size_bytes FROM document_versions dv WHERE dv.id = "documents"."current_version_id"
      )`,
      mimeType: sql<string | null>`(
        SELECT dv.mime_type FROM document_versions dv WHERE dv.id = "documents"."current_version_id"
      )`,
    })
    .from(documents)
    .innerJoin(users, eq(documents.createdBy, users.id))
    .innerJoin(cases, eq(documents.caseId, cases.id))
    .where(
      and(
        eq(documents.id, documentId),
        visibilityPredicate(actor, sql`"documents"."case_id"`, sql`"documents"."classification"`),
      ),
    )
    .limit(1);

  if (!record) return null;

  const versions = await db
    .select({
      id: documentVersions.id,
      versionNo: documentVersions.versionNo,
      parentVersionId: documentVersions.parentVersionId,
      sha256: documentVersions.sha256,
      objectKey: documentVersions.objectKey,
      objectVersionId: documentVersions.objectVersionId,
      mimeType: documentVersions.mimeType,
      sizeBytes: documentVersions.sizeBytes,
      createdAt: documentVersions.createdAt,
      createdByName: users.name,
      changeReason: documentVersions.changeReason,
      isOriginal: documentVersions.isOriginal,
    })
    .from(documentVersions)
    .innerJoin(users, eq(documentVersions.createdBy, users.id))
    .where(eq(documentVersions.documentId, documentId))
    .orderBy(desc(documentVersions.versionNo));

  const fromUser = sql<string | null>`(SELECT u.name FROM users u WHERE u.id = "custody_events"."from_user")`;
  const toUser = sql<string | null>`(SELECT u.name FROM users u WHERE u.id = "custody_events"."to_user")`;

  const custody = await db
    .select({
      id: custodyEvents.id,
      eventType: custodyEvents.eventType,
      fromUserName: fromUser,
      toUserName: toUser,
      occurredAt: custodyEvents.occurredAt,
      recordedAt: custodyEvents.recordedAt,
      reason: custodyEvents.reason,
      versionNo: sql<number | null>`(
        SELECT dv.version_no FROM document_versions dv WHERE dv.id = "custody_events"."version_id"
      )`,
    })
    .from(custodyEvents)
    .where(eq(custodyEvents.documentId, documentId))
    .orderBy(asc(custodyEvents.occurredAt));

  const indexing = record.currentVersionId
    ? await getIndexingState(record.currentVersionId, record.mimeType)
    : { pages: 0, chunks: 0, languages: [], status: 'pending' as const, lastError: null };

  return { ...record, versions, custody, indexing };
}

/** Formats that carry no extractable text layer, so `no_text` is the correct end state. */
const OCR_CAPABLE = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/tiff',
  'image/gif',
  'text/plain',
]);

async function getIndexingState(
  versionId: string,
  mimeType: string | null,
): Promise<IndexingState> {
  const [text] = await db
    .select({
      pages: sql<number>`count(*)::int`,
      languages: sql<string[]>`coalesce(array_agg(DISTINCT ${documentText.lang}), ARRAY[]::text[])`,
    })
    .from(documentText)
    .where(eq(documentText.versionId, versionId));

  const [chunks] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(documentChunks)
    .where(eq(documentChunks.versionId, versionId));

  const [state] = await db
    .select({ status: documentIndexing.status, lastError: documentIndexing.lastError })
    .from(documentIndexing)
    .where(eq(documentIndexing.versionId, versionId))
    .limit(1);

  const pages = text?.pages ?? 0;
  const chunkCount = chunks?.count ?? 0;

  // The pipeline's own verdict wins where it has reached one, so a file it gave
  // up on says so instead of showing a spinner that will never resolve.
  const status: IndexingState['status'] =
    state?.status === 'UNREADABLE'
      ? 'unreadable'
      : chunkCount > 0
        ? 'indexed'
        : pages > 0
          ? 'text_only'
          : state?.status === 'NO_TEXT_LAYER' || (mimeType && !OCR_CAPABLE.has(mimeType))
            ? 'no_text'
            : 'pending';

  return {
    pages,
    chunks: chunkCount,
    languages: text?.languages ?? [],
    status,
    lastError: state?.lastError ?? null,
  };
}

/**
 * Resolves a version for download or verification, with the visibility
 * predicate applied. Returns null for both "no such version" and "not yours".
 */
export async function getVersionForActor(
  actor: Actor,
  versionId: string,
): Promise<{
  id: string;
  documentId: string;
  caseId: string;
  objectKey: string;
  objectVersionId: string;
  sha256: string;
  mimeType: string;
  sizeBytes: number;
  versionNo: number;
  title: string;
} | null> {
  const [row] = await db
    .select({
      id: documentVersions.id,
      documentId: documentVersions.documentId,
      caseId: documents.caseId,
      objectKey: documentVersions.objectKey,
      objectVersionId: documentVersions.objectVersionId,
      sha256: documentVersions.sha256,
      mimeType: documentVersions.mimeType,
      sizeBytes: documentVersions.sizeBytes,
      versionNo: documentVersions.versionNo,
      title: documents.title,
    })
    .from(documentVersions)
    .innerJoin(documents, eq(documentVersions.documentId, documents.id))
    .where(
      and(
        eq(documentVersions.id, versionId),
        visibilityPredicate(actor, sql`"documents"."case_id"`, sql`"documents"."classification"`),
      ),
    )
    .limit(1);

  return row ?? null;
}
