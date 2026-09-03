import { sql } from 'drizzle-orm';
import { visibilityPredicate } from '@/lib/authz/predicate';
import { embedOne, toVectorLiteral } from '@/lib/ai/embeddings';
import { reciprocalRankFusion, type FusedResult } from './rrf';
import type { Conn } from '@/db/types';
import type { Actor } from '@/lib/authz/types';
import type { Classification } from '@/lib/authz/classification';

export * from './rrf';

/**
 * Hybrid search.
 *
 * Invariant 5 is the constraint that shapes this file: the permission predicate
 * is a WHERE clause inside each retrieval branch, evaluated by Postgres before
 * a row is ever ranked.
 *
 * The alternative — retrieve, then filter in TypeScript — leaks more than it
 * appears to. Result counts reveal how many documents exist above the
 * searcher's clearance. Ranking positions shift depending on documents the
 * searcher was told nothing about. Pagination exposes gaps where filtered rows
 * used to be. Even a "0 results" page differs from a "0 results" page in a
 * system that never had the row, and the difference is information about a
 * protected witness. Pushing the predicate into SQL is not an optimisation; it
 * is what makes the negative result honest.
 *
 * `pnpm search:explain` prints the query plan showing the predicate applied
 * during the scan, so the claim is checkable rather than asserted.
 */

export interface SearchHit {
  /** `versionId:pageNo` — the unit a citation names. */
  key: string;
  documentId: string;
  versionId: string;
  caseId: string;
  caseNumber: string;
  pageNo: number;
  title: string;
  docType: string;
  classification: Classification;
  snippet: string;
  /** Which branches found it, and at what rank. */
  ranks: Record<string, number>;
  score: number;
}

export interface SearchOptions {
  /** Restrict to one case. The permission predicate still applies. */
  caseId?: string;
  limit?: number;
  /** Rows each branch returns before fusion. */
  branchLimit?: number;
}

interface BranchRow extends Record<string, unknown> {
  key: string;
  documentId: string;
  versionId: string;
  caseId: string;
  caseNumber: string;
  pageNo: number;
  title: string;
  docType: string;
  classification: Classification;
  snippet: string;
}

/** The semantic branch also returns the cosine distance it ranked by. */
interface SemanticRow extends BranchRow {
  distance: number;
}

/**
 * Runs both branches and fuses them.
 *
 * The branches are run in parallel because they are independent, and the
 * semantic one costs an embedding round trip that would otherwise serialise
 * behind the lexical query.
 */
export async function search(
  conn: Conn,
  actor: Actor,
  query: string,
  options: SearchOptions = {},
): Promise<SearchHit[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const limit = options.limit ?? 20;
  const branchLimit = options.branchLimit ?? Math.max(limit * 2, 40);

  const [lexical, semantic] = await Promise.all([
    lexicalBranch(conn, actor, trimmed, branchLimit, options.caseId),
    semanticBranch(conn, actor, trimmed, branchLimit, options.caseId).catch(() => {
      // A search that returns keyword results is far better than one that
      // fails outright because Ollama is restarting. Recall degrades; the
      // permission predicate does not, because it lives in the other branch too.
      return [] as BranchRow[];
    }),
  ]);

  const fused = reciprocalRankFusion({ lexical, semantic });
  return fused.slice(0, limit).map(toHit);
}

function toHit(fused: FusedResult<BranchRow>): SearchHit {
  return { ...fused.item, ranks: fused.ranks, score: fused.score };
}

/**
 * Lexical branch: full-text ranking, plus trigram similarity for names.
 *
 * `ts_rank_cd` over the generated `tsv` column handles ordinary term matching.
 * The trigram half exists because transliterated Indian names are spelled
 * inconsistently across a case file — Vasavada, Vasavda, Vasawada are the same
 * officer — and an exact-token index will never connect them. `pg_trgm`
 * similarity does, and a witness whose name was typed differently by two
 * officers is precisely the record an investigator needs to find.
 */
