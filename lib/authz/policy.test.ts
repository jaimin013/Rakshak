import { describe, expect, it } from 'vitest';
import { evaluate } from './policy';
import { CLASSIFICATIONS, classificationLevel } from './classification';
import type { Action, Actor, DocumentResource, PolicyContext, Resource } from './types';

/**
 * The permission matrix, tested before it is wired to any UI.
 *
 * These are the cases that decide whether the system is trustworthy, so they
 * are written as the specification states them rather than as whatever the
 * implementation happens to do.
 */

const AHMEDABAD = 'Ahmedabad City';

function officer(overrides: Partial<Actor> = {}): Actor {
  return {
    id: 'user-1',
    orgId: 'org-police',
    orgType: 'POLICE',
    clearanceLevel: 2,
    jurisdiction: AHMEDABAD,
    isActive: true,
    ...overrides,
  };
}

function doc(overrides: Partial<DocumentResource> = {}): DocumentResource {
  return {
    kind: 'document',
    id: 'doc-1',
    caseId: 'case-1',
    classification: 'CONFIDENTIAL',
    jurisdiction: AHMEDABAD,
    ...overrides,
  };
}

function context(overrides: Partial<PolicyContext> = {}): PolicyContext {
  return { isCaseMember: true, caseRole: 'INVESTIGATING_OFFICER', activeBreakGlassId: null, ...overrides };
}

describe('case membership', () => {
  it('refuses a constable who is not on the case', () => {
    const decision = evaluate(
      officer({ clearanceLevel: 4 }),
      'document:read',
      doc(),
      context({ isCaseMember: false, caseRole: null }),
    );

    expect(decision.allowed).toBe(false);
    expect(decision.rule).toBe('CASE_MEMBERSHIP');
  });

  it('refuses on membership before it ever considers clearance', () => {
    // Otherwise the denial reason itself leaks the document's classification to
    // someone who should not know the document exists.
    const decision = evaluate(
      officer({ clearanceLevel: 0 }),
      'document:read',
      doc({ classification: 'PROTECTED_WITNESS' }),
      context({ isCaseMember: false, caseRole: null }),
    );

    expect(decision.rule).toBe('CASE_MEMBERSHIP');
    expect(decision.reason).not.toContain('PROTECTED_WITNESS');
  });

  it('allows an assigned officer at sufficient clearance', () => {
    expect(evaluate(officer(), 'document:read', doc(), context()).allowed).toBe(true);
  });
});

describe('clearance', () => {
  const readActions: Action[] = ['document:read', 'document:view', 'document:download'];

  it.each(readActions)(
    'hides a PROTECTED_WITNESS statement from every clearance below its own, for %s',
    (action) => {
      const required = classificationLevel('PROTECTED_WITNESS');

      for (let clearance = 0; clearance < required; clearance += 1) {
        const decision = evaluate(
          officer({ clearanceLevel: clearance }),
          action,
          doc({ classification: 'PROTECTED_WITNESS' }),
          context(),
        );
        expect(decision.allowed, `clearance ${clearance} must not see it`).toBe(false);
        expect(decision.rule).toBe('CLEARANCE');
      }

      expect(
        evaluate(
          officer({ clearanceLevel: required }),
          action,
          doc({ classification: 'PROTECTED_WITNESS' }),
          context(),
        ).allowed,
      ).toBe(true);
    },
  );

  it.each(CLASSIFICATIONS)('admits exactly the clearances at or above %s', (classification) => {
    const required = classificationLevel(classification);

    for (let clearance = 0; clearance <= 4; clearance += 1) {
      const decision = evaluate(
        officer({ clearanceLevel: clearance }),
        'document:read',
        doc({ classification }),
        context(),
      );
      expect(decision.allowed, `clearance ${clearance} vs ${classification}`).toBe(
        clearance >= required,
      );
    }
  });
});

describe('jurisdiction', () => {
  it('refuses a member operating in a different jurisdiction', () => {
    const decision = evaluate(
      officer({ jurisdiction: 'Surat City' }),
      'document:read',
      doc(),
      context(),
    );

    expect(decision.allowed).toBe(false);
    expect(decision.rule).toBe('JURISDICTION');
  });

  it('is checked after clearance, so it cannot be used to probe classification', () => {
    const decision = evaluate(
      officer({ jurisdiction: 'Surat City', clearanceLevel: 0 }),
      'document:read',
      doc({ classification: 'PROTECTED_WITNESS' }),
      context(),
    );

    expect(decision.rule).toBe('CLEARANCE');
  });
});

