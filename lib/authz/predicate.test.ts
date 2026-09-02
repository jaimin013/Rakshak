import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { createDb } from '@/db/pool';
import { visibilityPredicate } from './predicate';
import { evaluate } from './policy';
import { CLASSIFICATIONS, type Classification } from './classification';
import type { Actor, DocumentResource, PolicyContext } from './types';

/**
 * Invariant 5 has two implementations — `evaluate()` for a single decision and
 * `visibilityPredicate()` for the SQL that filters lists, search and RAG. Two
 * implementations of one rule is how a permission system quietly develops a
 * hole, so this test asserts they agree on every actor-by-document combination
 * against a real PostgreSQL instance.
 *
 * Requires the stack to be up: `docker compose up -d postgres && pnpm db:migrate`.
 */

const DATABASE_URL = process.env.DATABASE_URL;
const AHMEDABAD = 'Ahmedabad City';
const SURAT = 'Surat City';

// Fixed UUIDs so the fixture is idempotent — these tables refuse DELETE.
const ORG_AHM = '0a000000-0000-4000-8000-000000000001';
const ORG_SUR = '0a000000-0000-4000-8000-000000000002';
const CASE_ID = '0c000000-0000-4000-8000-000000000001';
const docId = (i: number) => `0d000000-0000-4000-8000-00000000000${i}`;
const userId = (i: number) => `0u000000-0000-4000-8000-00000000000${i}`.replace('0u', '0b');

interface Fixture {
  actor: Actor;
  isCaseMember: boolean;
  caseRole: string | null;
}

const FIXTURES: Fixture[] = [
  // Assigned, in-jurisdiction, one per clearance level.
  ...[0, 1, 2, 3, 4].map((clearance) => ({
    actor: {
      id: userId(clearance + 1),
      orgId: ORG_AHM,
      orgType: 'POLICE' as const,
      clearanceLevel: clearance,
      jurisdiction: AHMEDABAD,
      isActive: true,
    },
    isCaseMember: true,
    caseRole: 'INVESTIGATING_OFFICER',
  })),
  // Top clearance but not on the case.
  {
    actor: {
      id: userId(6),
      orgId: ORG_AHM,
      orgType: 'POLICE',
      clearanceLevel: 4,
      jurisdiction: AHMEDABAD,
      isActive: true,
    },
    isCaseMember: false,
    caseRole: null,
  },
  // On the case, top clearance, wrong jurisdiction.
  {
    actor: {
      id: userId(7),
      orgId: ORG_SUR,
      orgType: 'POLICE',
      clearanceLevel: 4,
      jurisdiction: SURAT,
      isActive: true,
    },
    isCaseMember: true,
    caseRole: 'INVESTIGATING_OFFICER',
  },
  // Deactivated, otherwise fully entitled.
  {
    actor: {
      id: userId(8),
      orgId: ORG_AHM,
      orgType: 'POLICE',
      clearanceLevel: 4,
      jurisdiction: AHMEDABAD,
      isActive: false,
    },
    isCaseMember: true,
    caseRole: 'INVESTIGATING_OFFICER',
  },
];

const describeIfDb = DATABASE_URL ? describe : describe.skip;

