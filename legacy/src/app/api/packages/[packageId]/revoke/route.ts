import { getRepository } from '@/lib/server/bootstrap';
import { fail, ok, requireUser } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: { packageId: string } }) {
  const auth = requireUser(request);
  if ('response' in auth) return auth.response;

  const repository = await getRepository();
  const pkg = await repository.metadata.getPackage(params.packageId);
  if (!pkg) return fail(404, `Package ${params.packageId} not found.`);

  const revoked = { ...pkg, status: 'REVOKED' as const };
  await repository.metadata.upsertPackage(revoked);

  await repository.recordAudit({
    user: auth.user,
    action: 'EXPIRE_PACKAGE',
    targetId: pkg.packageId,
    targetType: 'DISCLOSURE_PACKAGE',
    result: 'SUCCESS',
    caseId: pkg.caseId,
    details: `Revoked disclosure package ${pkg.packageId}. Recipient access withdrawn immediately.`,
  });

  return ok({ package: revoked });
}
