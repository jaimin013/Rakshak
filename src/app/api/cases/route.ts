import { getRepository } from '@/lib/server/bootstrap';
import { ok } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const repository = await getRepository();
  return ok({ cases: await repository.listCases() });
}
