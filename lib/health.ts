import { env } from '@/lib/env';

export type DependencyStatus = 'up' | 'down' | 'degraded';

export interface DependencyReport {
  name: string;
  status: DependencyStatus;
  detail: string;
  latencyMs: number;
  /** False when the system can still serve its core purpose without this. */
  required: boolean;
}

export interface HealthReport {
  status: DependencyStatus;
  checkedAt: string;
  dependencies: DependencyReport[];
  /**
   * The addresses this deployment believes it is reachable at.
   *
   * Reported because a mismatch between them is invisible until someone tries
   * to sign in: Keycloak stamps `iss` from its own hostname and the app
   * validates it against the issuer configured here, so two different spellings
   * of the same host fail with an error that reads as a code fault. Seeing both
   * side by side turns that into a five-second diagnosis.
   */
  addresses: {
    appUrl: string;
    issuer: string | null;
    /** False when the two disagree on host, which will break sign-in. */
    consistent: boolean;
  };
}

const PROBE_TIMEOUT_MS = 3_000;

async function timed(
  name: string,
  required: boolean,
  probe: () => Promise<string>,
): Promise<DependencyReport> {
  const startedAt = Date.now();
  try {
    const detail = await withTimeout(probe(), PROBE_TIMEOUT_MS);
    return { name, status: 'up', detail, latencyMs: Date.now() - startedAt, required };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      name,
      status: required ? 'down' : 'degraded',
      detail: message.replace(/\s+/g, ' ').slice(0, 200),
      latencyMs: Date.now() - startedAt,
      required,
    };
  }
}

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`probe exceeded ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Every dependency is reported individually, and the overall status is `down`
 * if any *required* one is. Postgres and MinIO are required — without them the
 * atomic-audit and content-addressing invariants cannot hold, so serving
 * requests would mean serving unverifiable ones. Ollama and the OCR sidecar are
 * not: search and custody still work while they are starting up.
 */
export async function checkHealth(): Promise<HealthReport> {
  const config = env();

  const [postgres, minio, ollama, ocr] = await Promise.all([
    timed('postgres', true, async () => {
      const { pool } = await import('@/db');
      const { rows } = await pool.query<{ version: string; extensions: string }>(
        `SELECT current_setting('server_version') AS version,
                (SELECT string_agg(extname, ',' ORDER BY extname)
                   FROM pg_extension
                  WHERE extname IN ('vector','pg_trgm','pgcrypto')) AS extensions`,
      );
      const row = rows[0];
      if (!row) throw new Error('no rows returned');
      return `PostgreSQL ${row.version}; extensions: ${row.extensions ?? 'none'}`;
    }),

    timed('minio', true, async () => {
      const { readBucketState } = await import('@/lib/storage/bootstrap');
      const primary = await readBucketState(config.S3_BUCKET);
      if (!primary.exists) throw new Error(`bucket ${primary.bucket} not created`);
      if (primary.objectLock !== 'COMPLIANCE') {
        throw new Error(
          `bucket ${primary.bucket} has object lock ${primary.objectLock}, expected COMPLIANCE`,
        );
      }
      return `${primary.bucket}: Object Lock COMPLIANCE, ${primary.retentionYears ?? '?'}y retention`;
    }),

    timed('ollama', false, async () => {
      const response = await fetch(`${config.OLLAMA_URL}/api/tags`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = (await response.json()) as { models?: Array<{ name: string }> };
      const names = (body.models ?? []).map((m) => m.name);
      const missing = [config.OLLAMA_CHAT_MODEL, config.OLLAMA_EMBED_MODEL].filter(
        (want) => !names.some((have) => have === want || have === `${want}:latest`),
      );
      if (missing.length > 0) {
        throw new Error(`models not pulled: ${missing.join(', ')} — run pnpm ai:pull`);
      }
      return `${config.OLLAMA_CHAT_MODEL} (chat), ${config.OLLAMA_EMBED_MODEL} (embed, 1024d)`;
    }),

    timed('ocr', false, async () => {
      const response = await fetch(`${config.OCR_URL}/health`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const body = (await response.json()) as { engines?: Record<string, boolean> };
      const active = Object.entries(body.engines ?? {})
        .filter(([, ok]) => ok)
        .map(([name]) => name);
      if (active.length === 0) throw new Error('no OCR engine available');
      return `engines: ${active.join(', ')}`;
    }),
  ]);

  const dependencies = [postgres, minio, ollama, ocr];

  const issuer = config.KEYCLOAK_ISSUER ?? null;
  const consistent =
    config.AUTH_PROVIDER !== 'keycloak' ||
    issuer === null ||
    hostOf(issuer) === hostOf(config.AUTH_URL);
  const status: DependencyStatus = dependencies.some((d) => d.required && d.status === 'down')
    ? 'down'
    : dependencies.some((d) => d.status !== 'up')
      ? 'degraded'
      : 'up';

  return {
    status,
    checkedAt: new Date().toISOString(),
    dependencies,
    addresses: { appUrl: config.AUTH_URL, issuer, consistent },
  };
}

/** Hostname only: ports legitimately differ between the app and the issuer. */
function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}
