import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { createDb } from '@/db/pool';
import { visibilityPredicate } from '@/lib/authz/predicate';
import { CLASSIFICATIONS } from '@/lib/authz/classification';
import type { Actor } from '@/lib/authz/types';

/**
 * Regression test for a bug that returned a plausible number instead of an
 * error.
 *
 * The case list showed "0 documents" for a case holding nine. The cause was a
 * correlated subquery whose outer reference was interpolated as a Drizzle
 * column: with a single table in the outer query, `${cases.id}` renders as the
 * bare `"id"`, and inside `FROM documents d` that binds to `d.id`. The
 * condition became `d.case_id = d.id` — never true, no error, just a zero.
 *
 * The general hazard is a correlated subquery over a table that shares a column
 * name with the outer one, which for `id` is every table here. So this asserts
 * the shape that actually matters: the count a user sees equals the number of
 * rows they can retrieve.
 *
 * Requires the stack: `pnpm db:test:setup`.
 */

const DATABASE_URL = process.env.DATABASE_URL;
const describeIfDb = DATABASE_URL ? describe : describe.skip;

const ORG = '0f000000-0000-4000-8000-000000000001';
const CASE = '0f000000-0000-4000-8000-000000000002';
const USER = '0f000000-0000-4000-8000-000000000003';
const JURISDICTION = 'Count Fixture District';

const actor: Actor = {
  id: USER,
  orgId: ORG,
  orgType: 'POLICE',
  clearanceLevel: 4,
  jurisdiction: JURISDICTION,
  isActive: true,
};

describeIfDb('a case document count matches what can be retrieved', () => {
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

  /** The count as the case list computes it: a correlated subquery. */
  async function countedInList(): Promise<number> {
    const result = await database.execute<{ n: number }>(sql`
      SELECT (
        SELECT count(*)::int FROM documents d
         WHERE d.case_id = "cases"."id"
           AND d.status <> 'INGESTING'
           AND (${visibilityPredicate(actor, sql`d.case_id`, sql`d.classification`)})
      ) AS n
      FROM cases
      WHERE "cases"."id" = ${CASE}::uuid
    `);
    return Number(result.rows[0]?.n ?? -1);
  }

  /** The same rows, fetched directly. */
  async function retrieved(): Promise<number> {
    const result = await database.execute<{ n: number }>(sql`
      SELECT count(*)::int AS n FROM documents d
       WHERE d.case_id = ${CASE}::uuid
         AND d.status <> 'INGESTING'
         AND (${visibilityPredicate(actor, sql`d.case_id`, sql`d.classification`)})
    `);
    return Number(result.rows[0]?.n ?? -1);
  }

  it('counts every document the actor can retrieve', async () => {
    const counted = await countedInList();

    expect(counted).toBe(CLASSIFICATIONS.length);
    expect(counted).toBe(await retrieved());
  });

  it('is not zero — the exact shape of the bug this guards', async () => {
    // A correlated reference that binds to the wrong table yields zero rather
    // than an error, so asserting equality alone could pass with both at zero.
    expect(await countedInList()).toBeGreaterThan(0);
  });

  it('still counts correctly for an actor who can see only some', async () => {
    const limited: Actor = { ...actor, clearanceLevel: 1 };
    const result = await database.execute<{ n: number }>(sql`
      SELECT (
        SELECT count(*)::int FROM documents d
         WHERE d.case_id = "cases"."id"
           AND (${visibilityPredicate(limited, sql`d.case_id`, sql`d.classification`)})
      ) AS n
      FROM cases
      WHERE "cases"."id" = ${CASE}::uuid
    `);

    // PUBLIC and INTERNAL only: the count must shrink with clearance, or it is
    // disclosing the existence of records above it.
    expect(Number(result.rows[0]?.n)).toBe(2);
  });
});

async function seed(pool: Pool): Promise<void> {
  await pool.query(
    `INSERT INTO organizations (id, name, type, jurisdiction)
     VALUES ($1, 'Count Fixture Police', 'POLICE', $2) ON CONFLICT (id) DO NOTHING`,
    [ORG, JURISDICTION],
  );
  await pool.query(
    `INSERT INTO users (id, email, name, org_id, rank, clearance_level, password_hash)
     VALUES ($1, 'count-fixture@fixture.invalid', 'Count Fixture', $2, 'TEST', 4, 'x')
     ON CONFLICT (id) DO NOTHING`,
    [USER, ORG],
  );
  await pool.query(
    `INSERT INTO cases (id, case_number, fir_id, title, police_station, jurisdiction, created_by)
     VALUES ($1, 'FIXTURE/COUNT/1', 'FIXTURE-FIR-COUNT-1', 'Count fixture case',
             'Fixture PS', $2, $3) ON CONFLICT (id) DO NOTHING`,
    [CASE, JURISDICTION, USER],
  );
  await pool.query(
    `INSERT INTO case_members (case_id, user_id, role)
     SELECT $1, $2, 'INVESTIGATING_OFFICER'
      WHERE NOT EXISTS (SELECT 1 FROM case_members
                         WHERE case_id = $1 AND user_id = $2 AND unassigned_at IS NULL)`,
    [CASE, USER],
  );

  for (const [index, classification] of CLASSIFICATIONS.entries()) {
    await pool.query(
      `INSERT INTO documents (id, case_id, doc_type, title, classification, status, created_by)
       VALUES ($1, $2, 'INVESTIGATION_RECORD', $3, $4::classification, 'ACTIVE', $5)
       ON CONFLICT (id) DO NOTHING`,
      [
        `0f000000-0000-4000-8000-00000000001${index}`,
        CASE,
        `Count fixture ${classification}`,
        classification,
        USER,
      ],
    );
  }
}