describe('organisation type', () => {
  it('refuses case membership administration to non-police organisations', () => {
    for (const orgType of ['FSL', 'PROSECUTION', 'COURT'] as const) {
      const decision = evaluate(
        officer({ orgType }),
        'case:add_member',
        { kind: 'case', id: 'case-1', jurisdiction: AHMEDABAD } satisfies Resource,
        context(),
      );
      expect(decision.allowed, orgType).toBe(false);
      expect(decision.rule).toBe('ORG_TYPE');
    }
  });

  it('gives court users read access but no write access', () => {
    const court = officer({ orgType: 'COURT' });
    expect(evaluate(court, 'document:read', doc(), context()).allowed).toBe(true);
    expect(evaluate(court, 'document:revise', doc(), context()).allowed).toBe(false);
  });

  it('lets a forensic examiner on the case read and file reports', () => {
    const fsl = officer({ orgType: 'FSL' });
    expect(evaluate(fsl, 'document:read', doc(), context()).allowed).toBe(true);
    expect(evaluate(fsl, 'document:create', doc(), context()).allowed).toBe(true);
  });
});

describe('break-glass', () => {
  it('overrides a membership refusal and reports itself as the reason', () => {
    const decision = evaluate(
      officer(),
      'document:read',
      doc(),
      context({ isCaseMember: false, caseRole: null, activeBreakGlassId: 'req-9' }),
    );

    expect(decision.allowed).toBe(true);
    expect(decision.rule).toBe('BREAK_GLASS');
    expect(decision.breakGlassRequestId).toBe('req-9');
  });

  it('overrides a clearance refusal', () => {
    const decision = evaluate(
      officer({ clearanceLevel: 0 }),
      'document:view',
      doc({ classification: 'PROTECTED_WITNESS' }),
      context({ activeBreakGlassId: 'req-9' }),
    );

    expect(decision.allowed).toBe(true);
    expect(decision.rule).toBe('BREAK_GLASS');
  });

  it('grants reading only — it is an emergency, not a promotion', () => {
    const decision = evaluate(
      officer(),
      'document:revise',
      doc(),
      context({ isCaseMember: false, caseRole: null, activeBreakGlassId: 'req-9' }),
    );

    expect(decision.allowed).toBe(false);
  });

  it('does nothing once expired, because an expired grant is not an active one', () => {
    // `activeBreakGlassId` is null precisely when expires_at has passed; the
    // expiry is enforced in the SQL that produces the context. See index.ts.
    const decision = evaluate(
      officer(),
      'document:read',
      doc(),
      context({ isCaseMember: false, caseRole: null, activeBreakGlassId: null }),
    );

    expect(decision.allowed).toBe(false);
    expect(decision.rule).toBe('CASE_MEMBERSHIP');
  });

  it('cannot revive a deactivated account', () => {
    const decision = evaluate(
      officer({ isActive: false }),
      'document:read',
      doc(),
      context({ activeBreakGlassId: 'req-9' }),
    );

    expect(decision.allowed).toBe(false);
    expect(decision.rule).toBe('INACTIVE_ACCOUNT');
  });
});

describe('role on the case', () => {
  it('lets an observer read but not modify', () => {
    const observer = context({ caseRole: 'OBSERVER' });
    expect(evaluate(officer(), 'document:read', doc(), observer).allowed).toBe(true);
    expect(evaluate(officer(), 'document:revise', doc(), observer).allowed).toBe(false);
    expect(evaluate(officer(), 'document:create', doc(), observer).rule).toBe('ROLE');
  });
});

describe('every denial carries a usable reason', () => {
  const scenarios: Array<[string, ReturnType<typeof evaluate>]> = [
    ['inactive', evaluate(officer({ isActive: false }), 'document:read', doc(), context())],
    ['membership', evaluate(officer(), 'document:read', doc(), context({ isCaseMember: false }))],
    [
      'clearance',
      evaluate(officer({ clearanceLevel: 0 }), 'document:read', doc(), context()),
    ],
    [
      'jurisdiction',
      evaluate(officer({ jurisdiction: 'Rajkot' }), 'document:read', doc(), context()),
    ],
  ];

  it.each(scenarios)('%s', (_name, decision) => {
    expect(decision.allowed).toBe(false);
    expect(decision.reason.length).toBeGreaterThan(20);
    expect(decision.rule).toBeTruthy();
  });
});
