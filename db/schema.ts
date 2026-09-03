/**
 * SAKSHYA data model.
 *
 * Two structural commitments are visible here and are load-bearing:
 *
 *   - `document_versions.object_key` is derived from `sha256`, never chosen.
 *     The key IS the fingerprint (invariant 2), so a changed byte cannot land
 *     on the same key.
 *   - `custody_events` is bitemporal. `occurred_at` is when the handover
 *     happened in the world; `recorded_at` is when this system learned of it.
 *     A statement taken on 17 Aug and uploaded on 3 Sep has two real dates and
 *     a court cares about both.
 */
import { sql, type SQL } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
} from 'drizzle-orm/pg-core';

/** Postgres `tsvector`. Drizzle has no native mapping; we only ever read it via SQL. */
const tsvector = customType<{ data: string; driverData: string }>({
  dataType: () => 'tsvector',
});

// ---------------------------------------------------------------------------
// Enumerations
// ---------------------------------------------------------------------------

export const orgTypeEnum = pgEnum('org_type', ['POLICE', 'FSL', 'PROSECUTION', 'COURT']);

export const docTypeEnum = pgEnum('doc_type', [
  'FIR',
  'INVESTIGATION_RECORD',
  'WITNESS_STATEMENT',
  'CHARGE_SHEET',
  'FORENSIC_REPORT',
  'COURT_FILING',
  'EVIDENCE_RECORD',
  'LEGAL_NOTICE',
  'JUDGMENT',
]);

/**
 * Ordered least- to most-sensitive. The ordinal position IS the required
 * clearance level, so `classification <= user.clearance_level` is the whole
 * rule. `lib/authz/classification.ts` holds the mapping; keep them in step.
 */
export const classificationEnum = pgEnum('classification', [
  'PUBLIC',
  'INTERNAL',
  'CONFIDENTIAL',
  'RESTRICTED',
  'PROTECTED_WITNESS',
]);

export const caseStatusEnum = pgEnum('case_status', [
  'OPEN',
  'UNDER_INVESTIGATION',
  'AWAITING_FORENSICS',
  'CHARGE_SHEET_FILED',
  'IN_TRIAL',
  'CLOSED',
]);

export const documentStatusEnum = pgEnum('document_status', [
  'INGESTING',
  'ACTIVE',
  'SUPERSEDED',
  'WITHDRAWN',
]);

export const custodyEventTypeEnum = pgEnum('custody_event_type', [
  'REGISTERED',
  'VERSION_CREATED',
  'TRANSFERRED',
  'EXAMINED',
  'SEALED',
  'RELEASED_TO_COURT',
  'TAMPER_DRILL',
]);

export const auditActionEnum = pgEnum('audit_action', [
  'LOGIN',
  'LOGOUT',
  'CASE_CREATE',
  'CASE_UPDATE',
  'CASE_MEMBER_ADD',
  'CASE_MEMBER_REMOVE',
  'DOCUMENT_UPLOAD',
  'DOCUMENT_VERSION_CREATE',
  'VIEW',
  'DOWNLOAD',
  'SEARCH',
  'ASK',
  'VERIFY',
  'ACCESS_DENIED',
  'BREAK_GLASS_REQUEST',
  'BREAK_GLASS_GRANT',
  'BREAK_GLASS_EXPIRE',
  'CHECKPOINT_SIGNED',
  'DEADLINE_TRANSITION',
]);

export const resourceTypeEnum = pgEnum('resource_type', [
  'CASE',
  'DOCUMENT',
  'DOCUMENT_VERSION',
  'USER',
  'SYSTEM',
]);

export const accessRequestStatusEnum = pgEnum('access_request_status', [
  'PENDING',
  'GRANTED',
  'DENIED',
  'EXPIRED',
]);

export const deadlineStatusEnum = pgEnum('deadline_status', [
  'PENDING',
  'DUE_SOON',
  'BREACHED',
  'SATISFIED',
]);

// ---------------------------------------------------------------------------
// Identity and access
// ---------------------------------------------------------------------------

