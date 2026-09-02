import { getRepository } from '@/lib/server/bootstrap';
import { fail, ok, requireUser } from '@/lib/server/http';
import { answerCaseQuestion } from '@/lib/server/caselens';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * CaseLens retrieval.
 *
 * Answers are grounded in documents the officer is actually cleared to read —
 * the same access policy that guards the document endpoints filters the corpus
 * first, so the assistant can never surface content through a side channel.
 */
export async function POST(request: Request) {
  const auth = requireUser(request);
  if ('response' in auth) return auth.response;

  const body = await request.json().catch(() => ({}));
  const question = String(body?.question ?? '').trim();
  const caseId = String(body?.caseId ?? '').trim();

  if (!question) return fail(400, 'A question is required.');
  if (!caseId) return fail(400, 'A caseId is required.');

  const repository = await getRepository();
  const documents = await repository.listDocuments(caseId);
  const answer = answerCaseQuestion(question, documents, auth.user);

  await repository.recordAudit({
    user: auth.user,
    action: 'VIEW',
    targetId: caseId,
    targetType: 'CASE',
    result: 'SUCCESS',
    caseId,
    details: `CaseLens query: "${question.slice(0, 120)}" — ${answer.citations.length} citation(s) returned from ${answer.corpusSize} readable document(s).`,
  });

  return ok(answer);
}
