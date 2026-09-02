'use client';

import Link from 'next/link';
import { Bell, LogOut, Search } from 'lucide-react';
import { RoleSwitcher } from '../common/RoleSwitcher';
import { useCurrentUser } from '@/lib/client/session';

interface HeaderBarProps {
  title: string;
  onOpenPalette: () => void;
  menuButton?: React.ReactNode;
}

export function HeaderBar({ title, onOpenPalette, menuButton }: HeaderBarProps) {
  const user = useCurrentUser();

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-gov-800 bg-gov-900 px-4 md:px-6">
      <div className="flex min-w-0 items-center gap-3">
        {menuButton}
        <h2 className="truncate font-mono text-[13px] font-bold uppercase tracking-tight text-slate-100">
          {title}
        </h2>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={onOpenPalette}
          className="hidden items-center gap-2 rounded-md border border-gov-700 bg-gov-850 px-3 py-1.5 text-xs text-slate-400 transition-colors hover:bg-gov-800 hover:text-slate-200 lg:flex"
        >
          <Search className="h-3.5 w-3.5" />
          <span>Search cases &amp; evidence</span>
          <kbd className="rounded border border-gov-700 bg-gov-950 px-1.5 py-0.5 font-mono text-[10px]">Ctrl K</kbd>
        </button>

        <Link
          href="/notifications"
          className="relative rounded-md border border-gov-700 bg-gov-850 p-2 text-slate-300 transition-colors hover:bg-gov-800"
          title="Notifications"
        >
          <Bell className="h-4 w-4" />
        </Link>

        <RoleSwitcher />

        <Link
          href="/login"
          className="rounded-md border border-gov-700 bg-gov-850 p-2 text-slate-400 transition-colors hover:bg-gov-800 hover:text-rose-400"
          title={`Sign out ${user.name}`}
        >
          <LogOut className="h-4 w-4" />
        </Link>
      </div>
    </header>
  );
}
