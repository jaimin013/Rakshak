import 'server-only';
import { headers } from 'next/headers';
import { auth } from '@/auth';
import { db } from '@/db';
import { loadActor } from '@/lib/authz';
import type { Actor } from '@/lib/authz/types';

export class UnauthenticatedError extends Error {
  constructor() {
    super('Not signed in');
    this.name = 'UnauthenticatedError';
  }
}

/**
 * Resolves the signed-in user to a full `Actor` by reading the database, not
 * the token.
 *
 * The session token carries only a user id. Clearance, organisation and account
 * status are read fresh on every request, so revoking a clearance or
 * deactivating an account takes effect immediately rather than whenever the
 * holder's eight-hour token happens to expire.
 */
export async function requireActor(): Promise<Actor> {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) throw new UnauthenticatedError();

  const actor = await loadActor(db, userId);
  if (!actor) throw new UnauthenticatedError();
  return actor;
}

export async function currentActor(): Promise<Actor | null> {
  try {
    return await requireActor();
  } catch {
    return null;
  }
}

/** Request attribution for the audit log. */
export async function requestContext(): Promise<{ ip: string | null; userAgent: string | null }> {
  const headerList = await headers();
  const forwarded = headerList.get('x-forwarded-for');
  return {
    ip: forwarded?.split(',')[0]?.trim() ?? headerList.get('x-real-ip') ?? null,
    userAgent: headerList.get('user-agent'),
  };
}
