import { describe, expect, it } from 'vitest';
import { RRF_K, reciprocalRankFusion } from './rrf';

interface Doc {
  key: string;
  title: string;
}

const doc = (key: string): Doc => ({ key, title: `Document ${key}` });

describe('reciprocalRankFusion', () => {
  it('scores a single list by 1/(k + rank)', () => {
    const fused = reciprocalRankFusion({ lexical: [doc('a'), doc('b')] });

    expect(fused[0]?.score).toBeCloseTo(1 / (RRF_K + 1), 10);
    expect(fused[1]?.score).toBeCloseTo(1 / (RRF_K + 2), 10);
  });

  it('preserves order within one branch', () => {
    const fused = reciprocalRankFusion({ lexical: [doc('a'), doc('b'), doc('c')] });
    expect(fused.map((f) => f.item.key)).toEqual(['a', 'b', 'c']);
  });

  it('ranks agreement above either branch\'s favourite', () => {
    // 'b' is second in both; 'a' and 'c' are first in one and absent from the
    // other. Rewarding agreement is the entire reason to run two branches.
    const fused = reciprocalRankFusion({
      lexical: [doc('a'), doc('b')],
      semantic: [doc('c'), doc('b')],
    });

    expect(fused[0]?.item.key).toBe('b');
    expect(fused[0]?.ranks).toEqual({ lexical: 2, semantic: 2 });
  });

  it('keeps a document found by only one branch', () => {
    // Recall is the point: a Gujarati statement no English keyword matches must
    // still surface from the semantic branch alone.
    const fused = reciprocalRankFusion({
      lexical: [doc('a')],
      semantic: [doc('z')],
    });

    expect(fused.map((f) => f.item.key).sort()).toEqual(['a', 'z']);
  });

  it('records which branches found each result and where', () => {
    const fused = reciprocalRankFusion({
      lexical: [doc('a'), doc('b')],
      semantic: [doc('b')],
    });

    const b = fused.find((f) => f.item.key === 'b');
    expect(b?.ranks).toEqual({ lexical: 2, semantic: 1 });
  });

  it('damps top-rank dominance, so one branch cannot decide the result alone', () => {
    // With k = 60 the gap between rank 1 and rank 2 is under 2%. Were k = 0,
    // rank 1 would score 1.0 against rank 2's 0.5 and a single branch's
    // favourite would always win.
    const first = 1 / (RRF_K + 1);
    const second = 1 / (RRF_K + 2);
    expect((first - second) / first).toBeLessThan(0.02);

    // Concretely: two mid-table agreements beat one first place.
    const fused = reciprocalRankFusion({
      lexical: [doc('x'), doc('y'), doc('y2'), doc('y3'), doc('b')],
      semantic: [doc('z'), doc('z2'), doc('z3'), doc('z4'), doc('b')],
    });
    expect(fused[0]?.item.key).toBe('b');
  });

  it('breaks ties deterministically, so paging is stable', () => {
    const once = reciprocalRankFusion({ a: [doc('m')], b: [doc('n')] });
    const twice = reciprocalRankFusion({ b: [doc('n')], a: [doc('m')] });

    expect(once.map((f) => f.item.key)).toEqual(twice.map((f) => f.item.key));
  });

  it('handles empty branches', () => {
    expect(reciprocalRankFusion({ lexical: [], semantic: [] })).toEqual([]);
    expect(reciprocalRankFusion({ lexical: [doc('a')], semantic: [] })).toHaveLength(1);
  });

  it('never invents a result that no branch returned', () => {
    // The fusion layer must not be able to widen a result set — every key it
    // emits has to have come from a branch that already applied the permission
    // predicate in SQL.
    const fused = reciprocalRankFusion({
      lexical: [doc('a'), doc('b')],
      semantic: [doc('b'), doc('c')],
    });

    expect(new Set(fused.map((f) => f.item.key))).toEqual(new Set(['a', 'b', 'c']));
  });
});
