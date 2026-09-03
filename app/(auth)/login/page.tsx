import { redirect } from 'next/navigation';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { AuthError } from 'next-auth';
import { signIn } from '@/auth';
import { auth } from '@/auth';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { PRODUCT_NAME, PRODUCT_TAGLINE } from '@/lib/brand';

/** Matches the provider selection in auth.ts. */
function keycloakConfigured(): boolean {
  return (
    (process.env.AUTH_PROVIDER ?? 'keycloak') === 'keycloak' &&
    Boolean(process.env.KEYCLOAK_ISSUER)
  );
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; callbackUrl?: string }>;
}) {
  const session = await auth();
  if (session?.user) redirect('/cases');

  const params = await searchParams;
  const viaKeycloak = keycloakConfigured();

  async function signInWithKeycloak(): Promise<void> {
    'use server';
    await signIn('keycloak', { redirectTo: '/cases' });
  }

  async function authenticate(formData: FormData): Promise<void> {
    'use server';
    const callbackUrl = String(formData.get('callbackUrl') || '/cases');
    try {
      await signIn('credentials', {
        email: String(formData.get('email') ?? ''),
        password: String(formData.get('password') ?? ''),
        redirectTo: callbackUrl,
      });
    } catch (error) {
      if (error instanceof AuthError) {
        // One message for every failure mode. Distinguishing "no such account"
        // from "wrong password" turns the login form into a user directory.
        redirect(`/login?error=1&callbackUrl=${encodeURIComponent(callbackUrl)}`);
      }
      throw error;
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-6 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex items-center gap-3">
          <ShieldCheck className="h-6 w-6 text-primary" aria-hidden />
          <div>
            <h1 className="text-lg font-semibold tracking-tight">{PRODUCT_NAME}</h1>
            <p className="text-xs text-muted-foreground">{PRODUCT_TAGLINE}</p>
          </div>
        </div>

        <Card>
          <CardContent className="pt-5">
            {viaKeycloak ? (
              <form action={signInWithKeycloak} className="flex flex-col gap-3">
                <p className="text-sm text-muted-foreground">
                  Sign in with your departmental account.
                </p>
                {params.error ? (
                  <p role="alert" className="text-sm text-breached">
                    Sign-in was not accepted. Your account must also exist in {PRODUCT_NAME} and be
                    active — an identity provider alone does not grant access to case records.
                  </p>
                ) : null}
                <Button type="submit">
                  <KeyRound className="h-4 w-4" aria-hidden />
                  Continue with departmental SSO
                </Button>
              </form>
            ) : (
            <form action={authenticate} className="flex flex-col gap-4">
              <input type="hidden" name="callbackUrl" value={params.callbackUrl ?? '/cases'} />
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="email">Official email</Label>
                <Input id="email" name="email" type="email" autoComplete="username" required />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </div>

              {params.error ? (
                <p role="alert" className="text-sm text-breached">
                  Those credentials were not accepted.
                </p>
              ) : null}

              <Button type="submit" className="mt-1">
                Sign in
              </Button>
            </form>
            )}
          </CardContent>
        </Card>

        <p className="mt-6 text-xs leading-relaxed text-muted-foreground">
          Every sign-in, view and download is recorded against your name in a tamper-evident audit
          log. Access is limited to the cases you are assigned to and to your clearance level.
        </p>
      </div>
    </main>
  );
}
