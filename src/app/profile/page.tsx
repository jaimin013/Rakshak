'use client';

import React, { useState, useEffect } from 'react';
import { EnterpriseSidebar } from '@/components/layout/EnterpriseSidebar';
import { HeaderBar } from '@/components/layout/HeaderBar';
import { authStore } from '@/lib/services/authStore';
import { User } from '@/types';
import { UserCheck, Shield, KeyRound, Lock, Award, Mail, Building2 } from 'lucide-react';
import { ClassificationBadge } from '@/components/common/SecurityBadge';

export default function ProfilePage() {
  const [user, setUser] = useState<User>(authStore.getCurrentUser());

  useEffect(() => {
    setUser(authStore.getCurrentUser());
    const unsub = authStore.subscribe(() => {
      setUser(authStore.getCurrentUser());
    });
    return unsub;
  }, []);

  return (
    <div className="flex h-screen bg-gov-950 text-slate-100 overflow-hidden font-sans">
      <EnterpriseSidebar />

      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <HeaderBar title="Officer Security Identity & Profile" />

        <main className="p-6 space-y-6">
          <div className="bg-gov-900 border border-gov-800 rounded-lg p-6 space-y-6 shadow-xl max-w-3xl font-mono text-xs">
            <div className="flex items-center gap-4 border-b border-gov-800 pb-5">
              <div className="w-16 h-16 rounded-full bg-gov-950 border-2 border-gold-500 flex items-center justify-center text-gold-400 text-xl font-bold">
                {user.id}
              </div>
              <div>
                <h1 className="text-lg font-bold text-slate-100 font-sans">{user.name}</h1>
                <p className="text-gold-400 font-semibold">{user.roleTitle}</p>
                <p className="text-slate-400 text-[11px] mt-0.5">{user.department}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="bg-gov-950 p-3 rounded border border-gov-800 space-y-1">
                <span className="text-slate-400 text-[10px] uppercase block">Badge / Officer ID</span>
                <span className="font-bold text-slate-100 text-sm">{user.badgeNumber}</span>
              </div>

              <div className="bg-gov-950 p-3 rounded border border-gov-800 space-y-1">
                <span className="text-slate-400 text-[10px] uppercase block">Security Clearance</span>
                <ClassificationBadge classification={user.securityClearance} />
              </div>

              <div className="bg-gov-950 p-3 rounded border border-gov-800 space-y-1">
                <span className="text-slate-400 text-[10px] uppercase block">Government Email</span>
                <span className="font-semibold text-slate-200">{user.email}</span>
              </div>

              <div className="bg-gov-950 p-3 rounded border border-gov-800 space-y-1">
                <span className="text-slate-400 text-[10px] uppercase block">PKI Digital Certificate</span>
                <span className="font-bold text-emerald-400">NIC-CERT-99014-GJ (VALID ✓)</span>
              </div>
            </div>

            <div className="bg-gov-950 p-4 rounded border border-gov-800 space-y-2">
              <span className="text-gold-400 font-bold uppercase block">Assigned Investigation Workspaces</span>
              <div className="flex flex-wrap gap-2 pt-1">
                {user.assignedCases.length > 0 ? (
                  user.assignedCases.map(cId => (
                    <span key={cId} className="px-2.5 py-1 bg-gov-900 border border-gov-750 text-slate-200 rounded">
                      {cId}
                    </span>
                  ))
                ) : (
                  <span className="text-slate-400 italic">All Department Cases (Supervisory Audit Clearance)</span>
                )}
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
