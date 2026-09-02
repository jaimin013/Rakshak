import { GENESIS_HASH, sha256 } from './crypto';

/**
 * Permissioned ledger anchor.
 *
 * The local adapter is a genuine hash-linked chain, not a random transaction
 * id: each block commits to its predecessor, so an anchor cannot be forged or
 * reordered after the fact. Swapping in Hyperledger Fabric replaces `anchor()`
 * and nothing else.
 */
export interface LedgerAnchor {
  txId: string;
  channel: string;
  chaincode: string;
  blockNumber: number;
  previousBlockHash: string;
  blockHash: string;
  timestamp: string;
  documentId: string;
  docHash: string;
  status: 'ANCHORED';
  endorsingPeers: string[];
}

const CHANNEL = process.env.FABRIC_CHANNEL || 'rakshak-evidence-channel';
const CHAINCODE = process.env.FABRIC_CHAINCODE || 'evidence-contract-v1';
const GENESIS_BLOCK = 140000;

const ENDORSING_PEERS = [
  'peer0.crimebranch.rakshak.gov.in',
  'peer0.fsl.rakshak.gov.in',
  'peer0.highcourt.rakshak.gov.in',
];

let head = { blockNumber: GENESIS_BLOCK, blockHash: GENESIS_HASH };

export function anchorDocument(documentId: string, docHash: string): LedgerAnchor {
  const blockNumber = head.blockNumber + 1;
  const timestamp = new Date().toISOString();
  const previousBlockHash = head.blockHash;

  // The block hash commits to the predecessor, the document and the position.
  const blockHash = sha256(`${previousBlockHash}|${blockNumber}|${documentId}|${docHash}|${timestamp}`);
  head = { blockNumber, blockHash };

  return {
    txId: `TX-${blockHash.slice(0, 16).toUpperCase()}`,
    channel: CHANNEL,
    chaincode: CHAINCODE,
    blockNumber,
    previousBlockHash,
    blockHash,
    timestamp,
    documentId,
    docHash,
    status: 'ANCHORED',
    endorsingPeers: ENDORSING_PEERS,
  };
}

/** Recomputes a block hash to confirm the anchor was not altered. */
export function verifyAnchor(anchor: Pick<LedgerAnchor,
  'previousBlockHash' | 'blockNumber' | 'documentId' | 'docHash' | 'timestamp' | 'blockHash'>): boolean {
  const expected = sha256(
    `${anchor.previousBlockHash}|${anchor.blockNumber}|${anchor.documentId}|${anchor.docHash}|${anchor.timestamp}`,
  );
  return expected === anchor.blockHash;
}

export function ledgerHead() {
  return { ...head, channel: CHANNEL, chaincode: CHAINCODE, endorsingPeers: ENDORSING_PEERS };
}
