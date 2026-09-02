import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import {
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectVersionsCommand,
  PutObjectCommand,
  type PutObjectCommandInput,
} from '@aws-sdk/client-s3';
import { s3 } from './client';
import { env } from '@/lib/env';

/**
 * Content-addressed storage.
 *
 * Invariant 2: the key IS the SHA-256 of the bytes. Nothing here accepts a
 * caller-supplied key, because a key that can be chosen is a key that can be
 * reused for different content. The same derivation is asserted by a CHECK
 * constraint on document_versions, so the two cannot disagree.
 *
 * The two-level prefix keeps directory listings shallow at scale; it carries no
 * meaning beyond that.
 */
export function objectKeyFor(sha256: string): string {
  if (!/^[0-9a-f]{64}$/.test(sha256)) {
    throw new Error(`not a lowercase hex sha256: ${sha256.slice(0, 16)}…`);
  }
  return `originals/${sha256.slice(0, 2)}/${sha256.slice(2, 4)}/${sha256}`;
}

export function sha256OfBytes(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export interface StoredObject {
  sha256: string;
  objectKey: string;
  /**
   * The S3 version id of the exact object written. Every subsequent read pins
   * this, because Object Lock protects a version rather than a key — see the
   * note on document_versions.object_version_id.
   */
  objectVersionId: string;
  sizeBytes: number;
  /** True when these exact bytes were already stored — deduplication, not an error. */
  deduplicated: boolean;
  retainUntil: Date | null;
}

/**
 * Writes bytes under their own fingerprint, with Object Lock in compliance mode.
 *
 * Deduplication falls out of content addressing rather than being implemented:
 * identical bytes produce the same key, so the existence check is the whole
 * mechanism. Re-uploading a document already in the vault costs one HEAD.
 *
 * Retention is set per object as well as by the bucket default. The bucket
 * default applies at write time, but stating it explicitly means the retention
 * survives a future change to that default.
 */
export async function putOriginal(
  bytes: Uint8Array,
  mimeType: string,
  options: { bucket?: string; objectLock?: boolean } = {},
): Promise<StoredObject> {
  const config = env();
  const bucket = options.bucket ?? config.S3_BUCKET;
  const useLock = options.objectLock ?? bucket === config.S3_BUCKET;

  const sha256 = sha256OfBytes(bytes);
  const objectKey = objectKeyFor(sha256);

  // Deduplication must resolve to a version that is actually retained. The
  // newest version at a key may be an attacker's, so the earliest locked
  // version carrying these bytes is the one to reuse.
  const existing = await findRetainedVersion(bucket, objectKey);
  if (existing) {
    return {
      sha256,
      objectKey,
      objectVersionId: existing.versionId,
      sizeBytes: existing.sizeBytes,
      deduplicated: true,
      retainUntil: existing.retainUntil,
    };
  }

  const retainUntil = useLock ? yearsFromNow(config.S3_OBJECT_LOCK_YEARS) : null;

  const input: PutObjectCommandInput = {
    Bucket: bucket,
    Key: objectKey,
    Body: bytes,
    ContentType: mimeType,
    ChecksumSHA256: Buffer.from(sha256, 'hex').toString('base64'),
    Metadata: { 'sakshya-sha256': sha256 },
  };
  if (retainUntil) {
    input.ObjectLockMode = 'COMPLIANCE';
    input.ObjectLockRetainUntilDate = retainUntil;
  }

  const result = await s3().send(new PutObjectCommand(input));
  const objectVersionId = result.VersionId;
  if (!objectVersionId) {
    throw new Error(
      `bucket ${bucket} returned no version id — versioning must be enabled, ` +
        'otherwise a stored object cannot be pinned and Object Lock cannot protect it',
    );
  }

  return {
    sha256,
    objectKey,
    objectVersionId,
    sizeBytes: bytes.byteLength,
    deduplicated: false,
    retainUntil,
  };
}

/**
 * Finds the oldest version at this key that is under retention.
 *
 * Written for deduplication: the current version at a key is not necessarily
 * the authentic one, so this picks the earliest retained version instead of
 * trusting recency.
 */
async function findRetainedVersion(
  bucket: string,
  objectKey: string,
): Promise<{ versionId: string; sizeBytes: number; retainUntil: Date | null } | null> {
  try {
    const listing = await s3().send(
      new ListObjectVersionsCommand({ Bucket: bucket, Prefix: objectKey }),
    );
    const candidates = (listing.Versions ?? [])
      .filter((version) => version.Key === objectKey && version.VersionId)
      .sort((a, b) => (a.LastModified?.getTime() ?? 0) - (b.LastModified?.getTime() ?? 0));

    for (const candidate of candidates) {
      const versionId = candidate.VersionId;
      if (!versionId) continue;
      const head = await headObject(bucket, objectKey, versionId);
      if (!head) continue;
      if (head.lockMode === 'COMPLIANCE' || bucket !== env().S3_BUCKET) {
        return { versionId, sizeBytes: head.sizeBytes, retainUntil: head.retainUntil };
      }
    }
    return null;
  } catch {
    return null;
  }
}

export interface ObjectHead {
  sizeBytes: number;
  mimeType: string;
  retainUntil: Date | null;
  lockMode: string | null;
}

export async function headObject(
  bucket: string,
  objectKey: string,
  versionId?: string,
): Promise<ObjectHead | null> {
  try {
    const head = await s3().send(
      new HeadObjectCommand({ Bucket: bucket, Key: objectKey, VersionId: versionId }),
    );
    return {
      sizeBytes: head.ContentLength ?? 0,
      mimeType: head.ContentType ?? 'application/octet-stream',
      retainUntil: head.ObjectLockRetainUntilDate ?? null,
      lockMode: head.ObjectLockMode ?? null,
    };
  } catch {
    return null;
  }
}

/**
 * Opens a read stream. There is deliberately no presigned-URL equivalent
 * (invariant 3): every byte passes through the application so that every
 * transfer is authorised and recorded.
 */
export async function getOriginalStream(
  objectKey: string,
  objectVersionId: string | null,
  bucket?: string,
): Promise<{ stream: Readable; sizeBytes: number; mimeType: string } | null> {
  const target = bucket ?? env().S3_BUCKET;
  try {
    const result = await s3().send(
      new GetObjectCommand({
        Bucket: target,
        Key: objectKey,
        // Pinned. Reading the key's current version would hand back whatever a
        // holder of storage credentials most recently PUT there.
        VersionId: objectVersionId ?? undefined,
      }),
    );
    const body = result.Body;
    if (!body || !(body instanceof Readable)) return null;
    return {
      stream: body,
      sizeBytes: result.ContentLength ?? 0,
      mimeType: result.ContentType ?? 'application/octet-stream',
    };
  } catch {
    return null;
  }
}

/** Reads an object fully into memory. Used by verification, which must hash it. */
export async function getOriginalBytes(
  objectKey: string,
  objectVersionId: string | null,
  bucket?: string,
): Promise<Uint8Array | null> {
  const opened = await getOriginalStream(objectKey, objectVersionId, bucket);
  if (!opened) return null;

  const chunks: Buffer[] = [];
  for await (const chunk of opened.stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as ArrayBufferView['buffer']));
  }
  return Buffer.concat(chunks);
}

function yearsFromNow(years: number): Date {
  const date = new Date();
  date.setFullYear(date.getFullYear() + years);
  return date;
}
