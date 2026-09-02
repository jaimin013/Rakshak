import { getRepository } from '@/lib/server/bootstrap';
import { created, fail, requireUser } from '@/lib/server/http';
import { evaluateDocumentAccess } from '@/lib/access-policy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Creates a redacted derivative for disclosure. The original is never altered. */
export async function POST(request: Request, { params }: { params: { documentId: string } }) {
  const auth = requireUser(request);
  if ('response' in auth) return auth.response;

  const body = await request.json().catch(() => ({}));
  const fields: string[] = Array.isArray(body?.fields) ? body.fields : [];

  const repository = await getRepository();
  const original = await repository.getDocument(params.documentId);
  if (!original) return fail(404, `Document ${params.documentId} not found.`);

  // Redaction is a disclosure action: it requires access to the source document.
  const decision = evaluateDocumentAccess(auth.user, original);
  if (!decision.allowed) return fail(403, decision.reason, { rule: decision.rule });

  const result = await repository.createRedactedDerivative(params.documentId, fields, auth.user);
  if (!result) return fail(409, 'The source object could not be read from the vault.');

  return created(result);
}
