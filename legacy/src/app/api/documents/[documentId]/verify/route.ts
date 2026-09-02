import { getRepository } from '@/lib/server/bootstrap';
import { fail, ok, requireUser } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Genuine verification: re-reads the bytes from the vault, recomputes the
 * SHA-256 fingerprint and checks the RSA signature against the platform key.
 */
export async function POST(request: Request, { params }: { params: { documentId: string } }) {
  const auth = requireUser(request);
  if ('response' in auth) return auth.response;

  const repository = await getRepository();
  const report = await repository.verifyDocument(params.documentId);
  if (!report) return fail(404, `Document ${params.documentId} not found.`);

  await repository.recordAudit({
    user: auth.user,
    action: 'VERIFY',
    targetId: params.documentId,
    targetType: 'DOCUMENT',
    result: report.status === 'VERIFIED' ? 'SUCCESS' : 'FAILURE',
    details: `Integrity check returned ${report.status}. Recomputed ${report.recomputedHash.slice(0, 16)}… over ${report.bytesInspected} bytes.`,
  });

  return ok(report);
}
