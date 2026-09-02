import 'server-only';
import { Pool } from 'pg';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from './schema';
import { env } from '@/lib/env';

/**
 * A single pool per process. Next dev reloads modules, so it is stashed on
 * globalThis to avoid leaking connections on every hot reload.
 */
const globalForDb = globalThis as unknown as { __sakshyaPool?: Pool };

export const pool: Pool =
  globalForDb.__sakshyaPool ??
  new Pool({ connectionString: env().DATABASE_URL, max: 10, connectionTimeoutMillis: 5_000 });

if (env().NODE_ENV !== 'production') globalForDb.__sakshyaPool = pool;

export const db: NodePgDatabase<typeof schema> = drizzle(pool, { schema });

export type Db = typeof db;
/** The type of the handle passed into `db.transaction(async (tx) => ...)`. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export { schema };
