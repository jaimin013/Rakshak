import { getRepository } from '@/lib/server/bootstrap';
import { created, fail, ok, requireUser } from '@/lib/server/http';
import { sha256 } from '@/lib/server/crypto';
import type { SecureDisclosurePackage } from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const repository = await getRepository();
  return ok({ packages: await repository.metadata.listPackages() });
}

/** Creates a time-limited disclosure package for an external recipient. */
export async function POST(request: Request) {
  const auth = requireUser(request);
  if ('response' in auth) return auth.response;

  const body = await request.json().catch(() => ({}));
  const caseId = String(body?.caseId ?? '');
  const recipientName = String(body?.recipientName ?? '');

  if (!caseId || !recipientName) return fail(400, 'caseId and recipientName are required.');

  const repository = await getRepository();
  const record = await repository.getCase(caseId);
  if (!record) return fail(404, `Case ${caseId} not found.`);

  const expirationHours = Number(body?.expirationHours ?? 72);
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + expirationHours * 3600_000);

  const pkg: SecureDisclosurePackage = {
    id: `PKG-${sha256(`${caseId}|${recipientName}|${createdAt.toISOString()}`).slice(0, 10).toUpperCase()}`,
    packageId: `PKG-RAK-${sha256(`${recipientName}|${createdAt.getTime()}`).slice(0, 5).toUpperCase()}`,
    caseId,
    caseTitle: record.title,
    recipientName,
    recipientEmail: String(body?.recipientEmail ?? ''),
    recipientOrganization: String(body?.recipientOrganization ?? ''),
    createdById: auth.user.id,
    createdByName: auth.user.name,
    createdAt: createdAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
    status: 'ACTIVE',
    watermarkText: String(body?.watermarkText ?? `${recipientName} · ${caseId}`),
    requireMFA: body?.requireMFA !== false,
    allowDownload: Boolean(body?.allowDownload),
    documentIds: Array.isArray(body?.documentIds) ? body.documentIds.map(String) : [],
    accessCount: 0,
    downloadCount: 0,
  };

  await repository.metadata.upsertPackage(pkg);
  await repository.recordAudit({
    user: auth.user,
    action: 'SHARE',
    targetId: pkg.packageId,
    targetType: 'DISCLOSURE_PACKAGE',
    result: 'SUCCESS',
    caseId,
    details: `Created disclosure package ${pkg.packageId} for ${recipientName}${
      pkg.recipientOrganization ? ` (${pkg.recipientOrganization})` : ''
    }. Expires in ${expirationHours}h.`,
  });

  return created({ package: pkg });
}