export const organizations = pgTable('organizations', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  type: orgTypeEnum('type').notNull(),
  jurisdiction: text('jurisdiction').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    orgId: uuid('org_id')
      .notNull()
      .references(() => organizations.id),
    rank: text('rank').notNull(),
    /** 0..4, compared against the classification ordinal. */
    clearanceLevel: integer('clearance_level').notNull().default(0),
    passwordHash: text('password_hash').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    emailIdx: uniqueIndex('users_email_key').on(t.email),
    orgIdx: index('users_org_idx').on(t.orgId),
  }),
);

/**
 * Relationship tuples, shaped like OpenFGA (`user:u1 | assigned_officer | case:c1`)
 * so the store can migrate to a real authorisation service without a data
 * rewrite. This is the extension point, not the primary rule engine.
 */
export const authzTuples = pgTable(
  'authz_tuples',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    subject: text('subject').notNull(),
    relation: text('relation').notNull(),
    object: text('object').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
  },
  (t) => ({
    tupleIdx: uniqueIndex('authz_tuples_key').on(t.subject, t.relation, t.object),
    objectIdx: index('authz_tuples_object_idx').on(t.object, t.relation),
  }),
);

/** Break-glass. `reason` is mandatory by constraint, not by convention. */
export const accessRequests = pgTable(
  'access_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    resourceType: resourceTypeEnum('resource_type').notNull(),
    resourceId: uuid('resource_id').notNull(),
    reason: text('reason').notNull(),
    status: accessRequestStatusEnum('status').notNull().default('PENDING'),
    grantedBy: uuid('granted_by').references(() => users.id),
    grantedAt: timestamp('granted_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    activeIdx: index('access_requests_active_idx').on(t.userId, t.resourceId, t.status),
  }),
);

// ---------------------------------------------------------------------------
// Cases and documents
// ---------------------------------------------------------------------------

export const cases = pgTable(
  'cases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    caseNumber: text('case_number').notNull(),
    firId: text('fir_id').notNull(),
    title: text('title').notNull(),
    policeStation: text('police_station').notNull(),
    jurisdiction: text('jurisdiction').notNull(),
    offenceSections: text('offence_sections').array().notNull().default(sql`ARRAY[]::text[]`),
    maxPunishmentYears: integer('max_punishment_years').notNull().default(0),
    status: caseStatusEnum('status').notNull().default('OPEN'),
    /** FIR registration instant — the origin of every BNSS statutory clock. */
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    firIdx: uniqueIndex('cases_fir_id_key').on(t.firId),
    caseNumberIdx: uniqueIndex('cases_case_number_key').on(t.caseNumber),
    statusIdx: index('cases_status_idx').on(t.status),
  }),
);

/**
 * Membership is never hard-deleted: unassignment sets `unassigned_at`, so a
 * historical audit entry can still be explained ("she was assigned then").
 */
export const caseMembers = pgTable(
  'case_members',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    role: text('role').notNull(),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).notNull().defaultNow(),
    unassignedAt: timestamp('unassigned_at', { withTimezone: true }),
  },
  (t) => ({
    lookupIdx: index('case_members_lookup_idx').on(t.userId, t.caseId, t.unassignedAt),
    caseIdx: index('case_members_case_idx').on(t.caseId),
  }),
);

export const documents = pgTable(
  'documents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id),
    docType: docTypeEnum('doc_type').notNull(),
    title: text('title').notNull(),
    classification: classificationEnum('classification').notNull().default('INTERNAL'),
    status: documentStatusEnum('status').notNull().default('INGESTING'),
    /** FK added in migration 0001 — circular with document_versions.document_id. */
    currentVersionId: uuid('current_version_id'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    caseIdx: index('documents_case_idx').on(t.caseId),
    classificationIdx: index('documents_classification_idx').on(t.classification),
  }),
);

