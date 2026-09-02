import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign as nodeSign,
  verify as nodeVerify,
  type KeyObject,
} from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * RAKSHAK cryptographic core.
 *
 * Every hash and every signature produced here is real. Nothing is simulated:
 * `verifySignature` will return false for tampered content, which is what makes
 * the tamper-detection demo meaningful rather than decorative.
 */

export const GENESIS_HASH = '0'.repeat(64);
export const SIGNATURE_ALGORITHM = 'SHA256withRSA';

const KEY_DIR = join(process.cwd(), '.rakshak');
const PRIVATE_KEY_PATH = join(KEY_DIR, 'signing-key.pem');

export function sha256(data: string | Buffer | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

/**
 * Hash of an audit record bound to its predecessor. Any edit to a historical
 * event invalidates every hash that follows it.
 */
export function chainHash(previousHash: string, payload: string): string {
  return sha256(`${previousHash}|${payload}`);
}

let cachedKeys: { privateKey: KeyObject; publicKey: KeyObject; certificateSerial: string } | null = null;

function loadOrCreateKeyPair() {
  if (cachedKeys) return cachedKeys;

  let privateKeyPem: string;

  if (existsSync(PRIVATE_KEY_PATH)) {
    privateKeyPem = readFileSync(PRIVATE_KEY_PATH, 'utf8');
  } else {
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    mkdirSync(KEY_DIR, { recursive: true });
    writeFileSync(PRIVATE_KEY_PATH, privateKeyPem, { mode: 0o600 });
  }

  const privateKey = createPrivateKey(privateKeyPem);
  const publicKey = createPublicKey(privateKey);

  // A stable, human-readable serial derived from the actual key material, so
  // the certificate serial shown in the UI provably belongs to this key.
  const fingerprint = sha256(publicKey.export({ type: 'spki', format: 'der' }));
  const certificateSerial = `NIC-GJ-${fingerprint.slice(0, 12).toUpperCase()}`;

  cachedKeys = { privateKey, publicKey, certificateSerial };
  return cachedKeys;
}

export function getCertificateSerial(): string {
  return loadOrCreateKeyPair().certificateSerial;
}

export function getPublicKeyPem(): string {
  return loadOrCreateKeyPair().publicKey.export({ type: 'spki', format: 'pem' }).toString();
}

/** RSA-2048 / SHA-256 signature over the document fingerprint. Base64 encoded. */
export function signDigest(sha256Hex: string): string {
  const { privateKey } = loadOrCreateKeyPair();
  return nodeSign('sha256', Buffer.from(sha256Hex, 'utf8'), privateKey).toString('base64');
}

export function verifySignature(sha256Hex: string, signatureBase64: string): boolean {
  const { publicKey } = loadOrCreateKeyPair();
  try {
    return nodeVerify('sha256', Buffer.from(sha256Hex, 'utf8'), publicKey, Buffer.from(signatureBase64, 'base64'));
  } catch {
    return false;
  }
}
