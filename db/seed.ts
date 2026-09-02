import { hashSync } from 'bcryptjs';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from './schema';

/**
 * Base identities: organisations, users, and one case with its membership.
 *
 * Every name and number here is fictional, and deliberately obviously so.
 * `scripts/demo-seed.ts` builds the documents on top of this in Phase 8.
 *
 * Idempotent by construction — these tables refuse DELETE, so re-running must
 * be a no-op rather than an error.
 */

export const DEMO_PASSWORD = 'sakshya-demo';

export const ORGS = {
  cityPolice: {
    id: 'a0000000-0000-4000-8000-000000000001',
    name: 'Ahmedabad City Police, Crime Branch',
    type: 'POLICE' as const,
    jurisdiction: 'Ahmedabad City',
  },
  fsl: {
    id: 'a0000000-0000-4000-8000-000000000002',
    name: 'Directorate of Forensic Science, Gandhinagar',
    type: 'FSL' as const,
    jurisdiction: 'Ahmedabad City',
  },
  prosecution: {
    id: 'a0000000-0000-4000-8000-000000000003',
    name: 'District Prosecution Office, Ahmedabad',
    type: 'PROSECUTION' as const,
    jurisdiction: 'Ahmedabad City',
  },
};

export const USERS = {
  /** Clearance 4 — the only account that can see the protected witness statement. */
  io: {
    id: 'b0000000-0000-4000-8000-000000000001',
    email: 'm.vasavada@demo.sakshya.invalid',
    name: 'Meera Vasavada',
    rank: 'Inspector',
    orgId: ORGS.cityPolice.id,
    clearanceLevel: 4,
    caseRole: 'INVESTIGATING_OFFICER',
  },
  constable: {
    id: 'b0000000-0000-4000-8000-000000000002',
    email: 'k.bhoye@demo.sakshya.invalid',
    name: 'Kartik Bhoye',
    rank: 'Sub-Inspector',
    orgId: ORGS.cityPolice.id,
    clearanceLevel: 2,
    caseRole: 'INVESTIGATING_OFFICER',
  },
  examiner: {
    id: 'b0000000-0000-4000-8000-000000000003',
    email: 'a.rathod@demo.sakshya.invalid',
    name: 'Anaya Rathod',
    rank: 'Senior Scientific Officer',
    orgId: ORGS.fsl.id,
    clearanceLevel: 3,
    caseRole: 'FORENSIC_EXAMINER',
  },
  prosecutor: {
    id: 'b0000000-0000-4000-8000-000000000004',
    email: 'p.solanki@demo.sakshya.invalid',
    name: 'Prakash Solanki',
    rank: 'Assistant Public Prosecutor',
    orgId: ORGS.prosecution.id,
    clearanceLevel: 2,
    caseRole: 'PROSECUTOR',
  },
  /** Deliberately unassigned: proves that clearance alone grants nothing. */
  unassigned: {
    id: 'b0000000-0000-4000-8000-000000000005',
    email: 'r.chudasama@demo.sakshya.invalid',
    name: 'Ritu Chudasama',
    rank: 'Inspector',
    orgId: ORGS.cityPolice.id,
    clearanceLevel: 4,
    caseRole: null,
  },
};

export const DEMO_CASE = {
  id: 'c0000000-0000-4000-8000-000000000001',
  caseNumber: 'CR/0142/2026',
  firId: 'FIR-AHM-2026-000142',
  title: 'Unlawful transfer of seized consignment — Naroda industrial estate',
  policeStation: 'Naroda Police Station',
  jurisdiction: 'Ahmedabad City',
  offenceSections: ['BNS s. 303(2)', 'BNS s. 316(2)', 'BNS s. 336(3)'],
  /** 7+ years, so BNSS s. 176 makes a forensic visit mandatory (Phase 7). */
  maxPunishmentYears: 10,
  /** 22 days before "today" at seed time, so the statutory clock is mid-flight. */
  openedDaysAgo: 22,
};

export async function seedIdentities(db: NodePgDatabase<typeof schema>): Promise<void> {
  const passwordHash = hashSync(DEMO_PASSWORD, 10);

  await db
    .insert(schema.organizations)
    .values(Object.values(ORGS))
    .onConflictDoNothing({ target: schema.organizations.id });

  await db
    .insert(schema.users)
    .values(
      Object.values(USERS).map((user) => ({
        id: user.id,
        email: user.email,
        name: user.name,
        orgId: user.orgId,
        rank: user.rank,
        clearanceLevel: user.clearanceLevel,
        passwordHash,
      })),
    )
    .onConflictDoNothing({ target: schema.users.id });

  const openedAt = new Date();
  openedAt.setDate(openedAt.getDate() - DEMO_CASE.openedDaysAgo);

  await db
    .insert(schema.cases)
    .values({
      id: DEMO_CASE.id,
      caseNumber: DEMO_CASE.caseNumber,
      firId: DEMO_CASE.firId,
      title: DEMO_CASE.title,
      policeStation: DEMO_CASE.policeStation,
      jurisdiction: DEMO_CASE.jurisdiction,
      offenceSections: DEMO_CASE.offenceSections,
      maxPunishmentYears: DEMO_CASE.maxPunishmentYears,
      status: 'UNDER_INVESTIGATION',
      openedAt,
      createdBy: USERS.io.id,
    })
    .onConflictDoNothing({ target: schema.cases.id });

  for (const user of Object.values(USERS)) {
    if (!user.caseRole) continue;
    await db.execute(sql`
      INSERT INTO case_members (case_id, user_id, role)
      SELECT ${DEMO_CASE.id}::uuid, ${user.id}::uuid, ${user.caseRole}
       WHERE NOT EXISTS (
         SELECT 1 FROM case_members
          WHERE case_id = ${DEMO_CASE.id}::uuid
            AND user_id = ${user.id}::uuid
            AND unassigned_at IS NULL)
    `);
  }

  await db.execute(sql`
    INSERT INTO custody_events (case_id, event_type, to_user, to_org, occurred_at, reason)
    SELECT ${DEMO_CASE.id}::uuid, 'REGISTERED', ${USERS.io.id}::uuid,
           ${ORGS.cityPolice.id}::uuid, ${openedAt.toISOString()}::timestamptz,
           ${`FIR ${DEMO_CASE.firId} registered at ${DEMO_CASE.policeStation}`}
     WHERE NOT EXISTS (
       SELECT 1 FROM custody_events
        WHERE case_id = ${DEMO_CASE.id}::uuid AND event_type = 'REGISTERED')
  `);
}