export const documentVersions = pgTable(
  'document_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    documentId: uuid('document_id')
      .notNull()
      .references(() => documents.id),
    versionNo: integer('version_no').notNull(),
    parentVersionId: uuid('parent_version_id'),
    /** `originals/<sha[0:2]>/<sha[2:4]>/<sha>` — derived, never chosen. */
    objectKey: text('object_key').notNull(),
    /**
     * The S3 version id of the exact immutable object this row describes.
     *
     * Object Lock protects a *version*, not a key. With versioning enabled — and
     * versioning is a precondition of Object Lock — anyone holding storage
     * credentials can PUT a new current version at the same key, or add a delete
     * marker. Neither destroys the retained original, but both shadow it, so a
     * read of "the latest object at this key" would return the attacker's bytes.
     *
     * Pinning the version id closes that: every read fetches this exact version,
     * which compliance-mode retention makes immutable and undeletable. Verified
     * by `pnpm demo:tamper`.
     */
    objectVersionId: text('object_version_id').notNull(),
    sha256: text('sha256').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    changeReason: text('change_reason'),
    isOriginal: boolean('is_original').notNull().default(false),
  },
  (t) => ({
    docVersionIdx: uniqueIndex('document_versions_doc_no_key').on(t.documentId, t.versionNo),
    shaIdx: index('document_versions_sha_idx').on(t.sha256),
    objectKeyIdx: index('document_versions_object_key_idx').on(t.objectKey),
    parentIdx: index('document_versions_parent_idx').on(t.parentVersionId),
  }),
);

export const documentText = pgTable(
  'document_text',
  {
    versionId: uuid('version_id')
      .notNull()
      .references(() => documentVersions.id),
    pageNo: integer('page_no').notNull(),
    content: text('content').notNull(),
    lang: text('lang').notNull().default('unknown'),
    /**
     * `simple` rather than `english`: the corpus is multilingual (Gujarati,
     * Hindi, English) and `simple` is both immutable and language-agnostic.
     */
    tsv: tsvector('tsv').generatedAlwaysAs(
      (): SQL => sql`to_tsvector('simple', ${documentText.content})`,
    ),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.versionId, t.pageNo] }),
    tsvIdx: index('document_text_tsv_idx').using('gin', t.tsv),
    trgmIdx: index('document_text_trgm_idx').using('gin', sql`${t.content} gin_trgm_ops`),
  }),
);

export const indexingStatusEnum = pgEnum('indexing_status', [
  'PENDING',
  'EXTRACTED',
  'INDEXED',
  /** No text layer by nature — a photograph, an audio or video recording. */
  'NO_TEXT_LAYER',
  /** Tried and cannot be read: corrupt, or a format the engine cannot open. */
  'UNREADABLE',
]);

/**
 * What the extraction pipeline has learned about a version.
 *
 * This exists so `reindex-sweep` has memory. Without it the sweep compares
 * "should have text" against "has text" and re-enqueues the difference forever
 * — including files that are genuinely unreadable, which fail identically on
 * every attempt. That is unbounded futile work that grows with every corrupt
 * upload, and it buries the real failures it was built to catch.
 *
 * Derived data, so it is mutable and rebuildable: unlike document_versions, a
 * row here is a conclusion about an object rather than a fact about the past.
 */
export const documentIndexing = pgTable(
  'document_indexing',
  {
    versionId: uuid('version_id')
      .primaryKey()
      .references(() => documentVersions.id),
    status: indexingStatusEnum('status').notNull().default('PENDING'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    /** Which engine produced the text, for reproducibility. */
    engine: text('engine'),
    pageCount: integer('page_count').notNull().default(0),
    chunkCount: integer('chunk_count').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    statusIdx: index('document_indexing_status_idx').on(t.status, t.updatedAt),
  }),
);

export const documentChunks = pgTable(
  'document_chunks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    versionId: uuid('version_id')
      .notNull()
      .references(() => documentVersions.id),
    pageNo: integer('page_no').notNull(),
    chunkNo: integer('chunk_no').notNull(),
    content: text('content').notNull(),
    /** bge-m3, 1024 dimensions. */
    embedding: vector('embedding', { dimensions: 1024 }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    versionIdx: index('document_chunks_version_idx').on(t.versionId),
    chunkKey: uniqueIndex('document_chunks_key').on(t.versionId, t.pageNo, t.chunkNo),
    embeddingIdx: index('document_chunks_embedding_idx')
      .using('hnsw', t.embedding.op('vector_cosine_ops')),
  }),
);

// ---------------------------------------------------------------------------
// Trust and provenance
// ---------------------------------------------------------------------------

