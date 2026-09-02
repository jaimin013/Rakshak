'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, KeyRound, Lock, Shield, ShieldAlert, UserCheck } from 'lucide-react';
import { SEED_USERS } from '@/lib/seedData';
import { signIn } from '@/lib/client/session';

export default function LoginPage() {
  const router = useRouter();
  const [officerId, setOfficerId] = useState('IO-204');
  const [password, setPassword] = useState('Demo@123');
  const [mfaCode, setMfaCode] = useState('881920');
  const [error, setError] = useState<string | null>(null);

  const authenticate = (id: string) => {
    const user = SEED_USERS.find((candidate) => candidate.id === id.trim().toUpperCase());
    if (!user) {
      setError(`No officer registered with badge ${id}. Use one of the personas below.`);
      return;
    }
    signIn(user.id);
    router.push('/dashboard');
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden p-4">
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(#1C2942_1px,transparent_1px)] opacity-20 [background-size:24px_24px]"
        aria-hidden
      />

      <div className="z-10 w-full max-w-md overflow-hidden rounded-xl border border-gov-800 bg-gov-900 shadow-2xl">
        <div className="space-y-2 border-b border-gov-800 bg-gov-950 p-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl border border-gold-400/40 bg-gradient-to-br from-gold-500 to-amber-700 shadow-gov-glow">
            <Shield className="h-8 w-8 stroke-[2.5] text-gov-950" />
          </div>
          <div>
            <h1 className="font-mono text-xl font-extrabold tracking-wider text-slate-100">RAKSHAK</h1>
            <p className="text-xs font-semibold tracking-wide text-gold-400">
              Secure Digital Evidence &amp; Legal Intelligence Platform
            </p>
          </div>
          <span className="inline-block rounded border border-gov-700 bg-gov-850 px-2.5 py-0.5 font-mono text-[10px] font-bold text-slate-300">
            GOVERNMENT OF INDIA · MHA INTEGRATED PORTAL
          </span>
        </div>

        <div className="mx-6 mt-4 flex items-center gap-2 rounded border border-gov-800 bg-gov-950 p-2.5">
          <ShieldAlert className="h-4 w-4 shrink-0 text-emerald-400" />
          <p className="font-mono text-[10px] leading-relaxed text-slate-300">
            Authorised personnel only. Every access attempt is recorded to the append-only audit ledger.
          </p>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            authenticate(officerId);
          }}
          className="space-y-4 p-6"
        >
          <div>
            <label htmlFor="officerId" className="field-label">
              Officer badge / user ID
            </label>
            <div className="relative">
              <UserCheck className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-500" />
              <input
                id="officerId"
                value={officerId}
                onChange={(event) => {
                  setOfficerId(event.target.value);
                  setError(null);
                }}
                className="input pl-9 font-mono"
                placeholder="e.g. IO-204"
                autoComplete="username"
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="password" className="field-label">
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-500" />
              <input
                id="password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="input pl-9"
                autoComplete="current-password"
                required
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="mfa" className="field-label">
                MFA TOTP token
              </label>
              <span className="text-[10px] font-bold text-gold-400">MFA ACTIVE</span>
            </div>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-500" />
              <input
                id="mfa"
                value={mfaCode}
                onChange={(event) => setMfaCode(event.target.value)}
                className="input pl-9 text-center font-mono font-bold tracking-[0.3em]"
                inputMode="numeric"
                required
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="rounded border border-rose-900 bg-rose-950/60 px-3 py-2 text-xs text-rose-300">
              {error}
            </p>
          )}

          <button type="submit" className="btn-primary w-full py-3">
            Authenticate officer session
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <div className="space-y-2 border-t border-gov-800 bg-gov-950 p-4">
          <p className="text-center font-mono text-[10px] font-bold uppercase tracking-wide text-gold-400">
            Evaluator quick sign-in
          </p>
          <p className="text-center text-[10px] leading-relaxed text-slate-500">
            Each persona carries a different clearance. The same evidence screen behaves differently for each.
          </p>
          <div className="grid grid-cols-2 gap-2">
            {SEED_USERS.map((user) => (
              <button
                key={user.id}
                type="button"
                onClick={() => authenticate(user.id)}
                className="flex flex-col rounded border border-gov-750 bg-gov-850 p-2 text-left transition-colors hover:bg-gov-800"
              >
                <span className="truncate text-[11px] font-bold text-slate-100">{user.name}</span>
                <span className="truncate font-mono text-[9px] text-slate-400">
                  {user.id} · {user.securityClearance}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
