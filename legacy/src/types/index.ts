export type UserRole = 
  | 'INVESTIGATING_OFFICER'
  | 'SUPERVISING_OFFICER'
  | 'FORENSIC_OFFICER'
  | 'PROSECUTOR'
  | 'AUDITOR'
  | 'SYSTEM_ADMINISTRATOR';

export interface User {
  id: string; // e.g. "IO-204"
  name: string;
  role: UserRole;
  roleTitle: string;
  department: string;
  badgeNumber: string;
  email: string;
  avatarUrl?: string;
  securityClearance: 'RESTRICTED' | 'CONFIDENTIAL' | 'SECRET' | 'TOP_SECRET';
  assignedCases: string[];
}

export type CaseClassification = 'RESTRICTED' | 'CONFIDENTIAL' | 'SECRET' | 'TOP_SECRET';
export type CaseStatus = 'ACTIVE' | 'UNDER_REVIEW' | 'AWAITING_FORENSICS' | 'PROSECUTION' | 'ARCHIVED';
export type CasePriority = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface Case {
  id: string; // e.g. "CR-2026-005821"
  title: string;
  description: string;
  caseType: string;
  policeStation: string;
  investigatingUnit: string;
  leadOfficerId: string;
  leadOfficerName: string;
  supervisingOfficerId: string;
  supervisingOfficerName: string;
  status: CaseStatus;
  priority: CasePriority;
  classification: CaseClassification;
  createdDate: string;
  lastUpdated: string;
  assignedOfficerIds: string[];
  documentCount: number;
  evidenceCount: number;
  pendingApprovalsCount: number;
}

export type DocumentType = 
  | 'FIR'
  | 'WITNESS_STATEMENT'
  | 'SITE_INSPECTION_REPORT'
  | 'CCTV_EVIDENCE'
  | 'SEIZURE_MEMO'
  | 'FORENSIC_REPORT'
  | 'INVESTIGATION_REPORT'
  | 'MEDICAL_REPORT'
  | 'CHARGE_SHEET_DRAFT'
  | 'COURT_FILING'
  | 'LEGAL_NOTICE'
  | 'REDACTED_DERIVATIVE';

export type IntegrityStatus = 'VERIFIED' | 'PENDING' | 'FAILED' | 'TAMPERED';

export interface DocumentVersion {
  versionNumber: number;
  versionId: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  sha256Hash: string;
  createdById: string;
  createdByName: string;
  createdAt: string;
  changeSummary: string;
  isDigitallySigned: boolean;
  digitalSignature?: {
    signatureAlgorithm: string;
    signedBy: string;
    signedAt: string;
    certificateSerial: string;
    status: 'VALID' | 'REVOKED' | 'EXPIRED';
  };
  /** Base64 RSA signature over the version's SHA-256 fingerprint. */
  signatureValue?: string;
  blockchainTxHash?: string;
  blockchainBlockNumber?: number;
  isRedacted?: boolean;
  originalDocumentId?: string;
}

export interface DocumentItem {
  id: string; // e.g. "DOC-RAK-82931"
  caseId: string;
  title: string;
  fileName: string;
  documentType: DocumentType;
  classification: CaseClassification;
  currentVersion: number;
  versions: DocumentVersion[];
  ownerId: string;
  ownerName: string;
  ownerDepartment: string;
  integrityStatus: IntegrityStatus;
  createdAt: string;
  updatedAt: string;
  fileSize: string;
  mimeType: string;
  sha256Hash: string;
  isDigitallySigned: boolean;
  /** Base64 RSA signature over sha256Hash, verifiable against the platform public key. */
  signatureValue?: string;
  certificateSerial?: string;

  blockchainAnchorStatus: 'VERIFIED' | 'PENDING' | 'UNANCHORED';
  blockchainTxId?: string;
  blockchainBlockNumber?: number;
  blockchainPreviousBlockHash?: string;
  blockchainBlockHash?: string;
  blockchainAnchorTimestamp?: string;

  /** Which tier actually holds the bytes, and where. */
  storageTier?: 'MINIO' | 'LOCAL_FILE';
  storageBucket?: string;
  objectKey?: string;
  objectEtag?: string;
  minioObjectPath: string;
  ocrText?: string;
  aiSummary?: string;
  extractedEntities?: string[];
  restrictedToRoles?: UserRole[];

