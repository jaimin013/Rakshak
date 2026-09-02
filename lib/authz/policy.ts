import { clearanceLabel, clears } from './classification';
import type { Action, Actor, Decision, PolicyContext, Resource } from './types';

/**
 * The policy, as a pure function.
 *
 * Every fact it needs arrives in `context`, so it can be tested exhaustively
 * without a database — which is the only way a permission matrix ever actually
 * gets tested. `authorize()` in ./index.ts gathers the facts and calls this.
 *
 * Evaluation order is fixed and is part of the specification:
 *   account state -> org type -> case membership -> clearance -> jurisdiction
 *   -> break-glass
 *
 * Break-glass is last on purpose. It can only rescue a decision that the
 * ordinary rules refused, so every use of it is visible as an exception rather
 * than blended into the normal path.
 */
export function evaluate(
  actor: Actor,
  action: Action,
  resource: Resource,
  context: PolicyContext,
): Decision {
  if (!actor.isActive) {
    return deny('INACTIVE_ACCOUNT', 'This account is deactivated.');
  }

  const orgDecision = checkOrgType(actor, action);
  if (orgDecision) return orgDecision;

  // --- The ordinary path ---------------------------------------------------
  const ordinary = checkOrdinary(actor, action, resource, context);
  if (ordinary.allowed) return ordinary;

  // --- Break-glass ---------------------------------------------------------
  // A granted, unexpired, reasoned request overrides membership, clearance and
  // jurisdiction. It never overrides account state or org-type separation:
  // those are structural, not situational.
  if (context.activeBreakGlassId !== null && isReadLike(action)) {
    return {
      allowed: true,
      rule: 'BREAK_GLASS',
      reason:
        'Granted under an active break-glass authorisation. This access is recorded ' +
        'for supervisory review and the grant expires automatically.',
      breakGlassRequestId: context.activeBreakGlassId,
    };
  }

  return ordinary;
}

function checkOrdinary(
  actor: Actor,
  action: Action,
  resource: Resource,
  context: PolicyContext,
): Decision {
  if (!context.isCaseMember) {
    return deny(
      'CASE_MEMBERSHIP',
      'You are not an active member of this case. Request access, stating a reason.',
    );
  }

  if (resource.kind === 'document' && !clears(actor.clearanceLevel, resource.classification)) {
    return deny(
      'CLEARANCE',
      `This document is classified ${resource.classification}; your clearance is ` +
        `${clearanceLabel(actor.clearanceLevel)}.`,
    );
  }

  // Jurisdiction is checked after membership so that a deliberate cross-
  // jurisdiction assignment (a transferred case, a central agency) is expressed
  // by adding the member rather than by weakening the rule.
  if (actor.jurisdiction !== resource.jurisdiction && !isCentralJurisdiction(actor)) {
    return deny(
      'JURISDICTION',
      `This record belongs to ${resource.jurisdiction}; you operate in ${actor.jurisdiction}.`,
    );
  }

  const writeDecision = checkWrite(action, context);
  if (writeDecision) return writeDecision;

  return {
    allowed: true,
    rule: 'CASE_MEMBERSHIP',
    reason: `Active member of this case as ${context.caseRole ?? 'assigned officer'}.`,
  };
}

/**
 * Org-type separation. Forensic examiners and prosecutors read case documents
 * and file their own; they do not administer case membership. Courts read.
 */
function checkOrgType(actor: Actor, action: Action): Decision | null {
  if (action === 'case:add_member' && actor.orgType !== 'POLICE') {
    return deny(
      'ORG_TYPE',
      'Case membership is administered by the investigating agency. ' +
        `A ${actor.orgType} user cannot assign officers to a case.`,
    );
  }

  if (actor.orgType === 'COURT' && !isReadLike(action)) {
    return deny(
      'ORG_TYPE',
      'Court users hold read-only access to the investigation record.',
    );
  }

  return null;
}

function checkWrite(action: Action, context: PolicyContext): Decision | null {
  if (isReadLike(action)) return null;

  // Observers are added to a case to follow it, not to change it.
  if (context.caseRole === 'OBSERVER') {
    return deny('ROLE', 'You are an observer on this case and cannot modify its records.');
  }
  return null;
}

function isReadLike(action: Action): boolean {
  return (
    action === 'case:read' ||
    action === 'document:read' ||
    action === 'document:view' ||
    action === 'document:download' ||
    action === 'audit:read'
  );
}

/**
 * Reserved for agencies whose remit is not a single police district. The MVP
 * has none, so this is `false` for everyone — but the seam is here rather than
 * as a future `if` scattered through the jurisdiction check.
 */
function isCentralJurisdiction(actor: Actor): boolean {
  return actor.jurisdiction === '*';
}

function deny(rule: Decision['rule'], reason: string): Decision {
  return { allowed: false, rule, reason };
}
