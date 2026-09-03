import { NextResponse } from 'next/server';
import { db } from '@/db';
import { verifyVersion } from '@/lib/verify';
import { publicKeyPem, signingKeyExists } from '@/lib/crypto/signing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Public integrity verification. Deliberately unauthenticated — see middleware.
 *
 * This returns a hash comparison and a Merkle inclusion proof. It never returns
 * document content, a title, a case number or a person's name, so it discloses
 * nothing beyond "the object recorded under this id is, or is not, intact".
 *
 * It is public because verification that requires the operator's permission is
 * not verification. Anyone holding a copy of a document — opposing counsel, a
 * judge, an appellate court years later — must be able to check it against this
 * without asking the police for an account.
 *
 * The response carries the public key, so the checkpoint signature can be
 * verified offline with `openssl dgst -verify` and nothing from this system.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ versionId: string }> },
): Promise<NextResponse> {
  const { versionId } = await params;

  if (!/^[0-9a-f-]{36}$/i.test(versionId)) {
    return NextResponse.json({ error: 'Not a version id' }, { status: 400 });
  }

  const result = await verifyVersion(db, versionId);
  if (!result) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  // A missing signing key is an operational state, not a crash. This endpoint
  // is public, so it must never answer with a stack trace — and a verifier who
  // cannot be given the public key needs to be told that plainly rather than
  // handed a 500 that looks like the document is the problem.
  const keyAvailable = signingKeyExists();

  return NextResponse.json(
    {
      ...result,
      verifyingKey: {
        keyId: result.checkpoint?.keyId ?? null,
        algorithm: result.checkpoint?.algorithm ?? null,
        publicKeyPem: keyAvailable ? publicKeyPem() : null,
        unavailable: keyAvailable
          ? undefined
          : 'This deployment holds no checkpoint signing key, so the signature ' +
            'cannot be verified here. The hash comparison above is unaffected.',
        // The exact bytes the signature covers, so a third party can rebuild
        // the statement themselves rather than trusting our description of it.
        statementFormat: 'sakshya-checkpoint:v1|<treeSize>|<rootHash>|<signedAt ISO-8601>',
        // The reconstructed statement for this response, so verification needs
        // no string assembly and no guessing about the timestamp format.
        statement: result.checkpoint
          ? `sakshya-checkpoint:v1|${result.checkpoint.treeSize}|${result.checkpoint.rootHash}|${result.checkpoint.signedAt}`
          : null,
        verifyCommand:
          'printf %s "<statement>" > stmt.txt && ' +
          'base64 -d <<< "<checkpoint.signature>" > sig.bin && ' +
          'openssl dgst -sha256 -verify pub.pem -signature sig.bin stmt.txt',
      },
      proofFormat: {
        note:
          'RFC 6962. Leaf hash = sha256(0x00 || leafHash bytes); ' +
          'internal node = sha256(0x01 || left || right).',
      },
    },
    {
      status: result.status === 'VERIFIED' ? 200 : 409,
      headers: { 'cache-control': 'no-store' },
    },
  );
}
