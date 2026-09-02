'use client';

import React, { useState, useEffect } from 'react';
import { EnterpriseSidebar } from '@/components/layout/EnterpriseSidebar';
import { HeaderBar } from '@/components/layout/HeaderBar';
import { authStore } from '@/lib/services/authStore';
import { SEED_CASES, SEED_DOCUMENTS, SEED_AUDIT_EVENTS } from '@/lib/seedData';
import { User, Case } from '@/types';
import Link from 'next/link';
import { 
  FolderKanban, 
  FileText, 
  ShieldCheck, 
  Clock, 
  AlertTriangle, 
  Activity, 
  ChevronRight, 
  Lock, 
  Share2, 
  FileCheck,
  ShieldAlert,
  ArrowUpRight
} from 'lucide-react';
import { IntegrityBadge, ClassificationBadge } from '@/components/common/SecurityBadge';

export default function DashboardPage() {
  const [currentUser, setCurrentUser] = useState<User>(authStore.getCurrentUser());

  useEffect(() => {
    const unsub = authStore.subscribe(() => {
      setCurrentUser(authStore.getCurrentUser());
    });
    return unsub;
  }, []);

  const activeCasesCount = SEED_CASES.filter(c => c.status === 'ACTIVE').length;
  const totalDocsCount = SEED_DOCUMENTS.length;
  const verifiedDocsCount = SEED_DOCUMENTS.filter(d => d.integrityStatus === 'VERIFIED').length;
  const auditEvents = SEED_AUDIT_EVENTS.slice(0, 5);

  return (
    <div className="flex h-screen bg-gov-950 text-slate-100 overflow-hidden font-sans">
      <EnterpriseSidebar />

      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <HeaderBar title="Operational Command Dashboard" />

        <main className="p-6 space-y-6">
          {/* Welcome Operational Banner */}
          <div className="bg-gradient-to-r from-gov-900 via-gov-850 to-gov-900 border border-gov-800 rounded-lg p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-xl">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-bold text-gold-400 uppercase">OFFICER COMMAND SESSION</span>
                <span className="text-[10px] bg-gov-950 text-emerald-400 px-2 py-0.5 rounded border border-emerald-800 font-mono">
                  MHA AUTHENTICATED ✓
                </span>
              </div>
              <h1 className="text-lg font-bold text-slate-100 mt-1">
                Welcome back, {currentUser.name}
              </h1>
              <p className="text-xs text-slate-400">
                {currentUser.roleTitle} • {currentUser.department} (Clearance: {currentUser.securityClearance})
              </p>
            </div>

            <div className="flex items-center gap-3">
              <Link
                href="/cases/CR-2026-005821"
                className="px-3.5 py-2 bg-gold-500 hover:bg-gold-600 text-gov-950 font-bold text-xs rounded transition-colors flex items-center gap-1.5 shadow-md"
              >
                <FolderKanban className="w-4 h-4" />
                Open Demo Case (Operation Safeguard)
              </Link>
            </div>
          </div>

          {/* Section 1: Case & Security Overview Metrics */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 text-xs">
            <div className="bg-gov-900 border border-gov-800 rounded-lg p-4 space-y-1 shadow-lg">
              <span className="text-[10px] font-mono text-slate-400 uppercase block">Active Cases</span>
              <div className="text-2xl font-bold font-mono text-slate-100 flex items-center justify-between">
                <span>{activeCasesCount}</span>
                <FolderKanban className="w-5 h-5 text-gold-400" />
              </div>
              <span className="text-[10px] text-slate-400">5 Total Assigned Workspaces</span>
            </div>

            <div className="bg-gov-900 border border-gov-800 rounded-lg p-4 space-y-1 shadow-lg">
              <span className="text-[10px] font-mono text-slate-400 uppercase block">Evidence Objects</span>
              <div className="text-2xl font-bold font-mono text-slate-100 flex items-center justify-between">
                <span>32</span>
                <FileText className="w-5 h-5 text-blue-400" />
              </div>
              <span className="text-[10px] text-slate-400">Immutable Storage Vault</span>
            </div>

            <div className="bg-gov-900 border border-gov-800 rounded-lg p-4 space-y-1 shadow-lg">
              <span className="text-[10px] font-mono text-slate-400 uppercase block">Integrity Verified</span>
              <div className="text-2xl font-bold font-mono text-emerald-400 flex items-center justify-between">
                <span>100%</span>
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
              </div>
              <span className="text-[10px] text-slate-400">SHA-256 Ledger Anchored</span>
            </div>

            <div className="bg-gov-900 border border-gov-800 rounded-lg p-4 space-y-1 shadow-lg">
              <span className="text-[10px] font-mono text-slate-400 uppercase block">Pending Approvals</span>
              <div className="text-2xl font-bold font-mono text-amber-400 flex items-center justify-between">
                <span>3</span>
                <Clock className="w-5 h-5 text-amber-400" />
              </div>
              <span className="text-[10px] text-slate-400">Charge Sheets & Access Req</span>
            </div>

            <div className="bg-gov-900 border border-gov-800 rounded-lg p-4 space-y-1 shadow-lg col-span-2 md:col-span-1">
              <span className="text-[10px] font-mono text-slate-400 uppercase block">Security Alerts</span>
              <div className="text-2xl font-bold font-mono text-rose-400 flex items-center justify-between">
                <span>1</span>
                <ShieldAlert className="w-5 h-5 text-rose-400" />
              </div>
              <span className="text-[10px] text-slate-400">Unauthorized Access Denied</span>
            </div>
          </div>

          {/* Section 2: Main Grid (Recent Cases + Pending Actions) */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left: Active Cases Workspace */}
            <div className="lg:col-span-2 bg-gov-900 border border-gov-800 rounded-lg p-5 space-y-4 shadow-xl">
              <div className="flex items-center justify-between border-b border-gov-800 pb-3">
                <div className="flex items-center gap-2">
                  <FolderKanban className="w-5 h-5 text-gold-400" />
                  <h2 className="text-sm font-bold text-slate-100 font-mono uppercase">
                    Active Investigation Workspaces
                  </h2>
                </div>
                <Link href="/cases" className="text-xs text-gold-400 hover:underline flex items-center gap-1 font-mono">
                  View All Cases ({SEED_CASES.length}) <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="divide-y divide-gov-800/80">
                {SEED_CASES.map((c) => (
                  <div key={c.id} className="py-3 flex items-start justify-between gap-4 hover:bg-gov-850/50 p-2 rounded transition-colors">
                    <div className="space-y-1 max-w-xl">
                      <div className="flex items-center gap-2 font-mono text-xs">
                        <Link href={`/cases/${c.id}`} className="font-bold text-gold-400 hover:underline">
                          {c.id}
                        </Link>
                        <span className="text-slate-400 font-sans">• {c.caseType}</span>
                        <ClassificationBadge classification={c.classification} />
                      </div>
                      <h3 className="text-sm font-bold text-slate-100">{c.title}</h3>
                      <p className="text-xs text-slate-400 line-clamp-1">{c.description}</p>
                      <div className="flex items-center gap-4 text-[10px] font-mono text-slate-400 pt-1">
                        <span>Lead: {c.leadOfficerName}</span>
                        <span>Station: {c.policeStation}</span>
                        <span>Documents: {c.documentCount}</span>
                      </div>
                    </div>

                    <Link
                      href={`/cases/${c.id}`}
                      className="px-3 py-1.5 bg-gov-850 hover:bg-gov-800 border border-gov-700 text-slate-200 text-xs font-semibold rounded transition-colors shrink-0 flex items-center gap-1"
                    >
                      Open Case <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                ))}
              </div>
            </div>

            {/* Right: Pending Actions & Operational Alerts */}
            <div className="space-y-6">
              {/* Pending Actions Block */}
              <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 space-y-4 shadow-xl">
                <div className="flex items-center gap-2 border-b border-gov-800 pb-3">
                  <Clock className="w-5 h-5 text-amber-400" />
                  <h2 className="text-sm font-bold text-slate-100 font-mono uppercase">
                    Pending Supervisory Actions
                  </h2>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="p-3 bg-gov-950 rounded border border-gov-800 space-y-1">
                    <div className="flex items-center justify-between font-semibold text-slate-200">
                      <span>Charge Sheet Draft v2 Review</span>
                      <span className="text-[10px] bg-amber-950 text-amber-400 px-1.5 py-0.2 rounded font-mono">
                        APPROVAL REQD
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">CR-2026-005821 • Insp. Rajesh Sharma</p>
                  </div>

                  <div className="p-3 bg-gov-950 rounded border border-gov-800 space-y-1">
                    <div className="flex items-center justify-between font-semibold text-slate-200">
                      <span>Access Request REQ-8815</span>
                      <span className="text-[10px] bg-rose-950 text-rose-400 px-1.5 py-0.2 rounded font-mono">
                        BREAK-GLASS
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">Operation Shield Espionage Cross-Reference</p>
                  </div>

                  <div className="p-3 bg-gov-950 rounded border border-gov-800 space-y-1">
                    <div className="flex items-center justify-between font-semibold text-slate-200">
                      <span>High Court Disclosure Expiring</span>
                      <span className="text-[10px] bg-blue-950 text-blue-400 px-1.5 py-0.2 rounded font-mono">
                        48 HOURS
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">PKG-RAK-10291 • Bench 4 Registrar</p>
                  </div>
                </div>
              </div>

              {/* Security Audit Feed */}
              <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 space-y-4 shadow-xl">
                <div className="flex items-center justify-between border-b border-gov-800 pb-3">
                  <div className="flex items-center gap-2">
                    <Activity className="w-5 h-5 text-emerald-400" />
                    <h2 className="text-sm font-bold text-slate-100 font-mono uppercase">
                      Live Audit Stream
                    </h2>
                  </div>
                  <Link href="/audit" className="text-[11px] text-gold-400 hover:underline font-mono">
                    Audit Log
                  </Link>
                </div>

                <div className="space-y-2 text-xs font-mono">
                  {auditEvents.map(evt => (
                    <div key={evt.id} className="p-2 bg-gov-950 rounded border border-gov-850 space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-slate-400">{evt.timestamp.substring(11)}</span>
                        <span className={evt.result === 'ACCESS_DENIED' ? 'text-rose-400 font-bold' : 'text-emerald-400 font-bold'}>
                          {evt.action} • {evt.result}
                        </span>
                      </div>
                      <p className="text-slate-300 text-[11px] font-sans truncate">{evt.details}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
