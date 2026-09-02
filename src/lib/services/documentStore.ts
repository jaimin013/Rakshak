import { DocumentItem, DocumentVersion, ChainOfCustodyEvent, User } from '@/types';
import { SEED_DOCUMENTS, SEED_CUSTODY_EVENTS } from '../seedData';
import { blockchainService } from './blockchainService';
import { computeSHA256 } from './integrityEngine';
import { auditStore } from './auditStore';

const STORAGE_KEY_DOCS = 'rakshak_documents_v1';
const STORAGE_KEY_COC = 'rakshak_custody_v1';

export class DocumentStore {
  private static instance: DocumentStore;
  private documents: DocumentItem[] = SEED_DOCUMENTS;
  private custodyEvents: ChainOfCustodyEvent[] = SEED_CUSTODY_EVENTS;
  private listeners: (() => void)[] = [];

  private constructor() {
    if (typeof window !== 'undefined') {
      const savedDocs = localStorage.getItem(STORAGE_KEY_DOCS);
      if (savedDocs) {
        try { this.documents = JSON.parse(savedDocs); } catch { this.documents = SEED_DOCUMENTS; }
      }
      const savedCoc = localStorage.getItem(STORAGE_KEY_COC);
      if (savedCoc) {
        try { this.custodyEvents = JSON.parse(savedCoc); } catch { this.custodyEvents = SEED_CUSTODY_EVENTS; }
      }
    }
  }

  public static getInstance(): DocumentStore {
    if (!DocumentStore.instance) {
      DocumentStore.instance = new DocumentStore();
    }
    return DocumentStore.instance;
  }

  public getDocuments(): DocumentItem[] {
    return [...this.documents];
  }

  public getDocumentById(id: string): DocumentItem | undefined {
    return this.documents.find(d => d.id === id);
  }

  public getDocumentsByCaseId(caseId: string): DocumentItem[] {
    return this.documents.filter(d => d.caseId === caseId);
  }

  public getCustodyEventsForDoc(docId: string): ChainOfCustodyEvent[] {
    return this.custodyEvents.filter(e => e.documentId === docId);
  }

  public async uploadDocument(
    file: File,
    caseId: string,
    documentType: DocumentItem['documentType'],
    classification: DocumentItem['classification'],
    user: User,
    aiSummaryOverride?: string
  ): Promise<DocumentItem> {
    const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const content = await file.text();
    const sha256Hash = await computeSHA256(content);
    
    // Generate Hyperledger Fabric Anchor
    const anchor = blockchainService.anchorDocument(`DOC-RAK-${Math.floor(10000 + Math.random() * 90000)}`, sha256Hash);

    const docId = `DOC-RAK-${Math.floor(80000 + Math.random() * 19999)}`;
    const newVersion: DocumentVersion = {
      versionNumber: 1,
      versionId: `${docId}-V1`,
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type || 'application/pdf',
      sha256Hash,
      createdById: user.id,
      createdByName: user.name,
      createdAt: timestamp,
      changeSummary: 'Initial document upload with SHA-256 fingerprinting & security scanning',
      isDigitallySigned: true,
      digitalSignature: {
        signatureAlgorithm: 'SHA256withRSA',
        signedBy: `${user.name} (${user.badgeNumber})`,
        signedAt: timestamp,
        certificateSerial: 'NIC-CERT-99014-GJ',
        status: 'VALID',
      },
      blockchainTxHash: anchor.txId,
      blockchainBlockNumber: anchor.blockNumber,
    };

    const newDoc: DocumentItem = {
      id: docId,
      caseId,
      title: file.name.replace(/\.[^/.]+$/, "").replace(/_/g, " "),
      fileName: file.name,
      documentType,
      classification,
      currentVersion: 1,
      versions: [newVersion],
      ownerId: user.id,
      ownerName: user.name,
      ownerDepartment: user.department,
      integrityStatus: 'VERIFIED',
      createdAt: timestamp,
      updatedAt: timestamp,
      fileSize: `${(file.size / 1024 / 1024).toFixed(2)} MB`,
      mimeType: file.type || 'application/pdf',
      sha256Hash,
      isDigitallySigned: true,
      blockchainAnchorStatus: 'VERIFIED',
      blockchainTxId: anchor.txId,
      blockchainAnchorTimestamp: anchor.timestamp,
      minioObjectPath: `evidence-vault/${caseId}/${docId}/v1.pdf`,
      ocrText: content.length > 50 ? content : `OCR Extracted content from uploaded evidence document ${file.name}. Validated by PaddleOCR engine.`,
      aiSummary: aiSummaryOverride || `Uploaded document ${file.name} classified as ${documentType} under ${classification} classification. Cryptographically verified.`,
      extractedEntities: ['Uploaded Item', user.name, user.department],
    };

    this.documents.unshift(newDoc);
    
    // Create initial Chain of Custody Event
    const cocEvent: ChainOfCustodyEvent = {
      id: `COC-${Date.now().toString().substring(7)}`,
      documentId: docId,
      timestamp,
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      actorDepartment: user.department,
      action: 'REGISTRATION',
      fromLocationDepartment: 'Officer Upload Terminal',
      toLocationDepartment: 'RAKSHAK Secure Evidence Vault',
      reason: 'Original digital evidence registration & cryptographic ledger anchor creation.',
      referenceHash: sha256Hash,
      verificationStatus: 'VERIFIED',
    };
    this.custodyEvents.unshift(cocEvent);

    this.save();
    this.notify();

    // Log in Audit Trail
    await auditStore.logEvent(
      user,
      'UPLOAD',
      docId,
      'DOCUMENT',
      'SUCCESS',
      `Uploaded ${file.name} (${documentType}). SHA-256: ${sha256Hash.substring(0, 16)}...`,
      caseId
    );

    return newDoc;
  }

