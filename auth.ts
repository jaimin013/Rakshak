import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { compare } from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { authConfig } from './auth.config';
import { db } from '@/db';
import { users } from '@/db/schema';
import { writeAuditEvent } from '@/lib/audit/write';

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

/**
 * Credentials for the MVP. Phase 7 replaces this provider with Keycloak OIDC —
 * the rest of the system reads `session.user.id` and nothing else, so that swap
 * touches this file and no other.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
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
        const hash = user?.passwordHash ?? DUMMY_HASH;
        const passwordMatches = await compare(parsed.data.password, hash);

        if (!user || !passwordMatches || !user.isActive) {
          await recordFailedLogin(parsed.data.email, user?.id ?? null);
          return null;
        }

        await db.transaction(async (tx) => {
          await writeAuditEvent(tx, {
            actorId: user.id,
            action: 'LOGIN',
            resourceType: 'USER',
            resourceId: user.id,
            caseId: null,
            ip: null,
            userAgent: null,
            reason: null,
            payload: { method: 'credentials' },
          });
        });

        return { id: user.id, email: user.email, name: user.name };
      },
    }),
  ],
});

/** bcrypt hash of a value no one will guess; used only to equalise timing. */
const DUMMY_HASH = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

async function recordFailedLogin(email: string, userId: string | null): Promise<void> {
  await db.transaction(async (tx) => {
    await writeAuditEvent(tx, {
      actorId: userId,
      action: 'ACCESS_DENIED',
      resourceType: 'USER',
      resourceId: userId,
      caseId: null,
      ip: null,
      userAgent: null,
      reason: 'INVALID_CREDENTIALS',
      // The address is recorded because a brute-force pattern against one
      // account is the thing an auditor needs to see. The password is not.
      payload: { email, method: 'credentials' },
    });
  });
}
