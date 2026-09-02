import type {
  AccessRequest,
  AuditEvent,
  Case,
  ChainOfCustodyEvent,
  DocumentItem,
  SecureDisclosurePackage,
} from '@/types';

/**
 * RAKSHAK runs on two interchangeable storage tiers.
 *
 *   PRIMARY    Postgres + MinIO. Used when those services answer a health probe.
 *   FALLBACK   Local append-only files under .rakshak/. Needs no services at all.
 *
 * The fallback is not a stub: it persists across restarts and implements the
 * same contract, so the demo behaves identically whether or not Docker is up.
 */
export type MetadataTier = 'POSTGRES' | 'LOCAL_FILE';
export type BlobTier = 'MINIO' | 'LOCAL_FILE';

export interface TierReport {
  tier: MetadataTier | BlobTier;
  /** True when the primary service connected; false when we fell back to disk. */
  primary: boolean;
  label: string;
  endpoint: string;
  detail: string;
  latencyMs: number | null;
}

/** Metadata persistence. The repository never branches on which tier is live. */
export interface MetadataStore {
  readonly tier: MetadataTier;
  readonly report: TierReport;

  listCases(): Promise<Case[]>;
  getCase(id: string): Promise<Case | null>;
  upsertCase(record: Case): Promise<void>;

  listDocuments(caseId?: string): Promise<DocumentItem[]>;
  getDocument(id: string): Promise<DocumentItem | null>;
  findDocumentByHash(sha256: string): Promise<DocumentItem | null>;
  upsertDocument(record: DocumentItem): Promise<void>;

  listCustodyEvents(documentId?: string): Promise<ChainOfCustodyEvent[]>;
  appendCustodyEvent(record: ChainOfCustodyEvent): Promise<void>;

  /** Ordered oldest-first — the order the hash chain was built in. */
  listAuditEvents(): Promise<AuditEvent[]>;
  latestAuditEvent(): Promise<AuditEvent | null>;
  appendAuditEvent(record: AuditEvent): Promise<void>;

  listAccessRequests(): Promise<AccessRequest[]>;
  upsertAccessRequest(record: AccessRequest): Promise<void>;

  listPackages(): Promise<SecureDisclosurePackage[]>;
  getPackage(id: string): Promise<SecureDisclosurePackage | null>;
  upsertPackage(record: SecureDisclosurePackage): Promise<void>;

  /** Lets seeding stay idempotent across restarts. */
  isSeeded(): Promise<boolean>;
}

export interface StoredObject {
  key: string;
  size: number;
  etag: string;
  contentType: string;
}

/** Object storage for the evidence bytes themselves (the WORM vault). */
export interface BlobStore {
  readonly tier: BlobTier;
  readonly report: TierReport;
  readonly bucket: string;

  put(key: string, body: Buffer, contentType: string): Promise<StoredObject>;
  get(key: string): Promise<Buffer | null>;
  stat(key: string): Promise<StoredObject | null>;

  /**
   * Replaces an object's bytes, bypassing the write-once guard.
   *
   * This exists solely for the tamper drill: it models an attacker who reached
   * the object store directly, out of band from the application. Detection then
   * has to come from the fingerprint and signature, which is the whole point of
   * the integrity design. It is never called on a normal code path.
   */
  overwriteForDrill(key: string, body: Buffer, contentType: string): Promise<StoredObject>;
}
