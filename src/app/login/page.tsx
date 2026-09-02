'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { authStore } from '@/lib/services/authStore';
import { SEED_USERS } from '@/lib/seedData';
import { Shield, Lock, UserCheck, ShieldAlert, KeyRound, ArrowRight } from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const [officerId, setOfficerId] = useState('IO-204');
  const [password, setPassword] = useState('Demo@123');
  const [mfaCode, setMfaCode] = useState('881920');

  const handleLogin = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const user = SEED_USERS.find(u => u.id === officerId) || SEED_USERS[0];
    authStore.setCurrentUser(user);
    router.push('/dashboard');
  };

  const handleQuickLogin = (userId: string) => {
    const user = SEED_USERS.find(u => u.id === userId) || SEED_USERS[0];
    authStore.setCurrentUser(user);
    router.push('/dashboard');
  };

  return (
    <div className="min-h-screen bg-gov-950 flex flex-col justify-center items-center p-4 relative overflow-hidden select-none">
      {/* Subtle Background Pattern Accent */}
      <div className="absolute inset-0 bg-[radial-gradient(#1C2942_1px,transparent_1px)] [background-size:24px_24px] opacity-20 pointer-events-none"></div>

      <div className="w-full max-w-md bg-gov-900 border border-gov-800 rounded-xl shadow-2xl overflow-hidden z-10">
        {/* Brand Header */}
        <div className="p-6 bg-gov-950 border-b border-gov-800 text-center space-y-2">
          <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-gold-500 to-amber-700 mx-auto flex items-center justify-center shadow-gov-glow border border-gold-400/40">
            <Shield className="w-8 h-8 text-gov-950 stroke-[2.5]" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold tracking-wider text-slate-100 font-mono">RAKSHAK</h1>
            <p className="text-xs text-gold-400 font-semibold tracking-wide">
              Secure Digital Evidence & Legal Intelligence Platform
            </p>
          </div>
          <div className="pt-1">
            <span className="text-[10px] font-mono font-bold px-2.5 py-0.5 bg-gov-850 text-slate-300 border border-gov-700 rounded">
              GOVERNMENT OF INDIA • MHA INTEGRATED PORTAL
            </span>
          </div>
        </div>

        {/* Security Warning Notice */}
        <div className="mx-6 mt-4 p-2.5 bg-gov-950 border border-gov-800 rounded text-[11px] text-slate-300 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="font-mono text-[10px] text-slate-300">
            Authorized personnel only. All access attempts are monitored, audited, and logged to central ledger.
          </span>
        </div>

        {/* Login Form */}
        <form onSubmit={handleLogin} className="p-6 space-y-4 text-xs font-mono">
          <div>
            <label className="block text-slate-300 mb-1 font-bold">OFFICER BADGE / USER ID</label>
            <div className="relative">
              <input
                type="text"
                value={officerId}
                onChange={(e) => setOfficerId(e.target.value)}
                className="w-full bg-gov-950 border border-gov-750 text-slate-100 rounded px-3 py-2.5 pl-9 focus:border-gold-500 outline-none"
                placeholder="e.g. IO-204"
                required
              />
              <UserCheck className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            </div>
          </div>

          <div>
            <label className="block text-slate-300 mb-1 font-bold">PASSWORD</label>
            <div className="relative">
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-gov-950 border border-gov-750 text-slate-100 rounded px-3 py-2.5 pl-9 focus:border-gold-500 outline-none"
                required
              />
              <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-slate-300 mb-1">
              <label className="font-bold">MFA TOTP TOKEN (REQUIRED)</label>
              <span className="text-[10px] text-gold-400 font-bold">MFA ACTIVE ✓</span>
            </div>
            <div className="relative">
              <input
                type="text"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                className="w-full bg-gov-950 border border-gov-750 text-slate-100 rounded px-3 py-2.5 pl-9 focus:border-gold-500 outline-none tracking-widest text-center font-bold"
                required
              />
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            </div>
          </div>

          <button
            type="submit"
            className="w-full py-3 bg-gold-500 hover:bg-gold-600 text-gov-950 font-bold text-xs rounded transition-colors flex items-center justify-center gap-2 shadow-lg"
          >
            Authenticate Officer Session
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        {/* 1-Click Quick Demo Login Shortcuts for Hackathon Presentation */}
        <div className="p-4 bg-gov-950 border-t border-gov-800 space-y-2">
          <span className="text-[10px] font-mono font-bold text-gold-400 uppercase block text-center">
            Quick Persona Authentication (Evaluator Demo Mode)
          </span>
          <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
            {SEED_USERS.map((user) => (
              <button
                key={user.id}
                onClick={() => handleQuickLogin(user.id)}
                className="p-2 bg-gov-850 hover:bg-gov-800 border border-gov-750 rounded text-left text-slate-200 truncate flex flex-col transition-colors"
              >
                <span className="font-bold text-slate-100 truncate">{user.name}</span>
                <span className="text-[9px] text-slate-400 truncate">{user.roleTitle} ({user.id})</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
