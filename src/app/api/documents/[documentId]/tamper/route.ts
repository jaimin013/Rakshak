import { getRepository } from '@/lib/server/bootstrap';
import { fail, ok, requireUser } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Tamper drill endpoint — demonstration only.
 *
 * Alters the stored evidence bytes out of band so that the verification
 * endpoint genuinely fails, then restores them. Every invocation is audited.
 */
export async function POST(request: Request, { params }: { params: { documentId: string } }) {
  const auth = requireUser(request);
  if ('response' in auth) return auth.response;

  const body = await request.json().catch(() => ({}));
  const restore = Boolean(body?.restore);

  const repository = await getRepository();
  const result = await repository.runTamperDrill(params.documentId, restore);
  if (!result) return fail(404, `No stored object found for ${params.documentId}.`);

  await repository.recordAudit({
    user: auth.user,
    action: 'VERIFY',
    targetId: params.documentId,
    targetType: 'SECURITY',
    result: restore ? 'SUCCESS' : 'FAILURE',
    details: restore
      ? `Tamper drill reverted — original bytes restored for ${params.documentId}.`
      : `TAMPER DRILL: evidence object ${result.objectKey} modified out of band to demonstrate integrity detection.`,
  });

  return ok({ ...result, tampered: !restore });
}
