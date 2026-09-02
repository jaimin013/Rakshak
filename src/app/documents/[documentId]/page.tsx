'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { EnterpriseSidebar } from '@/components/layout/EnterpriseSidebar';
import { HeaderBar } from '@/components/layout/HeaderBar';
import { documentStore } from '@/lib/services/documentStore';
import { authStore } from '@/lib/services/authStore';
import { auditStore } from '@/lib/services/auditStore';
import { DocumentItem, User } from '@/types';
import { 
  FileText, 
  Lock, 
  ShieldCheck, 
  ShieldAlert, 
  Clock, 
  Award, 
  GitCommit, 
  Activity, 
  Sparkles, 
  EyeOff, 
  Download, 
  Share2, 
  ArrowLeft,
  ChevronRight,
  FileCheck
} from 'lucide-react';
import { IntegrityBadge, ClassificationBadge, LedgerBadge } from '@/components/common/SecurityBadge';
import { IntegrityModal } from '@/components/common/IntegrityModal';
import { RedactModal } from '@/components/common/RedactModal';

export default function DocumentViewerPage() {
  const params = useParams();
  const router = useRouter();
  const documentId = (params?.documentId as string) || 'DOC-RAK-82931';

  const [currentUser, setCurrentUser] = useState<User>(authStore.getCurrentUser());
  const [doc, setDoc] = useState<DocumentItem | undefined>(documentStore.getDocumentById(documentId));
  const [activeRightTab, setActiveRightTab] = useState<'passport' | 'versions' | 'custody' | 'audit' | 'ai'>('passport');
  
  const [showVerifyModal, setShowVerifyModal] = useState(false);
  const [showRedactModal, setShowRedactModal] = useState(false);

  useEffect(() => {
    const unsubAuth = authStore.subscribe(() => {
      const u = authStore.getCurrentUser();
      setCurrentUser(u);
    });
    const d = documentStore.getDocumentById(documentId);
    setDoc(d);

    // Evaluate Access Control & log event if view is attempted
    if (d) {
      const perm = authStore.canViewDocument(d);
      if (perm.allowed) {
        auditStore.logEvent(
          authStore.getCurrentUser(),
          'VIEW',
          d.id,
          'DOCUMENT',
          'ACCESS_GRANTED',
          `Opened document viewer for ${d.title} (v${d.currentVersion})`,
          d.caseId
        );
      } else {
        auditStore.logEvent(
          authStore.getCurrentUser(),
          'VIEW',
          d.id,
          'DOCUMENT',
          'ACCESS_DENIED',
          `SECURITY ALERT: Unauthorized attempt to view ${d.classification} document ${d.id} by ${authStore.getCurrentUser().name}`,
          d.caseId
        );
      }
    }

    return unsubAuth;
  }, [documentId]);

  if (!doc) {
    return (
      <div className="flex h-screen bg-gov-950 text-slate-100 font-sans">
        <EnterpriseSidebar />
        <div className="flex-1 flex flex-col items-center justify-center space-y-4">
          <FileText className="w-12 h-12 text-slate-400" />
          <h2 className="text-sm font-bold font-mono">Document {documentId} Not Found</h2>
          <button onClick={() => router.back()} className="px-4 py-2 bg-gov-800 text-xs font-bold rounded">
            Return Back
          </button>
        </div>
      </div>
    );
  }

  const access = authStore.canViewDocument(doc);
  const custodyEvents = documentStore.getCustodyEventsForDoc(doc.id);

  return (
    <div className="flex h-screen bg-gov-950 text-slate-100 overflow-hidden font-sans">
      <EnterpriseSidebar />

      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <HeaderBar title={`Evidence Viewer — ${doc.id}`} />

        <main className="p-6 space-y-4">
          {/* Header Action Bar */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-gov-900 p-4 border border-gov-800 rounded-lg shadow-lg">
            <div className="flex items-center gap-3">
              <button
                onClick={() => router.back()}
                className="p-2 bg-gov-950 hover:bg-gov-850 border border-gov-750 rounded text-slate-300 transition-colors"
                title="Back to Case"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <div>
                <div className="flex items-center gap-2 font-mono text-xs">
                  <span className="font-bold text-gold-400">{doc.id}</span>
                  <span className="text-slate-400">• Case: {doc.caseId}</span>
                  <ClassificationBadge classification={doc.classification} />
                </div>
                <h1 className="text-base font-bold text-slate-100 truncate max-w-xl">{doc.title}</h1>
              </div>
            </div>

            {/* Viewer Controls */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowVerifyModal(true)}
                className="px-3 py-1.5 bg-gold-500 hover:bg-gold-600 text-gov-950 font-bold text-xs rounded transition-colors flex items-center gap-1.5"
              >
                <FileCheck className="w-4 h-4" />
                Verify Cryptographic Hash
              </button>
              {access.allowed && (
                <button
                  onClick={() => setShowRedactModal(true)}
                  className="px-3 py-1.5 bg-gov-850 hover:bg-gov-800 border border-gov-750 text-slate-200 text-xs font-bold rounded transition-colors flex items-center gap-1.5"
                >
                  <EyeOff className="w-4 h-4 text-gold-400" />
                  Redact Derivative
                </button>
              )}
            </div>
          </div>

          {/* DENIED ACCESS BANNER (Section 20 requirement) */}
          {!access.allowed ? (
            <div className="bg-rose-950/80 border-2 border-rose-700 rounded-lg p-8 text-center space-y-4 shadow-2xl">
              <div className="w-16 h-16 bg-rose-900 text-rose-300 rounded-full flex items-center justify-center mx-auto border border-rose-600">
                <Lock className="w-8 h-8" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-rose-200 font-mono">ACCESS DENIED TO CONFIDENTIAL EVIDENCE</h2>
                <p className="text-xs text-rose-300 max-w-md mx-auto mt-1 font-mono">
                  {access.reason}
                </p>
              </div>
              <div className="bg-gov-950 p-3 rounded border border-rose-900 max-w-md mx-auto text-[11px] font-mono text-slate-400">
                SECURITY LOG ENTRY CREATED: Event AUD-{Date.now().toString().substring(8)} generated and flagged to Ministry Cyber Audit.
              </div>
            </div>
          ) : (
            /* SPLIT SCREEN VIEWER (Section 14 requirement) */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* LEFT COL (7 cols): Document Preview & OCR Text */}
              <div className="lg:col-span-7 bg-gov-900 border border-gov-800 rounded-lg p-5 flex flex-col h-[700px] shadow-2xl overflow-hidden">
                <div className="flex items-center justify-between border-b border-gov-800 pb-3 font-mono text-xs">
                  <span className="font-bold text-slate-200 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-gold-400" />
                    DIGITAL PREVIEW • {doc.fileName}
                  </span>
                  <span className="text-[10px] text-slate-400">PaddleOCR Extracted Vector File</span>
                </div>

                {/* Rendered Document Text Box / Mock Viewer */}
                <div className="flex-1 bg-gov-950 my-4 p-6 rounded border border-gov-850 overflow-y-auto font-mono text-xs text-slate-200 leading-relaxed space-y-4 select-text">
                  <div className="border-b border-gov-800 pb-2 text-[10px] text-gold-400 font-bold flex justify-between">
                    <span>STATE POLICE / EVIDENCE PREVIEW CONTAINER</span>
                    <span>CONFIDENTIAL RECORD</span>
                  </div>
                  <pre className="whitespace-pre-wrap font-mono text-slate-200 text-xs">
                    {doc.ocrText || 'No OCR text extracted for this derivative.'}
                  </pre>
                </div>

                <div className="border-t border-gov-800 pt-3 flex items-center justify-between text-[11px] font-mono text-slate-400">
                  <span>SHA-256: {doc.sha256Hash.substring(0, 24)}...</span>
                  <span className="text-emerald-400">Digital Signature: VALID ✓</span>
                </div>
              </div>

              {/* RIGHT COL (5 cols): Metadata, Passport, Tabs */}
              <div className="lg:col-span-5 space-y-4">
                {/* Tabs Selector Header */}
                <div className="bg-gov-900 border border-gov-800 rounded-lg p-2 flex items-center gap-1 font-mono text-xs">
                  {[
                    { id: 'passport', label: 'Passport', icon: ShieldCheck },
                    { id: 'versions', label: `Versions (${doc.versions.length})`, icon: Clock },
                    { id: 'custody', label: 'Custody', icon: GitCommit },
                    { id: 'ai', label: 'AI Metadata', icon: Sparkles },
                  ].map((t) => {
                    const Icon = t.icon;
                    const isSelected = activeRightTab === t.id;
                    return (
                      <button
                        key={t.id}
                        onClick={() => setActiveRightTab(t.id as any)}
                        className={`flex-1 py-1.5 px-2 rounded font-bold text-center flex items-center justify-center gap-1 transition-colors ${
                          isSelected
                            ? 'bg-gov-800 text-gold-400 border border-gold-500/40'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Tab 1: Digital Evidence Passport */}
                {activeRightTab === 'passport' && (
                  <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 space-y-4 shadow-xl text-xs font-mono">
                    <div className="flex items-center justify-between border-b border-gov-800 pb-3">
                      <span className="font-bold text-gold-400 uppercase">Document Identity Metadata</span>
                      <IntegrityBadge status={doc.integrityStatus} />
                    </div>

                    <div className="space-y-2.5">
                      <div className="flex justify-between bg-gov-950 p-2 rounded">
                        <span className="text-slate-400">Document ID:</span>
                        <span className="font-bold text-slate-100">{doc.id}</span>
                      </div>
                      <div className="flex justify-between bg-gov-950 p-2 rounded">
                        <span className="text-slate-400">Document Type:</span>
                        <span className="font-bold text-slate-100">{doc.documentType}</span>
                      </div>
                      <div className="flex justify-between bg-gov-950 p-2 rounded">
                        <span className="text-slate-400">Classification:</span>
                        <ClassificationBadge classification={doc.classification} />
                      </div>
                      <div className="flex justify-between bg-gov-950 p-2 rounded">
                        <span className="text-slate-400">Owner Officer:</span>
                        <span className="font-semibold text-slate-200">{doc.ownerName}</span>
                      </div>
                      <div className="flex justify-between bg-gov-950 p-2 rounded">
                        <span className="text-slate-400">Registered Date:</span>
                        <span className="font-semibold text-slate-200">{doc.createdAt}</span>
                      </div>
                      <div className="flex justify-between bg-gov-950 p-2 rounded">
                        <span className="text-slate-400">Ledger Anchor:</span>
                        <LedgerBadge status={doc.blockchainAnchorStatus} txId={doc.blockchainTxId} />
                      </div>
                    </div>

                    <div className="bg-gov-950 p-3 rounded border border-gov-850 space-y-1">
                      <span className="text-[10px] text-gold-400 font-bold block">IMMUTABLE SHA-256 CHECKSUM:</span>
                      <p className="text-[11px] text-slate-300 break-all select-all font-mono">
                        {doc.sha256Hash}
                      </p>
                    </div>
                  </div>
                )}

                {/* Tab 2: Version Control (Section 17 requirement) */}
                {activeRightTab === 'versions' && (
                  <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 space-y-4 shadow-xl text-xs font-mono">
                    <div className="flex items-center justify-between border-b border-gov-800 pb-3">
                      <span className="font-bold text-gold-400 uppercase">Version History (Immutably Preserved)</span>
                    </div>

                    <div className="space-y-3">
                      {doc.versions.map((ver) => (
                        <div key={ver.versionId} className="p-3 bg-gov-950 rounded border border-gov-800 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-slate-100">
                              Version {ver.versionNumber} ({ver.versionId})
                            </span>
                            <span className="text-[10px] bg-gov-800 text-slate-300 px-1.5 py-0.2 rounded">
                              {ver.createdAt}
                            </span>
                          </div>
                          <p className="text-slate-300 text-[11px] font-sans">{ver.changeSummary}</p>
                          <div className="text-[10px] text-slate-400 break-all truncate border-t border-gov-850 pt-1">
                            SHA-256: {ver.sha256Hash.substring(0, 20)}...
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Tab 3: Custody */}
                {activeRightTab === 'custody' && (
                  <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 space-y-4 shadow-xl text-xs font-mono">
                    <span className="font-bold text-gold-400 uppercase block border-b border-gov-800 pb-2">
                      Chain of Custody Events
                    </span>
                    <div className="space-y-2">
                      {custodyEvents.map((c) => (
                        <div key={c.id} className="p-2.5 bg-gov-950 rounded border border-gov-850 space-y-1">
                          <div className="flex justify-between font-bold text-slate-200">
                            <span>{c.timestamp}</span>
                            <span className="text-emerald-400">{c.action}</span>
                          </div>
                          <p className="text-slate-400">{c.actorName} ({c.actorDepartment})</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Tab 4: AI Metadata */}
                {activeRightTab === 'ai' && (
                  <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 space-y-4 shadow-xl text-xs font-mono">
                    <span className="font-bold text-blue-400 uppercase block border-b border-gov-800 pb-2">
                      AI Derived Entities & Summary
                    </span>
                    <p className="text-slate-300 font-sans text-xs">{doc.aiSummary}</p>
                    <div>
                      <span className="text-slate-400 text-[10px] block mb-1">EXTRACTED ENTITIES:</span>
                      <div className="flex flex-wrap gap-1.5">
                        {doc.extractedEntities?.map((e, idx) => (
                          <span key={idx} className="px-2 py-0.5 bg-gov-950 text-gold-400 border border-gov-800 rounded text-[10px]">
                            {e}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {showVerifyModal && (
        <IntegrityModal doc={doc} onClose={() => setShowVerifyModal(false)} />
      )}

      {showRedactModal && (
        <RedactModal
          doc={doc}
          onClose={() => setShowRedactModal(false)}
          onRedactSuccess={(newDoc) => router.push(`/documents/${newDoc.id}`)}
        />
      )}
    </div>
  );
}
