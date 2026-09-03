import { NextResponse } from 'next/server';
import { checkHealth } from '@/lib/health';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Reports every dependency separately. A single boolean would hide the case
 * this project cares about most: MinIO up but its Object Lock configuration
 * missing, which looks healthy and quietly voids invariant 1.
 */
export async function GET(): Promise<NextResponse> {
  const report = await checkHealth();

  // An inconsistent address is not a dependency failure, but it does mean
  // sign-in is broken, so it must not read as healthy.
  const status = report.addresses.consistent ? report.status : 'degraded';

  return NextResponse.json({ ...report, status }, {
    status: report.status === 'down' ? 503 : 200,
    headers: { 'cache-control': 'no-store' },
  });
}
