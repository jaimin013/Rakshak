import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type * as schema from './schema';

/**
 * The database handle, as every shared module sees it.
 *
 * Three processes reach this code — the Next.js server, the pg-boss worker and
 * the CLI scripts — and only the first of them may import `@/db`, which is
 * `server-only` so it can never be bundled for the client. So domain logic
 * (ingest, audit, verification) takes its handle as an argument rather than
 * importing one. That keeps a single implementation of each invariant shared by
 * all three, instead of a copy in the worker that drifts.
 */
export type Database = NodePgDatabase<typeof schema>;

/** The handle inside `database.transaction(async (tx) => ...)`. */
export type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

/** Either is acceptable wherever a module only reads. */
export type Conn = Database | Tx;
