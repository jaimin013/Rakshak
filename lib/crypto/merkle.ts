import { sha256Hex } from './hash';

/**
 * RFC 6962 Merkle tree, as used by Certificate Transparency.
 *
 * The domain separation prefixes are the important part and are not decorative:
 *
 *   leaf   sha256(0x00 || data)
 *   node   sha256(0x01 || left || right)
 *
 * Without them, an attacker who controls a leaf's contents can supply a value
 * that is itself a valid internal node, and present an internal node as though
 * it were a leaf — a second-preimage attack that lets one tree produce a proof
 * for an event it never contained. The one-byte prefix makes the two domains
 * disjoint, so that substitution cannot typecheck.
 *
 * The RFC 6962 shape is also deliberately not a padded power-of-two tree: an
 * odd node is promoted rather than duplicated. Duplicating it is the classic
 * CVE-2012-2459 flaw, where two different leaf sequences yield the same root.
 */

const LEAF_PREFIX = Buffer.from([0x00]);
const NODE_PREFIX = Buffer.from([0x01]);

/** Hash of an empty tree: sha256 of the empty string, per RFC 6962. */
export const EMPTY_ROOT = sha256Hex(Buffer.alloc(0));

export function hashLeaf(data: string | Buffer): string {
  const payload = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
  return sha256Hex(Buffer.concat([LEAF_PREFIX, payload]));
}

export function hashNode(left: string, right: string): string {
  return sha256Hex(
    Buffer.concat([NODE_PREFIX, Buffer.from(left, 'hex'), Buffer.from(right, 'hex')]),
  );
}

/**
 * Merkle root over leaf hashes, in log order.
 *
 * `leafHashes` are already-hashed leaves (audit_events.leaf_hash is sha256 over
 * the canonical JSON of the event; this tree hashes those values as its data).
 */
export function merkleRoot(leafHashes: readonly string[]): string {
  if (leafHashes.length === 0) return EMPTY_ROOT;
  if (leafHashes.length === 1) {
    const only = leafHashes[0];
    if (!only) throw new Error('unreachable: length 1 with no element');
    return hashLeaf(Buffer.from(only, 'hex'));
  }

  const split = largestPowerOfTwoBelow(leafHashes.length);
  return hashNode(
    merkleRoot(leafHashes.slice(0, split)),
    merkleRoot(leafHashes.slice(split)),
  );
}

/**
 * The audit path for leaf `index` in a tree of `leafHashes`.
 *
 * O(log n) sibling hashes, ordered from the leaf upward. Together with the leaf
 * itself these recompute the root — which is what turns "our database says so"
 * into "here is proof this event was in the log the checkpoint signed".
 */
export function inclusionProof(leafHashes: readonly string[], index: number): string[] {
  if (index < 0 || index >= leafHashes.length) {
    throw new RangeError(`leaf index ${index} is outside a tree of ${leafHashes.length}`);
  }
  if (leafHashes.length === 1) return [];

  const split = largestPowerOfTwoBelow(leafHashes.length);
  if (index < split) {
    return [
      ...inclusionProof(leafHashes.slice(0, split), index),
      merkleRoot(leafHashes.slice(split)),
    ];
  }
  return [
    ...inclusionProof(leafHashes.slice(split), index - split),
    merkleRoot(leafHashes.slice(0, split)),
  ];
}

/**
 * Recomputes the root from a leaf and its audit path.
 *
 * This is the verifier, and it deliberately takes no tree: anyone holding the
 * event, the proof and the signed checkpoint can run it without access to this
 * system or its database. That independence is the entire point.
 */
export function verifyInclusionProof(
  leafHash: string,
  index: number,
  treeSize: number,
  proof: readonly string[],
  expectedRoot: string,
): boolean {
  if (index < 0 || index >= treeSize) return false;

  let computed = hashLeaf(Buffer.from(leafHash, 'hex'));
  let nodeIndex = index;
  let lastNode = treeSize - 1;
  let step = 0;

  while (lastNode > 0) {
    const sibling = proof[step];
    if (sibling === undefined) return false;

    if (nodeIndex % 2 === 1) {
      computed = hashNode(sibling, computed);
    } else if (nodeIndex < lastNode) {
      computed = hashNode(computed, sibling);
    } else {
      // A promoted odd node consumes no proof step, so do not advance.
      nodeIndex = Math.floor(nodeIndex / 2);
      lastNode = Math.floor(lastNode / 2);
      continue;
    }

    step += 1;
    nodeIndex = Math.floor(nodeIndex / 2);
    lastNode = Math.floor(lastNode / 2);
  }

  return step === proof.length && computed === expectedRoot;
}

function largestPowerOfTwoBelow(n: number): number {
  let power = 1;
  while (power * 2 < n) power *= 2;
  return power;
}
