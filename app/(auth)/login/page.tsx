import { redirect } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { AuthError } from 'next-auth';
import { signIn } from '@/auth';
import { auth } from '@/auth';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; callbackUrl?: string }>;
}) {
  const session = await auth();
  if (session?.user) redirect('/cases');

  const params = await searchParams;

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
            <h1 className="text-lg font-semibold tracking-tight">SAKSHYA</h1>
            <p className="text-xs text-muted-foreground">Evidence custody and case records</p>
          </div>
        </div>

        <Card>
          <CardContent className="pt-5">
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