export const custodyEvents = pgTable(
  'custody_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id),
    documentId: uuid('document_id').references(() => documents.id),
    versionId: uuid('version_id').references(() => documentVersions.id),
    eventType: custodyEventTypeEnum('event_type').notNull(),
    fromUser: uuid('from_user').references(() => users.id),
    toUser: uuid('to_user').references(() => users.id),
    fromOrg: uuid('from_org').references(() => organizations.id),
    toOrg: uuid('to_org').references(() => organizations.id),
    /** Valid time: when it happened in the world. */
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    /** Transaction time: when this system learned of it. */
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull().defaultNow(),
    reason: text('reason'),
  },
  (t) => ({
    documentIdx: index('custody_events_document_idx').on(t.documentId, t.occurredAt),
    caseIdx: index('custody_events_case_idx').on(t.caseId, t.occurredAt),
  }),
);

/**
 * Transactional outbox. Written in the same transaction as the change it
 * describes (invariant 4); the worker publishes it afterwards. Nothing that
 * touches a document commits without a row here.
 */
export const outbox = pgTable(
  'outbox',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    aggregateType: text('aggregate_type').notNull(),
    aggregateId: text('aggregate_id').notNull(),
    topic: text('topic').notNull(),
    payload: jsonb('payload').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
  },
  (t) => ({
    unpublishedIdx: index('outbox_unpublished_idx').on(t.publishedAt, t.createdAt),
  }),
);

/**
 * The append-only log. `seq` is the log order and the Merkle leaf index origin;
 * `leaf_hash` is sha256 over the canonical JSON of the event.
 */
export const auditEvents = pgTable(
  'audit_events',
  {
    seq: bigserial('seq', { mode: 'number' }).primaryKey(),
    actorId: uuid('actor_id').references(() => users.id),
    action: auditActionEnum('action').notNull(),
    resourceType: resourceTypeEnum('resource_type').notNull(),
    resourceId: uuid('resource_id'),
    caseId: uuid('case_id').references(() => cases.id),
    ip: text('ip'),
    userAgent: text('user_agent'),
    reason: text('reason'),
    payload: jsonb('payload').notNull().default(sql`'{}'::jsonb`),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
    leafHash: text('leaf_hash').notNull(),
    /**
     * Invariant 4, made structural: an audit event cannot exist without the
     * outbox row written in the same transaction. NOT NULL plus a foreign key
     * means there is no way to commit one without the other.
     */
    outboxId: uuid('outbox_id')
      .notNull()
      .references(() => outbox.id),
  },
  (t) => ({
    actorIdx: index('audit_events_actor_idx').on(t.actorId, t.occurredAt),
    caseIdx: index('audit_events_case_idx').on(t.caseId, t.occurredAt),
    resourceIdx: index('audit_events_resource_idx').on(t.resourceType, t.resourceId),
    actionIdx: index('audit_events_action_idx').on(t.action),
  }),
);

export const merkleCheckpoints = pgTable(
  'merkle_checkpoints',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Number of leaves covered — the log is verifiable up to audit_events.seq = tree_size. */
    treeSize: integer('tree_size').notNull(),
    rootHash: text('root_hash').notNull(),
    signedAt: timestamp('signed_at', { withTimezone: true }).notNull().defaultNow(),
    signature: text('signature').notNull(),
    keyId: text('key_id').notNull(),
    algorithm: text('algorithm').notNull().default('RSASSA-PKCS1-v1_5/SHA-256'),
    /** Where the root was externally anchored, once an anchor exists. */
    anchorRef: text('anchor_ref'),
  },
  (t) => ({
    treeSizeIdx: uniqueIndex('merkle_checkpoints_tree_size_key').on(t.treeSize),
  }),
);

// ---------------------------------------------------------------------------
// Statutory
// ---------------------------------------------------------------------------

export const statutoryDeadlines = pgTable(
  'statutory_deadlines',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    caseId: uuid('case_id')
      .notNull()
      .references(() => cases.id),
    ruleCode: text('rule_code').notNull(),
    description: text('description').notNull(),
    /** e.g. "BNSS s. 187" — the UI cites this, so it is data, not a label. */
    basisSection: text('basis_section').notNull(),
    dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
    satisfiedAt: timestamp('satisfied_at', { withTimezone: true }),
    satisfiedBy: uuid('satisfied_by').references(() => documents.id),
    status: deadlineStatusEnum('status').notNull().default('PENDING'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    caseRuleIdx: uniqueIndex('statutory_deadlines_case_rule_key').on(t.caseId, t.ruleCode),
    dueIdx: index('statutory_deadlines_due_idx').on(t.status, t.dueAt),
  }),
);
