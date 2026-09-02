import type { CaseClassification, DocumentItem, User, UserRole } from '@/types';

/**
 * RAKSHAK access policy — RBAC combined with attribute checks on clearance and
 * case assignment. Pure and dependency-free so the server enforces it and the
 * client can render the same decision without a round trip.
 *
 * The server is the authority: the client uses this only to explain and to hide
 * controls, never to grant.
 */

export type PolicyRule =
  | 'AUTHENTICATION'
  | 'SEPARATION_OF_DUTY'
  | 'OVERSIGHT_READ'
  | 'ROLE_RESTRICTION'
  | 'CLEARANCE'
  | 'CASE_ASSIGNMENT'
  | 'BREAK_GLASS';

export interface AccessDecision {
  allowed: boolean;
  reason: string;
  rule: PolicyRule;
}

const CLEARANCE_RANK: Record<CaseClassification, number> = {
  RESTRICTED: 1,
  CONFIDENTIAL: 2,
  SECRET: 3,
  TOP_SECRET: 4,
};

function clears(user: User, classification: CaseClassification): boolean {
  return CLEARANCE_RANK[user.securityClearance] >= CLEARANCE_RANK[classification];
}

export interface BreakGlassGrant {
  documentId: string;
  officerId: string;
  expiresAt: number;
}

export function evaluateDocumentAccess(
  user: User,
  document: DocumentItem,
  breakGlass?: BreakGlassGrant[],
): AccessDecision {
  // Separation of duty: infrastructure administrators operate the platform but
  // are never granted sight of case content.
  if (user.role === 'SYSTEM_ADMINISTRATOR') {
    return {
      allowed: false,
      reason:
        'System administrators hold no operational clearance over case evidence. Infrastructure custody and evidence custody are deliberately separated.',
      rule: 'SEPARATION_OF_DUTY',
    };
  }

  // An active break-glass grant overrides the assignment and clearance rules,
  // and is always heavily audited by the caller.
  const grant = breakGlass?.find(
    (entry) => entry.documentId === document.id && entry.officerId === user.id && entry.expiresAt > Date.now(),
  );
  if (grant) {
    return {
      allowed: true,
      reason: 'Emergency break-glass clearance is active for this document. All actions are being recorded for supervisory review.',
      rule: 'BREAK_GLASS',
    };
  }

  // Oversight auditors read everything, by design — that is the point of the role.
  if (user.role === 'AUDITOR') {
    return {
      allowed: true,
      reason: 'Oversight auditor: read-only access granted across the estate for compliance review.',
      rule: 'OVERSIGHT_READ',
    };
  }

  if (document.restrictedToRoles?.length && !document.restrictedToRoles.includes(user.role)) {
    return {
      allowed: false,
      reason: `This document is restricted to ${document.restrictedToRoles.map(readableRole).join(' and ')}.`,
      rule: 'ROLE_RESTRICTION',
    };
  }

  if (!clears(user, document.classification)) {
    return {
      allowed: false,
      reason: `Document is classified ${document.classification}; your clearance is ${user.securityClearance}.`,
      rule: 'CLEARANCE',
    };
  }

  const assigned = user.assignedCases.includes(document.caseId);
  const owns = document.ownerId === user.id;
  const supervises = user.role === 'SUPERVISING_OFFICER' && user.assignedCases.includes(document.caseId);

  if (owns || assigned || supervises) {
    return {
      allowed: true,
      reason: owns
        ? 'You registered this evidence object.'
        : 'You are assigned to this case file.',
      rule: 'CASE_ASSIGNMENT',
    };
  }

  return {
    allowed: false,
    reason: 'You are not assigned to this case. Raise an access request, or use emergency break-glass if this is operationally urgent.',
    rule: 'CASE_ASSIGNMENT',
  };
}

export function readableRole(role: UserRole): string {
  return role
    .toLowerCase()
    .split('_')
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(' ');
}
