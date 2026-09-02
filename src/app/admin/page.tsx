'use client';

import React, { useState } from 'react';
import { EnterpriseSidebar } from '@/components/layout/EnterpriseSidebar';
import { HeaderBar } from '@/components/layout/HeaderBar';
import { SEED_USERS } from '@/lib/seedData';
import { Settings, Users, Shield, HardDrive, Lock, ShieldAlert, CheckCircle2 } from 'lucide-react';

export default function AdminPanelPage() {
  const [activeAdminTab, setActiveAdminTab] = useState<'users' | 'rbac' | 'departments' | 'policies' | 'storage'>('users');

  return (
    <div className="flex h-screen bg-gov-950 text-slate-100 overflow-hidden font-sans">
      <EnterpriseSidebar />

      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <HeaderBar title="System Administration & Security Policies" />

        <main className="p-6 space-y-6">
          {/* Admin Header */}
          <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 flex items-center justify-between shadow-xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded bg-gov-950 border border-gold-500/40 flex items-center justify-center text-gold-400">
                <Settings className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-base font-bold text-slate-100 font-mono uppercase">
                  RAKSHAK System Administration & Governance
                </h1>
                <p className="text-xs text-slate-400">
                  User accounts, RBAC permission matrices, security policies, and MinIO storage cluster
                </p>
              </div>
            </div>
          </div>

          {/* Admin Governance Notice (Section 4 & 30 Requirement!) */}
          <div className="bg-amber-950/70 border border-amber-800 rounded-lg p-4 font-mono text-xs text-amber-200 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-amber-400 block mb-0.5">CRITICAL SYSTEM PRIVILEGE POLICY:</span>
              <span>
                System Administrators possess full administrative control over user accounts and platform configuration, BUT do <strong>NOT</strong> automatically possess clearance to view confidential evidence contents. Data access is strictly controlled by operational case assignment.
              </span>
            </div>
          </div>

          {/* Sub Navigation */}
          <div className="bg-gov-900 border border-gov-800 rounded-lg p-2 flex items-center gap-1 font-mono text-xs">
            {[
              { id: 'users', label: 'User Directory (6)', icon: Users },
              { id: 'rbac', label: 'RBAC Clearance Matrix', icon: Shield },
              { id: 'departments', label: 'Interoperable Agencies', icon: Lock },
              { id: 'policies', label: 'MHA Security Policies', icon: ShieldAlert },
              { id: 'storage', label: 'MinIO Storage Health', icon: HardDrive },
            ].map((t) => {
              const Icon = t.icon;
              const isSelected = activeAdminTab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setActiveAdminTab(t.id as any)}
                  className={`flex-1 py-2 px-3 rounded font-bold text-center flex items-center justify-center gap-1.5 transition-colors ${
                    isSelected
                      ? 'bg-gov-800 text-gold-400 border border-gold-500/40 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Tab 1: User Directory */}
          {activeAdminTab === 'users' && (
            <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 space-y-4 shadow-xl">
              <h3 className="text-xs font-mono font-bold text-slate-100 uppercase">
                Registered Officer Accounts & Roles
              </h3>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead className="bg-gov-950 text-slate-400 border-b border-gov-800">
                    <tr>
                      <th className="p-3">Officer ID</th>
                      <th className="p-3">Name</th>
                      <th className="p-3">Department</th>
                      <th className="p-3">Role</th>
                      <th className="p-3">Clearance</th>
                      <th className="p-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gov-800">
                    {SEED_USERS.map((u) => (
                      <tr key={u.id} className="hover:bg-gov-850/60 transition-colors">
                        <td className="p-3 font-bold text-gold-400">{u.id}</td>
                        <td className="p-3 font-bold text-slate-100 font-sans">{u.name}</td>
                        <td className="p-3 text-slate-300">{u.department}</td>
                        <td className="p-3 font-semibold text-slate-200">{u.roleTitle}</td>
                        <td className="p-3 text-amber-400 font-bold">{u.securityClearance}</td>
                        <td className="p-3 text-right">
                          <span className="px-2 py-0.5 bg-emerald-950 text-emerald-400 font-bold rounded text-[10px]">
                            ACTIVE ✓
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Tab 2: RBAC Matrix */}
          {activeAdminTab === 'rbac' && (
            <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 space-y-4 shadow-xl font-mono text-xs">
              <h3 className="text-xs font-bold text-slate-100 uppercase">Role-Based Access Permission Matrix</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border border-gov-800">
                  <thead className="bg-gov-950 text-slate-300 border-b border-gov-800">
                    <tr>
                      <th className="p-3">Role</th>
                      <th className="p-3">View Case Files</th>
                      <th className="p-3">Upload Evidence</th>
                      <th className="p-3">Approve Requests</th>
                      <th className="p-3">Create Redaction</th>
                      <th className="p-3">Audit Logs Access</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gov-800">
                    <tr>
                      <td className="p-3 font-bold text-slate-100">Investigating Officer</td>
                      <td className="p-3 text-emerald-400">Assigned Only</td>
                      <td className="p-3 text-emerald-400">Yes</td>
                      <td className="p-3 text-rose-400">No</td>
                      <td className="p-3 text-emerald-400">Yes</td>
                      <td className="p-3 text-slate-400">Case Scope</td>
                    </tr>
                    <tr>
                      <td className="p-3 font-bold text-slate-100">Supervising Officer</td>
                      <td className="p-3 text-emerald-400">Department Scope</td>
                      <td className="p-3 text-emerald-400">Yes</td>
                      <td className="p-3 text-emerald-400">Yes</td>
                      <td className="p-3 text-emerald-400">Yes</td>
                      <td className="p-3 text-emerald-400">Full Department</td>
                    </tr>
                    <tr>
                      <td className="p-3 font-bold text-slate-100">Forensic Officer</td>
                      <td className="p-3 text-emerald-400">Authorized Evidence</td>
                      <td className="p-3 text-emerald-400">Yes (FSL Reports)</td>
                      <td className="p-3 text-rose-400">No</td>
                      <td className="p-3 text-rose-400">No</td>
                      <td className="p-3 text-slate-400">FSL Scope</td>
                    </tr>
                    <tr>
                      <td className="p-3 font-bold text-slate-100">Prosecutor</td>
                      <td className="p-3 text-emerald-400">Prosecution Scope</td>
                      <td className="p-3 text-rose-400">No</td>
                      <td className="p-3 text-rose-400">No</td>
                      <td className="p-3 text-emerald-400">Yes</td>
                      <td className="p-3 text-slate-400">Case Scope</td>
                    </tr>
                    <tr>
                      <td className="p-3 font-bold text-slate-100">Auditor</td>
                      <td className="p-3 text-amber-400">Read-Only Metadata</td>
                      <td className="p-3 text-rose-400">No</td>
                      <td className="p-3 text-rose-400">No</td>
                      <td className="p-3 text-rose-400">No</td>
                      <td className="p-3 text-emerald-400">Full System Log</td>
                    </tr>
                    <tr>
                      <td className="p-3 font-bold text-slate-100">System Administrator</td>
                      <td className="p-3 text-rose-400 font-bold">RESTRICTED (No Content Access)</td>
                      <td className="p-3 text-rose-400">No</td>
                      <td className="p-3 text-emerald-400">Policy Only</td>
                      <td className="p-3 text-rose-400">No</td>
                      <td className="p-3 text-emerald-400">Full System Log</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Tab 3: Storage & Health */}
          {activeAdminTab === 'storage' && (
            <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 space-y-4 shadow-xl font-mono text-xs">
              <h3 className="text-xs font-bold text-slate-100 uppercase">MinIO Object Storage Vault Status</h3>
              <div className="grid grid-cols-3 gap-4">
                <div className="bg-gov-950 p-4 rounded border border-gov-800 space-y-1">
                  <span className="text-slate-400 text-[10px]">Bucket Name:</span>
                  <span className="font-bold text-gold-400 text-sm block">rakshak-evidence-vault</span>
                </div>
                <div className="bg-gov-950 p-4 rounded border border-gov-800 space-y-1">
                  <span className="text-slate-400 text-[10px]">Total Stored Objects:</span>
                  <span className="font-bold text-slate-100 text-sm block">32 Files</span>
                </div>
                <div className="bg-gov-950 p-4 rounded border border-gov-800 space-y-1">
                  <span className="text-slate-400 text-[10px]">Object Lock / WORM Mode:</span>
                  <span className="font-bold text-emerald-400 text-sm block">ENABLED (COMPLIANT)</span>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
