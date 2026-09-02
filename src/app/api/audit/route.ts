import { getRepository } from '@/lib/server/bootstrap';
import { created, fail, ok, requireUser } from '@/lib/server/http';
import type { AuditAction, AuditEvent } from '@/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Newest first for display; the stored chain itself is append-only oldest-first. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const limit = Number(url.searchParams.get('limit') ?? 200);

  const repository = await getRepository();
  const events = await repository.listAuditEvents();

  return ok({
    total: events.length,
    events: events.slice(-limit).reverse(),
  });
}

/**
 * Records an audit event raised by the client — break-glass invocations and
 * access-request decisions. The hash link is computed server-side, so a client
 * cannot forge an entry's position in the chain.
 */
export async function POST(request: Request) {
  const auth = requireUser(request);
  if ('response' in auth) return auth.response;

  const body = await request.json().catch(() => ({}));
  const action = body?.action as AuditAction | undefined;
  const details = typeof body?.details === 'string' ? body.details : '';

  if (!action || !details) return fail(400, 'Both action and details are required.');

  const repository = await getRepository();
  const event = await repository.recordAudit({
    user: auth.user,
    action,
    targetId: String(body?.targetId ?? 'SYSTEM'),
    targetType: (body?.targetType as AuditEvent['targetType']) ?? 'SYSTEM',
    result: (body?.result as AuditEvent['result']) ?? 'SUCCESS',
    caseId: body?.caseId ? String(body.caseId) : undefined,
    details,
  });

  return created(event);
}