describeIfDb('SQL predicate agrees with the policy function', () => {
  let pool: Pool;
  let database: ReturnType<typeof createDb>['db'];

  beforeAll(async () => {
    if (!DATABASE_URL) return;
    ({ pool, db: database } = createDb(DATABASE_URL));
    await seed(pool);
  });

  afterAll(async () => {
    if (pool) await pool.end();
  });

  it.each(FIXTURES.map((f) => [describeActor(f), f] as const))(
    'matches for %s',
    async (_label, fixture) => {
      const predicate = visibilityPredicate(
        fixture.actor,
        sql`d.case_id`,
        sql`d.classification`,
      );

      const result = await database.execute<{ id: string }>(
        sql`SELECT d.id FROM documents d WHERE d.case_id = ${CASE_ID}::uuid AND (${predicate})`,
      );
      const visibleInSql = new Set(result.rows.map((r) => r.id));

      const context: PolicyContext = {
        isCaseMember: fixture.isCaseMember,
        caseRole: fixture.caseRole,
        activeBreakGlassId: null,
      };

      for (const [index, classification] of CLASSIFICATIONS.entries()) {
        const resource: DocumentResource = {
          kind: 'document',
          id: docId(index + 1),
          caseId: CASE_ID,
          classification,
          jurisdiction: AHMEDABAD,
        };
        const decision = evaluate(fixture.actor, 'document:read', resource, context);

        expect(
          visibleInSql.has(resource.id),
          `${classification}: policy says ${decision.allowed ? 'allow' : `deny (${decision.rule})`}, ` +
            `SQL says ${visibleInSql.has(resource.id) ? 'visible' : 'hidden'}`,
        ).toBe(decision.allowed);
      }
    },
  );

  it('hides PROTECTED_WITNESS from the SQL result set entirely, not just from rendering', async () => {
    const belowThreshold = FIXTURES[2];
    expect(belowThreshold).toBeDefined();
    if (!belowThreshold) return;

    const predicate = visibilityPredicate(
      belowThreshold.actor,
      sql`d.case_id`,
      sql`d.classification`,
    );
    const result = await database.execute<{ count: string }>(
      sql`SELECT count(*)::text AS count FROM documents d
           WHERE d.case_id = ${CASE_ID}::uuid AND (${predicate})`,
    );

    // The count itself must not include documents above the actor's clearance.
    // A count that leaks is a count that tells you a protected witness exists.
    const visibleCount = Number(result.rows[0]?.count ?? '-1');
    expect(visibleCount).toBe(belowThreshold.actor.clearanceLevel + 1);
  });
});

function describeActor(f: Fixture): string {
  return `clearance ${f.actor.clearanceLevel}, ${f.isCaseMember ? 'member' : 'not a member'}, ${
    f.actor.jurisdiction
  }${f.actor.isActive ? '' : ', deactivated'}`;
}

/**
 * Idempotent: `documents` and `cases` refuse DELETE, so the fixture is written
 * with fixed ids and ON CONFLICT DO NOTHING and survives repeated runs.
 */
async function seed(pool: Pool): Promise<void> {
  await pool.query(
    `INSERT INTO organizations (id, name, type, jurisdiction) VALUES
       ($1, 'Test District Police (Ahmedabad)', 'POLICE', $3),
       ($2, 'Test District Police (Surat)', 'POLICE', $4)
     ON CONFLICT (id) DO NOTHING`,
    [ORG_AHM, ORG_SUR, AHMEDABAD, SURAT],
  );

  for (const fixture of FIXTURES) {
    await pool.query(
      `INSERT INTO users (id, email, name, org_id, rank, clearance_level, password_hash, is_active)
       VALUES ($1, $2, $3, $4, 'TEST', $5, 'not-a-real-hash', $6)
       ON CONFLICT (id) DO NOTHING`,
      [
        fixture.actor.id,
        `${fixture.actor.id}@fixture.invalid`,
        `Fixture ${fixture.actor.id.slice(-1)}`,
        fixture.actor.orgId,
        fixture.actor.clearanceLevel,
        fixture.actor.isActive,
      ],
    );
  }

  const owner = FIXTURES[0]?.actor.id;
  await pool.query(
    `INSERT INTO cases (id, case_number, fir_id, title, police_station, jurisdiction, created_by)
     VALUES ($1, 'FIXTURE/PREDICATE/1', 'FIXTURE-FIR-PREDICATE-1', 'Predicate fixture case',
             'Test PS', $2, $3)
     ON CONFLICT (id) DO NOTHING`,
    [CASE_ID, AHMEDABAD, owner],
  );

  for (const fixture of FIXTURES) {
    if (!fixture.isCaseMember) continue;
    await pool.query(
      `INSERT INTO case_members (case_id, user_id, role)
       SELECT $1, $2, $3
        WHERE NOT EXISTS (
          SELECT 1 FROM case_members WHERE case_id = $1 AND user_id = $2 AND unassigned_at IS NULL)`,
      [CASE_ID, fixture.actor.id, fixture.caseRole],
    );
  }

  for (const [index, classification] of CLASSIFICATIONS.entries()) {
    await pool.query(
      `INSERT INTO documents (id, case_id, doc_type, title, classification, status, created_by)
       VALUES ($1, $2, 'INVESTIGATION_RECORD', $3, $4::classification, 'ACTIVE', $5)
       ON CONFLICT (id) DO NOTHING`,
      [docId(index + 1), CASE_ID, `Fixture ${classification}`, classification satisfies Classification, owner],
    );
  }
}
