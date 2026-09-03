import { sweepDeadlines } from '@/lib/bnss/deadlines';
import { writeAuditEvent } from '@/lib/audit/write';
import type { Database } from '@/db/types';

/**
 * Hourly re-evaluation of every unsatisfied statutory deadline.
 *
 * Every transition is written to the audit log, which is the point of running
 * this as a job rather than computing status on read. "This deadline is
 * breached" is a state anyone can derive; "this deadline became breached at
 * 14:00 on 9 November, and nobody had filed by then" is a record — and a record
 * is what a court asks for when the defence moves for default bail.
 *
 * Hourly is frequent enough that a transition is dated to the hour, and rare
 * enough that the audit log is not flooded. Nothing here notifies anyone: this
 * writes the record, and the dashboard reads it.
 */

export interface DeadlineSweepResult {
  examined: number;
  transitioned: number;
  breached: number;
}

export async function runDeadlineSweep(database: Database): Promise<DeadlineSweepResult> {
  const result = await sweepDeadlines(database);

  for (const change of result.transitioned) {
    await database.transaction(async (tx) => {
      await writeAuditEvent(tx, {
        // No actor: time passing is not somebody's action, and attributing it
        // to a user would put a person's name against a breach they did not
        // cause. The audit log distinguishes system events by a null actor.
        actorId: null,
        action: 'DEADLINE_TRANSITION',
        resourceType: 'CASE',
        resourceId: change.caseId,
        caseId: change.caseId,
        ip: null,
        userAgent: null,
        reason: change.to,
        payload: { ruleCode: change.ruleCode, from: change.from, to: change.to },
      });
    });
  }

  return {
    examined: result.examined,
    transitioned: result.transitioned.length,
    breached: result.transitioned.filter((change) => change.to === 'BREACHED').length,
  };
}
