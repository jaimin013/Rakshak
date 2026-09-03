import 'server-only';
import { db } from '@/db';
import { writeAuditEvent } from '@/lib/audit/write';
import { requestContext, requireActor } from '@/lib/auth/session';
import { ask, type AskResult } from './index';

/**
 * Runs an assistant question and records it.
 *
 * The audit event stores the question, the outcome, and which document versions
 * and pages were placed in the model's context. That last part matters: months
 * later, "what did the assistant see when it said that?" is a question someone
 * will ask, and an answer of "we no longer know" would undo the point of the
 * citations. The passage text is not stored — it is reproducible from the
 * version and page, which are immutable.
 */
export async function runAsk(
  question: string,
  options: { caseId?: string } = {},
): Promise<AskResult> {
  const actor = await requireActor();
  const context = await requestContext();

  const result = await ask(db, actor, question, { caseId: options.caseId });

  await db.transaction(async (tx) => {
    await writeAuditEvent(tx, {
      actorId: actor.id,
      action: 'ASK',
      resourceType: options.caseId ? 'CASE' : 'SYSTEM',
      resourceId: options.caseId ?? null,
      caseId: options.caseId ?? null,
      ip: context.ip,
      userAgent: context.userAgent,
      reason: result.status === 'ANSWERED' ? null : result.status,
      payload: {
        question: question.slice(0, 500),
        status: result.status,
        model: result.model,
        clearanceLevel: actor.clearanceLevel,
        retried: result.retried,
        retryReason: result.retryReason,
        citationCount: result.citations.length,
        tookMs: result.tookMs,
        // Exactly what was in the model's context, so the answer is
        // reconstructible rather than merely believable.
        contextVersions: result.passages.map((passage) => ({
          versionId: passage.versionId,
          pageNo: passage.pageNo,
        })),
      },
    });
  });

  return result;
}
