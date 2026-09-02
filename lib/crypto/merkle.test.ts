import { describe, expect, it } from 'vitest';
import {
  EMPTY_ROOT,
  hashLeaf,
  hashNode,
  inclusionProof,
  merkleRoot,
  verifyInclusionProof,
} from './merkle';
import { sha256Hex } from './hash';

const leaves = (n: number): string[] =>
  Array.from({ length: n }, (_, i) => sha256Hex(`audit-event-${i}`));

describe('merkleRoot', () => {
  it('matches RFC 6962 for the empty tree', () => {
    expect(merkleRoot([])).toBe(EMPTY_ROOT);
    expect(EMPTY_ROOT).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });

  it('uses domain separation, so a leaf can never be read as an internal node', () => {
    // Without the 0x00/0x01 prefixes these would collide, which is the
    // second-preimage attack the prefixes exist to prevent.
    const a = 'aa'.repeat(32);
    const b = 'bb'.repeat(32);
    expect(hashLeaf(Buffer.from(a + b, 'hex'))).not.toBe(hashNode(a, b));
  });

  it('changes the root when any single leaf changes', () => {
    const original = leaves(7);
    const before = merkleRoot(original);

    const altered = [...original];
    altered[3] = sha256Hex('tampered');
    expect(merkleRoot(altered)).not.toBe(before);
  });

  it('changes the root when two leaves are transposed', () => {
    const original = leaves(6);
    const swapped = [...original];
    const [a, b] = [swapped[2], swapped[4]];
    if (!a || !b) throw new Error('fixture');
    swapped[2] = b;
    swapped[4] = a;

    // Log order is part of what is being attested; reordering must be visible.
    expect(merkleRoot(swapped)).not.toBe(merkleRoot(original));
  });

  it('is not vulnerable to CVE-2012-2459 duplicate-leaf ambiguity', () => {
    // A padded tree that duplicates a lone odd node makes [a,b,c] and
    // [a,b,c,c] produce the same root. RFC 6962 promotes instead.
    const three = leaves(3);
    const four = [...three, three[2]] as string[];
    expect(merkleRoot(three)).not.toBe(merkleRoot(four));
  });
});

describe('inclusion proofs', () => {
  it.each([1, 2, 3, 4, 5, 7, 8, 9, 16, 17, 31, 64, 100])(
    'verifies every leaf in a tree of %i',
    (size) => {
      const tree = leaves(size);
      const root = merkleRoot(tree);

      for (let index = 0; index < size; index += 1) {
        const leaf = tree[index];
        if (!leaf) throw new Error('fixture');
        const proof = inclusionProof(tree, index);
        expect(
          verifyInclusionProof(leaf, index, size, proof, root),
          `leaf ${index} of ${size}`,
        ).toBe(true);
      }
    },
  );

  it('is O(log n), not O(n)', () => {
    const tree = leaves(1024);
    expect(inclusionProof(tree, 500)).toHaveLength(10);
  });

  it('rejects a proof for a leaf that was never in the log', () => {
    const tree = leaves(8);
    const root = merkleRoot(tree);
    const proof = inclusionProof(tree, 3);

    expect(verifyInclusionProof(sha256Hex('forged'), 3, 8, proof, root)).toBe(false);
  });

  it('rejects a proof presented at the wrong index', () => {
    const tree = leaves(8);
    const root = merkleRoot(tree);
    const leaf = tree[3];
    if (!leaf) throw new Error('fixture');

    expect(verifyInclusionProof(leaf, 4, 8, inclusionProof(tree, 3), root)).toBe(false);
  });

  it('rejects a proof with a tampered sibling', () => {
    const tree = leaves(8);
    const root = merkleRoot(tree);
    const leaf = tree[3];
    if (!leaf) throw new Error('fixture');

    const proof = inclusionProof(tree, 3);
    proof[1] = sha256Hex('substituted sibling');
    expect(verifyInclusionProof(leaf, 3, 8, proof, root)).toBe(false);
  });

  it('rejects a proof against a different root', () => {
    const tree = leaves(8);
    const leaf = tree[3];
    if (!leaf) throw new Error('fixture');

    expect(
      verifyInclusionProof(leaf, 3, 8, inclusionProof(tree, 3), merkleRoot(leaves(9))),
    ).toBe(false);
  });

  it('rejects a truncated proof', () => {
    const tree = leaves(8);
    const root = merkleRoot(tree);
    const leaf = tree[3];
    if (!leaf) throw new Error('fixture');

    expect(verifyInclusionProof(leaf, 3, 8, inclusionProof(tree, 3).slice(0, 2), root)).toBe(
      false,
    );
  });

  it('refuses an out-of-range index rather than answering', () => {
    expect(() => inclusionProof(leaves(4), 4)).toThrow(RangeError);
  });
});
