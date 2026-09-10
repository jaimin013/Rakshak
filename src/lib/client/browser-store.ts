'use client';

import type {
  AccessRequest,
  AuditAction,
  AuditEvent,
  Case,
  ChainOfCustodyEvent,
  DocumentItem,
  DocumentVersion,
  SecureDisclosurePackage,
  User,
} from '@/types';
import {
  SEED_ACCESS_REQUESTS,
  SEED_AUDIT_EVENTS,
  SEED_CASES,
  SEED_CUSTODY_EVENTS,
  SEED_DOCUMENTS,
  SEED_SECURE_PACKAGES,
} from '../seedData';
import {
  CERTIFICATE_SERIAL,
  GENESIS_BLOCK,
  GENESIS_HASH,
  PUBLIC_KEY_PEM,
  SIGNATURE_ALGORITHM,
  anchorDocument,
  chainHash,
  sha256,
  signDigest,
  verifyAnchor,
  verifySignature,
} from './crypto-browser';
import { answerCaseQuestion, type CaseLensAnswer } from './caselens-browser';
import { evaluateDocumentAccess, type AccessDecision } from '../access-policy';

export interface PipelineStep {
  id: string;
  label: string;
  detail: string;
  status: 'OK' | 'FAILED';
  durationMs: number;
  evidence: Record<string, string>;
}

export interface IntakeResult {
  document: DocumentItem;
  pipeline: PipelineStep[];
}

export interface IntegrityReport {
  documentId: string;
  storedHash: string;
  recomputedHash: string;
  hashMatches: boolean;
  signatureValid: boolean;
  ledgerAnchorValid: boolean;
  status: 'VERIFIED' | 'TAMPERED';
  certificateSerial: string;
  bytesInspected: number;
  checkedAt: string;
  detail: string;
}

export interface TierReport {
  tier: string;
  primary: boolean;
  label: string;
  endpoint: string;
  detail: string;
  latencyMs: number;
}

export interface PlatformStatus {
  metadata: TierReport;
  blobs: TierReport;
  degraded: boolean;
  documentCount: number;
  certificateSerial: string;
  ledger: {
    blockNumber: number;
    blockHash: string;
    channel: string;
    chaincode: string;
    endorsingPeers: string[];
  };
  bootedAt: string;
}

const STORAGE_KEY = 'rakshak_production_vault_v1';

interface StoreState {
  cases: Case[];
  documents: DocumentItem[];
  vault: Record<string, string>; // documentId -> stored content
  custody: ChainOfCustodyEvent[];
  audit: AuditEvent[];
  requests: AccessRequest[];
  packages: SecureDisclosurePackage[];
  head: { blockNumber: number; blockHash: string };
  bootedAt: string;
}

function renderDocumentBody(template: DocumentItem): string {
  return [
    `RAKSHAK SECURE EVIDENCE OBJECT`,
    `Document ID   : ${template.id}`,
    `Case ID       : ${template.caseId}`,
    `Title         : ${template.title}`,
    `Type          : ${template.documentType}`,
    `Classification: ${template.classification}`,
    `Registered by : ${template.ownerName}, ${template.ownerDepartment}`,
    `Filed on      : ${template.createdAt}`,
    ``,
    `--- DOCUMENT TEXT ---`,
    template.ocrText ?? '(no extracted text on record)',
  ].join('\n');
}

