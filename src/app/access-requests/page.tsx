'use client';

import React, { useState } from 'react';
import { EnterpriseSidebar } from '@/components/layout/EnterpriseSidebar';
import { HeaderBar } from '@/components/layout/HeaderBar';
import { SEED_ACCESS_REQUESTS } from '@/lib/seedData';
import { authStore } from '@/lib/services/authStore';
import { auditStore } from '@/lib/services/auditStore';
import { AccessRequest } from '@/types';
import { Lock, ShieldAlert, CheckCircle2, XCircle, Clock, FileText } from 'lucide-react';

export default function AccessRequestsPage() {
  const [requests, setRequests] = useState<AccessRequest[]>(SEED_ACCESS_REQUESTS);
  const currentUser = authStore.getCurrentUser();

  const handleApprove = async (id: string) => {
    const updated = requests.map(r => {
      if (r.id === id) {
        return {
          ...r,
          status: 'APPROVED' as const,
          reviewedBy: currentUser.name,
          reviewedAt: new Date().toISOString().replace('T', ' ').substring(0, 19),
          reviewNotes: 'Granted temporary 48-hour access clearance after supervisory evaluation.'
        };
      }
      return r;
    });
    setRequests(updated);

    const targetReq = requests.find(r => r.id === id);
    if (targetReq) {
      await auditStore.logEvent(
        currentUser,
        'APPROVE',
        targetReq.requestId,
        'SYSTEM',
        'SUCCESS',
        `Supervising Officer approved access request ${targetReq.requestId} submitted by ${targetReq.requesterName}`,
        targetReq.caseId
      );
    }
  };

  const handleReject = async (id: string) => {
    const updated = requests.map(r => {
      if (r.id === id) {
        return {
          ...r,
          status: 'REJECTED' as const,
          reviewedBy: currentUser.name,
          reviewedAt: new Date().toISOString().replace('T', ' ').substring(0, 19),
          reviewNotes: 'Access request rejected due to insufficient operational justification.'
        };
      }
      return r;
    });
    setRequests(updated);
  };

  return (
    <div className="flex h-screen bg-gov-950 text-slate-100 overflow-hidden font-sans">
      <EnterpriseSidebar />

      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <HeaderBar title="Access Control & Request Management" />

        <main className="p-6 space-y-6">
          {/* Header Banner */}
          <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 flex items-center justify-between shadow-xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded bg-gov-950 border border-gold-500/40 flex items-center justify-center text-gold-400">
                <Lock className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-base font-bold text-slate-100 font-mono uppercase">
                  Clearance & Access Authorization Panel
                </h1>
                <p className="text-xs text-slate-400">
                  Supervisory approval queue for restricted evidence access & emergency break-glass sessions
                </p>
              </div>
            </div>
          </div>

          {/* Requests Table */}
          <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 space-y-4 shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs font-mono">
                <thead className="bg-gov-950 text-slate-400 border-b border-gov-800">
                  <tr>
                    <th className="p-3">Request ID</th>
                    <th className="p-3">Requester Officer</th>
                    <th className="p-3">Target File & Case</th>
                    <th className="p-3">Urgency</th>
                    <th className="p-3">Reason</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Supervisory Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gov-800">
                  {requests.map((req) => (
                    <tr key={req.id} className="hover:bg-gov-850/60 transition-colors">
                      <td className="p-3 font-bold text-gold-400">{req.requestId}</td>
                      <td className="p-3">
                        <div className="font-bold text-slate-100">{req.requesterName}</div>
                        <div className="text-[10px] text-slate-400">{req.requesterRole} • {req.requesterDepartment}</div>
                      </td>
                      <td className="p-3">
                        <div className="font-bold text-slate-200">{req.documentTitle || 'Full Case File'}</div>
                        <div className="text-[10px] text-slate-400">{req.caseId}</div>
                      </td>
                      <td className="p-3">
                        {req.urgency === 'EMERGENCY_BREAK_GLASS' ? (
                          <span className="px-2 py-0.5 bg-rose-950 text-rose-400 font-bold border border-rose-800 rounded text-[10px] flex items-center gap-1 w-fit">
                            <ShieldAlert className="w-3 h-3 text-rose-400" /> BREAK-GLASS
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 bg-amber-950 text-amber-400 font-bold border border-amber-800 rounded text-[10px]">
                            {req.urgency}
                          </span>
                        )}
                      </td>
                      <td className="p-3 font-sans text-slate-300 max-w-xs">{req.reason}</td>
                      <td className="p-3 font-bold">
                        <span className={`px-2 py-0.5 rounded text-[10px] ${
                          req.status === 'APPROVED' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' :
                          req.status === 'REJECTED' ? 'bg-rose-950 text-rose-400 border border-rose-800' :
                          'bg-amber-950 text-amber-400 border border-amber-800 animate-pulse'
                        }`}>
                          {req.status}
                        </span>
                      </td>
                      <td className="p-3 text-right space-x-2">
                        {req.status === 'PENDING' ? (
                          <>
                            <button
                              onClick={() => handleApprove(req.id)}
                              className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded text-[10px]"
                            >
                              Approve
                            </button>
                            <button
                              onClick={() => handleReject(req.id)}
                              className="px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded text-[10px]"
                            >
                              Reject
                            </button>
                          </>
                        ) : (
                          <span className="text-[10px] text-slate-400">
                            Reviewed by {req.reviewedBy}
                          </span>
                        )}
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
