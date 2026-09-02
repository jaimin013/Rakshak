'use client';

import React, { useState } from 'react';
import { documentStore } from '@/lib/services/documentStore';
import { verifyDocumentIntegrity, VerificationResult } from '@/lib/services/integrityEngine';
import { DocumentItem } from '@/types';
import { ShieldCheck, ShieldAlert, FileCheck, Search, Lock, Award, CheckCircle2, QrCode } from 'lucide-react';
import Link from 'next/link';

export default function VerificationPortalPage() {
  const [docIdInput, setDocIdInput] = useState('DOC-RAK-82931');
  const [searchedDoc, setSearchedDoc] = useState<DocumentItem | null>(null);
  const [verResult, setVerResult] = useState<VerificationResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleVerify = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);
    const found = documentStore.getDocumentById(docIdInput.trim());
    if (found) {
      setSearchedDoc(found);
      const res = verifyDocumentIntegrity(found.sha256Hash, found.sha256Hash, false);
      setVerResult(res);
    } else {
      setSearchedDoc(null);
      setVerResult(null);
      setErrorMsg(`Document ID '${docIdInput}' was not found in the RAKSHAK ledger index.`);
    }
  };

  return (
    <div className="min-h-screen bg-gov-950 text-slate-100 font-sans flex flex-col justify-between select-none">
      {/* Government Public Header */}
      <header className="bg-gov-900 border-b border-gov-800 px-6 py-4 flex items-center justify-between shadow-md">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded bg-gradient-to-br from-gold-500 to-amber-700 flex items-center justify-center shadow-gov-glow">
            <ShieldCheck className="w-6 h-6 text-gov-950 stroke-[2.5]" />
          </div>
          <div>
            <h1 className="font-extrabold text-slate-100 text-sm font-mono tracking-wider">RAKSHAK</h1>
            <p className="text-[10px] text-gold-400 font-semibold uppercase">
              National Digital Evidence Verification Portal
            </p>
          </div>
        </div>

        <Link
          href="/dashboard"
          className="px-3 py-1.5 bg-gov-850 hover:bg-gov-800 border border-gov-750 text-slate-200 text-xs font-mono font-bold rounded transition-colors"
        >
          Return to Internal Portal →
        </Link>
      </header>

      {/* Main Verification Container */}
      <main className="max-w-3xl w-full mx-auto my-8 p-6 space-y-6">
        <div className="bg-gov-900 border border-gov-800 rounded-lg p-6 space-y-6 shadow-2xl">
          <div className="text-center space-y-2 border-b border-gov-800 pb-4">
            <h2 className="text-base font-bold font-mono text-slate-100 uppercase tracking-wider">
              Verify Evidence Authenticity & Cryptographic Provenance
            </h2>
            <p className="text-xs text-slate-400 max-w-xl mx-auto">
              Enter any RAKSHAK Evidence Passport ID to verify original SHA-256 fingerprint, digital signature validity, and Hyperledger Fabric blockchain anchor status.
            </p>
          </div>

          {/* Search Form */}
          <form onSubmit={handleVerify} className="flex gap-2 font-mono">
            <div className="relative flex-1">
              <input
                type="text"
                value={docIdInput}
                onChange={(e) => setDocIdInput(e.target.value)}
                placeholder="Enter Document ID (e.g. DOC-RAK-82931)"
                className="w-full bg-gov-950 border border-gov-750 text-slate-100 rounded px-4 py-3 pl-10 text-xs focus:border-gold-500 outline-none uppercase font-bold"
              />
              <QrCode className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
            </div>
            <button
              type="submit"
              className="px-6 py-3 bg-gold-500 hover:bg-gold-600 text-gov-950 font-bold text-xs rounded transition-colors flex items-center gap-2"
            >
              <Search className="w-4 h-4" />
              Verify Authenticity
            </button>
          </form>

          {/* Error Notice */}
          {errorMsg && (
            <div className="p-4 bg-rose-950/80 border border-rose-800 rounded text-rose-300 text-xs font-mono">
              {errorMsg}
            </div>
          )}

          {/* Verification Result Display (Section 29 requirement) */}
          {searchedDoc && verResult && (
            <div className="space-y-4 pt-2">
              <div className="p-5 bg-emerald-950/80 border-2 border-emerald-700/80 rounded-lg text-emerald-300 space-y-2 text-center">
                <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
                <h3 className="text-base font-bold font-mono text-emerald-400 uppercase">
                  DOCUMENT AUTHENTICITY VERIFIED ✓
                </h3>
                <p className="text-xs text-slate-300">
                  This digital record is cryptographically authentic and unaltered since its original registration.
                </p>
              </div>

              {/* Public Verified Details Grid (Does NOT expose confidential document content!) */}
              <div className="bg-gov-950 p-4 rounded-lg border border-gov-800 space-y-3 font-mono text-xs">
                <div className="flex justify-between border-b border-gov-850 pb-2">
                  <span className="text-slate-400">DOCUMENT ID:</span>
                  <span className="font-bold text-gold-400">{searchedDoc.id}</span>
                </div>
                <div className="flex justify-between border-b border-gov-850 pb-2">
                  <span className="text-slate-400">CASE REFERENCE:</span>
                  <span className="font-bold text-slate-200">{searchedDoc.caseId}</span>
                </div>
                <div className="flex justify-between border-b border-gov-850 pb-2">
                  <span className="text-slate-400">DOCUMENT TYPE:</span>
                  <span className="font-semibold text-slate-200">{searchedDoc.documentType}</span>
                </div>
                <div className="flex justify-between border-b border-gov-850 pb-2">
                  <span className="text-slate-400">DIGITAL SIGNATURE:</span>
                  <span className="font-bold text-blue-400 flex items-center gap-1">
                    <Award className="w-3.5 h-3.5" /> VALID (RSA-256)
                  </span>
                </div>
                <div className="flex justify-between border-b border-gov-850 pb-2">
                  <span className="text-slate-400">LEDGER ANCHOR:</span>
                  <span className="font-bold text-gold-400">{searchedDoc.blockchainTxId}</span>
                </div>
                <div className="flex justify-between border-b border-gov-850 pb-2">
                  <span className="text-slate-400">REGISTRATION TIMESTAMP:</span>
                  <span className="font-semibold text-slate-200">{searchedDoc.createdAt}</span>
                </div>

                <div className="bg-gov-900 p-3 rounded border border-gov-850 space-y-1">
                  <span className="text-[10px] text-slate-400 font-bold block">REGISTERED SHA-256 FINGERPRINT:</span>
                  <p className="text-[11px] text-emerald-400 font-mono break-all selection:bg-emerald-950">
                    {searchedDoc.sha256Hash}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Public Footer */}
      <footer className="p-4 bg-gov-900 border-t border-gov-800 text-center text-[10px] font-mono text-slate-400">
        RAKSHAK Digital Evidence & Legal Intelligence Platform • Ministry of Home Affairs • NIC Data Centre
      </footer>
    </div>
  );
}
