'use client';

import React, { useState, useEffect } from 'react';
import { useParams } from 'next/navigation';
import { EnterpriseSidebar } from '@/components/layout/EnterpriseSidebar';
import { HeaderBar } from '@/components/layout/HeaderBar';
import { SEED_CASES, SEED_DOCUMENTS, SEED_CUSTODY_EVENTS, SEED_AUDIT_EVENTS } from '@/lib/seedData';
import { authStore } from '@/lib/services/authStore';
import { documentStore } from '@/lib/services/documentStore';
import { Case, DocumentItem, User } from '@/types';
import Link from 'next/link';
import { 
  FolderKanban, 
  FileText, 
  ShieldCheck, 
  Clock, 
  Activity, 
  Network, 
  Sparkles, 
  GitCommit, 
  Lock, 
  Upload, 
  Eye, 
  CheckCircle2, 
  AlertTriangle,
  ChevronRight,
  ShieldAlert
} from 'lucide-react';
import { IntegrityBadge, ClassificationBadge } from '@/components/common/SecurityBadge';
import { EvidencePassportCard } from '@/components/common/EvidencePassportCard';
import { IntegrityModal } from '@/components/common/IntegrityModal';
import { DocumentUploadModal } from '@/components/common/DocumentUploadModal';
import { RedactModal } from '@/components/common/RedactModal';
import { EmergencyBreakGlassModal } from '@/components/common/EmergencyBreakGlassModal';
import { CaseLensChat } from '@/components/ai/CaseLensChat';
import { EntityGraphView } from '@/components/graph/EntityGraphView';

