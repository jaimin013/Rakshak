/**
 * Reciprocal Rank Fusion.
 *
 * Merges ranked lists by position rather than by score:
 *
 *     score(d) = Σ  1 / (k + rank_i(d))
 *
 * The reason to fuse on rank is that the two branches produce numbers that are
 * not comparable. `ts_rank_cd` is an unbounded lexical relevance figure whose
 * scale depends on document length and term frequency; pgvector cosine distance
 * is bounded in [0, 2] and means something entirely different. Normalising them
 * onto a shared scale requires choosing a weighting, and any such choice is a
 * guess that quietly decides which branch wins. RRF needs no such choice: it
 * only asks each branch to order its own results.
 *
 * k = 60 is the value from Cormack, Clarke and Buettcher (2009), where it was
 * found to work across collections without tuning. Its role is to damp the
 * influence of top ranks: without it a first place would score 1.0 and a second
 * 0.5, so a single branch's favourite would dominate. With k = 60 the gap
 * between rank 1 and rank 2 is under 2%, which means a document both branches
 * rank moderately well beats one that a single branch loves — exactly the
 * behaviour a hybrid search exists to produce.
 */

export const RRF_K = 60;

export interface RankedItem {
  /** Identity for fusion. Two branches returning this key mean the same thing. */
  key: string;
}

export interface FusedResult<T extends RankedItem> {
  item: T;
  score: number;
  /** Which branches found it, and where each placed it. 1-based. */
  ranks: Record<string, number>;
}

/**
 * Fuses named ranked lists. Input order within each list is its ranking.
 *
 * Where two branches return the same key, the item from the earlier list is
 * kept — branches are passed in the order their metadata is most complete.
 */
export function reciprocalRankFusion<T extends RankedItem>(
  branches: Record<string, readonly T[]>,
  k: number = RRF_K,
): FusedResult<T>[] {
  const fused = new Map<string, FusedResult<T>>();

  for (const [branchName, items] of Object.entries(branches)) {
    for (const [index, item] of items.entries()) {
      const rank = index + 1;
      const contribution = 1 / (k + rank);

      const existing = fused.get(item.key);
      if (existing) {
        existing.score += contribution;
        existing.ranks[branchName] = rank;
      } else {
        fused.set(item.key, {
          item,
          score: contribution,
          ranks: { [branchName]: rank },
        });
      }
    }
  }

  return [...fused.values()].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    // Deterministic tie-break: without one, equal scores would order by hash
    // iteration and the same query could return different pages of results.
    return a.item.key.localeCompare(b.item.key);
  });
}
