/**
 * BNSS statutory deadline rules.
 *
 * The Bharatiya Nagarik Suraksha Sanhita, 2023 replaced the CrPC with effect
 * from 1 July 2024. These are the deadlines an investigation is actually
 * measured against, encoded as data rather than scattered through the code, so
 * the UI can cite the section a deadline rests on and a reviewer can check the
 * arithmetic against the statute.
 *
 * Two things this deliberately is not:
 *
 *   It is not legal advice, and it is not exhaustive. It encodes the deadlines
 *   named in the specification, which are the common ones an investigating
 *   officer tracks. A real deployment would need the rest, and would need them
 *   reviewed by someone qualified to do so.
 *
 *   It is not a prediction. A deadline is either satisfied, pending, close, or
 *   breached, and which one it is follows from two dates. There is no score and
 *   no risk percentage, for the same reason integrity has none: the arithmetic
 *   has already produced the answer.
 */

export type DeadlineStatus = 'PENDING' | 'DUE_SOON' | 'BREACHED' | 'SATISFIED';

/** What starts the clock. */
export type TriggerKind =
  | 'FIR_REGISTERED'
  /** Court permission for further investigation — recorded when it happens. */
  | 'FURTHER_INVESTIGATION_PERMITTED'
  /** A death requiring inquest. */
  | 'INQUEST_COMMENCED'
  /** An audio-video recording of a search or seizure was made. */
  | 'AV_RECORDING_MADE';

export interface DeadlineRule {
  code: string;
  description: string;
  /** Cited in the UI, so it is data rather than a comment. */
  basisSection: string;
  trigger: TriggerKind;
  /** Hours from the trigger. Hours, not days: two of these are sub-daily. */
  withinHours: number;
  /**
   * Whether this rule applies to a given case. Absent means always, once its
   * trigger has occurred.
   */
  appliesWhen?: (context: CaseContext) => boolean;
  /** Filing a document of this type is what satisfies the deadline. */
  satisfiedByDocType?: string;
  /** Why this deadline exists, in one sentence, for the officer reading it. */
  purpose: string;
}

export interface CaseContext {
  maxPunishmentYears: number;
  offenceSections: readonly string[];
}

const HOURS_PER_DAY = 24;
const days = (n: number): number => n * HOURS_PER_DAY;

/**
 * The chargesheet threshold.
 *
 * BNSS s. 187(3) continues the CrPC s. 167(2) scheme: 90 days where the offence
 * is punishable with death, imprisonment for life, or imprisonment for a term
 * of not less than ten years; 60 days otherwise. The consequence of getting
 * this wrong is not administrative — on expiry the accused becomes entitled to
 * default bail, so the boundary is exactly ten years and is written as such.
 */
export const SERIOUS_OFFENCE_YEARS = 10;

/** BNSS s. 176(3) makes a forensic visit mandatory at seven years and above. */
export const FORENSIC_VISIT_YEARS = 7;

