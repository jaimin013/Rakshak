import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign as nodeSign,
  verify as nodeVerify,
  type KeyObject,
} from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { sha256Hex } from './hash';

/**
 * The checkpoint signing key.
 *
 * Generated on first use and reused thereafter. Lose it and every previously
 * signed checkpoint becomes unverifiable — which is why docker-compose mounts
 * it on a named volume rather than leaving it in the container filesystem.
 *
 * RSA-2048 with PKCS#1 v1.5 over SHA-256. Not because it is the strongest
 * choice, but because it is the one that every court-adjacent verification tool
 * and every `openssl dgst -verify` invocation already understands. A checkpoint
 * nobody outside this system can check is not evidence of anything.
 */
export const SIGNATURE_ALGORITHM = 'RSASSA-PKCS1-v1_5/SHA-256';

interface KeyMaterial {
  privateKey: KeyObject;
  publicKey: KeyObject;
  /** Stable identifier derived from the key itself, so it cannot be misattributed. */
  keyId: string;
}

let cached: KeyMaterial | null = null;

export class SigningKeyMissingError extends Error {
  constructor(path: string) {
    super(
      `No checkpoint signing key at ${path}. Run \`pnpm keys:init\` to create one.\n` +
        'It is not generated automatically: a fresh key silently invalidates every ' +
        'checkpoint signed with the previous one, which would turn a lost key into ' +
        'an unnoticed loss of the entire audit attestation.',
    );
    this.name = 'SigningKeyMissingError';
  }
}

/**
 * Resolves the key path against a fixed root rather than the working directory.
 *
 * This is not fussiness. Next.js's standalone server calls
 * `process.chdir(__dirname)` at startup, so a relative path resolves to a
 * different file in the web process than in the worker or the CLI — and with
 * silent generation, that produced a second key and a checkpoint that verified
 * in one process and failed in another. Found exactly that way.
 */
function resolveKeyPath(keyPath?: string): string {
  const configured = keyPath ?? process.env.CHECKPOINT_KEY_PATH ?? '.sakshya/checkpoint-key.pem';
  if (isAbsolute(configured)) return configured;
  const root = process.env.SAKSHYA_ROOT ?? process.cwd();
  return resolve(root, configured);
}

export function loadSigningKey(keyPath?: string): KeyMaterial {
  if (cached) return cached;

  const path = resolveKeyPath(keyPath);
  if (!existsSync(path)) throw new SigningKeyMissingError(path);

  const privateKey = createPrivateKey(readFileSync(path, 'utf8'));
  const publicKey = createPublicKey(privateKey);
  const fingerprint = sha256Hex(publicKey.export({ type: 'spki', format: 'der' }));

  cached = { privateKey, publicKey, keyId: `sakshya-ckpt-${fingerprint.slice(0, 16)}` };
  return cached;
}

/**
 * Creates the signing key. Explicit, and refuses to overwrite an existing one:
 * replacing a key that has already signed checkpoints is not a routine action.
 */
export function initSigningKey(keyPath?: string): { path: string; keyId: string; created: boolean } {
  const path = resolveKeyPath(keyPath);
  if (existsSync(path)) {
    return { path, keyId: loadSigningKey(keyPath).keyId, created: false };
  }

  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(), {
    mode: 0o600,
  });

  cached = null;
  return { path, keyId: loadSigningKey(keyPath).keyId, created: true };
}

export function signingKeyPath(keyPath?: string): string {
  return resolveKeyPath(keyPath);
}

export function signingKeyExists(keyPath?: string): boolean {
  return existsSync(resolveKeyPath(keyPath));
}

/** For test isolation; production code never calls this. */
export function resetSigningKeyCache(): void {
  cached = null;
}

export function publicKeyPem(keyPath?: string): string {
  return loadSigningKey(keyPath).publicKey.export({ type: 'spki', format: 'pem' }).toString();
}

export function keyId(keyPath?: string): string {
  return loadSigningKey(keyPath).keyId;
}

/**
 * The signed statement is `treeSize|rootHash|signedAt`, not the root alone.
 *
 * Binding the size prevents a valid signature over one tree from being replayed
 * as an attestation of a different, shorter one; binding the timestamp is what
 * lets a checkpoint say "this event was in the log at 14:32", which is the
 * claim that matters in court.
 */
export function checkpointStatement(
  treeSize: number,
  rootHash: string,
  signedAt: Date,
): string {
  return `sakshya-checkpoint:v1|${treeSize}|${rootHash}|${signedAt.toISOString()}`;
}

export function signCheckpoint(
  treeSize: number,
  rootHash: string,
  signedAt: Date,
  keyPath?: string,
): string {
  const { privateKey } = loadSigningKey(keyPath);
  const statement = Buffer.from(checkpointStatement(treeSize, rootHash, signedAt), 'utf8');
  return nodeSign('sha256', statement, privateKey).toString('base64');
}

export function verifyCheckpointSignature(
  treeSize: number,
  rootHash: string,
  signedAt: Date,
  signature: string,
  keyPath?: string,
): boolean {
  try {
    const { publicKey } = loadSigningKey(keyPath);
    const statement = Buffer.from(checkpointStatement(treeSize, rootHash, signedAt), 'utf8');
    return nodeVerify('sha256', statement, publicKey, Buffer.from(signature, 'base64'));
  } catch {
    return false;
  }
}
