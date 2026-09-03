import { describe, expect, it } from 'vitest';
import { CHUNK_SIZE, chunkPages, splitText } from './chunk';

const sentence = 'The consignment was recorded as sealed at the time of the inspection. ';

describe('splitText', () => {
  it('returns a single chunk when the text fits', () => {
    expect(splitText('A short statement.')).toEqual(['A short statement.']);
  });

  it('returns nothing for empty or whitespace-only text', () => {
    expect(splitText('')).toEqual([]);
    expect(splitText('   \n\n  ')).toEqual([]);
  });

  it('splits long text into chunks that stay near the budget', () => {
    const long = sentence.repeat(60);
    const chunks = splitText(long);

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(CHUNK_SIZE);
    }
  });

  it('prefers paragraph boundaries', () => {
    const text = `${'a'.repeat(700)}\n\n${'b'.repeat(700)}`;
    const [first] = splitText(text);
    expect(first).toBe('a'.repeat(700));
  });

  it('breaks at sentence ends rather than mid-word', () => {
    const chunks = splitText(sentence.repeat(40));
    // Every chunk but the last should end where a sentence does.
    for (const chunk of chunks.slice(0, -1)) {
      expect(chunk.endsWith('.')).toBe(true);
    }
  });

  it('recognises the Devanagari danda as a sentence terminator', () => {
    const hindi = 'गवाह ने बयान दिया। '.repeat(120);
    const chunks = splitText(hindi);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks.slice(0, -1)) {
      expect(chunk.endsWith('।')).toBe(true);
    }
  });

  it('overlaps chunks so a sentence spanning a boundary stays retrievable', () => {
    const chunks = splitText(sentence.repeat(60));
    expect(chunks.length).toBeGreaterThan(1);

    const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
    // Overlap means the pieces sum to more than the source.
    expect(totalLength).toBeGreaterThan(sentence.repeat(60).trim().length);
  });

  it('terminates on text with no break characters at all', () => {
    const chunks = splitText('x'.repeat(5_000));
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join('').length).toBeGreaterThanOrEqual(5_000);
  });

  it('keeps a short trailing fragment with the passage it follows', () => {
    const chunks = splitText(`${sentence.repeat(20)}End.`);
    expect(chunks.at(-1)).toContain('End.');
    for (const chunk of chunks) {
      expect(chunk.trim().length).toBeGreaterThan(10);
    }
  });
});

describe('chunkPages', () => {
  it('never merges text across a page boundary', () => {
    // Invariant 7 requires a citation to name one page, so a chunk that spanned
    // two pages could not be cited correctly.
    const chunks = chunkPages([
      { pageNo: 1, content: 'Page one content, which is reasonably short.' },
      { pageNo: 2, content: 'Page two content, also short.' },
    ]);

    expect(chunks).toHaveLength(2);
    expect(chunks[0]?.pageNo).toBe(1);
    expect(chunks[1]?.pageNo).toBe(2);
    expect(chunks[0]?.content).not.toContain('Page two');
  });

  it('numbers chunks sequentially across the whole document', () => {
    const chunks = chunkPages([
      { pageNo: 1, content: sentence.repeat(40) },
      { pageNo: 2, content: sentence.repeat(40) },
    ]);

    expect(chunks.map((chunk) => chunk.chunkNo)).toEqual(
      chunks.map((_, index) => index),
    );
  });

  it('carries the page number onto every chunk from that page', () => {
    const chunks = chunkPages([{ pageNo: 7, content: sentence.repeat(40) }]);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.pageNo === 7)).toBe(true);
  });

  it('skips blank pages, which scans produce constantly', () => {
    const chunks = chunkPages([
      { pageNo: 1, content: 'Real content on the first page of the report.' },
      { pageNo: 2, content: '   \n  ' },
      { pageNo: 3, content: 'Real content on the third page of the report.' },
    ]);

    expect(chunks).toHaveLength(2);
    expect(chunks.map((chunk) => chunk.pageNo)).toEqual([1, 3]);
  });
});
