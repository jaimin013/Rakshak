import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { BlobStore, BlobTier, StoredObject, TierReport } from './types';
import type { MinioClient } from './optional';

const VAULT_DIR = join(process.cwd(), '.rakshak', 'vault');

/**
 * Local evidence vault. Objects are written under .rakshak/vault/<key> with a
 * sidecar .meta.json holding the content type and etag, mirroring exactly what
 * MinIO returns so callers cannot tell the tiers apart.
 */
export class LocalBlobStore implements BlobStore {
  readonly tier: BlobTier = 'LOCAL_FILE';
  readonly report: TierReport;

  constructor(
    readonly bucket: string,
    detail = 'Object storage unavailable — evidence bytes held in local WORM vault',
  ) {
    mkdirSync(VAULT_DIR, { recursive: true });
    this.report = {
      tier: 'LOCAL_FILE',
      primary: false,
      label: 'Local WORM Vault',
      endpoint: VAULT_DIR,
      detail,
      latencyMs: 0,
    };
  }

  private paths(key: string) {
    const object = join(VAULT_DIR, key);
    return { object, meta: `${object}.meta.json` };
  }

  async put(key: string, body: Buffer, contentType: string): Promise<StoredObject> {
    const { object, meta } = this.paths(key);
    mkdirSync(dirname(object), { recursive: true });

    // Write-once: an existing evidence object is never silently overwritten.
    if (existsSync(object)) {
      const current = await this.stat(key);
      if (current) return current;
    }

    const etag = createHash('md5').update(body).digest('hex');
    writeFileSync(object, body);
    writeFileSync(meta, JSON.stringify({ contentType, etag, size: body.length }));
    return { key, size: body.length, etag, contentType };
  }

  async get(key: string): Promise<Buffer | null> {
    const { object } = this.paths(key);
    return existsSync(object) ? readFileSync(object) : null;
  }

  async overwriteForDrill(key: string, body: Buffer, contentType: string): Promise<StoredObject> {
    const { object, meta } = this.paths(key);
    mkdirSync(dirname(object), { recursive: true });
    const etag = createHash('md5').update(body).digest('hex');
    writeFileSync(object, body);
    writeFileSync(meta, JSON.stringify({ contentType, etag, size: body.length }));
    return { key, size: body.length, etag, contentType };
  }

  async stat(key: string): Promise<StoredObject | null> {
    const { object, meta } = this.paths(key);
    if (!existsSync(object)) return null;

    const size = statSync(object).size;
    if (!existsSync(meta)) {
      return { key, size, etag: '', contentType: 'application/octet-stream' };
    }
    const parsed = JSON.parse(readFileSync(meta, 'utf8')) as Omit<StoredObject, 'key'>;
    return { key, size, etag: parsed.etag, contentType: parsed.contentType };
  }
}

/** MinIO-backed evidence vault (the primary tier). */
export class MinioBlobStore implements BlobStore {
  readonly tier: BlobTier = 'MINIO';

  constructor(
    private readonly client: MinioClient,
    readonly bucket: string,
    readonly report: TierReport,
  ) {}

  async put(key: string, body: Buffer, contentType: string): Promise<StoredObject> {
    const { etag } = await this.client.putObject(this.bucket, key, body, body.length, {
      'Content-Type': contentType,
    });
    return { key, size: body.length, etag, contentType };
  }

  overwriteForDrill(key: string, body: Buffer, contentType: string): Promise<StoredObject> {
    return this.put(key, body, contentType);
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      const stream = await this.client.getObject(this.bucket, key);
      const chunks: Buffer[] = [];
      for await (const chunk of stream) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
      }
      return Buffer.concat(chunks);
    } catch {
      return null;
    }
  }

  async stat(key: string): Promise<StoredObject | null> {
    try {
      const info = await this.client.statObject(this.bucket, key);
      return {
        key,
        size: info.size,
        etag: info.etag,
        contentType: info.metaData?.['content-type'] ?? 'application/octet-stream',
      };
    } catch {
      return null;
    }
  }
}
