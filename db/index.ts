import 'server-only';
import { Pool } from 'pg';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from './schema';
import { env } from '@/lib/env';

/**
 * The application's database handle.
 *
 * Constructed lazily, on first query rather than on import. That is not
 * micro-optimisation: `next build` imports every route module to collect its
 * configuration, and a pool built at module scope would read DATABASE_URL
 * during the image build, where no database exists and none should. The
 * Dockerfile asserts the build needs no database; this is what makes the
 * assertion true instead of accidentally true.
 *
 * A single pool per process. Next dev reloads modules, so it is stashed on
 * globalThis to avoid leaking connections on every hot reload.
 */
const globalForDb = globalThis as unknown as {
  __sakshyaPool?: Pool;
  __sakshyaDb?: NodePgDatabase<typeof schema>;
};

function connect(): { pool: Pool; database: NodePgDatabase<typeof schema> } {
  if (globalForDb.__sakshyaPool && globalForDb.__sakshyaDb) {
    return { pool: globalForDb.__sakshyaPool, database: globalForDb.__sakshyaDb };
  }

  const created = new Pool({
    connectionString: env().DATABASE_URL,
    max: 10,
    connectionTimeoutMillis: 5_000,
  });
  const database = drizzle(created, { schema });

  globalForDb.__sakshyaPool = created;
  globalForDb.__sakshyaDb = database;
  return { pool: created, database };
}

/**
 * Proxies to the real handle on first property access.
 *
 * A Proxy rather than a `getDb()` function so every call site reads as ordinary
 * Drizzle — `db.select()...` — and no caller has to remember to invoke an
 * accessor first. The laziness is an implementation detail of this module and
 * should not be visible in the hundred places that query.
 */
export const db: NodePgDatabase<typeof schema> = new Proxy(
  {} as NodePgDatabase<typeof schema>,
  {
    get(_target, property, receiver) {
      const { database } = connect();
      const value = Reflect.get(database, property, receiver);
      return typeof value === 'function' ? value.bind(database) : value;
    },
  },
);

/** The underlying pool, for health checks and raw queries. */
export const pool: Pool = new Proxy({} as Pool, {
  get(_target, property, receiver) {
    const { pool: created } = connect();
    const value = Reflect.get(created, property, receiver);
    return typeof value === 'function' ? value.bind(created) : value;
  },
});

export type { Database, Tx, Conn } from './types';

export { schema };
