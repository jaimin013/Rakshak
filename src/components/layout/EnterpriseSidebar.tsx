'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Shield } from 'lucide-react';
import { NAV_GROUPS, NAV_ITEMS, isActivePath } from '@/lib/navigation';
import { StorageTierIndicator } from '../system/StorageTierIndicator';

export function EnterpriseSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <aside className="flex h-screen w-64 shrink-0 flex-col border-r border-gov-800 bg-gov-900">
      <div className="flex items-center gap-3 border-b border-gov-800 bg-gov-950/80 px-4 py-3.5">
        <div className="flex h-9 w-9 items-center justify-center rounded border border-gold-400/40 bg-gradient-to-br from-gold-500 to-amber-700 shadow-gov-glow">
          <Shield className="h-5 w-5 stroke-[2.5] text-gov-950" />
        </div>
        <div className="min-w-0">
          <h1 className="font-mono text-base font-extrabold tracking-wider text-slate-100">RAKSHAK</h1>
          <p className="truncate text-[11px] text-slate-400">Digital Evidence Platform</p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Primary">
        {NAV_GROUPS.map((group) => (
          <div key={group} className="mb-5 last:mb-0">
            <p className="px-3 pb-2 font-mono text-[10px] font-bold uppercase tracking-widest text-slate-500">
              {group}
            </p>
            <ul className="space-y-0.5">
              {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon;
                const active = isActivePath(pathname, item.href);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      className={`flex items-center gap-3 rounded-md px-3 py-2 text-[13px] transition-colors ${
                        active
                          ? 'border-l-2 border-gold-500 bg-gov-800 font-semibold text-gold-400'
                          : 'text-slate-300 hover:bg-gov-850 hover:text-slate-100'
                      }`}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-gold-400' : 'text-slate-500'}`} />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <StorageTierIndicator />
    </aside>
  );
}
