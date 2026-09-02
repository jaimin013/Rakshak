import { S3Client } from '@aws-sdk/client-s3';
import { env } from '@/lib/env';

/**
 * MinIO speaks S3. `forcePathStyle` because MinIO serves buckets as paths, not
 * as virtual-host subdomains.
 *
 * There is no presigned-URL helper in this module, and there must never be one
 * (invariant 3): a presigned URL is a bearer token that leaks, and a byte that
 * leaves without passing through the app is a byte nobody audited.
 */
const globalForS3 = globalThis as unknown as { __sakshyaS3?: S3Client };

export function s3(): S3Client {
  if (globalForS3.__sakshyaS3) return globalForS3.__sakshyaS3;
  const config = env();
  const client = new S3Client({
    endpoint: config.S3_ENDPOINT,
    region: config.S3_REGION,
    forcePathStyle: true,
    credentials: { accessKeyId: config.S3_ACCESS_KEY, secretAccessKey: config.S3_SECRET_KEY },
  });
  globalForS3.__sakshyaS3 = client;
  return client;
}
