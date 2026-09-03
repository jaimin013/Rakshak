import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { cases, documents, statutoryDeadlines } from '@/db/schema';
import {
  dueAt,
  daysRemaining,
  ruleByCode,
  rulesAtRegistration,
  statusOf,
  type DeadlineStatus,
  type TriggerKind,
} from './rules';
import type { Conn, Database, Tx } from '@/db/types';

/**
 * Statutory deadlines, as rows.
 *
 * Instantiated when a case is registered so they exist before anyone has to
 * remember them, and re-evaluated by the sweep so a status is never stale.
 * The status is always recomputed from the two dates rather than trusted from
 * the column — the column is a cache, and a cache that disagrees with the
 * arithmetic on something that governs default bail would be worse than no
 * column at all.
 */

export interface DeadlineRow {
  id: string;
  caseId: string;
  ruleCode: string;
  description: string;
  basisSection: string;
  purpose: string;
  dueAt: Date;
  satisfiedAt: Date | null;
  satisfiedBy: string | null;
  status: DeadlineStatus;
  daysRemaining: number;
}

/**
 * Creates the deadlines that start at FIR registration.
 *
 * Called inside the case-creation transaction, so a case cannot exist without
 * its clocks. Idempotent on (case_id, rule_code).
 */
export async function instantiateAtRegistration(
  tx: Tx,
  caseId: string,
  openedAt: Date,
  context: { maxPunishmentYears: number; offenceSections: readonly string[] },
): Promise<number> {
  const rules = rulesAtRegistration(context);
  if (rules.length === 0) return 0;

  await tx
    .insert(statutoryDeadlines)
    .values(
      rules.map((rule) => ({
        caseId,
        ruleCode: rule.code,
        description: rule.description,
        basisSection: rule.basisSection,
        dueAt: dueAt(openedAt, rule),
        status: 'PENDING' as const,
      })),
    )
    .onConflictDoNothing({
      target: [statutoryDeadlines.caseId, statutoryDeadlines.ruleCode],
    });

  return rules.length;
}

/**
 * Creates a deadline whose trigger has just occurred.
 *
 * Inquest and audio-video deadlines wait for an event that may never happen, so
 * they are created when it does rather than sitting on every case as breached
 * obligations nobody owed.
 */
export async function instantiateOnTrigger(
  tx: Tx,
  caseId: string,
  trigger: TriggerKind,
  occurredAt: Date,
): Promise<string[]> {
  const { RULES } = await import('./rules');
  const rules = RULES.filter((rule) => rule.trigger === trigger);

  for (const rule of rules) {
    await tx
      .insert(statutoryDeadlines)
      .values({
        caseId,
        ruleCode: rule.code,
        description: rule.description,
        basisSection: rule.basisSection,
        dueAt: dueAt(occurredAt, rule),
        status: 'PENDING',
      })
      .onConflictDoNothing({
        target: [statutoryDeadlines.caseId, statutoryDeadlines.ruleCode],
      });
  }

  return rules.map((rule) => rule.code);
}

/** Deadlines for a case, with status recomputed now rather than read from the column. */
export async function listDeadlines(conn: Conn, caseId: string): Promise<DeadlineRow[]> {
  const rows = await conn
    .select()
    .from(statutoryDeadlines)
    .where(eq(statutoryDeadlines.caseId, caseId))
    .orderBy(asc(statutoryDeadlines.dueAt));

  const now = new Date();

  return rows.map((row) => {
    const rule = ruleByCode(row.ruleCode);
    return {
      id: row.id,
      caseId: row.caseId,
      ruleCode: row.ruleCode,
      description: row.description,
      basisSection: row.basisSection,
      purpose: rule?.purpose ?? '',
      dueAt: row.dueAt,
      satisfiedAt: row.satisfiedAt,
      satisfiedBy: row.satisfiedBy,
      status: rule
        ? statusOf(rule, row.dueAt, row.satisfiedAt, now)
        : (row.status as DeadlineStatus),
      daysRemaining: daysRemaining(row.dueAt, now),
    };
  });
}

/**
 * Marks a deadline satisfied by a document that was just filed.
 *
 * Called from the ingest path: filing a chargesheet is what satisfies the
 * chargesheet deadline, and requiring someone to also tick a box would mean the
 * dashboard is wrong until they remember to.
 */
