import { createDb } from '@/db/pool';
import { DEMO_CASE, DEMO_PASSWORD, seedIdentities, USERS } from '@/db/seed';

/**
 * Phase 1: identities, one case and its membership.
 * Phase 8 extends this with the document corpus and the protected-witness
 * statement that only the clearance-4 account can see.
 */
async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');

  const { pool, db } = createDb(url);
  try {
    await seedIdentities(db);

    console.log(`seeded case ${DEMO_CASE.caseNumber} (${DEMO_CASE.firId})\n`);
    console.log(`  password for every demo account: ${DEMO_PASSWORD}\n`);
    for (const user of Object.values(USERS)) {
      const assignment = user.caseRole
        ? user.caseRole.replace(/_/g, ' ').toLowerCase()
        : 'NOT assigned to the case';
      console.log(
        `  ${user.email.padEnd(38)} clearance ${user.clearanceLevel}  ${assignment}`,
      );
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
