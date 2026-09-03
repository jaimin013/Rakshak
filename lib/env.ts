import { z } from 'zod';

/**
 * Environment is validated once, at the boundary. A missing DATABASE_URL is a
 * startup failure, not a runtime surprise three screens into a demo.
 *
 * There is deliberately no local-filesystem fallback tier. Invariant 4 requires
 * the audit row and the document write to commit in one transaction, and only a
 * real database can promise that.
 */
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  S3_ENDPOINT: z.string().url().default('http://localhost:9000'),
  S3_REGION: z.string().default('us-east-1'),
  S3_ACCESS_KEY: z.string().default('sakshya'),
  S3_SECRET_KEY: z.string().default('sakshya-secret'),
  /** Object Lock in compliance mode. Never disable this on the primary bucket. */
  S3_BUCKET: z.string().default('sakshya-originals'),
  /** Unlocked bucket used only by `pnpm demo:tamper` to show detection. */
  S3_DEMO_BUCKET: z.string().default('sakshya-tamper-demo'),
  S3_OBJECT_LOCK_YEARS: z.coerce.number().int().min(1).default(7),

  OLLAMA_URL: z.string().url().default('http://localhost:11434'),
  /** Defaults to the 3b instruct model: the target machine is CPU-only. */
  OLLAMA_CHAT_MODEL: z.string().default('qwen2.5:3b-instruct'),
  OLLAMA_EMBED_MODEL: z.string().default('bge-m3'),

  OCR_URL: z.string().url().default('http://localhost:8000'),

  AUTH_SECRET: z.string().min(16, 'AUTH_SECRET must be at least 16 characters'),
  AUTH_URL: z.string().url().default('http://localhost:3000'),

  /**
   * `keycloak` (default) or `credentials`. Credentials exists for local work
   * without the identity provider running; it is not a fallback the deployed
   * system takes on its own, because silently degrading to password auth when
   * an SSO provider is unreachable is how an outage becomes a bypass.
   */
  AUTH_PROVIDER: z.enum(['keycloak', 'credentials']).default('keycloak'),
  KEYCLOAK_ISSUER: z.string().url().optional(),
  KEYCLOAK_CLIENT_ID: z.string().default('sakshya-web'),
  KEYCLOAK_CLIENT_SECRET: z.string().optional(),

  /** PEM private key used to sign Merkle checkpoints. Generated on first use. */
  CHECKPOINT_KEY_PATH: z.string().default('.sakshya/checkpoint-key.pem'),
  /** Sign a checkpoint after this many new audit events, or every 5 minutes. */
  CHECKPOINT_EVERY_N_EVENTS: z.coerce.number().int().min(1).default(50),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${detail}`);
  }
  cached = parsed.data;
  return cached;
}
