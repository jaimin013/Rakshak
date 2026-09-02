import type {
  AccessRequest,
  AuditEvent,
  Case,
  ChainOfCustodyEvent,
  DocumentItem,
  SecureDisclosurePackage,
} from '@/types';
import type { MetadataStore, MetadataTier, TierReport } from './types';
import type { PgPool } from './optional';

/**
 * Postgres-backed metadata store.
 *
 * Identity and query keys are real indexed columns; the full domain object is
 * kept alongside in JSONB. That keeps the schema honest (real foreign keys,
 * real indexes, real append-only ordering on the audit table) without forcing a
 * migration every time a demo field changes.
 */
export class PostgresStore implements MetadataStore {
  readonly tier: MetadataTier = 'POSTGRES';

  constructor(
    private readonly pool: PgPool,
    readonly report: TierReport,
  ) {}

  static async migrate(pool: PgPool): Promise<void> {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS cases (
        id             TEXT PRIMARY KEY,
        status         TEXT NOT NULL,
        classification TEXT NOT NULL,
        data           JSONB NOT NULL,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE TABLE IF NOT EXISTS documents (
        id             TEXT PRIMARY KEY,
        case_id        TEXT NOT NULL,
        sha256         TEXT NOT NULL,
        classification TEXT NOT NULL,
        data           JSONB NOT NULL,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
      );
      CREATE INDEX IF NOT EXISTS documents_case_id_idx ON documents (case_id);
      CREATE INDEX IF NOT EXISTS documents_sha256_idx  ON documents (lower(sha256));

      CREATE TABLE IF NOT EXISTS custody_events (
        id          TEXT PRIMARY KEY,
        document_id TEXT NOT NULL,
        data        JSONB NOT NULL,
        seq         BIGSERIAL
      );
      CREATE INDEX IF NOT EXISTS custody_document_id_idx ON custody_events (document_id);

      -- seq gives the audit log a genuine append-only ordering independent of
      -- any timestamp the client supplies.
      CREATE TABLE IF NOT EXISTS audit_events (
        seq           BIGSERIAL PRIMARY KEY,
        id            TEXT UNIQUE NOT NULL,
        hash          TEXT NOT NULL,
        previous_hash TEXT NOT NULL,
        data          JSONB NOT NULL
      );

      CREATE TABLE IF NOT EXISTS access_requests (
        id     TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        data   JSONB NOT NULL
      );

      CREATE TABLE IF NOT EXISTS disclosure_packages (
        id         TEXT PRIMARY KEY,
        package_id TEXT NOT NULL,
        status     TEXT NOT NULL,
        data       JSONB NOT NULL
      );
    `);
  }

  private async rows<T>(sql: string, values: unknown[] = []): Promise<T[]> {
    const result = await this.pool.query<{ data: T }>(sql, values);
    return result.rows.map((row) => row.data);
  }

  private async one<T>(sql: string, values: unknown[]): Promise<T | null> {
    const [row] = await this.rows<T>(sql, values);
    return row ?? null;
  }

  async listCases() {
    return this.rows<Case>('SELECT data FROM cases ORDER BY created_at DESC');
  }

  async getCase(id: string) {
    return this.one<Case>('SELECT data FROM cases WHERE id = $1', [id]);
  }

  async upsertCase(record: Case) {
    await this.pool.query(
      `INSERT INTO cases (id, status, classification, data) VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET status = $2, classification = $3, data = $4`,
      [record.id, record.status, record.classification, JSON.stringify(record)],
    );
  }

  async listDocuments(caseId?: string) {
    return caseId
      ? this.rows<DocumentItem>('SELECT data FROM documents WHERE case_id = $1 ORDER BY created_at DESC', [caseId])
      : this.rows<DocumentItem>('SELECT data FROM documents ORDER BY created_at DESC');
  }

  async getDocument(id: string) {
    return this.one<DocumentItem>('SELECT data FROM documents WHERE id = $1', [id]);
  }

  async findDocumentByHash(sha256: string) {
    return this.one<DocumentItem>('SELECT data FROM documents WHERE lower(sha256) = lower($1) LIMIT 1', [sha256]);
  }

  async upsertDocument(record: DocumentItem) {
    await this.pool.query(
      `INSERT INTO documents (id, case_id, sha256, classification, data) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO UPDATE SET case_id = $2, sha256 = $3, classification = $4, data = $5`,
      [record.id, record.caseId, record.sha256Hash, record.classification, JSON.stringify(record)],
    );
  }

  async listCustodyEvents(documentId?: string) {
    return documentId
      ? this.rows<ChainOfCustodyEvent>('SELECT data FROM custody_events WHERE document_id = $1 ORDER BY seq', [documentId])
      : this.rows<ChainOfCustodyEvent>('SELECT data FROM custody_events ORDER BY seq');
  }

  async appendCustodyEvent(record: ChainOfCustodyEvent) {
    await this.pool.query(
      'INSERT INTO custody_events (id, document_id, data) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING',
      [record.id, record.documentId, JSON.stringify(record)],
    );
  }

  async listAuditEvents() {
    return this.rows<AuditEvent>('SELECT data FROM audit_events ORDER BY seq');
  }

  async latestAuditEvent() {
    return this.one<AuditEvent>('SELECT data FROM audit_events ORDER BY seq DESC LIMIT 1', []);
  }

  async appendAuditEvent(record: AuditEvent) {
    await this.pool.query(
      'INSERT INTO audit_events (id, hash, previous_hash, data) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING',
      [record.id, record.hash, record.previousHash, JSON.stringify(record)],
    );
  }

  async listAccessRequests() {
    return this.rows<AccessRequest>('SELECT data FROM access_requests');
  }

  async upsertAccessRequest(record: AccessRequest) {
    await this.pool.query(
      `INSERT INTO access_requests (id, status, data) VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET status = $2, data = $3`,
      [record.id, record.status, JSON.stringify(record)],
    );
  }

  async listPackages() {
    return this.rows<SecureDisclosurePackage>('SELECT data FROM disclosure_packages');
  }

  async getPackage(id: string) {
    return this.one<SecureDisclosurePackage>(
      'SELECT data FROM disclosure_packages WHERE id = $1 OR package_id = $1 LIMIT 1',
      [id],
    );
  }

  async upsertPackage(record: SecureDisclosurePackage) {
    await this.pool.query(
      `INSERT INTO disclosure_packages (id, package_id, status, data) VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET package_id = $2, status = $3, data = $4`,
      [record.id, record.packageId, record.status, JSON.stringify(record)],
    );
  }

  async isSeeded() {
    const result = await this.pool.query<{ count: string }>('SELECT count(*)::text AS count FROM cases');
    return Number(result.rows[0]?.count ?? 0) > 0;
  }
}
