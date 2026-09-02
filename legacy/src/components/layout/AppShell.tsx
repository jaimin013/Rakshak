'use client';

import { useState } from 'react';
import { usePathname } from 'next/navigation';
import { Menu } from 'lucide-react';
import { EnterpriseSidebar } from './EnterpriseSidebar';
import { HeaderBar } from './HeaderBar';
import { CommandPalette } from '../system/CommandPalette';
import { titleForPath } from '@/lib/navigation';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [navOpen, setNavOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  return (
    <div className="flex h-screen overflow-hidden bg-gov-950 text-slate-100">
      {/* Off-canvas on small screens, permanent from lg up. */}
      <div
        className={`fixed inset-0 z-40 bg-gov-950/80 backdrop-blur-sm lg:hidden ${navOpen ? '' : 'hidden'}`}
        onClick={() => setNavOpen(false)}
        aria-hidden
      />
      <div
        className={`fixed inset-y-0 left-0 z-50 transition-transform lg:static lg:translate-x-0 ${
          navOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <EnterpriseSidebar onNavigate={() => setNavOpen(false)} />
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <HeaderBar
          title={titleForPath(pathname)}
          onOpenPalette={() => setPaletteOpen(true)}
          menuButton={
            <button
              type="button"
              onClick={() => setNavOpen(true)}
              className="rounded-md border border-gov-700 bg-gov-850 p-2 text-slate-300 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
          }
        />

        <main className="flex-1 overflow-y-auto p-5 md:p-6">
          <div className="mx-auto w-full max-w-[1600px] space-y-6">{children}</div>
        </main>
      </div>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </div>
  );
}