export async function satisfyByDocument(
  tx: Tx,
  caseId: string,
  documentId: string,
  docType: string,
  filedAt: Date,
): Promise<string[]> {
  const { RULES } = await import('./rules');
  const matching = RULES.filter((rule) => rule.satisfiedByDocType === docType);
  if (matching.length === 0) return [];

  const satisfied: string[] = [];

  for (const rule of matching) {
    const updated = await tx
      .update(statutoryDeadlines)
      .set({ satisfiedAt: filedAt, satisfiedBy: documentId, status: 'SATISFIED' })
      .where(
        and(
          eq(statutoryDeadlines.caseId, caseId),
          eq(statutoryDeadlines.ruleCode, rule.code),
          isNull(statutoryDeadlines.satisfiedAt),
        ),
      )
      .returning({ code: statutoryDeadlines.ruleCode });

    if (updated.length > 0) satisfied.push(rule.code);
  }

  return satisfied;
}

export interface SweepResult {
  examined: number;
  transitioned: Array<{ caseId: string; ruleCode: string; from: string; to: DeadlineStatus }>;
}

/**
 * Re-evaluates every unsatisfied deadline and persists status changes.
 *
 * The status column exists so a dashboard can filter and sort without
 * recomputing across every case; this keeps it true. A transition is what the
 * audit event records, so the log says "this became breached at 14:00" rather
 * than merely that it is breached now.
 */
export async function sweepDeadlines(database: Database): Promise<SweepResult> {
  const rows = await database
    .select({
      id: statutoryDeadlines.id,
      caseId: statutoryDeadlines.caseId,
      ruleCode: statutoryDeadlines.ruleCode,
      dueAt: statutoryDeadlines.dueAt,
      satisfiedAt: statutoryDeadlines.satisfiedAt,
      status: statutoryDeadlines.status,
    })
    .from(statutoryDeadlines)
    .where(sql`${statutoryDeadlines.status} <> 'SATISFIED'`);

  const now = new Date();
  const transitioned: SweepResult['transitioned'] = [];

  for (const row of rows) {
    const rule = ruleByCode(row.ruleCode);
    if (!rule) continue;

    const next = statusOf(rule, row.dueAt, row.satisfiedAt, now);
    if (next === row.status) continue;

    await database
      .update(statutoryDeadlines)
      .set({ status: next })
      .where(eq(statutoryDeadlines.id, row.id));

    transitioned.push({ caseId: row.caseId, ruleCode: row.ruleCode, from: row.status, to: next });
  }

  return { examined: rows.length, transitioned };
}

/** Case-level summary for the dashboard widget. */
export async function deadlineSummary(
  conn: Conn,
  caseId: string,
): Promise<{ breached: number; dueSoon: number; pending: number; satisfied: number }> {
  const deadlines = await listDeadlines(conn, caseId);
  return {
    breached: deadlines.filter((d) => d.status === 'BREACHED').length,
    dueSoon: deadlines.filter((d) => d.status === 'DUE_SOON').length,
    pending: deadlines.filter((d) => d.status === 'PENDING').length,
    satisfied: deadlines.filter((d) => d.status === 'SATISFIED').length,
  };
}

/** Backfills deadlines for cases registered before the clock existed. */
export async function backfillCase(tx: Tx, caseId: string): Promise<number> {
  const [record] = await tx
    .select({
      openedAt: cases.openedAt,
      maxPunishmentYears: cases.maxPunishmentYears,
      offenceSections: cases.offenceSections,
    })
    .from(cases)
    .where(eq(cases.id, caseId))
    .limit(1);

  if (!record) return 0;

  const created = await instantiateAtRegistration(tx, caseId, record.openedAt, record);

  // A chargesheet already on file satisfies its deadline retrospectively.
  const filed = await tx
    .select({ id: documents.id, docType: documents.docType, createdAt: documents.createdAt })
    .from(documents)
    .where(and(eq(documents.caseId, caseId), eq(documents.docType, 'CHARGE_SHEET')))
    .limit(1);

  const chargesheet = filed[0];
  if (chargesheet) {
    await satisfyByDocument(
      tx,
      caseId,
      chargesheet.id,
      chargesheet.docType,
      chargesheet.createdAt,
    );
  }

  return created;
}
