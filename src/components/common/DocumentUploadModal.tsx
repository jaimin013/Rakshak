'use client';

import React, { useState } from 'react';
import { documentStore } from '@/lib/services/documentStore';
import { authStore } from '@/lib/services/authStore';
import { DocumentType, CaseClassification, DocumentItem } from '@/types';
import { X, UploadCloud, ShieldCheck, CheckCircle2, RefreshCw, FileText, Lock, Sparkles } from 'lucide-react';

export const DocumentUploadModal: React.FC<{ caseId: string; onClose: () => void; onUploadSuccess: (doc: DocumentItem) => void }> = ({
  caseId,
  onClose,
  onUploadSuccess,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [docType, setDocType] = useState<DocumentType>('WITNESS_STATEMENT');
  const [classification, setClassification] = useState<CaseClassification>('CONFIDENTIAL');
  const [step, setStep] = useState<'SELECT' | 'PROCESSING' | 'SUCCESS'>('SELECT');
  
  // Pipeline stage tracking for visually convincing demo
  const [secProgress, setSecProgress] = useState({
    malwareScan: false,
    validation: false,
    sha256Hash: false,
    timestamp: false,
    storage: false,
  });
  const [aiProgress, setAiProgress] = useState({
    classification: false,
    ocr: false,
    entityExtraction: false,
    searchIndexing: false,
  });
  const [createdDoc, setCreatedDoc] = useState<DocumentItem | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
    }
  };

  const handleStartUpload = async () => {
    if (!file) return;
    setStep('PROCESSING');

    // Simulate security processing timeline
    await new Promise(r => setTimeout(r, 400));
    setSecProgress(p => ({ ...p, malwareScan: true }));

    await new Promise(r => setTimeout(r, 400));
    setSecProgress(p => ({ ...p, validation: true }));

    await new Promise(r => setTimeout(r, 500));
    setSecProgress(p => ({ ...p, sha256Hash: true }));

    await new Promise(r => setTimeout(r, 300));
    setSecProgress(p => ({ ...p, timestamp: true }));

    await new Promise(r => setTimeout(r, 400));
    setSecProgress(p => ({ ...p, storage: true }));

    // Simulate AI intelligence processing timeline
    await new Promise(r => setTimeout(r, 400));
    setAiProgress(p => ({ ...p, classification: true }));

    await new Promise(r => setTimeout(r, 500));
    setAiProgress(p => ({ ...p, ocr: true }));

    await new Promise(r => setTimeout(r, 400));
    setAiProgress(p => ({ ...p, entityExtraction: true }));

    await new Promise(r => setTimeout(r, 300));
    setAiProgress(p => ({ ...p, searchIndexing: true }));

    // Execute real store creation
    const currentUser = authStore.getCurrentUser();
    const doc = await documentStore.uploadDocument(file, caseId, docType, classification, currentUser);
    setCreatedDoc(doc);
    setStep('SUCCESS');
    onUploadSuccess(doc);
  };

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-gov-900 border border-gov-700 rounded-lg max-w-xl w-full shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 bg-gov-950 border-b border-gov-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <UploadCloud className="w-5 h-5 text-gold-400" />
            <h3 className="text-sm font-bold text-slate-100 font-mono">
              SECURE EVIDENCE REGISTRATION & PROCESSING PIPELINE
            </h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-200">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6">
          {step === 'SELECT' && (
            <div className="space-y-4">
              {/* File Dropzone */}
              <div className="border-2 border-dashed border-gov-700 hover:border-gold-500/60 rounded-lg p-6 text-center bg-gov-950/40 transition-colors">
                <input
                  type="file"
                  onChange={handleFileChange}
                  className="hidden"
                  id="evidence-file-input"
                />
                <label htmlFor="evidence-file-input" className="cursor-pointer space-y-2 block">
                  <FileText className="w-10 h-10 text-gold-400 mx-auto" />
                  <div className="text-xs font-semibold text-slate-200">
                    {file ? file.name : 'Click to select legal document or evidence file'}
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Supports PDF, DOCX, Scanned Images, Audio/Video Transcripts (Max 50MB)
                  </p>
                </label>
              </div>

              {/* Form Metadata Fields */}
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] font-mono text-slate-300 mb-1">Document Category</label>
                  <select
                    value={docType}
                    onChange={(e) => setDocType(e.target.value as DocumentType)}
                    className="w-full bg-gov-950 border border-gov-750 text-slate-200 rounded p-2 focus:border-gold-500 outline-none font-mono"
                  >
                    <option value="WITNESS_STATEMENT">Witness Statement (Sec 161 Cr.P.C.)</option>
                    <option value="FIR">First Information Report (FIR)</option>
                    <option value="SITE_INSPECTION_REPORT">Site Inspection / Panchnama Report</option>
                    <option value="CCTV_EVIDENCE">CCTV Video / Forensic Frame</option>
                    <option value="SEIZURE_MEMO">Seizure Memo (Sec 102 Cr.P.C.)</option>
                    <option value="FORENSIC_REPORT">Forensic Laboratory (FSL) Report</option>
                    <option value="CHARGE_SHEET_DRAFT">Charge Sheet Draft (Sec 173 Cr.P.C.)</option>
                    <option value="COURT_FILING">Court Filing / Search Warrant Order</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-mono text-slate-300 mb-1">Security Classification</label>
                  <select
                    value={classification}
                    onChange={(e) => setClassification(e.target.value as CaseClassification)}
                    className="w-full bg-gov-950 border border-gov-750 text-slate-200 rounded p-2 focus:border-gold-500 outline-none font-mono"
                  >
                    <option value="RESTRICTED">RESTRICTED</option>
                    <option value="CONFIDENTIAL">CONFIDENTIAL</option>
                    <option value="SECRET">SECRET</option>
                    <option value="TOP_SECRET">TOP SECRET</option>
                  </select>
                </div>
              </div>

              <div className="pt-2">
                <button
                  disabled={!file}
                  onClick={handleStartUpload}
                  className="w-full py-2.5 bg-gold-500 hover:bg-gold-600 disabled:opacity-40 text-gov-950 font-bold text-xs rounded transition-colors flex items-center justify-center gap-2"
                >
                  <Lock className="w-4 h-4" />
                  Initiate Secure Registration Pipeline
                </button>
              </div>
            </div>
          )}

          {step === 'PROCESSING' && (
            <div className="space-y-5 py-2 font-mono text-xs">
              {/* Section 1: Security Processing */}
              <div className="bg-gov-950 p-4 rounded border border-gov-800 space-y-2">
                <span className="text-[11px] font-bold text-gold-400 block border-b border-gov-850 pb-1 uppercase">
                  1. SECURITY & CRYPTOGRAPHIC PIPELINE
                </span>
                <div className="space-y-1.5 text-slate-300">
                  <div className="flex items-center justify-between">
                    <span>ClamAV Malware & Virus Scan</span>
                    {secProgress.malwareScan ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <RefreshCw className="w-3.5 h-3.5 text-amber-400 animate-spin" />}
                  </div>
                  <div className="flex items-center justify-between">
                    <span>File Format & Magic Byte Validation</span>
                    {secProgress.validation ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <RefreshCw className="w-3.5 h-3.5 text-amber-400 animate-spin" />}
                  </div>
                  <div className="flex items-center justify-between">
                    <span>SHA-256 Cryptographic Fingerprint Generation</span>
                    {secProgress.sha256Hash ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <RefreshCw className="w-3.5 h-3.5 text-amber-400 animate-spin" />}
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Hyperledger Fabric Blockchain Anchor</span>
                    {secProgress.timestamp ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <RefreshCw className="w-3.5 h-3.5 text-amber-400 animate-spin" />}
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Immutable MinIO Evidence Vault Encryption</span>
                    {secProgress.storage ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <RefreshCw className="w-3.5 h-3.5 text-amber-400 animate-spin" />}
                  </div>
                </div>
              </div>

              {/* Section 2: AI Intelligence Processing */}
              <div className="bg-gov-950 p-4 rounded border border-gov-800 space-y-2">
                <span className="text-[11px] font-bold text-blue-400 block border-b border-gov-850 pb-1 uppercase flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                  2. CASELENS INTELLIGENCE & OCR PIPELINE
                </span>
                <div className="space-y-1.5 text-slate-300">
                  <div className="flex items-center justify-between">
                    <span>Automated Document Classification</span>
                    {aiProgress.classification ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <RefreshCw className="w-3.5 h-3.5 text-amber-400 animate-spin" />}
                  </div>
                  <div className="flex items-center justify-between">
                    <span>PaddleOCR Text Extraction Engine</span>
                    {aiProgress.ocr ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <RefreshCw className="w-3.5 h-3.5 text-amber-400 animate-spin" />}
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Entity & Relationship Extraction</span>
                    {aiProgress.entityExtraction ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <RefreshCw className="w-3.5 h-3.5 text-amber-400 animate-spin" />}
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Vector Embedding & Search Indexing</span>
                    {aiProgress.searchIndexing ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <RefreshCw className="w-3.5 h-3.5 text-amber-400 animate-spin" />}
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 'SUCCESS' && createdDoc && (
            <div className="space-y-4 py-2 text-center">
              <div className="w-12 h-12 bg-emerald-950 text-emerald-400 rounded-full flex items-center justify-center mx-auto border border-emerald-700">
                <ShieldCheck className="w-7 h-7" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-100">Document Securely Registered</h4>
                <p className="text-xs text-slate-300 font-mono mt-1">Document ID: {createdDoc.id}</p>
              </div>

              <div className="bg-gov-950 p-3 rounded border border-gov-800 text-left font-mono text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-400">Integrity Status:</span>
                  <span className="text-emerald-400 font-bold">VERIFIED</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Classification:</span>
                  <span className="text-slate-200 font-bold">{createdDoc.classification}</span>
                </div>
                <div className="flex justify-between truncate">
                  <span className="text-slate-400">Ledger Tx ID:</span>
                  <span className="text-gold-400 font-bold truncate">{createdDoc.blockchainTxId}</span>
                </div>
              </div>

              <button
                onClick={onClose}
                className="w-full py-2.5 bg-gov-800 hover:bg-gov-750 text-slate-200 text-xs font-bold rounded transition-colors"
              >
                Close & View Evidence List
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
