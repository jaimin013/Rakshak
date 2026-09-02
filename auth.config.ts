import type { NextAuthConfig } from 'next-auth';

/**
 * The edge-safe half of the Auth.js configuration.
 *
 * `middleware.ts` runs on the edge runtime and cannot import `pg` or `bcryptjs`,
 * so the provider list (which needs both) lives in `auth.ts` and only this
 * portion is shared. Auth.js documents this split; it is not optional.
 */
export const authConfig = {
  pages: { signIn: '/login' },
  session: { strategy: 'jwt', maxAge: 8 * 60 * 60 },
  trustHost: true,
  callbacks: {
    // Only claims that never change during a session belong in the token.
    // Clearance and case membership are deliberately absent: they are read
    // from the database at decision time, so revoking access takes effect on
    // the next request rather than when the token happens to expire.
    jwt({ token, user }) {
      if (user?.id) token.sub = user.id;
      return token;
    },
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    },
    authorized({ auth }) {
      return Boolean(auth?.user);
    },
  },
  providers: [],
} satisfies NextAuthConfig;
