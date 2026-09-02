import React from 'react';
import { ShieldCheck, ShieldAlert, AlertTriangle, Clock, Lock, CheckCircle2, XCircle } from 'lucide-react';
import { IntegrityStatus, CaseClassification } from '@/types';

export const IntegrityBadge: React.FC<{ status: IntegrityStatus; className?: string }> = ({ status, className = '' }) => {
  switch (status) {
    case 'VERIFIED':
      return (
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-xs font-semibold bg-emerald-950/80 text-emerald-400 border border-emerald-800/60 ${className}`}>
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          VERIFIED
        </span>
      );
    case 'TAMPERED':
    case 'FAILED':
      return (
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-xs font-semibold bg-rose-950/80 text-rose-400 border border-rose-800/60 ${className}`}>
          <ShieldAlert className="w-3.5 h-3.5 text-rose-400 animate-pulse" />
          INTEGRITY FAILED
        </span>
      );
    default:
      return (
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-xs font-semibold bg-amber-950/80 text-amber-400 border border-amber-800/60 ${className}`}>
          <Clock className="w-3.5 h-3.5 text-amber-400" />
          PENDING
        </span>
      );
  }
};

export const ClassificationBadge: React.FC<{ classification: CaseClassification; className?: string }> = ({ classification, className = '' }) => {
  switch (classification) {
    case 'TOP_SECRET':
      return (
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-xs font-semibold bg-red-950/90 text-red-300 border border-red-800 ${className}`}>
          <Lock className="w-3 h-3 text-red-400" />
          TOP SECRET
        </span>
      );
    case 'SECRET':
      return (
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-xs font-semibold bg-orange-950/80 text-orange-300 border border-orange-800 ${className}`}>
          <Lock className="w-3 h-3 text-orange-400" />
          SECRET
        </span>
      );
    case 'CONFIDENTIAL':
      return (
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-xs font-semibold bg-blue-950/80 text-blue-300 border border-blue-800 ${className}`}>
          <Lock className="w-3 h-3 text-blue-400" />
          CONFIDENTIAL
        </span>
      );
    default:
      return (
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-xs font-semibold bg-slate-800 text-slate-300 border border-slate-700 ${className}`}>
          RESTRICTED
        </span>
      );
  }
};

export const LedgerBadge: React.FC<{ status: 'VERIFIED' | 'PENDING' | 'UNANCHORED'; txId?: string }> = ({ status, txId }) => {
  if (status === 'VERIFIED') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono bg-amber-950/60 text-gold-400 border border-gold-600/40" title={txId ? `Hyperledger Tx: ${txId}` : 'Anchored on Ledger'}>
        <CheckCircle2 className="w-3 h-3 text-gold-400" />
        LEDGER ANCHORED
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono bg-slate-800 text-slate-400 border border-slate-700">
      <XCircle className="w-3 h-3" />
      UNANCHORED
    </span>
  );
};
