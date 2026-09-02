import { signNewCheckpoint } from '@/lib/audit/checkpoint';
import { eventsAwaitingCheckpoint } from '@/lib/audit/checkpoint';
import type { Database } from '@/db/types';

/**
 * Signs a checkpoint every N events, or on each scheduled run — whichever comes
 * first. Both bounds matter: the count keeps a busy log from drifting far ahead
 * of its last attestation, and the schedule ensures a quiet log still gets a
 * signed timestamp, which is what dates the events it contains.
 */
export async function runMerkleCheckpoint(
  database: Database,
  options: { everyNEvents: number; force?: boolean },
): Promise<{ signed: boolean; detail: string }> {
  const pending = await eventsAwaitingCheckpoint(database);

  if (!options.force && pending === 0) {
    return { signed: false, detail: 'no new events since the last checkpoint' };
  }

  const result = await signNewCheckpoint(database);
  return {
    signed: result.created,
    detail: result.created
      ? `checkpoint at tree size ${result.treeSize}, root ${result.rootHash.slice(0, 16)}… (${result.reason})`
      : result.reason,
  };
}
