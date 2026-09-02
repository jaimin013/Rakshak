import { AppShell } from '@/components/layout/AppShell';

/**
 * Shell for every authenticated route.
 *
 * The sidebar and header live here rather than inside each page, so navigating
 * between routes swaps only the page body — no remount, no lost scroll position
 * and no repeated work.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
