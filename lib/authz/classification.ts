/**
 * Classification and clearance share one 0..4 scale, so the whole sensitivity
 * rule is `classificationLevel(doc) <= user.clearanceLevel`.
 *
 * The ordering here matches the `classification` enum in db/schema.ts and the
 * `users_clearance_level_range` CHECK constraint. If you reorder the enum you
 * must reorder this, and the policy tests will tell you if you forget.
 */
export const CLASSIFICATIONS = [
  'PUBLIC',
  'INTERNAL',
  'CONFIDENTIAL',
  'RESTRICTED',
  'PROTECTED_WITNESS',
] as const;

export type Classification = (typeof CLASSIFICATIONS)[number];

export const MIN_CLEARANCE = 0;
export const MAX_CLEARANCE = CLASSIFICATIONS.length - 1;

export function classificationLevel(classification: Classification): number {
  return CLASSIFICATIONS.indexOf(classification);
}

export function clears(clearanceLevel: number, classification: Classification): boolean {
  return clearanceLevel >= classificationLevel(classification);
}

/** For denial messages: "your clearance is 2 (CONFIDENTIAL)". */
export function clearanceLabel(clearanceLevel: number): string {
  const name = CLASSIFICATIONS[clearanceLevel];
  return name ? `${clearanceLevel} (${name})` : String(clearanceLevel);
}