export const RULES: readonly DeadlineRule[] = [
  {
    code: 'CHARGESHEET_90',
    description: 'Chargesheet to be filed within 90 days',
    basisSection: 'BNSS s. 187(3)',
    trigger: 'FIR_REGISTERED',
    withinHours: days(90),
    appliesWhen: (c) => c.maxPunishmentYears >= SERIOUS_OFFENCE_YEARS,
    satisfiedByDocType: 'CHARGE_SHEET',
    purpose:
      'The maximum period of custody during investigation for an offence punishable with ' +
      'death, life imprisonment, or ten years or more. On expiry the accused becomes ' +
      'entitled to default bail.',
  },
  {
    code: 'CHARGESHEET_60',
    description: 'Chargesheet to be filed within 60 days',
    basisSection: 'BNSS s. 187(3)',
    trigger: 'FIR_REGISTERED',
    withinHours: days(60),
    appliesWhen: (c) => c.maxPunishmentYears < SERIOUS_OFFENCE_YEARS,
    satisfiedByDocType: 'CHARGE_SHEET',
    purpose:
      'The maximum period of custody during investigation for other offences. On expiry ' +
      'the accused becomes entitled to default bail.',
  },
  {
    code: 'FORENSIC_VISIT',
    description: 'Forensic team visit to the scene of the offence',
    basisSection: 'BNSS s. 176(3)',
    trigger: 'FIR_REGISTERED',
    // The statute mandates the visit without fixing a period; seven days is an
    // operational target, and the UI says so rather than implying a statutory
    // limit that does not exist.
    withinHours: days(7),
    appliesWhen: (c) => c.maxPunishmentYears >= FORENSIC_VISIT_YEARS,
    satisfiedByDocType: 'FORENSIC_REPORT',
    purpose:
      'Mandatory for offences punishable by seven years or more: a forensic expert must ' +
      'visit the scene and collect evidence. The seven-day period is an operational ' +
      'target, not a statutory limit.',
  },
  {
    code: 'VICTIM_PROGRESS_90',
    description: 'Inform the victim of the progress of investigation',
    basisSection: 'BNSS s. 193(3)(ii)',
    trigger: 'FIR_REGISTERED',
    withinHours: days(90),
    purpose:
      'The informant or victim must be informed of the progress of the investigation ' +
      'within ninety days, including by electronic means.',
  },
  {
    code: 'FURTHER_INVESTIGATION_90',
    description: 'Conclude further investigation',
    basisSection: 'BNSS s. 193(9)',
    trigger: 'FURTHER_INVESTIGATION_PERMITTED',
    withinHours: days(90),
    purpose:
      'Further investigation after a chargesheet has been filed must ordinarily be ' +
      'completed within ninety days of the court permitting it.',
  },
  {
    code: 'INQUEST_REPORT_24H',
    description: 'Forward the inquest report to the District or Sub-divisional Magistrate',
    basisSection: 'BNSS s. 194(1)',
    trigger: 'INQUEST_COMMENCED',
    withinHours: 24,
    purpose:
      'Where a person has died in circumstances raising a reasonable suspicion, the ' +
      'report must reach the Magistrate without delay.',
  },
  {
    code: 'AV_RECORD_TO_MAGISTRATE_48H',
    description: 'Forward the audio-video recording to the Magistrate',
    basisSection: 'BNSS s. 176(3)',
    trigger: 'AV_RECORDING_MADE',
    withinHours: 48,
    purpose:
      'Recordings of search and seizure must be forwarded to the Magistrate without ' +
      'undue delay, so the record cannot be revised after the fact.',
  },
];

/** Rules whose trigger is FIR registration and which apply to this case. */
export function rulesAtRegistration(context: CaseContext): DeadlineRule[] {
  return RULES.filter(
    (rule) => rule.trigger === 'FIR_REGISTERED' && (rule.appliesWhen?.(context) ?? true),
  );
}

export function ruleByCode(code: string): DeadlineRule | undefined {
  return RULES.find((rule) => rule.code === code);
}

export function dueAt(from: Date, rule: DeadlineRule): Date {
  return new Date(from.getTime() + rule.withinHours * 3_600_000);
}

/**
 * Warn when a deadline is within a tenth of its own period, floored at one day
 * and capped at fourteen.
 *
 * A fixed warning window cannot work across rules that span 24 hours and 90
 * days: seven days' notice on a 24-hour deadline is a warning that fires before
 * the clock starts, and one day's notice on a 90-day chargesheet is useless.
 */
export function warningWindowHours(rule: DeadlineRule): number {
  const tenth = rule.withinHours / 10;
  return Math.min(Math.max(tenth, 24), days(14));
}

/**
 * The deadline's state. A pure function of three values, so it is the same
 * answer in the sweep job, in the UI, and in a test.
 */
export function statusOf(
  rule: DeadlineRule,
  dueAtTime: Date,
  satisfiedAt: Date | null,
  now: Date,
): DeadlineStatus {
  // Satisfied wins even if it was satisfied late: what happened, happened, and
  // the breach is recorded in the audit log rather than by flipping this back.
  if (satisfiedAt !== null) return 'SATISFIED';
  if (now.getTime() > dueAtTime.getTime()) return 'BREACHED';

  const remainingHours = (dueAtTime.getTime() - now.getTime()) / 3_600_000;
  return remainingHours <= warningWindowHours(rule) ? 'DUE_SOON' : 'PENDING';
}

/** Whole days remaining; negative once breached. */
export function daysRemaining(dueAtTime: Date, now: Date): number {
  return Math.ceil((dueAtTime.getTime() - now.getTime()) / 86_400_000);
}
