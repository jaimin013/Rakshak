import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DeleteObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { s3 } from './client';
import { getOriginalBytes, objectKeyFor, putOriginal, sha256OfBytes } from './cas';
import { ensureBuckets } from './bootstrap';
import { env } from '@/lib/env';

/**
 * Regression test for a real vulnerability found during Phase 2.
 *
 * Object Lock protects a *version*, not a key. Because versioning is a
 * precondition of Object Lock, a PUT to a locked key is never refused — it
 * creates a new current version, and a DELETE adds a delete marker. Neither
 * destroys the retained original, so the lock configuration looks correct and
 * the guarantee appears to hold.
 *
 * But a system reading "the latest object at this key" would then serve the
 * attacker's bytes, or report the original missing. That is the bug this test
 * exists to prevent from ever returning.
 *
 * Requires MinIO: `docker compose up -d minio && pnpm storage:bootstrap`.
 */
const hasStorage = Boolean(process.env.S3_ENDPOINT);
const describeIfStorage = hasStorage ? describe : describe.skip;

describeIfStorage('reads are pinned to the stored object version', () => {
  const original = new TextEncoder().encode(
    `Witness statement — pinning fixture ${Date.now()}\n`,
  );
  const forged = new TextEncoder().encode('Substituted content.\n');

  let objectKey: string;
  let objectVersionId: string;
  let sha: string;

  beforeAll(async () => {
    await ensureBuckets();
    const stored = await putOriginal(original, 'text/plain');
    objectKey = stored.objectKey;
    objectVersionId = stored.objectVersionId;
    sha = stored.sha256;
  }, 30_000);

  afterAll(async () => {
    // Best effort: the delete marker is removable, the retained version is not.
    try {
      await s3().send(new DeleteObjectCommand({ Bucket: env().S3_BUCKET, Key: objectKey }));
    } catch {
      // Compliance retention refusing this is the expected outcome.
    }
  });

  it('stores under the content address and returns a version id', () => {
    expect(objectKey).toBe(objectKeyFor(sha256OfBytes(original)));
    expect(objectVersionId).toBeTruthy();
    expect(sha).toBe(sha256OfBytes(original));
  });

  it('returns the original bytes after an attacker PUTs a new version at the key', async () => {
    await s3().send(
      new PutObjectCommand({ Bucket: env().S3_BUCKET, Key: objectKey, Body: forged }),
    );

    const pinned = await getOriginalBytes(objectKey, objectVersionId);
    expect(pinned).not.toBeNull();
    expect(sha256OfBytes(pinned ?? new Uint8Array())).toBe(sha);

    // And the unpinned read is exactly what the pin protects against.
    const unpinned = await getOriginalBytes(objectKey, null);
    expect(sha256OfBytes(unpinned ?? new Uint8Array())).toBe(sha256OfBytes(forged));
  }, 30_000);

  it('returns the original bytes after an attacker DELETEs the key', async () => {
    await s3().send(new DeleteObjectCommand({ Bucket: env().S3_BUCKET, Key: objectKey }));

    const pinned = await getOriginalBytes(objectKey, objectVersionId);
    expect(sha256OfBytes(pinned ?? new Uint8Array())).toBe(sha);

    // Unpinned, the delete marker makes the object look gone.
    expect(await getOriginalBytes(objectKey, null)).toBeNull();
  }, 30_000);

  it('refuses to delete the retained version itself', async () => {
    await expect(
      s3().send(
        new DeleteObjectCommand({
          Bucket: env().S3_BUCKET,
          Key: objectKey,
          VersionId: objectVersionId,
        }),
      ),
    ).rejects.toThrow();

    const stillThere = await getOriginalBytes(objectKey, objectVersionId);
    expect(sha256OfBytes(stillThere ?? new Uint8Array())).toBe(sha);
  }, 30_000);
});
