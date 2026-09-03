import { describe, expect, it } from 'vitest';
import {
  FORENSIC_VISIT_YEARS,
  RULES,
  SERIOUS_OFFENCE_YEARS,
  daysRemaining,
  dueAt,
  ruleByCode,
  rulesAtRegistration,
  statusOf,
  warningWindowHours,
} from './rules';

const FIR_REGISTERED = new Date('2026-08-11T22:40:00Z');
const context = (years: number) => ({ maxPunishmentYears: years, offenceSections: [] });

function rule(code: string) {
  const found = ruleByCode(code);
  if (!found) throw new Error(`no rule ${code}`);
  return found;
}

describe('the chargesheet threshold', () => {
  it('gives 90 days at ten years and above', () => {
    // BNSS s. 187(3): death, life, or not less than ten years.
    const codes = rulesAtRegistration(context(SERIOUS_OFFENCE_YEARS)).map((r) => r.code);
    expect(codes).toContain('CHARGESHEET_90');
    expect(codes).not.toContain('CHARGESHEET_60');
  });

  it('gives 60 days below ten years', () => {
    const codes = rulesAtRegistration(context(SERIOUS_OFFENCE_YEARS - 1)).map((r) => r.code);
    expect(codes).toContain('CHARGESHEET_60');
    expect(codes).not.toContain('CHARGESHEET_90');
  });

  it('never instantiates both, at any punishment length', () => {
    // Two chargesheet clocks on one case would mean the earlier one shows a
    // breach while the case is still lawfully within time — and default bail
    // turns on exactly this date.
    for (let years = 0; years <= 30; years += 1) {
      const codes = rulesAtRegistration(context(years))
        .map((r) => r.code)
        .filter((code) => code.startsWith('CHARGESHEET'));
      expect(codes, `${years} years`).toHaveLength(1);
    }
  });

  it('computes the due date as calendar arithmetic from FIR registration', () => {
    const due = dueAt(FIR_REGISTERED, rule('CHARGESHEET_90'));
    expect(due.toISOString()).toBe('2026-11-09T22:40:00.000Z');
    expect(daysRemaining(due, FIR_REGISTERED)).toBe(90);
  });
});

describe('the forensic visit rule', () => {
  it('applies at seven years and above', () => {
    // BNSS s. 176(3).
    expect(
      rulesAtRegistration(context(FORENSIC_VISIT_YEARS)).map((r) => r.code),
    ).toContain('FORENSIC_VISIT');
  });

  it('does not apply below seven years', () => {
    expect(
      rulesAtRegistration(context(FORENSIC_VISIT_YEARS - 1)).map((r) => r.code),
    ).not.toContain('FORENSIC_VISIT');
  });

  it('says in its own text that seven days is operational, not statutory', () => {
    // The section mandates the visit without fixing a period, and the UI cites
    // this text — so implying a statutory limit here would put a false claim on
    // screen next to a section number.
    expect(rule('FORENSIC_VISIT').purpose).toMatch(/not a statutory limit/i);
  });
});

describe('rules that do not start at FIR registration', () => {
  it('excludes them from the registration set', () => {
    const codes = rulesAtRegistration(context(10)).map((r) => r.code);

    // These wait for an event that may never occur, and a case dashboard
    // showing a breached inquest deadline where nobody died would be false.
    expect(codes).not.toContain('INQUEST_REPORT_24H');
    expect(codes).not.toContain('AV_RECORD_TO_MAGISTRATE_48H');
    expect(codes).not.toContain('FURTHER_INVESTIGATION_90');
  });

  it('gives the inquest report 24 hours and the AV recording 48', () => {
    expect(rule('INQUEST_REPORT_24H').withinHours).toBe(24);
    expect(rule('AV_RECORD_TO_MAGISTRATE_48H').withinHours).toBe(48);
  });
});

describe('statusOf', () => {
  const chargesheet = rule('CHARGESHEET_90');
  const due = dueAt(FIR_REGISTERED, chargesheet);

  it('is PENDING well before the due date', () => {
    expect(statusOf(chargesheet, due, null, new Date('2026-09-01T00:00:00Z'))).toBe('PENDING');
  });

  it('is DUE_SOON inside the warning window', () => {
    const window = warningWindowHours(chargesheet);
    const inside = new Date(due.getTime() - (window - 1) * 3_600_000);
    expect(statusOf(chargesheet, due, null, inside)).toBe('DUE_SOON');
  });

  it('is BREACHED after the due date', () => {
    expect(statusOf(chargesheet, due, null, new Date('2026-11-10T00:00:00Z'))).toBe('BREACHED');
  });

  it('is SATISFIED once filed, even if filed late', () => {
    // The lateness is a fact in the audit log; flipping the status back to
    // BREACHED would misrepresent the case as still owing a chargesheet.
    const late = new Date('2026-12-01T00:00:00Z');
    expect(statusOf(chargesheet, due, late, new Date('2027-01-01T00:00:00Z'))).toBe('SATISFIED');
  });

  it('treats the exact due instant as not yet breached', () => {
    expect(statusOf(chargesheet, due, null, due)).toBe('DUE_SOON');
    expect(statusOf(chargesheet, due, null, new Date(due.getTime() + 1))).toBe('BREACHED');
  });
});

describe('warningWindowHours', () => {
  it('scales with the deadline rather than using one fixed window', () => {
    const short = warningWindowHours(rule('INQUEST_REPORT_24H'));
    const long = warningWindowHours(rule('CHARGESHEET_90'));

    expect(long).toBeGreaterThan(short);
  });

  it('never warns for longer than the deadline itself', () => {
    // A seven-day warning on a 24-hour deadline would fire before the clock
    // started, so every such deadline would open in DUE_SOON.
    for (const r of RULES) {
      expect(warningWindowHours(r), r.code).toBeLessThanOrEqual(r.withinHours);
    }
  });

  it('gives at least a day of notice on every rule', () => {
    for (const r of RULES) {
      expect(warningWindowHours(r), r.code).toBeGreaterThanOrEqual(24);
    }
  });
});

describe('every rule is citable', () => {
  it.each(RULES.map((r) => [r.code, r] as const))('%s names a BNSS section', (_code, r) => {
    expect(r.basisSection).toMatch(/^BNSS s\. \d+/);
    expect(r.description.length).toBeGreaterThan(10);
    expect(r.purpose.length).toBeGreaterThan(30);
  });

  it('uses unique codes, since they key the deadline rows', () => {
    const codes = RULES.map((r) => r.code);
    expect(new Set(codes).size).toBe(codes.length);
  });
});
