import { NextResponse } from 'next/server';
import type { User } from '@/types';
import { SEED_USERS } from '../seedData';

/** Route handlers touch storage and crypto, so they must never be prerendered. */
export const runtime = 'nodejs';

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, { status: 200, ...init });
}

export function created<T>(data: T) {
  return NextResponse.json(data, { status: 201 });
}

export function fail(status: number, message: string, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: message, ...extra }, { status });
}

/**
 * Resolves the acting officer.
 *
 * The demo authenticates against fixed personas carried in `x-rakshak-user`.
 * In deployment this is the only function that changes: it would validate the
 * Keycloak/OIDC bearer token and map claims onto the same User shape.
 */
export function actingUser(request: Request): User | null {
  const officerId = request.headers.get('x-rakshak-user');
  if (!officerId) return null;
  return SEED_USERS.find((user) => user.id === officerId) ?? null;
}

export function requireUser(request: Request): { user: User } | { response: NextResponse } {
  const user = actingUser(request);
  if (!user) {
    return { response: fail(401, 'Unauthenticated: no officer session presented.') };
  }
  return { user };
}

/** Wraps a handler so an unexpected fault returns JSON rather than an HTML error page. */
export async function handle<T>(work: () => Promise<T>): Promise<T | NextResponse> {
  try {
    return await work();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected server fault';
    return fail(500, message);
  }
}
