import { getRepository } from '@/lib/server/bootstrap';
import { fail, ok, actingUser } from '@/lib/server/http';
import { evaluateDocumentAccess } from '@/lib/access-policy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: { documentId: string } }) {
  const repository = await getRepository();
  const document = await repository.getDocument(params.documentId);
  if (!document) return fail(404, `Document ${params.documentId} not found.`);

  const user = actingUser(request);
  const decision = user
    ? evaluateDocumentAccess(user, document)
    : { allowed: false, reason: 'Unauthenticated: no officer session presented.', rule: 'AUTHENTICATION' as const };

  // The access decision is audited whether it succeeds or fails — a denial is
  // exactly the kind of event an oversight auditor needs to see.
  if (user) {
    await repository.recordAudit({
      user,
      action: decision.allowed ? 'VIEW' : 'ACCESS_DENIED',
      targetId: document.id,
      targetType: 'DOCUMENT',
      result: decision.allowed ? 'ACCESS_GRANTED' : 'ACCESS_DENIED',
      caseId: document.caseId,
      details: decision.allowed
        ? `Opened ${document.title} (v${document.currentVersion}).`
        : `Denied access to ${document.title}: ${decision.reason}`,
    });
  }

  if (!decision.allowed) {
    return fail(403, decision.reason, { rule: decision.rule, documentId: document.id });
  }

  const custody = await repository.listCustodyEvents(document.id);
  return ok({ document, custody, access: decision });
}
