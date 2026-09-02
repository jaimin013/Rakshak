import { LocalFileStore } from './local-store';
import { PostgresStore } from './postgres-store';
import { LocalBlobStore, MinioBlobStore } from './blob-stores';
import { loadMinioDriver, loadPostgresDriver } from './optional';
import type { BlobStore, MetadataStore, TierReport } from './types';

export type { BlobStore, MetadataStore, TierReport } from './types';

/**
 * Probe budget. A primary that cannot answer within this window is treated as
 * down and we fall back to the local vault — a presentation must never stall on
 * a TCP timeout.
 */
const PROBE_TIMEOUT_MS = 1500;
const DEFAULT_BUCKET = process.env.MINIO_BUCKET || 'rakshak-evidence-vault';

export interface StorageBackend {
  metadata: MetadataStore;
  blobs: BlobStore;
}

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`probe exceeded ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer!);
  }
}

function reason(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/\s+/g, ' ').slice(0, 140);
}

async function resolveMetadataStore(): Promise<MetadataStore> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    return new LocalFileStore('DATABASE_URL not configured — running on the local vault tier');
  }

  const pg = loadPostgresDriver();
  if (!pg.module) {
    return new LocalFileStore(`Postgres driver unavailable (${pg.error}) — using local vault tier`);
  }

  const startedAt = Date.now();
  try {
    const pool = new pg.module.Pool({ connectionString, connectionTimeoutMillis: PROBE_TIMEOUT_MS, max: 8 });
    await withTimeout(pool.query('SELECT 1'), PROBE_TIMEOUT_MS);
    await PostgresStore.migrate(pool);

    const report: TierReport = {
      tier: 'POSTGRES',
      primary: true,
      label: 'PostgreSQL 16',
      endpoint: redact(connectionString),
      detail: 'Connected — schema migrated, indexes active',
      latencyMs: Date.now() - startedAt,
    };
    return new PostgresStore(pool, report);
  } catch (error) {
    return new LocalFileStore(`Postgres unreachable (${reason(error)}) — failed over to local vault`);
  }
}

async function resolveBlobStore(): Promise<BlobStore> {
  const endpoint = process.env.MINIO_ENDPOINT;
  if (!endpoint) {
    return new LocalBlobStore(DEFAULT_BUCKET, 'MINIO_ENDPOINT not configured — evidence held in local WORM vault');
  }

  const minio = loadMinioDriver();
  if (!minio.module) {
    return new LocalBlobStore(DEFAULT_BUCKET, `MinIO driver unavailable (${minio.error}) — using local WORM vault`);
  }

  const startedAt = Date.now();
  try {
    const url = new URL(endpoint);
    const client = new minio.module.Client({
      endPoint: url.hostname,
      port: Number(url.port) || (url.protocol === 'https:' ? 443 : 80),
      useSSL: url.protocol === 'https:',
      accessKey: process.env.MINIO_ACCESS_KEY || 'minioadmin',
      secretKey: process.env.MINIO_SECRET_KEY || 'minioadmin',
    });

    const exists = await withTimeout(client.bucketExists(DEFAULT_BUCKET), PROBE_TIMEOUT_MS);
    if (!exists) await withTimeout(client.makeBucket(DEFAULT_BUCKET), PROBE_TIMEOUT_MS);

    const report: TierReport = {
      tier: 'MINIO',
      primary: true,
      label: 'MinIO S3 Object Store',
      endpoint,
      detail: `Connected — bucket "${DEFAULT_BUCKET}" ready`,
      latencyMs: Date.now() - startedAt,
    };
    return new MinioBlobStore(client, DEFAULT_BUCKET, report);
  } catch (error) {
    return new LocalBlobStore(DEFAULT_BUCKET, `MinIO unreachable (${reason(error)}) — failed over to local WORM vault`);
  }
}

function redact(connectionString: string): string {
  try {
    const url = new URL(connectionString);
    return `${url.protocol}//${url.hostname}:${url.port || 5432}${url.pathname}`;
  } catch {
    return 'postgres://<configured>';
  }
}

/** Resolves both tiers in parallel. Never throws — always returns a usable backend. */
export async function resolveStorageBackend(): Promise<StorageBackend> {
  const [metadata, blobs] = await Promise.all([resolveMetadataStore(), resolveBlobStore()]);
  return { metadata, blobs };
}