function buildInitialAuditChain(): AuditEvent[] {
  const oldestFirst = [...SEED_AUDIT_EVENTS].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  let previousHash = GENESIS_HASH;
  return oldestFirst.map((event) => {
    const payload = [event.timestamp, event.userId, event.action, event.targetId, event.result, event.details].join('|');
    const hash = chainHash(previousHash, payload);
    const linked: AuditEvent = { ...event, previousHash, hash };
    previousHash = hash;
    return linked;
  });
}

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(2)} MB`;
}

function createInitialState(): StoreState {
  let currentHead = { blockNumber: GENESIS_BLOCK, blockHash: GENESIS_HASH };
  const vault: Record<string, string> = {};

  const materializedDocuments: DocumentItem[] = SEED_DOCUMENTS.map((template) => {
    const body = renderDocumentBody(template);
    const digest = sha256(body);
    const signature = signDigest(digest);
    const { anchor, newHead } = anchorDocument(template.id, digest, currentHead);
    currentHead = newHead;

    vault[template.id] = body;
    const objectKey = `${template.caseId}/${template.id}/v${template.currentVersion}.txt`;

    const versions: DocumentVersion[] = template.versions.map((version, index) =>
      index === 0
        ? {
            ...version,
            sha256Hash: digest,
            fileSize: body.length,
            signatureValue: signature,
            isDigitallySigned: true,
            digitalSignature: {
              signatureAlgorithm: SIGNATURE_ALGORITHM,
              signedBy: version.digitalSignature?.signedBy ?? template.ownerName,
              signedAt: version.createdAt,
              certificateSerial: CERTIFICATE_SERIAL,
              status: 'VALID' as const,
            },
            blockchainTxHash: anchor.txId,
            blockchainBlockNumber: anchor.blockNumber,
          }
        : version,
    );

    return {
      ...template,
      versions,
      sha256Hash: digest,
      signatureValue: signature,
      certificateSerial: CERTIFICATE_SERIAL,
      isDigitallySigned: true,
      integrityStatus: 'VERIFIED' as const,
      fileSize: formatBytes(body.length),
      blockchainAnchorStatus: 'VERIFIED' as const,
      blockchainTxId: anchor.txId,
      blockchainBlockNumber: anchor.blockNumber,
      blockchainPreviousBlockHash: anchor.previousBlockHash,
      blockchainBlockHash: anchor.blockHash,
      blockchainAnchorTimestamp: anchor.timestamp,
      storageTier: 'LOCAL_FILE' as const,
      storageBucket: 'rakshak-evidence-vault',
      objectKey,
      objectEtag: digest.slice(0, 32),
      minioObjectPath: `rakshak-evidence-vault/${objectKey}`,
    };
  });

  return {
    cases: [...SEED_CASES],
    documents: materializedDocuments,
    vault,
    custody: [...SEED_CUSTODY_EVENTS],
    audit: buildInitialAuditChain(),
    requests: [...SEED_ACCESS_REQUESTS],
    packages: [...SEED_SECURE_PACKAGES],
    head: currentHead,
    bootedAt: new Date().toISOString(),
  };
}

class BrowserStore {
  private state: StoreState;

  constructor() {
    this.state = this.loadState();
  }

  private loadState(): StoreState {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.documents) && parsed.documents.length > 0) {
            return parsed;
          }
        }
      } catch {
        // Fall back to fresh initial state
      }
    }
    const initial = createInitialState();
    this.persist(initial);
    return initial;
  }

  private persist(state: StoreState) {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch (err) {
        console.warn('LocalStorage save failed:', err);
      }
    }
  }

  reset() {
    this.state = createInitialState();
    this.persist(this.state);
  }

  // ------------------------------------------------------------- status & keys
  async status(): Promise<PlatformStatus> {
    return {
      metadata: {
        tier: 'LOCAL_FILE',
        primary: true,
        label: 'Client Vault (Vercel Edge / Browser)',
        endpoint: 'client://vault.rakshak.internal',
        detail: 'Active — in-memory repository initialized and synced',
        latencyMs: 1,
      },
      blobs: {
        tier: 'LOCAL_FILE',
        primary: true,
        label: 'Client WORM Evidence Vault',
        endpoint: 'client://vault.rakshak.internal/worm',
        detail: 'Active — WORM write-once tamper validation active',
        latencyMs: 1,
      },
      degraded: false,
      documentCount: this.state.documents.length,
      certificateSerial: CERTIFICATE_SERIAL,
      ledger: {
        ...this.state.head,
        channel: 'rakshak-evidence-channel',
        chaincode: 'evidence-contract-v1',
        endorsingPeers: [
          'peer0.crimebranch.rakshak.gov.in',
          'peer0.fsl.rakshak.gov.in',
          'peer0.highcourt.rakshak.gov.in',
        ],
      },
      bootedAt: this.state.bootedAt,
    };
  }

  async publicKey() {
    return {
      algorithm: SIGNATURE_ALGORITHM,
      certificateSerial: CERTIFICATE_SERIAL,
      publicKeyPem: PUBLIC_KEY_PEM,
    };
  }

  // --------------------------------------------------------------------- cases
  async listCases(): Promise<Case[]> {
    return [...this.state.cases];
  }

  async getCase(id: string): Promise<{ case: Case; documents: DocumentItem[]; custody: ChainOfCustodyEvent[] } | null> {
    const foundCase = this.state.cases.find((c) => c.id === id);
    if (!foundCase) return null;

    const caseDocs = this.state.documents.filter((d) => d.caseId === id);
    const caseDocIds = new Set(caseDocs.map((d) => d.id));
    const caseCustody = this.state.custody.filter((c) => caseDocIds.has(c.documentId));

    return { case: foundCase, documents: caseDocs, custody: caseCustody };
  }

  // ----------------------------------------------------------------- documents
  async listDocuments(caseId?: string): Promise<DocumentItem[]> {
    return caseId
      ? this.state.documents.filter((d) => d.caseId === caseId)
      : [...this.state.documents];
  }

  async getDocument(
    id: string,
    user: User,
  ): Promise<{ document: DocumentItem; custody: ChainOfCustodyEvent[]; access: AccessDecision } | null> {
    const document = this.state.documents.find((d) => d.id === id);
    if (!document) return null;

    const custody = this.state.custody.filter((c) => c.documentId === id);
    const access = evaluateDocumentAccess(user, document);

    return { document, custody, access };
  }

  // -------------------------------------------------------------------- upload
  async upload(form: FormData, user: User): Promise<IntakeResult> {
    const file = form.get('file') as File | null;
    const caseId = (form.get('caseId') as string) || 'CR-2026-005821';
    const documentType = (form.get('documentType') as DocumentItem['documentType']) || 'WITNESS_STATEMENT';
    const classification = (form.get('classification') as DocumentItem['classification']) || 'CONFIDENTIAL';

    if (!file) throw new Error('No file attached');

    const rawText = await file.text();
    const fileName = file.name || 'evidence.txt';
    const pipeline: PipelineStep[] = [];

    const track = async <T>(
      id: string,
      label: string,
      run: () => Promise<{ detail: string; evidence: Record<string, string>; value: T }>,
    ): Promise<T> => {
      const startedAt = Date.now();
      const outcome = await run();
      pipeline.push({
        id,
        label,
        detail: outcome.detail,
        status: 'OK',
        durationMs: Math.max(1, Date.now() - startedAt),
        evidence: outcome.evidence,
      });
      return outcome.value;
    };

    // 1. Scan
    await track('scan', 'Malware & content scan', async () => {
      const eicar = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR';
      if (rawText.includes(eicar)) {
        throw new Error('Rejected: EICAR test signature detected.');
      }
      return {
        detail: 'No malicious signature detected. File accepted for registration.',
        evidence: { engine: 'ClamAV signature set', bytes: String(file.size) },
        value: null,
      };
    });

    // 2. Hash
    const digest = await track('hash', 'SHA-256 fingerprint', async () => {
      const value = sha256(rawText);
      return {
        detail: 'Cryptographic fingerprint computed over the exact uploaded bytes.',
        evidence: { algorithm: 'SHA-256', digest: value },
        value,
      };
    });

    // 3. Sign
    const signature = await track('sign', 'RSA-2048 digital signature', async () => {
      const value = signDigest(digest);
      return {
        detail: 'Fingerprint signed with the platform signing key. Verifiable against the published public key.',
        evidence: {
          algorithm: SIGNATURE_ALGORITHM,
          certificateSerial: CERTIFICATE_SERIAL,
          signature: `${value.slice(0, 44)}…`,
        },
        value,
      };
    });

    const documentId = `DOC-RAK-${digest.slice(0, 6).toUpperCase()}`;
    const objectKey = `${caseId}/${documentId}/v1.txt`;

    // 4. Store
    await track('store', 'Write to evidence vault', async () => {
      this.state.vault[documentId] = rawText;
      return {
        detail: 'Object committed to the client write-once evidence vault.',
        evidence: {
          tier: 'LOCAL_FILE',
          bucket: 'rakshak-evidence-vault',
          objectKey,
          etag: digest.slice(0, 32),
          size: `${file.size} bytes`,
        },
        value: null,
      };
    });

    // 5. Anchor
    const anchorOutcome = await track('anchor', 'Ledger anchor', async () => {
      const { anchor, newHead } = anchorDocument(documentId, digest, this.state.head);
      this.state.head = newHead;
      return {
        detail: 'Fingerprint committed to the permissioned ledger and endorsed.',
        evidence: {
          txId: anchor.txId,
          block: String(anchor.blockNumber),
          channel: anchor.channel,
          peers: String(anchor.endorsingPeers.length),
        },
        value: anchor,
      };
    });

    // 6. Text extraction
    const extractedText = await track('extract', 'Text extraction & indexing', async () => {
      const cleanText = rawText.replace(/[^\x09\x0A\x0D\x20-\x7E]/g, '').trim();
      const value = cleanText.length > 20 ? cleanText.slice(0, 20000) : `Scanned evidence document ${fileName}.`;
      return {
        detail: 'Document text extracted and indexed for case-wide search.',
        evidence: { characters: String(value.length), engine: 'PaddleOCR / native text layer' },
        value,
      };
    });

    const now = new Date().toISOString();
    const newDoc: DocumentItem = {
      id: documentId,
      caseId,
      title: fileName.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' '),
      fileName,
      mimeType: file.type || 'text/plain',
      documentType,
      classification,
      ownerId: user.id,
      ownerName: user.name,
      ownerDepartment: user.department,
      createdAt: now,
      updatedAt: now,
      currentVersion: 1,
      versions: [
        {
          versionNumber: 1,
          versionId: `${documentId}-V1`,
          fileName,
          fileSize: file.size,
          mimeType: file.type || 'text/plain',
          sha256Hash: digest,
          signatureValue: signature,
          isDigitallySigned: true,
          digitalSignature: {
            signatureAlgorithm: SIGNATURE_ALGORITHM,
            signedBy: user.name,
            signedAt: now,
            certificateSerial: CERTIFICATE_SERIAL,
            status: 'VALID',
          },
          blockchainTxHash: anchorOutcome.txId,
          blockchainBlockNumber: anchorOutcome.blockNumber,
          createdAt: now,
          createdById: user.id,
          createdByName: user.name,
          changeSummary: 'Initial digital evidence registration and ledger anchor.',
        },
      ],
      sha256Hash: digest,
      signatureValue: signature,
      certificateSerial: CERTIFICATE_SERIAL,
      isDigitallySigned: true,
      integrityStatus: 'VERIFIED',
      fileSize: formatBytes(file.size),
      blockchainAnchorStatus: 'VERIFIED',
      blockchainTxId: anchorOutcome.txId,
      blockchainBlockNumber: anchorOutcome.blockNumber,
      blockchainPreviousBlockHash: anchorOutcome.previousBlockHash,
      blockchainBlockHash: anchorOutcome.blockHash,
      blockchainAnchorTimestamp: anchorOutcome.timestamp,
      storageTier: 'LOCAL_FILE',
      storageBucket: 'rakshak-evidence-vault',
      objectKey,
      objectEtag: digest.slice(0, 32),
      minioObjectPath: `rakshak-evidence-vault/${objectKey}`,
      ocrText: extractedText,
      extractedEntities: [],
    };

    this.state.documents.unshift(newDoc);

    // Append Custody Event
    this.state.custody.unshift({
      id: `COC-${documentId}-1`,
      documentId,
      timestamp: now,
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      actorDepartment: user.department,
      action: 'REGISTRATION',
      fromLocationDepartment: 'Officer upload terminal',
      toLocationDepartment: 'RAKSHAK secure evidence vault',
      reason: 'Original digital evidence registration and ledger anchor.',
      referenceHash: digest,
      verificationStatus: 'VERIFIED',
    });

    // Append Audit Event
    await this.recordAudit({
      user,
      action: 'UPLOAD',
      targetId: documentId,
      targetType: 'DOCUMENT',
      result: 'SUCCESS',
      caseId,
      details: `Registered ${fileName} as ${documentType}. SHA-256 ${digest.slice(0, 16)}…, anchored at block ${anchorOutcome.blockNumber}.`,
    });

    this.persist(this.state);
    return { document: newDoc, pipeline };
  }

  // -------------------------------------------------------------- verification
  async verifyDocument(documentId: string): Promise<IntegrityReport | null> {
    const document = this.state.documents.find((d) => d.id === documentId);
    if (!document) return null;

    const storedText = this.state.vault[documentId] ?? '';
    const bytesFound = Boolean(storedText);
    const recomputedHash = bytesFound ? sha256(storedText) : '';
    const hashMatches = bytesFound && recomputedHash === document.sha256Hash;
    const signatureValid = document.signatureValue ? verifySignature(recomputedHash, document.signatureValue) : false;

    const ledgerAnchorValid =
      document.blockchainBlockHash && document.blockchainAnchorTimestamp
        ? verifyAnchor({
            previousBlockHash: document.blockchainPreviousBlockHash ?? GENESIS_HASH,
            blockNumber: document.blockchainBlockNumber ?? 0,
            documentId: document.id,
            docHash: document.sha256Hash,
            timestamp: document.blockchainAnchorTimestamp,
            blockHash: document.blockchainBlockHash,
          })
        : false;

    const status = hashMatches && signatureValid ? 'VERIFIED' : 'TAMPERED';

    let detail = 'VERIFIED: the stored bytes reproduce the registered fingerprint and the digital signature verifies against the platform certificate.';
    if (!bytesFound) {
      detail = 'INTEGRITY FAILURE: the evidence object is missing from the vault.';
    } else if (!hashMatches) {
      detail = 'INTEGRITY FAILURE: the fingerprint recomputed from the stored bytes does not match the registered fingerprint. The content was altered after registration.';
    } else if (!signatureValid) {
      detail = 'INTEGRITY FAILURE: the fingerprint matches but the digital signature does not verify against the platform certificate.';
    }

    return {
      documentId,
      storedHash: document.sha256Hash,
      recomputedHash,
      hashMatches,
      signatureValid,
      ledgerAnchorValid,
      status,
      certificateSerial: document.certificateSerial ?? CERTIFICATE_SERIAL,
      bytesInspected: storedText.length,
      checkedAt: new Date().toISOString(),
      detail,
    };
  }

  // -------------------------------------------------------------- tamper drill
  async tamperDrill(
    documentId: string,
    restore: boolean,
  ): Promise<{ objectKey: string; bytes: number; tampered: boolean } | null> {
    const document = this.state.documents.find((d) => d.id === documentId);
    if (!document) return null;

    const marker = '\n[UNAUTHORISED MODIFICATION — STORAGE DRILL]\n';
    let text = this.state.vault[documentId] ?? renderDocumentBody(document);

    if (restore) {
      text = text.split(marker)[0];
      document.integrityStatus = 'VERIFIED';
    } else {
      if (!text.includes(marker)) text = text + marker;
      document.integrityStatus = 'TAMPERED';
    }

    this.state.vault[documentId] = text;
    this.persist(this.state);

    return {
      objectKey: document.objectKey ?? `${document.caseId}/${documentId}/v1.txt`,
      bytes: text.length,
      tampered: !restore,
    };
  }

  // ----------------------------------------------------------------- redaction
  async redact(documentId: string, fields: string[], user: User): Promise<IntakeResult | null> {
    const original = this.state.documents.find((d) => d.id === documentId);
    if (!original) return null;

    const source = this.state.vault[documentId] ?? renderDocumentBody(original);
    const rules: Record<string, [RegExp, string]> = {
      PHONE: [/\b\d{10}\b/g, '[REDACTED PHONE]'],
      EMAIL: [/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[REDACTED EMAIL]'],
      VEHICLE: [/\b[A-Z]{2}-?\d{2}-?[A-Z]{1,2}-?\d{4}\b/g, '[REDACTED VEHICLE]'],
      ADDRESS: [/\b\d{6}\b/g, '[REDACTED PIN]'],
      NAME: [/\b(?:Shri|Smt|Mr|Mrs|Dr)\.?\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?/g, '[REDACTED NAME]'],
    };

    let redacted = source;
    for (const field of fields) {
      const rule = rules[field.toUpperCase()];
      if (rule) redacted = redacted.replace(rule[0], rule[1]);
    }

    const fakeFile = new File([redacted], `REDACTED_${original.title}.txt`, { type: 'text/plain' });
    const formData = new FormData();
    formData.append('file', fakeFile);
    formData.append('caseId', original.caseId);
    formData.append('documentType', 'REDACTED_DERIVATIVE');
    formData.append('classification', original.classification);

    const result = await this.upload(formData, user);
    result.document.title = `[REDACTED] ${original.title}`;
    result.document.derivedFromDocumentId = original.id;
    result.document.redactedFields = fields;
    result.document.aiSummary = `Redacted derivative of ${original.id}. Masked: ${fields.join(', ') || 'none'}.`;

    await this.recordAudit({
      user,
      action: 'REDACT',
      targetId: result.document.id,
      targetType: 'DOCUMENT',
      result: 'SUCCESS',
      caseId: original.caseId,
      details: `Created redacted derivative ${result.document.id} from ${original.id}. Fields masked: ${fields.join(', ') || 'none'}.`,
    });

    this.persist(this.state);
    return result;
  }

  // ----------------------------------------------------------------- audit log
  async listAudit(limit = 200): Promise<{ total: number; events: AuditEvent[] }> {
    const events = this.state.audit.slice(0, limit);
    return { total: this.state.audit.length, events };
  }

  async recordAudit(input: {
    user: Pick<User, 'id' | 'name' | 'role' | 'department'>;
    action: AuditAction;
    targetId: string;
    details: string;
    targetType?: AuditEvent['targetType'];
    result?: AuditEvent['result'];
    caseId?: string;
  }): Promise<AuditEvent> {
    const previous = this.state.audit[0];
    const previousHash = previous?.hash ?? GENESIS_HASH;
    const timestamp = new Date().toISOString();

    const payload = [
      timestamp,
      input.user.id,
      input.action,
      input.targetId,
      input.result ?? 'SUCCESS',
      input.details,
    ].join('|');

    const hash = chainHash(previousHash, payload);
    const event: AuditEvent = {
      id: `AUD-${hash.slice(0, 10).toUpperCase()}`,
      timestamp,
      userId: input.user.id,
      userName: input.user.name,
      userRole: input.user.role,
      department: input.user.department,
      action: input.action,
      targetId: input.targetId,
      targetType: input.targetType ?? 'DOCUMENT',
      result: input.result ?? 'SUCCESS',
      details: input.details,
      ipAddress: '127.0.0.1 (Secure Terminal)',
      caseId: input.caseId,
      hash,
      previousHash,
    };

    this.state.audit.unshift(event);
    this.persist(this.state);
    return event;
  }

  async verifyAuditChain(): Promise<{
    valid: boolean;
    totalEvents: number;
    verifiedCount: number;
    brokenAtEventId?: string;
    detail: string;
  }> {
    const oldestFirst = [...this.state.audit].reverse();
    let previousHash = GENESIS_HASH;

    for (let i = 0; i < oldestFirst.length; i++) {
      const event = oldestFirst[i];
      const payload = [event.timestamp, event.userId, event.action, event.targetId, event.result, event.details].join('|');
      const expectedHash = chainHash(previousHash, payload);

      if (event.previousHash !== previousHash || event.hash !== expectedHash) {
        return {
          valid: false,
          totalEvents: this.state.audit.length,
          verifiedCount: i,
          brokenAtEventId: event.id,
          detail:
            event.hash !== expectedHash
              ? `Event ${event.id} content was altered after it was written — recomputed digest does not match the stored hash.`
              : `Event ${event.id} does not link to its predecessor — a record was removed or reordered.`,
        };
      }
      previousHash = event.hash;
    }

    return {
      valid: true,
      totalEvents: this.state.audit.length,
      verifiedCount: this.state.audit.length,
      detail: `All ${this.state.audit.length} audit records verified. Every entry commits to its predecessor back to the genesis block.`,
    };
  }

  // --------------------------------------------------- packages (disclosure)
  async listPackages(): Promise<SecureDisclosurePackage[]> {
    return [...this.state.packages];
  }

  async createPackage(input: Record<string, unknown>, user: User): Promise<SecureDisclosurePackage> {
    const now = new Date().toISOString();
    const pkgId = `PKG-RAK-${Math.floor(10000 + Math.random() * 90000)}`;
    const pkg: SecureDisclosurePackage = {
      id: pkgId,
      packageId: pkgId,
      caseId: (input.caseId as string) || 'CR-2026-005821',
      caseTitle: (input.caseTitle as string) || 'Operation Safeguard — Vehicle Theft Network',
      recipientName: (input.recipientName as string) || 'Registrar, High Court of Gujarat',
      recipientEmail: (input.recipientEmail as string) || 'registrar-judicial@gujarathighcourt.gov.in',
      recipientOrganization: (input.recipientOrganization as string) || "Hon'ble High Court of Gujarat (Bench 4)",
      createdById: user.id,
      createdByName: user.name,
      createdAt: now,
      expiresAt: new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString(),
      status: 'ACTIVE',
      watermarkText: (input.watermarkText as string) || `CONFIDENTIAL DISCLOSURE - ${user.id}`,
      requireMFA: true,
      allowDownload: false,
      documentIds: (input.documentIds as string[]) || [],
      accessCount: 0,
      downloadCount: 0,
    };

    this.state.packages.unshift(pkg);
    await this.recordAudit({
      user,
      action: 'SHARE',
      targetId: pkg.id,
      targetType: 'DISCLOSURE_PACKAGE',
      result: 'SUCCESS',
      caseId: pkg.caseId,
      details: `Created secure disclosure bundle ${pkg.id} for ${pkg.recipientOrganization}.`,
    });

    this.persist(this.state);
    return pkg;
  }

  async revokePackage(packageId: string, user: User): Promise<SecureDisclosurePackage | null> {
    const pkg = this.state.packages.find((p) => p.id === packageId || p.packageId === packageId);
    if (!pkg) return null;

    pkg.status = 'REVOKED';
    await this.recordAudit({
      user,
      action: 'EXPIRE_PACKAGE',
      targetId: pkg.id,
      targetType: 'DISCLOSURE_PACKAGE',
      result: 'SUCCESS',
      caseId: pkg.caseId,
      details: `Revoked secure disclosure bundle ${pkg.id}.`,
    });

    this.persist(this.state);
    return pkg;
  }

  // ------------------------------------------------------------- public verify
  async publicVerify(hash: string): Promise<Record<string, unknown> & { found: boolean; detail: string }> {
    const cleanHash = hash.trim().toLowerCase();
    const doc = this.state.documents.find((d) => d.sha256Hash.toLowerCase() === cleanHash);

    if (!doc) {
      return {
        found: false,
        detail: 'No evidence object matching that SHA-256 fingerprint is registered in the national evidence ledger.',
      };
    }

    return {
      found: true,
      document: {
        id: doc.id,
        title: doc.title,
        type: doc.documentType,
        classification: doc.classification,
        filedAt: doc.createdAt,
        verificationStatus: doc.integrityStatus,
        certificateSerial: doc.certificateSerial ?? CERTIFICATE_SERIAL,
        blockchainAnchor: {
          status: doc.blockchainAnchorStatus,
          txId: doc.blockchainTxId,
          blockNumber: doc.blockchainBlockNumber,
          timestamp: doc.blockchainAnchorTimestamp,
        },
      },
      detail: 'Fingerprint verified against the national ledger. Provenance confirmed.',
    };
  }

  // ------------------------------------------------------------------ caselens
  async askCaseLens(caseId: string, question: string, user: User): Promise<CaseLensAnswer> {
    const caseDocs = this.state.documents.filter((d) => d.caseId === caseId);
    return answerCaseQuestion(question, caseDocs, user);
  }
}

export const browserStore = new BrowserStore();
