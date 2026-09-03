import { sql } from 'drizzle-orm';
import { visibilityPredicate } from '@/lib/authz/predicate';
import { embedOne, toVectorLiteral } from '@/lib/ai/embeddings';
import { generate, GenerationUnavailableError } from '@/lib/ai/generate';
import { assemblePrompt, selectPassages, type ContextPassage } from './prompt';
import { checkCitations, segmentAnswer, type Citation, type CitationFailure } from './citations';
import type { Conn } from '@/db/types';
import type { Actor } from '@/lib/authz/types';

export * from './citations';
export type { ContextPassage } from './prompt';

/**
 * Permission-aware retrieval-augmented generation.
 *
 * Three invariants meet here, and the order they are applied in is the design:
 *
 *   5. Retrieval is scoped by the SQL permission predicate BEFORE anything
 *      reaches the model. The context is not filtered after retrieval and is
 *      not filtered by the model — it is built from rows Postgres would return
 *      to this actor for an ordinary search. A protected witness statement the
 *      asker cannot read is not in the context, so no prompt, however
 *      adversarial, can extract it.
 *
 *   6. The model has zero write capability and zero authorisation capability.
 *      It is given no tools and no retrieval callback: it cannot fetch more,
 *      cannot widen its own scope, and nothing it emits is executed. It is
 *      advisory, and structurally cannot be otherwise.
 *
 *   7. Every claim carries a citation, and every citation is resolved against
 *      the passages actually supplied. An answer that cites nothing, or cites
 *      a passage that does not exist, is rejected and retried once — and if it
 *      fails again the failure is reported rather than dressed up.
 */

export type AskStatus =
  | 'ANSWERED'
  | 'NO_CONTEXT'
  | 'UNCITED_AFTER_RETRY'
  | 'MODEL_UNAVAILABLE';

export interface AskResult {
  status: AskStatus;
  question: string;
  answer: string | null;
  citations: Citation[];
  /** The passages the model was given, for the "what it read" disclosure. */
  passages: ContextPassage[];
  /** True when a first attempt was rejected for citation failure. */
  retried: boolean;
  retryReason: CitationFailure | null;
  detail: string;
  tookMs: number;
  model: string | null;
}

const MAX_PASSAGES = 8;

export async function ask(
  conn: Conn,
  actor: Actor,
  question: string,
  options: { caseId?: string } = {},
): Promise<AskResult> {
  const startedAt = Date.now();
  const trimmed = question.trim();

  const passages = await retrieveContext(conn, actor, trimmed, options.caseId);

  if (passages.length === 0) {
    return {
      status: 'NO_CONTEXT',
      question: trimmed,
      answer: null,
      citations: [],
      passages: [],
      retried: false,
      retryReason: null,
      detail:
        'No document you are cleared to read matched this question. Documents on other ' +
        'cases, and documents above your clearance, are excluded by the database query — ' +
        'they were not read and then withheld.',
      tookMs: Date.now() - startedAt,
      model: null,
    };
  }

  const assembled = assemblePrompt(trimmed, passages);

  try {
    const first = await generate({ system: assembled.system, prompt: assembled.prompt });
    const firstCheck = checkCitations(first.text, passages);

    if (firstCheck.ok) {
      return {
        status: 'ANSWERED',
        question: trimmed,
        answer: first.text,
        citations: firstCheck.citations,
        passages,
        retried: false,
        retryReason: null,
        detail: firstCheck.detail,
        tookMs: Date.now() - startedAt,
        model: first.model,
      };
    }

    // One retry, with the specific failure named. Telling the model what it did
    // wrong is far more effective than repeating the original instruction, and
    // a second failure is a real signal rather than a coin flip.
    const second = await generate({
      system: assembled.system,
      prompt:
        `${assembled.prompt}\n\n---\nYour previous answer was rejected: ${firstCheck.detail}\n` +
        `Answer again. Cite only from passages #1 to #${passages.length}, and end every ` +
        'factual sentence with its citation.',
      temperature: 0,
    });
    const secondCheck = checkCitations(second.text, passages);

    if (secondCheck.ok) {
      return {
        status: 'ANSWERED',
        question: trimmed,
        answer: second.text,
        citations: secondCheck.citations,
        passages,
        retried: true,
        retryReason: firstCheck.failure,
        detail: secondCheck.detail,
        tookMs: Date.now() - startedAt,
        model: second.model,
      };
    }

    // Reported as a failure, not shown as an answer. An uncited answer is
    // exactly the artefact this feature exists to avoid producing.
    return {
      status: 'UNCITED_AFTER_RETRY',
      question: trimmed,
      answer: null,
      citations: [],
      passages,
      retried: true,
      retryReason: secondCheck.failure,
      detail: `${secondCheck.detail} The answer was discarded rather than shown uncited.`,
      tookMs: Date.now() - startedAt,
      model: second.model,
    };
  } catch (error) {
    if (error instanceof GenerationUnavailableError) {
      return {
        status: 'MODEL_UNAVAILABLE',
        question: trimmed,
        answer: null,
        citations: [],
        passages,
        retried: false,
        retryReason: null,
        detail: `${error.message}. Search still works and is unaffected.`,
        tookMs: Date.now() - startedAt,
        model: null,
      };
    }
    throw error;
  }
}

/**
 * Builds the context.
 *
 * The permission predicate is the same one search uses, on the same columns,
 * so a passage can only enter a prompt if the asker could have found it by
 * searching. This is the single most important line in the RAG path: it is why
 * an injection cannot exfiltrate a protected witness statement — the statement
 * was never retrieved, so there is nothing in the prompt to leak.
 */
async function retrieveContext(
  conn: Conn,
  actor: Actor,
  question: string,
  caseId?: string,
): Promise<ContextPassage[]> {
  if (question.length < 3) return [];

  let embedding: string;
  try {
    embedding = toVectorLiteral(await embedOne(question));
  } catch {
    return [];
  }

  const predicate = visibilityPredicate(actor, sql`d.case_id`, sql`d.classification`);
  const caseFilter = caseId ? sql`AND d.case_id = ${caseId}::uuid` : sql``;

  const result = await conn.execute<Omit<ContextPassage, 'index'>>(sql`
    SELECT
      d.id            AS "documentId",
      dc.version_id   AS "versionId",
      dv.version_no   AS "versionNo",
      dc.page_no      AS "pageNo",
      d.title         AS "title",
      d.doc_type      AS "docType",
      dc.content      AS "content"
      FROM document_chunks dc
      JOIN document_versions dv ON dv.id = dc.version_id
      JOIN documents d          ON d.id  = dv.document_id
      JOIN cases c              ON c.id  = d.case_id
     WHERE (${predicate})
       ${caseFilter}
       AND dc.embedding IS NOT NULL
     ORDER BY dc.embedding <=> ${embedding}::vector ASC
     LIMIT ${MAX_PASSAGES}
  `);

  return selectPassages(result.rows).map((row, position) => ({
    ...row,
    index: position + 1,
  }));
}

export { segmentAnswer };
