import NextAuth from 'next-auth';
import { authConfig } from './auth.config';

export const { auth: middleware } = NextAuth(authConfig);

export const config = {
  /**
   * Everything except static assets, the auth endpoints themselves, and the two
   * deliberately public routes:
   *   /api/verify/*  integrity verification, which must be checkable by anyone
   *                  holding a document — it returns a hash comparison, never
   *                  document content
   *   /api/health    liveness for the orchestrator
   */
  matcher: [
    '/((?!api/auth|api/verify|api/health|login|verify|_next/static|_next/image|favicon.ico).*)',
  ],
};