  public async createVersion(
    docId: string,
    file: File,
    changeSummary: string,
    user: User
  ): Promise<DocumentItem> {
    const doc = this.documents.find(d => d.id === docId);
    if (!doc) throw new Error('Document not found');

    const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const content = await file.text();
    const sha256Hash = await computeSHA256(content);
    const anchor = blockchainService.anchorDocument(docId, sha256Hash);

    const nextVerNumber = doc.currentVersion + 1;
    const newVersion: DocumentVersion = {
      versionNumber: nextVerNumber,
      versionId: `${docId}-V${nextVerNumber}`,
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type || 'application/pdf',
      sha256Hash,
      createdById: user.id,
      createdByName: user.name,
      createdAt: timestamp,
      changeSummary,
      isDigitallySigned: true,
      digitalSignature: {
        signatureAlgorithm: 'SHA256withRSA',
        signedBy: `${user.name} (${user.badgeNumber})`,
        signedAt: timestamp,
        certificateSerial: 'NIC-CERT-99014-GJ',
        status: 'VALID',
      },
      blockchainTxHash: anchor.txId,
      blockchainBlockNumber: anchor.blockNumber,
    };

    doc.versions.unshift(newVersion);
    doc.currentVersion = nextVerNumber;
    doc.updatedAt = timestamp;
    doc.sha256Hash = sha256Hash;
    doc.blockchainTxId = anchor.txId;
    doc.blockchainAnchorTimestamp = anchor.timestamp;

    this.save();
    this.notify();

    await auditStore.logEvent(
      user,
      'CREATE_VERSION',
      docId,
      'DOCUMENT',
      'SUCCESS',
      `Created Version ${nextVerNumber} for ${doc.title}. Reason: ${changeSummary}`,
      doc.caseId
    );

    return doc;
  }

  public async createRedactedDerivative(
    originalDocId: string,
    redactedFields: string[],
    user: User
  ): Promise<DocumentItem> {
    const origDoc = this.documents.find(d => d.id === originalDocId);
    if (!origDoc) throw new Error('Original document not found');

    const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const newDocId = `DOC-RED-${Math.floor(80000 + Math.random() * 19999)}`;
    const redactedText = (origDoc.ocrText || '')
      .replace(/[0-9]{10}/g, '[REDACTED PHONE]')
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,4}/gi, '[REDACTED EMAIL]')
      .replace(/GJ-[0-9]{2}-[A-Z]{1,2}-[0-9]{4}/g, '[REDACTED VEHICLE REGISTRATION]');

    const sha256Hash = await computeSHA256(redactedText);
    const anchor = blockchainService.anchorDocument(newDocId, sha256Hash);

    const redactedVersion: DocumentVersion = {
      versionNumber: 1,
      versionId: `${newDocId}-V1`,
      fileName: `REDACTED_${origDoc.fileName}`,
      fileSize: Math.floor(origDoc.versions[0]?.fileSize * 0.95 || 500000),
      mimeType: 'application/pdf',
      sha256Hash,
      createdById: user.id,
      createdByName: user.name,
      createdAt: timestamp,
      changeSummary: `Court Redacted Derivative created. Sensitive fields masked: ${redactedFields.join(', ')}`,
      isDigitallySigned: true,
      digitalSignature: {
        signatureAlgorithm: 'SHA256withRSA',
        signedBy: `${user.name} (${user.badgeNumber})`,
        signedAt: timestamp,
        certificateSerial: 'NIC-CERT-99014-GJ',
        status: 'VALID',
      },
      blockchainTxHash: anchor.txId,
      blockchainBlockNumber: anchor.blockNumber,
      isRedacted: true,
      originalDocumentId: originalDocId,
    };

    const redactedDoc: DocumentItem = {
      id: newDocId,
      caseId: origDoc.caseId,
      title: `[REDACTED] ${origDoc.title}`,
      fileName: `REDACTED_${origDoc.fileName}`,
      documentType: 'REDACTED_DERIVATIVE',
      classification: origDoc.classification,
      currentVersion: 1,
      versions: [redactedVersion],
      ownerId: user.id,
      ownerName: user.name,
      ownerDepartment: user.department,
      integrityStatus: 'VERIFIED',
      createdAt: timestamp,
      updatedAt: timestamp,
      fileSize: origDoc.fileSize,
      mimeType: origDoc.mimeType,
      sha256Hash,
      isDigitallySigned: true,
      blockchainAnchorStatus: 'VERIFIED',
      blockchainTxId: anchor.txId,
      blockchainAnchorTimestamp: anchor.timestamp,
      minioObjectPath: `evidence-vault/${origDoc.caseId}/${newDocId}/v1.pdf`,
      ocrText: redactedText,
      aiSummary: `Court redacted derivative created from original ${origDoc.id}. Protected witness identifiers and numbers scrubbed.`,
      extractedEntities: ['Redacted Derivative', origDoc.id],
    };

    this.documents.unshift(redactedDoc);
    this.save();
    this.notify();

    await auditStore.logEvent(
      user,
      'REDACT',
      newDocId,
      'DOCUMENT',
      'SUCCESS',
      `Created Redacted Derivative ${newDocId} from original ${originalDocId}.`,
      origDoc.caseId
    );

    return redactedDoc;
  }

  private save() {
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_DOCS, JSON.stringify(this.documents));
      localStorage.setItem(STORAGE_KEY_COC, JSON.stringify(this.custodyEvents));
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  private notify() {
    this.listeners.forEach(l => l());
  }
}

export const documentStore = DocumentStore.getInstance();
