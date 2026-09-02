import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb } from './pool';

/**
 * Runs pending migrations, then reports what the database actually enforces.
 * The second half matters: if the append-only triggers are missing, the schema
 * looks correct while invariant 1 is unprotected.
 */
async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');

  const { pool, db } = createDb(url);
  try {
    await migrate(db, { migrationsFolder: './db/migrations' });

    const { rows } = await pool.query<{ tgname: string }>(
      `SELECT tgname FROM pg_trigger
        WHERE NOT tgisinternal
          AND (tgname LIKE '%append_only' OR tgname LIKE '%no_delete' OR tgname LIKE '%no_truncate')
        ORDER BY tgname`,
    );
    const ext = await pool.query<{ extname: string }>(
      `SELECT extname FROM pg_extension WHERE extname IN ('vector','pg_trgm','pgcrypto') ORDER BY extname`,
    );

    console.log('migrations applied');
    console.log(`  extensions: ${ext.rows.map((r) => r.extname).join(', ') || 'NONE'}`);
    console.log(`  immutability triggers: ${rows.length}`);
    for (const r of rows) console.log(`    - ${r.tgname}`);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
