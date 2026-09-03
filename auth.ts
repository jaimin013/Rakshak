import NextAuth, { type NextAuthConfig } from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import Keycloak from 'next-auth/providers/keycloak';
import { compare } from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { authConfig } from './auth.config';
import { db } from '@/db';
import { users } from '@/db/schema';
import { writeAuditEvent } from '@/lib/audit/write';

/**
 * Authentication.
 *
 * Keycloak OIDC in the deployed configuration, credentials as a fallback for
 * local work without the identity provider running. `AUTH_PROVIDER` selects;
 * the default is keycloak.
 *
 * The swap is confined to this file because nothing downstream reads anything
 * but `session.user.id`. Clearance, organisation, case membership and account
 * status are read from the database on every request (see lib/auth/session.ts),
 * which is what keeps the boundary honest:
 *
 *   Keycloak answers "who is this?"
 *   SAKSHYA answers "what may they see?"
 *
 * Deliberately not delegating authorisation to Keycloak roles. Clearance and
 * case membership change during an investigation and must take effect on the
 * next request, not when a token expires — and `case_members` is the record a
 * court would be shown, not a claim inside a JWT nobody kept.
 */

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

/** bcrypt hash of a value no one will guess; used only to equalise timing. */
const DUMMY_HASH = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

function keycloakConfigured(): boolean {
  return (process.env.AUTH_PROVIDER ?? 'keycloak') === 'keycloak' && Boolean(process.env.KEYCLOAK_ISSUER);
}

const providers: NextAuthConfig['providers'] = keycloakConfigured()
  ? [
      Keycloak({
        clientId: process.env.KEYCLOAK_CLIENT_ID ?? 'sakshya-web',
        clientSecret: process.env.KEYCLOAK_CLIENT_SECRET ?? '',
        issuer: process.env.KEYCLOAK_ISSUER,
      }),
    ]
  : [
      Credentials({
        credentials: { email: {}, password: {} },
        async authorize(raw) {
          const parsed = credentialsSchema.safeParse(raw);
          if (!parsed.success) return null;

          const [user] = await db
            .select({
              id: users.id,
              email: users.email,
              name: users.name,
              passwordHash: users.passwordHash,
              isActive: users.isActive,
            })
            .from(users)
            .where(eq(users.email, parsed.data.email.toLowerCase()))
            .limit(1);

          // Compare against a dummy hash when the user is unknown, so a missing
          // account and a wrong password take the same time to answer.
          const passwordMatches = await compare(
            parsed.data.password,
            user?.passwordHash ?? DUMMY_HASH,
          );

          if (!user || !passwordMatches || !user.isActive) {
            await recordFailedLogin(parsed.data.email, user?.id ?? null);
            return null;
          }

          return { id: user.id, email: user.email, name: user.name };
        },
      }),
    ];

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers,
  callbacks: {
    ...authConfig.callbacks,

    /**
     * Maps the external identity onto a SAKSHYA user.
     *
     * An OIDC subject is meaningless to the rest of this system: every audit
     * row, case membership and custody event references `users.id`. So the
     * account is resolved by email, and a Keycloak user with no matching
     * SAKSHYA record is refused rather than silently created — an identity
     * provider must not be able to conjure a user into the evidence system.
     */
    async signIn({ user, account }) {
      if (account?.provider !== 'keycloak') return true;

      const email = user.email?.toLowerCase();
      if (!email) return false;

      const [record] = await db
        .select({ id: users.id, isActive: users.isActive })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      if (!record || !record.isActive) {
        await recordFailedLogin(email, record?.id ?? null, 'NO_SAKSHYA_ACCOUNT');
        return false;
      }

      // Carry the internal id, so `jwt` can put it on the token.
      user.id = record.id;
      return true;
    },

    async jwt({ token, user, account }) {
      if (user?.id) token.sub = user.id;

      // Login is audited here rather than in `authorize`, so both providers
      // produce the same record and neither can sign a user in unrecorded.
      if (account && token.sub) {
        await recordLogin(token.sub, account.provider);
      }
      return token;
    },
  },
});

async function recordLogin(userId: string, provider: string): Promise<void> {
  await db.transaction(async (tx) => {
    await writeAuditEvent(tx, {
      actorId: userId,
      action: 'LOGIN',
      resourceType: 'USER',
      resourceId: userId,
      caseId: null,
      ip: null,
      userAgent: null,
      reason: null,
      payload: { method: provider },
    });
  });
}

async function recordFailedLogin(
  email: string,
  userId: string | null,
  reason = 'INVALID_CREDENTIALS',
): Promise<void> {
  await db.transaction(async (tx) => {
    await writeAuditEvent(tx, {
      actorId: userId,
      action: 'ACCESS_DENIED',
      resourceType: 'USER',
      resourceId: userId,
      caseId: null,
      ip: null,
      userAgent: null,
      reason,
      // The address is recorded because a brute-force pattern against one
      // account is what an auditor needs to see. The password is not.
      payload: { email },
    });
  });
}
