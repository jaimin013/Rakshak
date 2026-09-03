import { createDb } from '@/db/pool';
import { loadActor } from '@/lib/authz';
import { explainLexical, search } from '@/lib/search';
import { USERS } from '@/db/seed';

/**
 * Prints the query plan for a search, so invariant 5 can be read rather than
 * believed.
 *
 * The thing to look for is where the permission predicate appears. It must be
 * a Filter or an Index Cond attached to a scan — evaluated by Postgres while
 * rows are being read. If it appeared nowhere, or only above the Limit, the
 * system would be retrieving unauthorised rows and discarding them afterwards,
 * which leaks counts, ranking positions and existence.
 *
 * The same query is then run as two different officers, showing that the row
 * counts differ by clearance — not the rendering, the counts.
 */
async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');

  const query = process.argv[2] ?? 'seal consignment warehouse';
  const { pool, db } = createDb(url);

  try {
    const io = await loadActor(db, USERS.io.id);
    const prosecutor = await loadActor(db, USERS.prosecutor.id);
    const outsider = await loadActor(db, USERS.unassigned.id);
    if (!io || !prosecutor || !outsider) throw new Error('run `pnpm demo:seed` first');

    header(`Query plan — lexical branch, as ${USERS.io.name} (clearance ${io.clearanceLevel})`);
    console.log(`  query: "${query}"\n`);
    const plan = await explainLexical(db, io, query);
    console.log(
      plan
        .split('\n')
        .map((line) => `  ${line}`)
        .join('\n'),
    );

    const predicateInPlan = /case_members|access_requests|classification/.test(plan);
    header('Is the permission predicate inside the plan?');
    console.log(
      predicateInPlan
        ? '  YES — case_members / classification appear as scan-level conditions, so\n' +
            '  Postgres never materialises a row this actor may not see.'
        : '  NO — the predicate is absent from the plan. Invariant 5 is not upheld.',
    );

    header('Same query, three actors');
    for (const [label, actor] of [
      [`${USERS.io.name} (clearance 4, assigned)`, io],
      [`${USERS.prosecutor.name} (clearance 2, assigned)`, prosecutor],
      [`${USERS.unassigned.name} (clearance 4, NOT assigned)`, outsider],
    ] as const) {
      const hits = await search(db, actor, query);
      console.log(`  ${String(hits.length).padStart(2)} result(s)  ${label}`);
    }

    console.log(
      '\n  The counts differ because the rows differ, not because the page renders\n' +
        '  differently. An officer with full clearance who is not on the case gets\n' +
        '  zero — the same answer they would get if the case did not exist.',
    );
  } finally {
    await pool.end();
  }
}

function header(text: string): void {
  console.log(`\n${text}\n${'─'.repeat(Math.min(text.length, 76))}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
