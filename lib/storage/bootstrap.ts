import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutObjectLockConfigurationCommand,
  GetObjectLockConfigurationCommand,
  PutBucketVersioningCommand,
} from '@aws-sdk/client-s3';
import { s3 } from './client';
import { env } from '@/lib/env';

export interface BucketState {
  bucket: string;
  exists: boolean;
  objectLock: 'COMPLIANCE' | 'GOVERNANCE' | 'NONE';
  retentionYears: number | null;
}

/**
 * Object Lock can only be turned on when a bucket is created — S3 and MinIO
 * both refuse to add it later. So the primary bucket is created here, once,
 * with lock enabled, and the demo bucket is created deliberately without it.
 *
 * Two buckets, two behaviours, and `pnpm demo:tamper` shows both:
 *   sakshya-originals    compliance mode — the overwrite is REFUSED
 *   sakshya-tamper-demo  unlocked        — the overwrite succeeds and is DETECTED
 */
export async function ensureBuckets(): Promise<BucketState[]> {
  const config = env();
  return Promise.all([
    ensureBucket(config.S3_BUCKET, config.S3_OBJECT_LOCK_YEARS),
    ensureBucket(config.S3_DEMO_BUCKET, null),
  ]);
}

async function bucketExists(bucket: string): Promise<boolean> {
  try {
    await s3().send(new HeadBucketCommand({ Bucket: bucket }));
    return true;
  } catch {
    return false;
  }
}

async function ensureBucket(bucket: string, lockYears: number | null): Promise<BucketState> {
  const client = s3();

  if (!(await bucketExists(bucket))) {
    await client.send(
      new CreateBucketCommand({
        Bucket: bucket,
        ObjectLockEnabledForBucket: lockYears !== null,
      }),
    );

    if (lockYears !== null) {
      // Object Lock requires versioning; MinIO enables it implicitly on
      // creation, but we assert it rather than assume it.
      await client.send(
        new PutBucketVersioningCommand({
          Bucket: bucket,
          VersioningConfiguration: { Status: 'Enabled' },
        }),
      );
      await client.send(
        new PutObjectLockConfigurationCommand({
          Bucket: bucket,
          ObjectLockConfiguration: {
            ObjectLockEnabled: 'Enabled',
            Rule: { DefaultRetention: { Mode: 'COMPLIANCE', Years: lockYears } },
          },
        }),
      );
    }
  }

  return readBucketState(bucket);
}

export async function readBucketState(bucket: string): Promise<BucketState> {
  const exists = await bucketExists(bucket);
  if (!exists) return { bucket, exists: false, objectLock: 'NONE', retentionYears: null };

  try {
    const lock = await s3().send(new GetObjectLockConfigurationCommand({ Bucket: bucket }));
    const rule = lock.ObjectLockConfiguration?.Rule?.DefaultRetention;
    if (rule?.Mode === 'COMPLIANCE' || rule?.Mode === 'GOVERNANCE') {
      return { bucket, exists: true, objectLock: rule.Mode, retentionYears: rule.Years ?? null };
    }
  } catch {
    // No lock configuration is a valid answer, not an error.
  }
  return { bucket, exists: true, objectLock: 'NONE', retentionYears: null };
}
