import 'server-only';
import { db } from '@/db';
import { writeAuditEvent } from '@/lib/audit/write';
import { requestContext, requireActor } from '@/lib/auth/session';
import { search, type SearchHit } from './index';

export interface SearchOutcome {
  hits: SearchHit[];
  query: string;
  tookMs: number;
  /** True when the semantic branch was unavailable and recall is reduced. */
  degraded: boolean;
}

/**
 * Runs a search and records it.
 *
 * Searches are audited because what an officer looked for is itself
 * investigative activity — an audit trail that records every document opened
 * but no query run leaves the most revealing action invisible. The query text
 * is stored; the results are not, since they are reproducible from the query
 * and the searcher's clearance at that moment.
 */
export async function runSearch(
  query: string,
  options: { caseId?: string } = {},
): Promise<SearchOutcome> {
  const actor = await requireActor();
  const context = await requestContext();
  const startedAt = Date.now();

  const hits = await search(db, actor, query, { caseId: options.caseId });
  const tookMs = Date.now() - startedAt;

  // A search with no results is still a search, and is still recorded.
  await db.transaction(async (tx) => {
    await writeAuditEvent(tx, {
      actorId: actor.id,
      action: 'SEARCH',
      resourceType: options.caseId ? 'CASE' : 'SYSTEM',
      resourceId: options.caseId ?? null,
      caseId: options.caseId ?? null,
      ip: context.ip,
      userAgent: context.userAgent,
      reason: null,
      payload: {
        query: query.slice(0, 500),
        resultCount: hits.length,
        // Recorded so a later review can tell whether a search that found
        // nothing was a true negative or a degraded one.
        clearanceLevel: actor.clearanceLevel,
        tookMs,
      },
    });
  });

  const degraded = hits.every((hit) => hit.ranks['semantic'] === undefined) && hits.length > 0;

  return { hits, query, tookMs, degraded };
}