  /** Set on a redacted derivative, pointing at the document it was made from. */
  derivedFromDocumentId?: string;
  redactedFields?: string[];
}

export interface ChainOfCustodyEvent {
  id: string;
  documentId: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  actorDepartment: string;
  action: 'REGISTRATION' | 'FINGERPRINTED' | 'TRANSFER' | 'PROCESSING' | 'RETURNED' | 'SUPERVISORY_SUBMISSION' | 'COURT_DISCLOSURE' | 'SEALED';
  fromLocationDepartment: string;
  toLocationDepartment: string;
  reason: string;
  referenceHash: string;
  verificationStatus: 'VERIFIED' | 'FLAGGED';
}

export type AuditAction = 
  | 'LOGIN'
  | 'VIEW'
  | 'DOWNLOAD'
  | 'UPLOAD'
  | 'CREATE_VERSION'
  | 'SHARE'
  | 'SIGN'
  | 'APPROVE'
  | 'ACCESS_REQUEST'
  | 'EMERGENCY_BREAK_GLASS'
  | 'ACCESS_DENIED'
  | 'VERIFY'
  | 'REDACT'
  | 'EXPIRE_PACKAGE';

export interface AuditEvent {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  department: string;
  action: AuditAction;
  targetId: string;
  targetType: 'DOCUMENT' | 'CASE' | 'SYSTEM' | 'SECURITY' | 'DISCLOSURE_PACKAGE';
  caseId?: string;
  result: 'ACCESS_GRANTED' | 'ACCESS_DENIED' | 'SUCCESS' | 'FAILURE' | 'PENDING_APPROVAL';
  ipAddress: string;
  details: string;
  hash: string;
  previousHash: string;
}

export interface AccessRequest {
  id: string;
  requestId: string;
  requesterId: string;
  requesterName: string;
  requesterRole: UserRole;
  requesterDepartment: string;
  documentId?: string;
  documentTitle?: string;
  caseId: string;
  caseTitle: string;
  reason: string;
  urgency: 'ROUTINE' | 'HIGH' | 'EMERGENCY_BREAK_GLASS';
  requestedDurationHours: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
  requestedAt: string;
  reviewedBy?: string;
  reviewedAt?: string;
  reviewNotes?: string;
}

export interface EntityNode {
  id: string;
  name: string;
  type: 'PERSON' | 'VEHICLE' | 'PHONE' | 'LOCATION' | 'ORGANIZATION' | 'EVIDENCE' | 'DOCUMENT';
  label: string;
  roleOrDetails: string;
  documentIds: string[];
}

export interface EntityRelationship {
  id: string;
  sourceId: string;
  targetId: string;
  relation: string; // e.g. "owns", "mentioned_in", "observed_at", "associated_with"
  confidence: number;
  sourceDocumentId: string;
}

export interface ContradictionItem {
  id: string;
  title: string;
  statementA: {
    text: string;
    sourceDocumentId: string;
    sourceDocumentTitle: string;
    page: number;
    witnessName: string;
  };
  statementB: {
    text: string;
    sourceDocumentId: string;
    sourceDocumentTitle: string;
    page: number;
    witnessName: string;
  };
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  analysisNotes: string;
  status: 'UNRESOLVED' | 'REVIEWED' | 'EXPLAINED';
}

export interface AITimelineEvent {
  id: string;
  timestamp: string;
  dateStr: string;
  timeStr: string;
  title: string;
  description: string;
  sourceDocumentId: string;
  sourceDocumentTitle: string;
  sourcePage: number;
  category: 'CCTV' | 'WITNESS' | 'POLICE_ACTION' | 'FORENSIC' | 'COMMUNICATION';
}

export interface SecureDisclosurePackage {
  id: string;
  packageId: string; // PKG-RAK-10291
  caseId: string;
  caseTitle: string;
  recipientName: string;
  recipientEmail: string;
  recipientOrganization: string; // e.g. "Hon'ble High Court of Gujarat"
  createdById: string;
  createdByName: string;
  createdAt: string;
  expiresAt: string;
  status: 'ACTIVE' | 'EXPIRED' | 'REVOKED';
  watermarkText: string;
  requireMFA: boolean;
  allowDownload: boolean;
  documentIds: string[];
  accessCount: number;
  lastAccessedAt?: string;
  downloadCount: number;
}
