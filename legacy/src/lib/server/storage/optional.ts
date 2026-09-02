/**
 * Loads a module that is deliberately NOT a declared dependency.
 *
 * `pg` and `minio` are only present in the Docker image, where the full
 * Postgres + MinIO stack runs. A plain `npm install` does not fetch them, and
 * must not need to: when they are absent the platform runs entirely on the
 * local vault tier. Resolution therefore has to fail softly at runtime rather
 * than break the build.
 *
 * `next.config.js` lists both under `serverComponentsExternalPackages`, so
 * webpack emits a runtime require instead of trying to resolve them at build
 * time.
 */
export interface OptionalModule<T> {
  module: T | null;
  /** Why the load failed, surfaced in the tier report to make diagnosis obvious. */
  error: string | null;
}

function attempt<T>(load: () => T): OptionalModule<T> {
  try {
    return { module: load(), error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { module: null, error: message.replace(/\s+/g, ' ').slice(0, 160) };
  }
}

/*
 * These are written as static requires on purpose.
 *
 * `next.config.js` lists both packages as server-side webpack externals, so the
 * bundler emits the require untouched and Node resolves it at runtime. That
 * gives us the behaviour we need in both directions: present in the Docker
 * image, the driver loads; absent from a plain `npm install`, the require
 * throws MODULE_NOT_FOUND, we catch it, and the platform runs on its local
 * vault tier. A dynamic require would be rewritten by the bundler and fail even
 * when the package is installed.
 */

export function loadPostgresDriver(): OptionalModule<PgModule> {
  return attempt<PgModule>(() => require('pg'));
}

export function loadMinioDriver(): OptionalModule<MinioModule> {
  return attempt<MinioModule>(() => require('minio'));
}

/** Minimal structural types — we intentionally do not depend on @types/pg. */
export interface PgQueryResult<R> {
  rows: R[];
  rowCount: number | null;
}

export interface PgPool {
  query<R = Record<string, unknown>>(text: string, values?: unknown[]): Promise<PgQueryResult<R>>;
  end(): Promise<void>;
}

export interface PgModule {
  Pool: new (config: { connectionString: string; connectionTimeoutMillis?: number; max?: number }) => PgPool;
}

export interface MinioStatObject {
  size: number;
  etag: string;
  metaData?: Record<string, string>;
}

export interface MinioClient {
  bucketExists(bucket: string): Promise<boolean>;
  makeBucket(bucket: string, region?: string): Promise<void>;
  putObject(
    bucket: string,
    key: string,
    body: Buffer,
    size?: number,
    metaData?: Record<string, string>,
  ): Promise<{ etag: string }>;
  getObject(bucket: string, key: string): Promise<NodeJS.ReadableStream>;
  statObject(bucket: string, key: string): Promise<MinioStatObject>;
}

export interface MinioModule {
  Client: new (config: {
    endPoint: string;
    port: number;
    useSSL: boolean;
    accessKey: string;
    secretKey: string;
  }) => MinioClient;
}
