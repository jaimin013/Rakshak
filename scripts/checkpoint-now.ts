import { createDb } from '@/db/pool';
import { signNewCheckpoint } from '@/lib/audit/checkpoint';

/** Signs a checkpoint immediately, rather than waiting for the worker's schedule. */
async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');
  const { pool, db } = createDb(url);
  try {
    const result = await signNewCheckpoint(db);
    console.log(result.created ? 'signed' : 'skipped', '—', result.reason);
    if (result.created) {
      console.log(`  tree size ${result.treeSize}`);
      console.log(`  root      ${result.rootHash}`);
    }
  } finally {
    await pool.end();
  }
}
main().catch((error: unknown) => { console.error(error); process.exit(1); });
