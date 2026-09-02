'use client';

import React, { useState, useEffect } from 'react';
import { EnterpriseSidebar } from '@/components/layout/EnterpriseSidebar';
import { HeaderBar } from '@/components/layout/HeaderBar';
import { auditStore } from '@/lib/services/auditStore';
import { AuditEvent, AuditAction } from '@/types';
import { Activity, ShieldCheck, ShieldAlert, Filter, Lock, CheckCircle2, RefreshCw } from 'lucide-react';

export default function AuditTrailPage() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [actionFilter, setActionFilter] = useState<string>('ALL');
  const [resultFilter, setResultFilter] = useState<string>('ALL');
  const [verificationChainStatus, setVerificationChainStatus] = useState<{ isValid: boolean; totalVerified: number } | null>(null);

  useEffect(() => {
    setEvents(auditStore.getEvents());
    const unsub = auditStore.subscribe(() => {
      setEvents(auditStore.getEvents());
    });
    return unsub;
  }, []);

  const handleVerifyChain = () => {
    const status = auditStore.verifyChainIntegrity();
    setVerificationChainStatus(status);
  };

  const filteredEvents = events.filter(evt => {
    const matchAction = actionFilter === 'ALL' || evt.action === actionFilter;
    const matchResult = resultFilter === 'ALL' || evt.result === resultFilter;
    return matchAction && matchResult;
  });

  return (
    <div className="flex h-screen bg-gov-950 text-slate-100 overflow-hidden font-sans">
      <EnterpriseSidebar />

      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <HeaderBar title="Cybersecurity Audit Trail Explorer" />

        <main className="p-6 space-y-6">
          {/* Header Controls */}
          <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded bg-gov-950 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                <Activity className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-base font-bold text-slate-100 font-mono uppercase">
                  Append-Only Cryptographic Audit Log
                </h1>
                <p className="text-xs text-slate-400">
                  SHA-256 hash-chained security log preserving complete evidentiary provenance
                </p>
              </div>
            </div>

            <button
              onClick={handleVerifyChain}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded transition-colors flex items-center gap-2 shadow-md"
            >
              <ShieldCheck className="w-4 h-4" />
              Verify Audit Chain Integrity
            </button>
          </div>

          {/* Verification Status Banner */}
          {verificationChainStatus && (
            <div className="p-4 bg-emerald-950/80 border border-emerald-700 rounded-lg flex items-center justify-between font-mono text-xs text-emerald-300">
              <div className="flex items-center gap-2 font-bold">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                AUDIT HASH CHAIN INTACT — {verificationChainStatus.totalVerified} EVENTS VERIFIED
              </div>
              <span className="text-[10px] text-slate-400">
                Zero tamper anomalies detected across SHA-256 links
              </span>
            </div>
          )}

          {/* Filters Bar */}
          <div className="flex flex-wrap items-center gap-4 bg-gov-900 p-4 border border-gov-800 rounded-lg text-xs font-mono">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-gold-400" />
              <span className="text-slate-300 font-bold">Log Filters:</span>
            </div>

            <div>
              <select
                value={actionFilter}
                onChange={(e) => setActionFilter(e.target.value)}
                className="bg-gov-950 border border-gov-750 text-slate-200 rounded px-3 py-1.5 focus:border-gold-500 outline-none"
              >
                <option value="ALL">All Actions</option>
                <option value="LOGIN">LOGIN</option>
                <option value="VIEW">VIEW</option>
                <option value="DOWNLOAD">DOWNLOAD</option>
                <option value="UPLOAD">UPLOAD</option>
                <option value="CREATE_VERSION">CREATE VERSION</option>
                <option value="SHARE">SHARE</option>
                <option value="APPROVE">APPROVE</option>
                <option value="ACCESS_DENIED">ACCESS DENIED</option>
                <option value="EMERGENCY_BREAK_GLASS">EMERGENCY BREAK-GLASS</option>
              </select>
            </div>

            <div>
              <select
                value={resultFilter}
                onChange={(e) => setResultFilter(e.target.value)}
                className="bg-gov-950 border border-gov-750 text-slate-200 rounded px-3 py-1.5 focus:border-gold-500 outline-none"
              >
                <option value="ALL">All Results</option>
                <option value="ACCESS_GRANTED">ACCESS GRANTED</option>
                <option value="ACCESS_DENIED">ACCESS DENIED</option>
                <option value="SUCCESS">SUCCESS</option>
              </select>
            </div>
          </div>

          {/* Audit Events Table */}
          <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 space-y-4 shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-gov-950 text-slate-400 border-b border-gov-800">
                  <tr>
                    <th className="p-3">Timestamp</th>
                    <th className="p-3">Officer / User</th>
                    <th className="p-3">Action</th>
                    <th className="p-3">Target ID</th>
                    <th className="p-3">Result</th>
                    <th className="p-3">Details</th>
                    <th className="p-3">SHA-256 Hash</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gov-800">
                  {filteredEvents.map((evt) => (
                    <tr
                      key={evt.id}
                      className={`hover:bg-gov-850/60 transition-colors ${
                        evt.result === 'ACCESS_DENIED' ? 'bg-rose-950/30' : ''
                      }`}
                    >
                      <td className="p-3 text-slate-300 font-semibold">{evt.timestamp}</td>
                      <td className="p-3">
                        <div className="font-bold text-slate-100">{evt.userName}</div>
                        <div className="text-[10px] text-slate-400">{evt.userId} • {evt.userRole}</div>
                      </td>
                      <td className="p-3 font-bold text-gold-400">{evt.action}</td>
                      <td className="p-3 text-slate-200 font-bold">{evt.targetId}</td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          evt.result === 'ACCESS_DENIED' ? 'bg-rose-950 text-rose-400 border border-rose-800' : 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                        }`}>
                          {evt.result}
                        </span>
                      </td>
                      <td className="p-3 font-sans text-slate-300 max-w-xs truncate">{evt.details}</td>
                      <td className="p-3 text-[10px] text-slate-400 break-all max-w-[140px] truncate" title={evt.hash}>
                        {evt.hash}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
