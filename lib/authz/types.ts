import type { Classification } from './classification';

export type OrgType = 'POLICE' | 'FSL' | 'PROSECUTION' | 'COURT';

export type Action =
  | 'case:read'
  | 'case:update'
  | 'case:add_member'
  | 'document:read'      // metadata and existence
  | 'document:view'      // watermarked rendering
  | 'document:download'  // the original bytes
  | 'document:create'
  | 'document:revise'
  | 'audit:read';

export interface Actor {
  id: string;
  orgId: string;
  orgType: OrgType;
  clearanceLevel: number;
  /** Jurisdiction of the actor's organisation. */
  jurisdiction: string;
  isActive: boolean;
}

export interface CaseResource {
  kind: 'case';
  id: string;
  jurisdiction: string;
}

export interface DocumentResource {
  kind: 'document';
  id: string;
  caseId: string;
  classification: Classification;
  /** Jurisdiction of the owning case. */
  jurisdiction: string;
}

export type Resource = CaseResource | DocumentResource;

/**
 * Why a decision came out the way it did. Every denial writes one of these into
 * the audit log, so the reasons are an enumerated vocabulary rather than prose:
 * "who was refused, on what ground, how often" has to be a query.
 */
export type PolicyRule =
  | 'INACTIVE_ACCOUNT'
  | 'ORG_TYPE'
  | 'CASE_MEMBERSHIP'
  | 'CLEARANCE'
  | 'JURISDICTION'
  | 'BREAK_GLASS'
  | 'ROLE';

export interface Decision {
  allowed: boolean;
  rule: PolicyRule;
  reason: string;
  /** Set when access was granted only by an active break-glass request. */
  breakGlassRequestId?: string;
}

/**
 * The facts a decision needs, gathered in one query. Kept separate from the
 * evaluation so the policy itself is pure and exhaustively testable without a
 * database — see policy.test.ts.
 */
export interface PolicyContext {
  /** Active membership row exists (unassigned_at IS NULL). */
  isCaseMember: boolean;
  /** Membership role on this case, when a member. */
  caseRole: string | null;
  /** An access_request in GRANTED state whose expires_at is in the future. */
  activeBreakGlassId: string | null;
}
