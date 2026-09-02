import { getRepository } from '@/lib/server/bootstrap';
import { getCertificateSerial } from '@/lib/server/crypto';
import { ok } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Public verification portal — unauthenticated by design.
 *
 * A court or defence counsel holding a document can confirm that its
 * fingerprint is registered, without being shown any case content. Only
 * provenance is disclosed: never the document body, never the case narrative.
 */
export async function GET(_request: Request, { params }: { params: { hash: string } }) {
  const repository = await getRepository();
  const document = await repository.findDocumentByHash(params.hash);

  if (!document) {
    return ok({
      found: false,
      queriedHash: params.hash,
      detail: 'No evidence object with this fingerprint is registered on the RAKSHAK ledger.',
    });
  }

  const integrity = await repository.verifyDocument(document.id);

  return ok({
    found: true,
    queriedHash: params.hash,
    // Deliberately minimal: provenance only, no content.
    documentId: document.id,
    documentType: document.documentType,
    registeredOn: document.createdAt,
    registeringAuthority: document.ownerDepartment,
    classification: document.classification,
    digitallySigned: document.isDigitallySigned,
    certificateSerial: document.certificateSerial ?? getCertificateSerial(),
    ledger: {
      txId: document.blockchainTxId,
      blockNumber: document.blockchainBlockNumber,
      anchoredAt: document.blockchainAnchorTimestamp,
    },
    integrity: integrity
      ? { status: integrity.status, signatureValid: integrity.signatureValid, hashMatches: integrity.hashMatches }
      : null,
    detail: 'This fingerprint is registered on the RAKSHAK evidence ledger. Document content is not disclosed through this portal.',
  });
}
