/**
 * Chunking for retrieval.
 *
 * Every chunk carries its page number, because invariant 7 requires citations
 * to name document, version and page. A chunking scheme that merged text across
 * a page boundary would produce a passage that cannot be cited to one page —
 * so chunks never span pages, even when a page is short.
 *
 * Splitting prefers paragraph breaks, then sentence ends, then whitespace, and
 * only falls back to a hard cut when a single run of text exceeds the budget.
 * The point is that a retrieved passage should read as something a person
 * wrote, not as a window that begins mid-clause.
 */

/** Characters, not tokens. bge-m3 handles 8192 tokens; this stays well inside. */
export const CHUNK_SIZE = 1_200;
export const CHUNK_OVERLAP = 150;
/** Below this a chunk is mostly noise — a page number, a stamp, a signature line. */
export const MIN_CHUNK_SIZE = 40;

export interface Chunk {
  pageNo: number;
  chunkNo: number;
  content: string;
}

export interface PageText {
  pageNo: number;
  content: string;
}

export function chunkPages(pages: readonly PageText[]): Chunk[] {
  const chunks: Chunk[] = [];
  let chunkNo = 0;

  for (const page of pages) {
    for (const piece of splitText(page.content)) {
      chunks.push({ pageNo: page.pageNo, chunkNo, content: piece });
      chunkNo += 1;
    }
  }

  return chunks;
}

export function splitText(
  text: string,
  size = CHUNK_SIZE,
  overlap = CHUNK_OVERLAP,
): string[] {
  const trimmed = text.trim();
  if (trimmed.length === 0) return [];
  if (trimmed.length <= size) return [trimmed];

  const pieces: string[] = [];
  let start = 0;

  while (start < trimmed.length) {
    const end = Math.min(start + size, trimmed.length);
    const isLast = end === trimmed.length;
    const cut = isLast ? end : findBreak(trimmed, start, end);

    const piece = trimmed.slice(start, cut).trim();
    if (piece.length >= MIN_CHUNK_SIZE || (isLast && piece.length > 0 && pieces.length === 0)) {
      pieces.push(piece);
    } else if (piece.length > 0 && pieces.length > 0) {
      // A short tail belongs with the passage it trails, not alone.
      pieces[pieces.length - 1] = `${pieces[pieces.length - 1]}\n${piece}`;
    }

    if (isLast) break;
    // Overlap so a sentence spanning a boundary is retrievable from either side.
    start = Math.max(cut - overlap, start + 1);
  }

  return pieces;
}

/**
 * The best split point in `[start, end)`, searching backwards for a break a
 * reader would recognise.
 *
 * Each candidate has its own floor, because the signals differ in strength. A
 * paragraph break is where the author themselves ended a thought, so it is
 * worth accepting a shorter chunk to land on one; a bare space is worth almost
 * nothing, and is taken only to avoid cutting a word in half.
 */
function findBreak(text: string, start: number, end: number): number {
  const window = end - start;
  const floorAt = (fraction: number): number => start + Math.floor(window * fraction);

  const paragraph = text.lastIndexOf('\n\n', end);
  if (paragraph > floorAt(0.35)) return paragraph + 2;

  // '।' is the Devanagari danda, which ends a sentence in Hindi and Gujarati.
  for (const terminator of ['. ', '। ', '? ', '! ', '.\n', '।\n']) {
    const index = text.lastIndexOf(terminator, end);
    if (index > floorAt(0.6)) return index + terminator.length;
  }

  const newline = text.lastIndexOf('\n', end);
  if (newline > floorAt(0.6)) return newline + 1;

  const space = text.lastIndexOf(' ', end);
  if (space > floorAt(0.8)) return space + 1;

  return end;
}
