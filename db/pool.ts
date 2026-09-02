import { Pool } from 'pg';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from './schema';

/**
 * Pool factory for processes that are not the Next.js server — the worker, the
 * migrator, and the demo scripts. `db/index.ts` is `server-only` and cannot be
 * imported from them.
 */
export function createDb(connectionString: string): {
  pool: Pool;
  db: NodePgDatabase<typeof schema>;
} {
  const pool = new Pool({ connectionString, max: 5 });
  return { pool, db: drizzle(pool, { schema }) };
}
