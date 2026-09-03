import type { ContextPassage } from './prompt';

/**
 * Citation extraction and validation.
 *
 * Invariant 7: every AI answer carries citations naming document, version and
 * page. An uncited answer is a bug, not a UX preference — because the value of
 * this feature is not the prose, it is that a reader can open the document and
 * check. Prose without that is a confident-sounding claim about an
 * investigation, which is worse than no answer at all.
 *
 * Two failure modes are checked, and they are different:
 *
 *   uncited     the model asserted something and pointed at nothing
 *   fabricated  the model cited passage #7 when six were supplied
 *
 * The second matters more than it first appears. A model that invents a
 * citation produces an answer that *looks* verifiable and is not, and a reader
 * who spot-checks one citation and finds it valid will reasonably trust the
 * rest. So every citation is resolved against the passages actually supplied,
 * and any that does not resolve invalidates the answer.
 *
 * WHAT THIS DOES NOT PROVE, and the UI must not imply otherwise: that the cited
 * passage actually supports the claim attached to it. A resolved citation means
 * the reader can open the exact page the model was looking at; it does not mean
 * the page says what the sentence says. Observed in testing — asked "who is the
 * protected witness?", the model echoed a reference from the question back as
 * fact and cited a passage that did not contain it. The citation resolved
 * correctly and the claim was still unsupported.
 *
 * Closing that gap needs entailment checking, which is out of scope here and
 * would itself be a model output requiring verification. The honest response is
 * to make the citation a link the reader opens, and to say plainly that the
 * assistant is advisory — which is what the banner does.
 */

export interface Citation {
  /** Passage ordinal as written by the model. */
  index: number;
  documentId: string;
  versionId: string;
  versionNo: number;
  pageNo: number;
  title: string;
}

export type CitationFailure = 'NO_CITATIONS' | 'FABRICATED_CITATION';

export interface CitationCheck {
  ok: boolean;
  failure: CitationFailure | null;
  citations: Citation[];
  /** Indices the model cited that were never supplied. */
  fabricated: number[];
  detail: string;
}

/** `[#3]`, `[#3, #5]`, `[#3][#5]` — all forms a model reasonably produces. */
const CITATION_PATTERN = /\[\s*#\s*(\d+)(?:\s*,\s*#?\s*(\d+))*\s*\]/g;

export function extractCitationIndices(answer: string): number[] {
  const found = new Set<number>();

  for (const match of answer.matchAll(CITATION_PATTERN)) {
    // The pattern's repeating group only captures its last repetition, so the
    // whole match is re-scanned for every number it contains.
    for (const digits of match[0].matchAll(/#\s*(\d+)/g)) {
      const value = Number.parseInt(digits[1] ?? '', 10);
      if (Number.isInteger(value)) found.add(value);
    }
  }

  return [...found].sort((a, b) => a - b);
}

export function checkCitations(answer: string, passages: readonly ContextPassage[]): CitationCheck {
  const indices = extractCitationIndices(answer);

  if (indices.length === 0) {
    return {
      ok: false,
      failure: 'NO_CITATIONS',
      citations: [],
      fabricated: [],
      detail: 'The answer contains no citations, so none of it can be checked against a document.',
    };
  }

  const byIndex = new Map(passages.map((passage) => [passage.index, passage]));
  const citations: Citation[] = [];
  const fabricated: number[] = [];

  for (const index of indices) {
    const passage = byIndex.get(index);
    if (!passage) {
      fabricated.push(index);
      continue;
    }
    citations.push({
      index,
      documentId: passage.documentId,
      versionId: passage.versionId,
      versionNo: passage.versionNo,
      pageNo: passage.pageNo,
      title: passage.title,
    });
  }

  if (fabricated.length > 0) {
    return {
      ok: false,
      failure: 'FABRICATED_CITATION',
      citations,
      fabricated,
      detail:
        `The answer cites passage${fabricated.length === 1 ? '' : 's'} ` +
        `${fabricated.map((n) => `#${n}`).join(', ')}, which ${
          fabricated.length === 1 ? 'was' : 'were'
        } not supplied. Only ${passages.length} passage${passages.length === 1 ? '' : 's'} ` +
        'were given, so the citation cannot be resolved to a document.',
    };
  }

  return {
    ok: true,
    failure: null,
    citations,
    fabricated: [],
    detail: `${citations.length} citation${citations.length === 1 ? '' : 's'}, all resolved.`,
  };
}

/**
 * Rewrites `[#N]` markers into `[Document title, v2 p3]` for display, and
 * returns the segments so the UI can render each citation as a link.
 *
 * Kept separate from validation: validation decides whether an answer may be
 * shown at all, and must not depend on how it is rendered.
 */
export interface AnswerSegment {
  text: string;
  citation: Citation | null;
}

export function segmentAnswer(answer: string, citations: readonly Citation[]): AnswerSegment[] {
  const byIndex = new Map(citations.map((citation) => [citation.index, citation]));
  const segments: AnswerSegment[] = [];
  let cursor = 0;

  for (const match of answer.matchAll(CITATION_PATTERN)) {
    const start = match.index;
    if (start === undefined) continue;

    if (start > cursor) {
      segments.push({ text: answer.slice(cursor, start), citation: null });
    }

    for (const digits of match[0].matchAll(/#\s*(\d+)/g)) {
      const index = Number.parseInt(digits[1] ?? '', 10);
      const citation = byIndex.get(index);
      if (citation) segments.push({ text: '', citation });
    }

    cursor = start + match[0].length;
  }

  if (cursor < answer.length) {
    segments.push({ text: answer.slice(cursor), citation: null });
  }

  return segments;
}
