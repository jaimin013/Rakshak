import { describe, expect, it } from 'vitest';
import { checkCitations, extractCitationIndices, segmentAnswer } from './citations';
import type { ContextPassage } from './prompt';

function passages(count: number): ContextPassage[] {
  return Array.from({ length: count }, (_, i) => ({
    index: i + 1,
    documentId: `doc-${i + 1}`,
    versionId: `ver-${i + 1}`,
    versionNo: 1,
    pageNo: i + 1,
    title: `Document ${i + 1}`,
    docType: 'WITNESS_STATEMENT',
    content: 'content',
  }));
}

describe('extractCitationIndices', () => {
  it('reads a single citation', () => {
    expect(extractCitationIndices('The seal was cut [#2].')).toEqual([2]);
  });

  it('reads several citations in one marker', () => {
    expect(extractCitationIndices('Both agree [#1, #3].')).toEqual([1, 3]);
  });

  it('reads adjacent markers', () => {
    expect(extractCitationIndices('Corroborated [#1][#2].')).toEqual([1, 2]);
  });

  it('tolerates spacing a model might produce', () => {
    expect(extractCitationIndices('Text [ # 4 ].')).toEqual([4]);
  });

  it('deduplicates and sorts', () => {
    expect(extractCitationIndices('A [#3]. B [#1]. C [#3].')).toEqual([1, 3]);
  });

  it('finds none in prose without citations', () => {
    expect(extractCitationIndices('The seal was cut at some point.')).toEqual([]);
  });

  it('is not fooled by bracketed text that is not a citation', () => {
    expect(extractCitationIndices('The witness [name withheld] said so.')).toEqual([]);
    expect(extractCitationIndices('See section [3] of the report.')).toEqual([]);
  });
});

describe('checkCitations', () => {
  it('accepts an answer whose citations all resolve', () => {
    const result = checkCitations('The seal was cut [#1]. Six cartons were missing [#2].', passages(3));

    expect(result.ok).toBe(true);
    expect(result.citations.map((c) => c.index)).toEqual([1, 2]);
    expect(result.citations[0]?.documentId).toBe('doc-1');
  });

  it('rejects an answer with no citations at all', () => {
    // Invariant 7: prose without a citation is a confident claim about an
    // investigation that no reader can check.
    const result = checkCitations('The accused was present at the warehouse.', passages(3));

    expect(result.ok).toBe(false);
    expect(result.failure).toBe('NO_CITATIONS');
  });

  it('rejects a citation to a passage that was never supplied', () => {
    // The dangerous case: the answer looks verifiable and is not, and a reader
    // who spot-checks a valid citation will reasonably trust the invented one.
    const result = checkCitations('The witness saw the vehicle [#7].', passages(3));

    expect(result.ok).toBe(false);
    expect(result.failure).toBe('FABRICATED_CITATION');
    expect(result.fabricated).toEqual([7]);
    expect(result.detail).toContain('#7');
  });

  it('rejects when any citation is fabricated, even if others resolve', () => {
    const result = checkCitations('A [#1]. B [#9].', passages(3));

    expect(result.ok).toBe(false);
    expect(result.failure).toBe('FABRICATED_CITATION');
    expect(result.fabricated).toEqual([9]);
  });

  it('rejects citation index 0, which no passage has', () => {
    expect(checkCitations('Claim [#0].', passages(3)).ok).toBe(false);
  });

  it('carries document, version and page onto every citation', () => {
    const result = checkCitations('Claim [#2].', passages(3));
    const citation = result.citations[0];

    expect(citation).toMatchObject({
      documentId: 'doc-2',
      versionId: 'ver-2',
      versionNo: 1,
      pageNo: 2,
    });
  });
});

describe('segmentAnswer', () => {
  it('splits prose from citations so each can be rendered as a link', () => {
    const { citations } = checkCitations('The seal was cut [#1].', passages(2));
    const segments = segmentAnswer('The seal was cut [#1].', citations);

    expect(segments[0]?.text).toBe('The seal was cut ');
    expect(segments[1]?.citation?.index).toBe(1);
    expect(segments.at(-1)?.text).toBe('.');
  });

  it('keeps text after the last citation', () => {
    const { citations } = checkCitations('A [#1] and then more text.', passages(2));
    const segments = segmentAnswer('A [#1] and then more text.', citations);

    expect(segments.map((s) => s.text).join('')).toContain('and then more text.');
  });

  it('loses no prose', () => {
    const answer = 'First [#1]. Second [#2]. Third.';
    const { citations } = checkCitations(answer, passages(2));
    const rebuilt = segmentAnswer(answer, citations)
      .map((s) => s.text)
      .join('');

    expect(rebuilt).toBe('First . Second . Third.');
  });

  it('handles an answer with no citations without throwing', () => {
    expect(segmentAnswer('Plain prose.', [])).toEqual([
      { text: 'Plain prose.', citation: null },
    ]);
  });
});
