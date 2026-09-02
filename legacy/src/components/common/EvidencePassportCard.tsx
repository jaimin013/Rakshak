'use client';

import React, { useState } from 'react';
import { DocumentItem } from '@/types';
import { ShieldCheck, Lock, Fingerprint, Calendar, UserCheck, Award, FileCheck, Copy, Check } from 'lucide-react';
import { IntegrityBadge, ClassificationBadge, LedgerBadge } from './SecurityBadge';

export const EvidencePassportCard: React.FC<{ doc: DocumentItem; onVerifyClick?: () => void }> = ({ doc, onVerifyClick }) => {
  const [copied, setCopied] = useState(false);

  const handleCopyHash = () => {
    navigator.clipboard.writeText(doc.sha256Hash);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="bg-gradient-to-b from-gov-900 via-gov-850 to-gov-950 border border-gold-500/40 rounded-lg p-5 shadow-2xl relative overflow-hidden">
      {/* Background Seal Accent */}
      <div className="absolute -right-8 -bottom-8 opacity-5 pointer-events-none">
        <ShieldCheck className="w-48 h-48 text-gold-500" />
      </div>

      {/* Passport Header */}
      <div className="flex items-center justify-between border-b border-gov-800 pb-4 mb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded bg-gov-950 border border-gold-500/50 flex items-center justify-center text-gold-400">
            <Fingerprint className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-gold-400 tracking-wider">DIGITAL EVIDENCE PASSPORT</span>
              <span className="text-[10px] px-1.5 py-0.5 bg-gov-800 text-slate-300 rounded font-mono">
                {doc.id}
              </span>
            </div>
            <h3 className="text-sm font-bold text-slate-100 truncate max-w-md">{doc.title}</h3>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <IntegrityBadge status={doc.integrityStatus} />
          <ClassificationBadge classification={doc.classification} />
        </div>
      </div>

      {/* Passport Grid Details */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs mb-4">
        <div className="bg-gov-950/60 p-2.5 rounded border border-gov-800">
          <span className="text-[10px] font-mono text-slate-400 block uppercase">Document Identity</span>
          <span className="font-bold text-slate-200 font-mono">{doc.id}</span>
        </div>

        <div className="bg-gov-950/60 p-2.5 rounded border border-gov-800">
          <span className="text-[10px] font-mono text-slate-400 block uppercase">Case Reference</span>
          <span className="font-bold text-slate-200 font-mono">{doc.caseId}</span>
        </div>

        <div className="bg-gov-950/60 p-2.5 rounded border border-gov-800">
          <span className="text-[10px] font-mono text-slate-400 block uppercase">Registered Owner</span>
          <span className="font-medium text-slate-200 truncate block">{doc.ownerName}</span>
        </div>

        <div className="bg-gov-950/60 p-2.5 rounded border border-gov-800">
          <span className="text-[10px] font-mono text-slate-400 block uppercase">Current Version</span>
          <span className="font-bold text-slate-200 font-mono">Version {doc.currentVersion} (Immutable)</span>
        </div>
      </div>

      {/* Cryptographic SHA-256 Fingerprint Block */}
      <div className="bg-gov-950 p-3 rounded border border-gov-800 mb-4 font-mono">
        <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
          <span className="flex items-center gap-1.5 text-gold-400 font-bold">
            <Lock className="w-3 h-3" />
            IMMUTABLE SHA-256 FINGERPRINT
          </span>
          <button
            onClick={handleCopyHash}
            className="flex items-center gap-1 text-slate-400 hover:text-slate-200 text-[10px] transition-colors"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            {copied ? 'Copied' : 'Copy Hash'}
          </button>
        </div>
        <div className="text-[11px] font-mono text-slate-300 break-all bg-gov-900 p-2 rounded border border-gov-850 selection:bg-gold-500/30">
          {doc.sha256Hash}
        </div>
      </div>

      {/* Ledger & Signature Trust Indicators */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs border-t border-gov-800 pt-3">
        <div className="flex items-center gap-2">
          <LedgerBadge status={doc.blockchainAnchorStatus} txId={doc.blockchainTxId} />
          {doc.isDigitallySigned && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono bg-blue-950/60 text-blue-400 border border-blue-800/60">
              <Award className="w-3 h-3" />
              DIGITAL SIGNATURE VALID
            </span>
          )}
        </div>

        {onVerifyClick && (
          <button
            onClick={onVerifyClick}
            className="px-3 py-1.5 bg-gold-500 hover:bg-gold-600 text-gov-950 font-bold text-xs rounded transition-colors flex items-center gap-1.5 shadow-sm"
          >
            <FileCheck className="w-3.5 h-3.5" />
            Verify Live Integrity
          </button>
        )}
      </div>
    </div>
  );
};
