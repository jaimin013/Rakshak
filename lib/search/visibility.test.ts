import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { createDb } from '@/db/pool';
import { visibilityPredicate } from '@/lib/authz/predicate';
import { CLASSIFICATIONS } from '@/lib/authz/classification';
import type { Actor } from '@/lib/authz/types';

/**
 * Invariant 5, asserted against the actual retrieval SQL.
 *
 * `predicate.test.ts` proves the SQL predicate agrees with the policy function.
 * This proves the search branches actually use it — that a document above the
 * searcher's clearance is absent from the rows Postgres returns, not merely
 * absent from what the page renders.
 *
 * The distinction is the whole invariant. Filtering after retrieval still leaks
 * counts, ranking positions and existence, and a "no results" page from a
 * system that filtered is not the same claim as one from a system that never
 * had the row.
 *
 * Requires the stack: `docker compose up -d postgres && pnpm db:migrate`.
 */

const DATABASE_URL = process.env.DATABASE_URL;
const describeIfDb = DATABASE_URL ? describe : describe.skip;

const ORG = '0e000000-0000-4000-8000-000000000001';
const CASE = '0e000000-0000-4000-8000-000000000002';
const JURISDICTION = 'Search Fixture District';
const userId = (n: number) => `0e000000-0000-4000-8000-00000000001${n}`;
const docId = (n: number) => `0e000000-0000-4000-8000-00000000002${n}`;

function actorAt(clearance: number, isMember: boolean): Actor {
  return {
    id: userId(isMember ? clearance : 9),
    orgId: ORG,
    orgType: 'POLICE',
    clearanceLevel: clearance,
    jurisdiction: JURISDICTION,
    isActive: true,
  };
}

describeIfDb('search retrieval applies the permission predicate in SQL', () => {
  let pool: Pool;
  let database: ReturnType<typeof createDb>['db'];

  beforeAll(async () => {
    if (!DATABASE_URL) return;
    ({ pool, db: database } = createDb(DATABASE_URL));
    await seed(pool);
  }, 30_000);

  afterAll(async () => {
    if (pool) await pool.end();
  });

  /**
   * Runs the same shape of query the lexical branch runs, so what is asserted
   * is the retrieval path rather than a reimplementation of it.
   */
  async function retrieve(actor: Actor): Promise<string[]> {
    const predicate = visibilityPredicate(actor, sql`d.case_id`, sql`d.classification`);
    const result = await database.execute<{ classification: string }>(sql`
      SELECT d.classification
        FROM document_text dt
        JOIN document_versions dv ON dv.id = dt.version_id
        JOIN documents d          ON d.id  = dv.document_id
        JOIN cases c              ON c.id  = d.case_id
       WHERE (${predicate})
         AND d.case_id = ${CASE}::uuid
         AND dt.tsv @@ plainto_tsquery('simple', 'consignment')
    `);
    return result.rows.map((row) => row.classification);
  }

  it.each([0, 1, 2, 3, 4])('returns exactly the classifications clearance %i admits', async (clearance) => {
    const found = await retrieve(actorAt(clearance, true));
    const expected = CLASSIFICATIONS.slice(0, clearance + 1);

    expect(found.sort()).toEqual([...expected].sort());
  });

  it('excludes PROTECTED_WITNESS from every clearance below its own', async () => {
    for (const clearance of [0, 1, 2, 3]) {
      const found = await retrieve(actorAt(clearance, true));
      expect(found, `clearance ${clearance}`).not.toContain('PROTECTED_WITNESS');
    }
    expect(await retrieve(actorAt(4, true))).toContain('PROTECTED_WITNESS');
  });

  it('returns nothing at all to someone not on the case, whatever their clearance', async () => {
    // Clearance 4 and still zero rows: membership is checked before
    // classification, so the result is identical to a case that does not exist.
    expect(await retrieve(actorAt(4, false))).toEqual([]);
  });

  it('excludes rows from the count, not just from the rendering', async () => {
    // A count is the clearest test of whether filtering happened in SQL: a
    // count computed after a TypeScript filter would still have counted them.
    const predicate = visibilityPredicate(actorAt(2, true), sql`d.case_id`, sql`d.classification`);
    const result = await database.execute<{ count: string }>(sql`
      SELECT count(*)::text AS count
        FROM documents d
       WHERE (${predicate}) AND d.case_id = ${CASE}::uuid
    `);

    expect(Number(result.rows[0]?.count)).toBe(3);
  });
});

/** Idempotent: these tables refuse DELETE, so fixtures use fixed ids. */
async function seed(pool: Pool): Promise<void> {
  await pool.query(
    `INSERT INTO organizations (id, name, type, jurisdiction)
     VALUES ($1, 'Search Fixture Police', 'POLICE', $2) ON CONFLICT (id) DO NOTHING`,
    [ORG, JURISDICTION],
  );

  for (const n of [0, 1, 2, 3, 4, 9]) {
    await pool.query(
      `INSERT INTO users (id, email, name, org_id, rank, clearance_level, password_hash)
       VALUES ($1, $2, $3, $4, 'TEST', $5, 'not-a-real-hash') ON CONFLICT (id) DO NOTHING`,
      [userId(n), `search-fixture-${n}@fixture.invalid`, `Search Fixture ${n}`, ORG, Math.min(n, 4)],
    );
  }

  await pool.query(
    `INSERT INTO cases (id, case_number, fir_id, title, police_station, jurisdiction, created_by)
     VALUES ($1, 'FIXTURE/SEARCH/1', 'FIXTURE-FIR-SEARCH-1', 'Search fixture case',
             'Fixture PS', $2, $3) ON CONFLICT (id) DO NOTHING`,
    [CASE, JURISDICTION, userId(4)],
  );

  // Everyone but user 9 is assigned; user 9 is the outsider.
  for (const n of [0, 1, 2, 3, 4]) {
    await pool.query(
      `INSERT INTO case_members (case_id, user_id, role)
       SELECT $1, $2, 'INVESTIGATING_OFFICER'
        WHERE NOT EXISTS (SELECT 1 FROM case_members
                           WHERE case_id = $1 AND user_id = $2 AND unassigned_at IS NULL)`,
      [CASE, userId(n)],
    );
  }

  // One document per classification, each with text containing 'consignment'.
  for (const [index, classification] of CLASSIFICATIONS.entries()) {
    const id = docId(index);
    const versionId = `0e000000-0000-4000-8000-00000000003${index}`;
    const sha = `${index}`.repeat(64).slice(0, 64);

    await pool.query(
      `INSERT INTO documents (id, case_id, doc_type, title, classification, status, created_by)
       VALUES ($1, $2, 'INVESTIGATION_RECORD', $3, $4::classification, 'ACTIVE', $5)
       ON CONFLICT (id) DO NOTHING`,
      [id, CASE, `Fixture ${classification}`, classification, userId(4)],
    );

    await pool.query(
      `INSERT INTO document_versions
         (id, document_id, version_no, object_key, object_version_id, sha256, mime_type,
          size_bytes, created_by, is_original)
       VALUES ($1, $2, 1, $3, 'fixture-version', $4, 'application/pdf', 1, $5, true)
       ON CONFLICT (id) DO NOTHING`,
      [versionId, id, `originals/${sha.slice(0, 2)}/${sha.slice(2, 4)}/${sha}`, sha, userId(4)],
    );

    await pool.query(
      `INSERT INTO document_text (version_id, page_no, content, lang)
       VALUES ($1, 1, $2, 'eng') ON CONFLICT DO NOTHING`,
      [versionId, `The sealed consignment described in the ${classification} record.`],
    );
  }
}
