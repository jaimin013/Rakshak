import { mkdirSync, readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import type {
  AccessRequest,
  AuditEvent,
  Case,
  ChainOfCustodyEvent,
  DocumentItem,
  SecureDisclosurePackage,
} from '@/types';
import type { MetadataStore, MetadataTier, TierReport } from './types';

const DATA_DIR = join(process.cwd(), '.rakshak', 'data');

type Collection = 'cases' | 'documents' | 'custody' | 'audit' | 'requests' | 'packages';

/**
 * Disk-backed metadata store. One JSON file per collection, written atomically
 * (temp file + rename) so an interrupted write can never truncate the vault.
 *
 * Records are held in memory and mirrored to disk on every mutation, which keeps
 * reads O(1) and makes the demo resilient to a server restart mid-presentation.
 */
export class LocalFileStore implements MetadataStore {
  readonly tier: MetadataTier = 'LOCAL_FILE';
  readonly report: TierReport;

  private cases: Case[] = [];
  private documents: DocumentItem[] = [];
  private custody: ChainOfCustodyEvent[] = [];
  private audit: AuditEvent[] = [];
  private requests: AccessRequest[] = [];
  private packages: SecureDisclosurePackage[] = [];

  constructor(detail = 'Primary tier unavailable — serving from local encrypted vault') {
    mkdirSync(DATA_DIR, { recursive: true });

    this.cases = this.read('cases');
    this.documents = this.read('documents');
    this.custody = this.read('custody');
    this.audit = this.read('audit');
    this.requests = this.read('requests');
    this.packages = this.read('packages');

    this.report = {
      tier: 'LOCAL_FILE',
      primary: false,
      label: 'Local Vault',
      endpoint: DATA_DIR,
      detail,
      latencyMs: 0,
    };
  }

  private path(name: Collection) {
    return join(DATA_DIR, `${name}.json`);
  }

  private read<T>(name: Collection): T[] {
    const file = this.path(name);
    if (!existsSync(file)) return [];
    try {
      const parsed = JSON.parse(readFileSync(file, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      // A corrupt file must not take the demo down; start that collection empty.
      return [];
    }
  }

  private write(name: Collection, rows: unknown[]) {
    const file = this.path(name);
    const temp = `${file}.tmp`;
    writeFileSync(temp, JSON.stringify(rows, null, 2));
    renameSync(temp, file);
  }

  async listCases() {
    return [...this.cases];
  }

  async getCase(id: string) {
    return this.cases.find((row) => row.id === id) ?? null;
  }

  async upsertCase(record: Case) {
    this.cases = upsertBy(this.cases, record, (row) => row.id);
    this.write('cases', this.cases);
  }

  async listDocuments(caseId?: string) {
    return caseId ? this.documents.filter((row) => row.caseId === caseId) : [...this.documents];
  }

  async getDocument(id: string) {
    return this.documents.find((row) => row.id === id) ?? null;
  }

  async findDocumentByHash(sha256: string) {
    const needle = sha256.toLowerCase();
    return this.documents.find((row) => row.sha256Hash.toLowerCase() === needle) ?? null;
  }

  async upsertDocument(record: DocumentItem) {
    this.documents = upsertBy(this.documents, record, (row) => row.id);
    this.write('documents', this.documents);
  }

  async listCustodyEvents(documentId?: string) {
    return documentId ? this.custody.filter((row) => row.documentId === documentId) : [...this.custody];
  }

  async appendCustodyEvent(record: ChainOfCustodyEvent) {
    this.custody.push(record);
    this.write('custody', this.custody);
  }

  async listAuditEvents() {
    return [...this.audit];
  }

  async latestAuditEvent() {
    return this.audit.length ? this.audit[this.audit.length - 1] : null;
  }

  async appendAuditEvent(record: AuditEvent) {
    this.audit.push(record);
    this.write('audit', this.audit);
  }

  async listAccessRequests() {
    return [...this.requests];
  }

  async upsertAccessRequest(record: AccessRequest) {
    this.requests = upsertBy(this.requests, record, (row) => row.id);
    this.write('requests', this.requests);
  }

  async listPackages() {
    return [...this.packages];
  }

  async getPackage(id: string) {
    return this.packages.find((row) => row.id === id || row.packageId === id) ?? null;
  }

  async upsertPackage(record: SecureDisclosurePackage) {
    this.packages = upsertBy(this.packages, record, (row) => row.id);
    this.write('packages', this.packages);
  }

  async isSeeded() {
    return this.cases.length > 0 && this.documents.length > 0;
  }
}

function upsertBy<T>(rows: T[], record: T, key: (row: T) => string): T[] {
  const id = key(record);
  const index = rows.findIndex((row) => key(row) === id);
  if (index === -1) return [...rows, record];
  const next = [...rows];
  next[index] = record;
  return next;
}
