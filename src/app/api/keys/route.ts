import { getPublicKeyPem } from '@/lib/server/bootstrap';
import { getCertificateSerial } from '@/lib/server/crypto';
import { ok } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Publishes the signing public key so any third party — including a court —
 * can independently verify a RAKSHAK signature without trusting this server.
 */
export async function GET() {
  return ok({
    algorithm: 'RSA-2048 / SHA-256',
    certificateSerial: getCertificateSerial(),
    publicKeyPem: getPublicKeyPem(),
  });
}
