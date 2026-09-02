import { getRepository } from '@/lib/server/bootstrap';
import { created, fail, ok, requireUser } from '@/lib/server/http';
import type { DocumentItem } from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const caseId = new URL(request.url).searchParams.get('caseId') ?? undefined;
  const repository = await getRepository();
  return ok({ documents: await repository.listDocuments(caseId) });
}

/** Evidence intake. Returns the created document plus the real pipeline trace. */
export async function POST(request: Request) {
  const auth = requireUser(request);
  if ('response' in auth) return auth.response;

  const form = await request.formData();
  const file = form.get('file');
  const caseId = String(form.get('caseId') ?? '');

  if (!(file instanceof File)) return fail(400, 'A file is required.');
  if (!caseId) return fail(400, 'A caseId is required.');

  const repository = await getRepository();
  if (!(await repository.getCase(caseId))) return fail(404, `Case ${caseId} not found.`);

  try {
    const result = await repository.ingestDocument({
      caseId,
      fileName: file.name,
      contentType: file.type || 'application/octet-stream',
      bytes: Buffer.from(await file.arrayBuffer()),
      documentType: (form.get('documentType') as DocumentItem['documentType']) || 'INVESTIGATION_REPORT',
      classification: (form.get('classification') as DocumentItem['classification']) || 'CONFIDENTIAL',
      user: auth.user,
    });
    return created(result);
  } catch (error) {
    // A pipeline rejection (malware hit, unreadable file) is a client-visible
    // outcome, not a server fault.
    const message = error instanceof Error ? error.message : 'Intake failed.';
    await repository.recordAudit({
      user: auth.user,
      action: 'UPLOAD',
      targetId: file.name,
      targetType: 'DOCUMENT',
      result: 'FAILURE',
      caseId,
      details: `Intake rejected for ${file.name}: ${message}`,
    });
    return fail(422, message);
  }
}
