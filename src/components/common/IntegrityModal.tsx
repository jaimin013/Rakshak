'use client';

import React, { useState } from 'react';
import { DocumentItem } from '@/types';
import { verifyDocumentIntegrity, VerificationResult } from '@/lib/services/integrityEngine';
import { X, ShieldCheck, ShieldAlert, RefreshCw, AlertTriangle, CheckCircle2, FileCode } from 'lucide-react';

export const IntegrityModal: React.FC<{ doc: DocumentItem; onClose: () => void }> = ({ doc, onClose }) => {
  const [simulatedTamper, setSimulatedTamper] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [result, setResult] = useState<VerificationResult>(
    verifyDocumentIntegrity(doc.sha256Hash, doc.sha256Hash, false)
  );

  const handleRunVerification = (isTampered: boolean) => {
    setVerifying(true);
    setTimeout(() => {
      const res = verifyDocumentIntegrity(doc.sha256Hash, doc.sha256Hash, isTampered);
      setResult(res);
      setVerifying(false);
    }, 600);
  };

  const handleToggleTamper = () => {
    const nextTamper = !simulatedTamper;
    setSimulatedTamper(nextTamper);
    handleRunVerification(nextTamper);
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-gov-900 border border-gov-700 rounded-lg max-w-2xl w-full shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="p-4 bg-gov-950 border-b border-gov-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-gold-400" />
            <h3 className="text-sm font-bold text-slate-100 font-mono">
              CRYPTOGRAPHIC INTEGRITY VERIFICATION ENGINE
            </h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-200">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Area */}
        <div className="p-6 space-y-5">
          {/* Document Reference Info */}
          <div className="bg-gov-850 p-3 rounded border border-gov-800 flex items-center justify-between text-xs">
            <div>
              <span className="text-[10px] font-mono text-slate-400 block uppercase">Document Title</span>
              <span className="font-bold text-slate-100">{doc.title}</span>
            </div>
            <div className="text-right">
              <span className="text-[10px] font-mono text-slate-400 block uppercase">Document ID</span>
              <span className="font-bold text-gold-400 font-mono">{doc.id}</span>
            </div>
          </div>

          {/* Verification Status Card */}
          {verifying ? (
            <div className="p-8 bg-gov-950 rounded border border-gov-800 text-center space-y-3">
              <RefreshCw className="w-8 h-8 text-gold-400 animate-spin mx-auto" />
              <p className="text-xs font-mono text-slate-300">
                Re-calculating SHA-256 bitstream checksum and verifying against RAKSHAK ledger anchor...
              </p>
            </div>
          ) : result.isMatch ? (
            <div className="p-5 bg-emerald-950/60 border border-emerald-700/60 rounded-lg text-emerald-300 space-y-2">
              <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                ✓ INTEGRITY VERIFIED — MATCH CONFIRMED
              </div>
              <p className="text-xs text-slate-300">{result.details}</p>
            </div>
          ) : (
            <div className="p-5 bg-rose-950/80 border border-rose-700 rounded-lg text-rose-300 space-y-2">
              <div className="flex items-center gap-2 text-rose-400 font-bold text-sm">
                <ShieldAlert className="w-5 h-5 text-rose-400 animate-pulse" />
                ✕ INTEGRITY VERIFICATION FAILED — TAMPER ALERT
              </div>
              <p className="text-xs text-rose-200">{result.details}</p>
            </div>
          )}

          {/* Hash Comparison Box */}
          <div className="space-y-3 text-xs font-mono">
            <div className="bg-gov-950 p-3 rounded border border-gov-800">
              <span className="text-[10px] text-slate-400 block mb-1">REGISTERED LEDGER SHA-256 FINGERPRINT:</span>
              <div className="text-slate-200 break-all bg-gov-900 p-2 rounded text-[11px]">
                {result.storedHash}
              </div>
            </div>

            <div className="bg-gov-950 p-3 rounded border border-gov-800">
              <span className="text-[10px] text-slate-400 block mb-1">RE-CALCULATED BITSTREAM SHA-256 CHECKSUM:</span>
              <div className={`break-all p-2 rounded text-[11px] ${
                result.isMatch 
                  ? 'bg-gov-900 text-emerald-400' 
                  : 'bg-rose-950 text-rose-300 font-bold border border-rose-800'
              }`}>
                {result.calculatedHash}
              </div>
            </div>
          </div>

          {/* Interactive Hackathon Demo Mode Switcher */}
          <div className="p-3 bg-gov-950 rounded border border-gold-500/30 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-gold-400 shrink-0" />
              <div>
                <span className="text-xs font-bold text-gold-400 block">Interactive Hackathon Demo Mode</span>
                <span className="text-[10px] text-slate-400">Simulate file alteration post-registration to demonstrate tamper alert.</span>
              </div>
            </div>
            <button
              onClick={handleToggleTamper}
              className={`px-3 py-1.5 text-xs font-bold rounded transition-colors ${
                simulatedTamper 
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700' 
                  : 'bg-rose-600 text-white hover:bg-rose-700'
              }`}
            >
              {simulatedTamper ? 'Reset Original' : 'Simulate Tamper'}
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-gov-950 border-t border-gov-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-gov-800 hover:bg-gov-750 text-slate-200 text-xs font-medium rounded transition-colors"
          >
            Close Inspector
          </button>
        </div>
      </div>
    </div>
  );
};
