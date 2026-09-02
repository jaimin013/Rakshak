import { getRepository } from '@/lib/server/bootstrap';
import { ok } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Recomputes every audit hash from the genesis block forward. Any edited,
 * removed or reordered record breaks the chain and is reported with its index.
 */
export async function POST() {
  const repository = await getRepository();
  return ok(await repository.verifyAuditChain());
}