async function lexicalBranch(
  conn: Conn,
  actor: Actor,
  query: string,
  limit: number,
  caseId?: string,
): Promise<BranchRow[]> {
  const predicate = visibilityPredicate(actor, sql`d.case_id`, sql`d.classification`);
  const caseFilter = caseId ? sql`AND d.case_id = ${caseId}::uuid` : sql``;

  const result = await conn.execute<BranchRow>(sql`
    SELECT
      dt.version_id || ':' || dt.page_no       AS "key",
      d.id                                     AS "documentId",
      dt.version_id                            AS "versionId",
      d.case_id                                AS "caseId",
      c.case_number                            AS "caseNumber",
      dt.page_no                               AS "pageNo",
      d.title                                  AS "title",
      d.doc_type                               AS "docType",
      d.classification                         AS "classification",
      ts_headline('simple', dt.content, plainto_tsquery('simple', ${query}),
                  'MaxWords=40, MinWords=15, StartSel=<<, StopSel=>>, MaxFragments=1')
                                               AS "snippet"
      FROM document_text dt
      JOIN document_versions dv ON dv.id = dt.version_id
      JOIN documents d          ON d.id  = dv.document_id
      JOIN cases c              ON c.id  = d.case_id
     WHERE (${predicate})
       ${caseFilter}
       AND (
         dt.tsv @@ plainto_tsquery('simple', ${query})
         OR dt.content % ${query}
       )
     ORDER BY
       ts_rank_cd(dt.tsv, plainto_tsquery('simple', ${query})) DESC,
       similarity(dt.content, ${query}) DESC
     LIMIT ${limit}
  `);

  return result.rows;
}

/**
 * Semantic branch: cosine distance over chunk embeddings, HNSW-indexed.
 *
 * This is what finds a Gujarati statement from an English query, and a passage
 * about "the seal was broken" from a query about tampering. The permission
 * predicate is the same one the lexical branch uses, applied to the same
 * columns — see predicate.test.ts, which asserts both agree with the policy
 * function on every actor-by-classification combination.
 */
async function semanticBranch(
  conn: Conn,
  actor: Actor,
  query: string,
  limit: number,
  caseId?: string,
): Promise<BranchRow[]> {
  const embedding = toVectorLiteral(await embedOne(query));
  const predicate = visibilityPredicate(actor, sql`d.case_id`, sql`d.classification`);
  const caseFilter = caseId ? sql`AND d.case_id = ${caseId}::uuid` : sql``;

  const result = await conn.execute<SemanticRow>(sql`
    SELECT DISTINCT ON (dc.version_id, dc.page_no)
      dc.version_id || ':' || dc.page_no  AS "key",
      d.id                                AS "documentId",
      dc.version_id                       AS "versionId",
      d.case_id                           AS "caseId",
      c.case_number                       AS "caseNumber",
      dc.page_no                          AS "pageNo",
      d.title                             AS "title",
      d.doc_type                          AS "docType",
      d.classification                    AS "classification",
      left(dc.content, 280)               AS "snippet",
      dc.embedding <=> ${embedding}::vector AS distance
      FROM document_chunks dc
      JOIN document_versions dv ON dv.id = dc.version_id
      JOIN documents d          ON d.id  = dv.document_id
      JOIN cases c              ON c.id  = d.case_id
     WHERE (${predicate})
       ${caseFilter}
       AND dc.embedding IS NOT NULL
     ORDER BY dc.version_id, dc.page_no, distance ASC
     LIMIT ${limit}
  `);

  // DISTINCT ON requires ordering by its own columns first, so the rows come
  // back grouped rather than ranked. Restore distance order for fusion, which
  // reads input order as the branch's ranking.
  return [...result.rows].sort((a, b) => Number(a.distance) - Number(b.distance));
}

/**
 * The plan for the lexical branch, for `pnpm search:explain`.
 *
 * Returned as text so the permission predicate can be read in the plan rather
 * than taken on trust.
 */
export async function explainLexical(
  conn: Conn,
  actor: Actor,
  query: string,
): Promise<string> {
  const predicate = visibilityPredicate(actor, sql`d.case_id`, sql`d.classification`);

  const result = await conn.execute<{ 'QUERY PLAN': string }>(sql`
    EXPLAIN (ANALYZE, BUFFERS, COSTS OFF)
    SELECT dt.version_id, dt.page_no
      FROM document_text dt
      JOIN document_versions dv ON dv.id = dt.version_id
      JOIN documents d          ON d.id  = dv.document_id
      JOIN cases c              ON c.id  = d.case_id
     WHERE (${predicate})
       AND dt.tsv @@ plainto_tsquery('simple', ${query})
     ORDER BY ts_rank_cd(dt.tsv, plainto_tsquery('simple', ${query})) DESC
     LIMIT 20
  `);

  return result.rows.map((row) => row['QUERY PLAN']).join('\n');
}
