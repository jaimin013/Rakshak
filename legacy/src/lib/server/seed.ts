import type { AuditEvent, DocumentItem } from '@/types';
import {
  SEED_ACCESS_REQUESTS,
  SEED_AUDIT_EVENTS,
  SEED_CASES,
  SEED_CUSTODY_EVENTS,
  SEED_DOCUMENTS,
  SEED_SECURE_PACKAGES,
} from '../seedData';
import { GENESIS_HASH, SIGNATURE_ALGORITHM, chainHash, getCertificateSerial, sha256, signDigest } from './crypto';
import { anchorDocument } from './ledger';
import type { Repository } from './repository';

/**
 * Loads the demonstration case file.
 *
 * Seed documents are materialised as real objects in the evidence vault with
 * genuinely computed fingerprints and genuine RSA signatures. That matters:
 * the verification and tamper-detection demos operate on the seeded evidence,
 * so those fingerprints have to be real or the demo would be theatre.
 */
export async function seedIfEmpty(repository: Repository): Promise<{ seeded: boolean; documents: number }> {
  if (await repository.metadata.isSeeded()) {
    const existing = await repository.metadata.listDocuments();
    return { seeded: false, documents: existing.length };
  }

  for (const record of SEED_CASES) {
    await repository.metadata.upsertCase(record);
  }

  for (const template of SEED_DOCUMENTS) {
    await repository.metadata.upsertDocument(await materialiseDocument(repository, template));
  }

  for (const event of SEED_CUSTODY_EVENTS) {
    await repository.metadata.appendCustodyEvent(event);
  }

  for (const request of SEED_ACCESS_REQUESTS) {
    await repository.metadata.upsertAccessRequest(request);
  }

  for (const pkg of SEED_SECURE_PACKAGES) {
    await repository.metadata.upsertPackage(pkg);
  }

  for (const event of buildAuditChain()) {
    await repository.metadata.appendAuditEvent(event);
  }

  const documents = await repository.metadata.listDocuments();
  return { seeded: true, documents: documents.length };
}

/**
 * Writes the document's text into the vault, then fingerprints, signs and
 * anchors exactly those bytes.
 */
async function materialiseDocument(repository: Repository, template: DocumentItem): Promise<DocumentItem> {
  const body = Buffer.from(renderDocumentBody(template), 'utf8');
  const digest = sha256(body);
  const signature = signDigest(digest);
  const anchor = anchorDocument(template.id, digest);
  const certificateSerial = getCertificateSerial();

  const objectKey = `${template.caseId}/${template.id}/v${template.currentVersion}.txt`;
  const stored = await repository.blobs.put(objectKey, body, 'text/plain');

  const versions = template.versions.map((version, index) =>
    index === 0
      ? {
          ...version,
          sha256Hash: digest,
          fileSize: stored.size,
          signatureValue: signature,
          isDigitallySigned: true,
          digitalSignature: {
            signatureAlgorithm: SIGNATURE_ALGORITHM,
            signedBy: version.digitalSignature?.signedBy ?? template.ownerName,
            signedAt: version.createdAt,
            certificateSerial,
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
    certificateSerial,
    isDigitallySigned: true,
    integrityStatus: 'VERIFIED',
    fileSize: formatBytes(stored.size),
    blockchainAnchorStatus: 'VERIFIED',
    blockchainTxId: anchor.txId,
    blockchainBlockNumber: anchor.blockNumber,
    blockchainPreviousBlockHash: anchor.previousBlockHash,
    blockchainBlockHash: anchor.blockHash,
    blockchainAnchorTimestamp: anchor.timestamp,
    storageTier: repository.blobs.tier,
    storageBucket: repository.blobs.bucket,
    objectKey: stored.key,
    objectEtag: stored.etag,
    minioObjectPath: `${repository.blobs.bucket}/${stored.key}`,
  };
}

/** The byte content that gets fingerprinted — the document as it would be filed. */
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

/**
 * Rebuilds the seeded audit log as a correctly linked hash chain.
 *
 * The chain is built oldest-first so every record commits to the one before it,
 * which is what `verifyAuditChain` walks. The literal hashes in the seed file
 * are placeholders and are recomputed here.
 */
function buildAuditChain(): AuditEvent[] {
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
