'use client';

import React, { useState } from 'react';
import { DocumentItem } from '@/types';
import { authStore } from '@/lib/services/authStore';
import { auditStore } from '@/lib/services/auditStore';
import { X, ShieldAlert, AlertOctagon, CheckCircle2, Lock } from 'lucide-react';

export const EmergencyBreakGlassModal: React.FC<{ doc?: DocumentItem; caseId: string; onClose: () => void }> = ({
  doc,
  caseId,
  onClose,
}) => {
  const [reason, setReason] = useState('Urgent tactical raid execution requiring immediate access to search warrant details.');
  const [duration, setDuration] = useState('24');
  const [justification, setJustification] = useState('Imminent risk of suspect flight or evidence destruction.');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmitRequest = async () => {
    const user = authStore.getCurrentUser();
    await auditStore.logEvent(
      user,
      'EMERGENCY_BREAK_GLASS',
      doc ? doc.id : caseId,
      doc ? 'DOCUMENT' : 'CASE',
      'ACCESS_GRANTED',
      `EMERGENCY BREAK-GLASS: Access granted under emergency protocol. Duration: ${duration}h. Reason: ${reason}. Justification: ${justification}`,
      caseId
    );
    setSubmitted(true);
  };

  return (
    <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-50 flex items-center justify-center p-4">
      <div className="bg-gov-900 border-2 border-rose-600/80 rounded-lg max-w-lg w-full shadow-2xl overflow-hidden">
        {/* Warning Header */}
        <div className="p-4 bg-rose-950 border-b border-rose-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-rose-300">
            <AlertOctagon className="w-5 h-5 text-rose-400 animate-pulse" />
            <h3 className="text-sm font-extrabold font-mono tracking-wider">
              EMERGENCY BREAK-GLASS PROTOCOL
            </h3>
          </div>
          <button onClick={onClose} className="text-rose-300 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-xs">
          {!submitted ? (
            <>
              <div className="bg-rose-950/60 p-3.5 rounded border border-rose-800 text-rose-200 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-rose-400" />
                  MHA High-Security Oversight Notice:
                </p>
                <p className="text-[11px] text-rose-300">
                  Initiating Emergency Break-Glass bypasses normal supervisory pre-approval for life-critical or imminent-raid situations. All actions taken under this session are permanently linked to your badge ID and audited directly to Ministry Oversight.
                </p>
              </div>

              <div>
                <label className="block text-[11px] font-mono text-slate-300 mb-1 font-bold uppercase">
                  Operational Emergency Reason
                </label>
                <input
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full bg-gov-950 border border-gov-750 text-slate-200 rounded p-2 focus:border-rose-500 outline-none font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono text-slate-300 mb-1 font-bold uppercase">
                    Access Duration (Hours)
                  </label>
                  <select
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    className="w-full bg-gov-950 border border-gov-750 text-slate-200 rounded p-2 focus:border-rose-500 outline-none font-mono"
                  >
                    <option value="4">4 Hours (Tactical Action)</option>
                    <option value="12">12 Hours (Shift Clearance)</option>
                    <option value="24">24 Hours (Full Emergency)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-mono text-slate-300 mb-1 font-bold uppercase">
                    Target Case File
                  </label>
                  <div className="p-2 bg-gov-950 border border-gov-750 rounded font-mono text-gold-400 truncate">
                    {caseId}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono text-slate-300 mb-1 font-bold uppercase">
                  Justification & Legal Ground
                </label>
                <textarea
                  rows={2}
                  value={justification}
                  onChange={(e) => setJustification(e.target.value)}
                  className="w-full bg-gov-950 border border-gov-750 text-slate-200 rounded p-2 focus:border-rose-500 outline-none font-mono"
                />
              </div>

              <button
                onClick={handleSubmitRequest}
                className="w-full py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs rounded transition-colors flex items-center justify-center gap-2"
              >
                <Lock className="w-4 h-4" />
                Confirm & Activate Emergency Access Session
              </button>
            </>
          ) : (
            <div className="text-center py-4 space-y-4">
              <div className="w-12 h-12 bg-rose-950 text-rose-400 rounded-full flex items-center justify-center mx-auto border border-rose-700">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-100">Emergency Access Activated</h4>
                <p className="text-xs text-slate-300 font-mono mt-1">
                  Temporary 24-hour access granted. High-priority audit record generated.
                </p>
              </div>

              <button
                onClick={onClose}
                className="w-full py-2 bg-gov-800 hover:bg-gov-750 text-slate-200 text-xs font-bold rounded transition-colors"
              >
                Return to Workspace
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
