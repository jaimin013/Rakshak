import { getPlatformStatus } from '@/lib/server/bootstrap';
import { ok } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Which storage tiers are live. Drives the infrastructure panel in the UI. */
export async function GET() {
  return ok(await getPlatformStatus());
}