export default function CaseWorkspacePage() {
  const params = useParams();
  const caseId = (params?.caseId as string) || 'CR-2026-005821';
  
  const [currentUser, setCurrentUser] = useState<User>(authStore.getCurrentUser());
  const [activeTab, setActiveTab] = useState<'overview' | 'documents' | 'timeline' | 'graph' | 'ai' | 'custody' | 'audit'>('overview');
  
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [selectedDocForVerify, setSelectedDocForVerify] = useState<DocumentItem | null>(null);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [selectedDocForRedact, setSelectedDocForRedact] = useState<DocumentItem | null>(null);
  const [showBreakGlassModal, setShowBreakGlassModal] = useState(false);

  const targetCase: Case = SEED_CASES.find(c => c.id === caseId) || SEED_CASES[0];

  useEffect(() => {
    const unsubAuth = authStore.subscribe(() => {
      setCurrentUser(authStore.getCurrentUser());
    });
    const unsubDoc = documentStore.subscribe(() => {
      setDocuments(documentStore.getDocumentsByCaseId(caseId));
    });
    setDocuments(documentStore.getDocumentsByCaseId(caseId));

    return () => {
      unsubAuth();
      unsubDoc();
    };
  }, [caseId]);

  return (
    <div className="flex h-screen bg-gov-950 text-slate-100 overflow-hidden font-sans">
      <EnterpriseSidebar />

      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <HeaderBar title={`Case Workspace — ${targetCase.id}`} />

        <main className="p-6 space-y-6">
          {/* Top Case Identity Banner (Section 11 requirement) */}
          <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 shadow-xl space-y-4">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-gov-800 pb-4">
              <div>
                <div className="flex items-center gap-2 font-mono text-xs mb-1">
                  <span className="font-bold text-gold-400 bg-gov-950 px-2 py-0.5 rounded border border-gov-800">
                    {targetCase.id}
                  </span>
                  <span className={`font-bold px-2 py-0.5 rounded text-[10px] ${
                    targetCase.status === 'ACTIVE' ? 'bg-emerald-950 text-emerald-400 border border-emerald-800' : 'bg-amber-950 text-amber-400 border border-amber-800'
                  }`}>
                    {targetCase.status}
                  </span>
                  <ClassificationBadge classification={targetCase.classification} />
                </div>
                <h1 className="text-xl font-extrabold text-slate-100">{targetCase.title}</h1>
                <p className="text-xs text-slate-400 mt-1 max-w-3xl">{targetCase.description}</p>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowUploadModal(true)}
                  className="px-3.5 py-2 bg-gold-500 hover:bg-gold-600 text-gov-950 font-bold text-xs rounded transition-colors flex items-center gap-1.5 shadow-md"
                >
                  <Upload className="w-4 h-4" />
                  Upload Evidence File
                </button>
                <button
                  onClick={() => setShowBreakGlassModal(true)}
                  className="px-3 py-2 bg-rose-950 hover:bg-rose-900 text-rose-300 border border-rose-800 text-xs font-bold rounded transition-colors flex items-center gap-1.5"
                >
                  <ShieldAlert className="w-4 h-4 text-rose-400" />
                  Emergency Break-Glass
                </button>
              </div>
            </div>

            {/* Case Overview Metadata Grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs font-mono">
              <div className="bg-gov-950 p-2.5 rounded border border-gov-850">
                <span className="text-[10px] text-slate-400 block uppercase">Lead Investigating Officer</span>
                <span className="font-bold text-slate-200">{targetCase.leadOfficerName}</span>
              </div>
              <div className="bg-gov-950 p-2.5 rounded border border-gov-850">
                <span className="text-[10px] text-slate-400 block uppercase">Supervising SP</span>
                <span className="font-bold text-slate-200">{targetCase.supervisingOfficerName}</span>
              </div>
              <div className="bg-gov-950 p-2.5 rounded border border-gov-850">
                <span className="text-[10px] text-slate-400 block uppercase">Police Station & Unit</span>
                <span className="font-semibold text-slate-200 truncate block">{targetCase.policeStation}</span>
              </div>
              <div className="bg-gov-950 p-2.5 rounded border border-gov-850">
                <span className="text-[10px] text-slate-400 block uppercase">Evidence Items / Status</span>
                <span className="font-bold text-emerald-400">{documents.length} Objects • Integrity Verified</span>
              </div>
            </div>

            {/* Workspace Sub-Navigation Tabs (Section 11 requirement) */}
            <div className="flex items-center gap-1 border-b border-gov-800 pt-2 overflow-x-auto text-xs font-mono">
              {[
                { id: 'overview', label: 'Workspace Overview', icon: FolderKanban },
                { id: 'documents', label: `Documents & Evidence (${documents.length})`, icon: FileText },
                { id: 'timeline', label: 'AI Timeline', icon: Clock },
                { id: 'graph', label: 'Entity Topology Graph', icon: Network },
                { id: 'ai', label: 'CaseLens AI Assistant', icon: Sparkles },
                { id: 'custody', label: 'Chain of Custody', icon: GitCommit },
                { id: 'audit', label: 'Case Audit Trail', icon: Activity },
              ].map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id as any)}
                    className={`flex items-center gap-2 px-3.5 py-2 border-b-2 font-bold whitespace-nowrap transition-colors ${
                      isActive
                        ? 'border-gold-500 text-gold-400 bg-gov-850/60'
                        : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-gov-850/30'
                    }`}
                  >
                    <Icon className={`w-4 h-4 ${isActive ? 'text-gold-400' : 'text-slate-400'}`} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Flagship Digital Evidence Passport for Primary Document */}
              {documents.length > 0 && (
                <div>
                  <h3 className="text-xs font-mono font-bold text-gold-400 uppercase mb-2">
                    Primary Digital Evidence Passport (Featured Object)
                  </h3>
                  <EvidencePassportCard
                    doc={documents[0]}
                    onVerifyClick={() => setSelectedDocForVerify(documents[0])}
                  />
                </div>
              )}

              {/* Documents Table */}
              <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 space-y-4 shadow-xl">
                <div className="flex items-center justify-between border-b border-gov-800 pb-3">
                  <h3 className="text-xs font-bold text-slate-100 font-mono uppercase">
                    Case Documents & Evidence Register
                  </h3>
                  <button
                    onClick={() => setActiveTab('documents')}
                    className="text-xs text-gold-400 hover:underline font-mono"
                  >
                    View All {documents.length} Files →
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs font-mono">
                    <thead className="bg-gov-950 text-slate-400 border-b border-gov-800">
                      <tr>
                        <th className="p-3">Document ID</th>
                        <th className="p-3">Title & File</th>
                        <th className="p-3">Type</th>
                        <th className="p-3">Classification</th>
                        <th className="p-3">Version</th>
                        <th className="p-3">Integrity</th>
                        <th className="p-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gov-800">
                      {documents.map((doc) => {
                        const perm = authStore.canViewDocument(doc);
                        return (
                          <tr key={doc.id} className="hover:bg-gov-850/60 transition-colors">
                            <td className="p-3 font-bold text-gold-400">{doc.id}</td>
                            <td className="p-3 font-sans">
                              <div className="font-bold text-slate-100">{doc.title}</div>
                              <div className="text-[10px] text-slate-400 font-mono">{doc.fileName}</div>
                            </td>
                            <td className="p-3 text-slate-300 font-semibold">{doc.documentType}</td>
                            <td className="p-3"><ClassificationBadge classification={doc.classification} /></td>
                            <td className="p-3 font-bold text-slate-200">v{doc.currentVersion}</td>
                            <td className="p-3"><IntegrityBadge status={doc.integrityStatus} /></td>
                            <td className="p-3 text-right space-x-2">
                              {perm.allowed ? (
                                <Link
                                  href={`/documents/${doc.id}`}
                                  className="px-2.5 py-1 bg-gov-800 hover:bg-gov-750 text-slate-200 rounded text-[11px] font-bold"
                                >
                                  Open Viewer
                                </Link>
                              ) : (
                                <span className="px-2.5 py-1 bg-rose-950 text-rose-400 rounded text-[10px] font-bold border border-rose-800">
                                  Restricted
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: DOCUMENTS */}
          {activeTab === 'documents' && (
            <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 space-y-4 shadow-xl">
              <div className="flex items-center justify-between border-b border-gov-800 pb-3">
                <h3 className="text-sm font-bold text-slate-100 font-mono uppercase">
                  All Case Evidence & Derivatives ({documents.length})
                </h3>
                <button
                  onClick={() => setShowUploadModal(true)}
                  className="px-3 py-1.5 bg-gold-500 hover:bg-gold-600 text-gov-950 font-bold text-xs rounded transition-colors flex items-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload File
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {documents.map((doc) => {
                  const perm = authStore.canViewDocument(doc);
                  return (
                    <div key={doc.id} className="bg-gov-950 border border-gov-800 rounded-lg p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-mono font-bold text-gold-400">{doc.id}</span>
                        <div className="flex items-center gap-1.5">
                          <IntegrityBadge status={doc.integrityStatus} />
                          <ClassificationBadge classification={doc.classification} />
                        </div>
                      </div>

                      <div>
                        <h4 className="text-sm font-bold text-slate-100">{doc.title}</h4>
                        <p className="text-xs text-slate-400 mt-1 line-clamp-2">{doc.aiSummary}</p>
                      </div>

                      <div className="border-t border-gov-850 pt-2 flex items-center justify-between text-[11px] font-mono">
                        <span className="text-slate-400">Owner: {doc.ownerName}</span>
                        <div className="flex items-center gap-2">
                          {perm.allowed ? (
                            <>
                              <button
                                onClick={() => setSelectedDocForRedact(doc)}
                                className="px-2 py-1 bg-gov-850 hover:bg-gov-800 text-slate-300 rounded text-[10px]"
                              >
                                Redact
                              </button>
                              <Link
                                href={`/documents/${doc.id}`}
                                className="px-2.5 py-1 bg-gold-500 hover:bg-gold-600 text-gov-950 font-bold rounded text-[10px]"
                              >
                                Open File
                              </Link>
                            </>
                          ) : (
                            <span className="px-2 py-1 bg-rose-950 text-rose-400 rounded text-[10px] border border-rose-800 font-bold">
                              Denied
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: AI TIMELINE */}
          {activeTab === 'timeline' && (
            <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 space-y-4 shadow-xl">
              <div className="flex items-center gap-2 border-b border-gov-800 pb-3">
                <Clock className="w-5 h-5 text-gold-400" />
                <h3 className="text-sm font-bold text-slate-100 font-mono uppercase">
                  AI-Generated Chronological Investigation Timeline
                </h3>
              </div>

              <div className="relative border-l-2 border-gov-750 pl-6 space-y-6 my-4 font-mono text-xs">
                {SEED_DOCUMENTS[0] && (
                  <>
                    <div className="relative">
                      <span className="absolute -left-[31px] top-0 w-4 h-4 rounded-full bg-gold-500 border-2 border-gov-900"></span>
                      <div className="bg-gov-950 p-4 rounded border border-gov-800 space-y-1">
                        <span className="text-[10px] text-gold-400 font-bold">12 Aug 2026 • 21:30 hrs</span>
                        <h4 className="font-bold text-slate-100">Vehicle Theft Incident</h4>
                        <p className="text-slate-300 font-sans text-xs">Complainant Sanjay Patel parks white Hyundai Creta outside Bodakdev plaza. Suspect uses electronic OBD signal cloning tool to unlock vehicle at 22:10 hrs.</p>
                        <span className="text-[10px] text-slate-400 block pt-1">Source: FIR No. 0582/2026 (DOC-RAK-82931)</span>
                      </div>
                    </div>

                    <div className="relative">
                      <span className="absolute -left-[31px] top-0 w-4 h-4 rounded-full bg-blue-500 border-2 border-gov-900"></span>
                      <div className="bg-gov-950 p-4 rounded border border-gov-800 space-y-1">
                        <span className="text-[10px] text-blue-400 font-bold">12 Aug 2026 • 22:17 hrs</span>
                        <h4 className="font-bold text-slate-100">CCTV Toll Gate Capture (Cam 4B)</h4>
                        <p className="text-slate-300 font-sans text-xs">ALPR system captures stolen vehicle passing toll camera towards Sanand Bypass with 98.4% confidence match.</p>
                        <span className="text-[10px] text-slate-400 block pt-1">Source: CCTV Forensic Report (DOC-RAK-82934)</span>
                      </div>
                    </div>

                    <div className="relative">
                      <span className="absolute -left-[31px] top-0 w-4 h-4 rounded-full bg-emerald-500 border-2 border-gov-900"></span>
                      <div className="bg-gov-950 p-4 rounded border border-gov-800 space-y-1">
                        <span className="text-[10px] text-emerald-400 font-bold">21 Aug 2026 • 23:45 hrs</span>
                        <h4 className="font-bold text-slate-100">Warehouse Raid & Recovery</h4>
                        <p className="text-slate-300 font-sans text-xs">Sanand industrial warehouse raided under court search warrant. Vehicle recovered along with Autel OBD programmer.</p>
                        <span className="text-[10px] text-slate-400 block pt-1">Source: Seizure Memo (DOC-RAK-82935)</span>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: ENTITY TOPOLOGY GRAPH */}
          {activeTab === 'graph' && <EntityGraphView caseId={caseId} />}

          {/* TAB 5: CASELENS AI ASSISTANT */}
          {activeTab === 'ai' && <CaseLensChat caseId={caseId} />}

          {/* TAB 6: CHAIN OF CUSTODY */}
          {activeTab === 'custody' && (
            <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 space-y-4 shadow-xl">
              <div className="flex items-center gap-2 border-b border-gov-800 pb-3">
                <GitCommit className="w-5 h-5 text-gold-400" />
                <h3 className="text-sm font-bold text-slate-100 font-mono uppercase">
                  Immutably Logged Evidence Chain of Custody
                </h3>
              </div>

              <div className="space-y-3 font-mono text-xs">
                {SEED_CUSTODY_EVENTS.map(evt => (
                  <div key={evt.id} className="p-3 bg-gov-950 rounded border border-gov-800 space-y-1">
                    <div className="flex items-center justify-between text-slate-300">
                      <span className="font-bold text-gold-400">{evt.timestamp} • {evt.action}</span>
                      <span className="text-emerald-400 font-bold bg-emerald-950 px-2 py-0.5 rounded text-[10px]">
                        VERIFIED ✓
                      </span>
                    </div>
                    <p className="text-slate-200 font-bold">{evt.actorName} ({evt.actorDepartment})</p>
                    <p className="text-slate-400 font-sans text-xs">{evt.reason}</p>
                    <div className="text-[10px] text-slate-400 border-t border-gov-850 pt-1 flex justify-between">
                      <span>From: {evt.fromLocationDepartment}</span>
                      <span>To: {evt.toLocationDepartment}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 7: CASE AUDIT TRAIL */}
          {activeTab === 'audit' && (
            <div className="bg-gov-900 border border-gov-800 rounded-lg p-5 space-y-4 shadow-xl">
              <div className="flex items-center justify-between border-b border-gov-800 pb-3">
                <div className="flex items-center gap-2">
                  <Activity className="w-5 h-5 text-emerald-400" />
                  <h3 className="text-sm font-bold text-slate-100 font-mono uppercase">
                    Cryptographic Audit Trail for Case {caseId}
                  </h3>
                </div>
                <span className="text-[10px] font-mono bg-emerald-950 text-emerald-400 px-2 py-0.5 rounded border border-emerald-800">
                  Hash Chain Intact ✓
                </span>
              </div>

              <div className="space-y-2 font-mono text-xs">
                {SEED_AUDIT_EVENTS.map(evt => (
                  <div key={evt.id} className="p-3 bg-gov-950 rounded border border-gov-850 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">{evt.timestamp} • {evt.userName}</span>
                      <span className={evt.result === 'ACCESS_DENIED' ? 'text-rose-400 font-bold' : 'text-emerald-400 font-bold'}>
                        {evt.action} • {evt.result}
                      </span>
                    </div>
                    <p className="text-slate-200 font-sans">{evt.details}</p>
                    <div className="text-[9px] text-slate-400 break-all truncate">
                      SHA-256 Hash: {evt.hash}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Modals */}
      {selectedDocForVerify && (
        <IntegrityModal doc={selectedDocForVerify} onClose={() => setSelectedDocForVerify(null)} />
      )}

      {showUploadModal && (
        <DocumentUploadModal
          caseId={caseId}
          onClose={() => setShowUploadModal(false)}
          onUploadSuccess={() => setDocuments(documentStore.getDocumentsByCaseId(caseId))}
        />
      )}

      {selectedDocForRedact && (
        <RedactModal
          doc={selectedDocForRedact}
          onClose={() => setSelectedDocForRedact(null)}
          onRedactSuccess={() => setDocuments(documentStore.getDocumentsByCaseId(caseId))}
        />
      )}

      {showBreakGlassModal && (
        <EmergencyBreakGlassModal caseId={caseId} onClose={() => setShowBreakGlassModal(false)} />
      )}
    </div>
  );
}
