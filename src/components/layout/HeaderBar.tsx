'use client';

import React, { useState, useEffect } from 'react';
import { RoleSwitcher } from '../common/RoleSwitcher';
import { authStore } from '@/lib/services/authStore';
import { User } from '@/types';
import { Bell, ShieldCheck, Search, LogOut } from 'lucide-react';
import Link from 'next/link';

export const HeaderBar: React.FC<{ title?: string }> = ({ title = 'Operational Command Dashboard' }) => {
  const [user, setUser] = useState<User>(authStore.getCurrentUser());

  useEffect(() => {
    const unsub = authStore.subscribe(() => {
      setUser(authStore.getCurrentUser());
    });
    return unsub;
  }, []);

  return (
    <header className="h-14 bg-gov-900 border-b border-gov-800 px-6 flex items-center justify-between sticky top-0 z-20 shadow-md">
      {/* Page Title & Department Context */}
      <div className="flex items-center gap-4">
        <h2 className="text-sm font-bold tracking-tight text-slate-100 uppercase font-mono">
          {title}
        </h2>
        <div className="hidden md:flex items-center gap-2 px-2.5 py-0.5 rounded bg-gov-850 border border-gov-750 text-[11px] font-mono text-slate-300">
          <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
          <span>{user.department}</span>
        </div>
      </div>

      {/* Header Actions */}
      <div className="flex items-center gap-3">
        {/* Global Search Quick Link */}
        <Link
          href="/search"
          className="hidden lg:flex items-center gap-2 px-3 py-1.5 bg-gov-850 hover:bg-gov-800 border border-gov-700 rounded text-xs text-slate-300 transition-colors"
        >
          <Search className="w-3.5 h-3.5 text-slate-400" />
          <span>Search Evidence & Cases...</span>
          <kbd className="text-[10px] font-mono bg-gov-950 px-1.5 py-0.5 rounded border border-gov-700 text-slate-400">
            Ctrl+K
          </kbd>
        </Link>

        {/* Notifications Icon */}
        <Link
          href="/notifications"
          className="p-2 bg-gov-850 hover:bg-gov-800 border border-gov-700 rounded relative text-slate-300 transition-colors"
          title="Notifications"
        >
          <Bell className="w-4 h-4" />
          <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center border border-gov-900">
            3
          </span>
        </Link>

        {/* Role Switcher */}
        <RoleSwitcher />

        {/* Logout / Re-authenticate link */}
        <Link
          href="/login"
          className="p-2 bg-gov-850 hover:bg-gov-800 border border-gov-700 rounded text-slate-400 hover:text-rose-400 transition-colors"
          title="Sign Out / Change Officer Session"
        >
          <LogOut className="w-4 h-4" />
        </Link>
      </div>
    </header>
  );
};
