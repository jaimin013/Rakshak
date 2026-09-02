import type { Tx } from '@/db/types';

/**
 * Where a signed Merkle root is published beyond this system's own control.
 *
 * A checkpoint signed and stored by SAKSHYA proves the log is internally
 * consistent, but not that it was not rewritten wholesale. That requires the
 * root to exist somewhere the operator cannot retroactively edit.
 *
 * The MVP ships `LocalSignedAnchor`, which is honest about doing no such thing:
 * it records the root locally and says so. The interface is the seam where a
 * real anchor attaches — Hyperledger Fabric, MeitY's NBFLite, an RFC 3161
 * timestamp authority, or a newspaper's classified section, which has been the
 * canonical implementation since 1991 and remains a valid one.
 *
 * Deliberately NOT a blockchain in this build. A private chain run by the same
 * operator anchors nothing that its own signature does not already cover, and
 * shipping one would be a fake feature dressed as a strong claim.
 */
export interface LedgerAnchor {
  readonly name: string;
  /** True only when the root is published beyond this operator's control. */
  readonly isExternal: boolean;

  /**
   * Publishes a root. Returns a reference recorded on the checkpoint, or null
   * when this implementation does not externalise anything.
   */
  anchor(input: AnchorInput, tx: Tx): Promise<string | null>;

  /** Confirms the reference still attests to this root, where that is checkable. */
  verify(anchorRef: string, rootHash: string): Promise<AnchorVerification>;
}

export interface AnchorInput {
  treeSize: number;
  rootHash: string;
  signature: string;
  signedAt: Date;
}

export interface AnchorVerification {
  status: 'CONFIRMED' | 'NOT_EXTERNAL' | 'UNVERIFIABLE';
  detail: string;
}

/**
 * The MVP anchor. It signs and stores; it does not externalise.
 *
 * `isExternal` is false and `/api/verify` reports that plainly, because a
 * verification page that implied an external anchor where none exists would be
 * worse than one that admits the limit.
 */
export class LocalSignedAnchor implements LedgerAnchor {
  readonly name = 'local-signed';
  readonly isExternal = false;

  async anchor(): Promise<string | null> {
    return null;
  }

  async verify(): Promise<AnchorVerification> {
    return {
      status: 'NOT_EXTERNAL',
      detail:
        'Checkpoints are signed and stored by this system. The signature proves the log ' +
        'has not been altered without the key, but the root is not published outside ' +
        'this operator\'s control. An external anchor attaches at the LedgerAnchor seam.',
    };
  }
}

export function defaultAnchor(): LedgerAnchor {
  return new LocalSignedAnchor();
}
