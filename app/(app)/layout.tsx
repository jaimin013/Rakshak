import Link from 'next/link';
import { redirect } from 'next/navigation';
import { FileSearch, FolderOpen, KeyRound, ScrollText, ShieldCheck } from 'lucide-react';
import { auth, signOut } from '@/auth';
import { db } from '@/db';
import { users, organizations } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { clearanceLabel } from '@/lib/authz/classification';
import { PRODUCT_NAME } from '@/lib/brand';
import { Button } from '@/components/ui/button';

const NAV = [
  { href: '/cases', label: 'Cases', icon: FolderOpen },
  { href: '/search', label: 'Search', icon: FileSearch },
  { href: '/audit', label: 'Audit log', icon: ScrollText },
  { href: '/access-requests', label: 'Break-glass', icon: KeyRound },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user?.id) redirect('/login');

  const [profile] = await db
    .select({
      name: users.name,
      rank: users.rank,
      clearanceLevel: users.clearanceLevel,
      org: organizations.name,
    })
    .from(users)
    .innerJoin(organizations, eq(users.orgId, organizations.id))
    .where(eq(users.id, session.user.id))
    .limit(1);

  if (!profile) redirect('/login');

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-6">
          <Link href="/cases" className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" aria-hidden />
            <span className="font-semibold tracking-tight">{PRODUCT_NAME}</span>
          </Link>

          <nav className="flex items-center gap-1">
            {NAV.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className="flex items-center gap-1.5 rounded px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <Icon className="h-4 w-4" aria-hidden />
                {label}
              </Link>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-4">
            <div className="text-right text-xs leading-tight">
              <div className="font-medium">
                {profile.rank} {profile.name}
              </div>
              <div className="text-muted-foreground">
                {profile.org} · clearance {clearanceLabel(profile.clearanceLevel)}
              </div>
            </div>
            <form
              action={async () => {
                'use server';
                await signOut({ redirectTo: '/login' });
              }}
            >
              <Button type="submit" variant="ghost" size="sm">
                Sign out
              </Button>
            </form>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">{children}</div>
    </div>
  );
}
