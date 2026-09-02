'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, ChevronDown, Shield, UserCheck } from 'lucide-react';
import { SEED_USERS } from '@/lib/seedData';
import { signIn, useCurrentUser } from '@/lib/client/session';

/**
 * Identity switcher. Changing the persona changes the officer id sent on every
 * API call, so authorisation is re-evaluated server-side on the next request —
 * the switch is a real change of identity, not a client-side pretence.
 */
export function RoleSwitcher() {
  const currentUser = useCurrentUser();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const select = (officerId: string) => {
    signIn(officerId);
    setOpen(false);
    // Re-fetch the current screen under the new identity.
    router.refresh();
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className="flex items-center gap-2 rounded-md border border-gov-700 bg-gov-850 px-3 py-1.5 text-slate-200 transition-colors hover:bg-gov-800"
      >
        <Shield className="h-3.5 w-3.5 shrink-0 text-gold-400" />
        <span className="hidden flex-col text-left sm:flex">
          <span className="text-xs font-semibold leading-tight text-slate-100">{currentUser.name}</span>
          <span className="font-mono text-[10px] leading-tight text-slate-400">
            {currentUser.roleTitle} · {currentUser.id}
          </span>
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
      </button>

      {open && (
        <div
          className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-lg border border-gov-700 bg-gov-900 shadow-2xl"
          role="listbox"
        >
          <div className="flex items-center justify-between border-b border-gov-800 bg-gov-950 px-3 py-2.5">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-gold-400">
              <UserCheck className="h-4 w-4" />
              Switch identity
            </span>
            <span className="rounded bg-gov-800 px-2 py-0.5 font-mono text-[10px] text-slate-400">RBAC live</span>
          </div>

          <ul className="max-h-96 divide-y divide-gov-800/60 overflow-y-auto">
            {SEED_USERS.map((user) => {
              const selected = user.id === currentUser.id;
              return (
                <li key={user.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => select(user.id)}
                    className={`flex w-full items-start justify-between gap-2 p-3 text-left transition-colors hover:bg-gov-850 ${
                      selected ? 'border-l-4 border-gold-500 bg-gov-850/90' : ''
                    }`}
                  >
                    <span className="min-w-0 space-y-0.5">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-xs font-bold text-slate-100">{user.name}</span>
                        <span className="shrink-0 rounded bg-gov-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                          {user.id}
                        </span>
                      </span>
                      <span className="block text-[11px] text-slate-300">{user.roleTitle}</span>
                      <span className="block text-[10px] text-slate-500">
                        {user.department} · {user.securityClearance}
                      </span>
                    </span>
                    {selected && <Check className="mt-0.5 h-4 w-4 shrink-0 text-gold-400" />}
                  </button>
                </li>
              );
            })}
          </ul>

          <p className="border-t border-gov-800 bg-gov-950/80 px-3 py-2 text-center text-[10px] leading-relaxed text-slate-400">
            Authorisation is re-evaluated on the server for every request under the selected identity.
          </p>
        </div>
      )}
    </div>
  );
}
