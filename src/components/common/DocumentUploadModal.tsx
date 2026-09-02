'use client';

import { useState } from 'react';
import { AlertTriangle, CheckCircle2, FileText, Loader2, UploadCloud } from 'lucide-react';
import type { CaseClassification, DocumentItem, DocumentType } from '@/types';
import { api, type PipelineStep } from '@/lib/client/api';
import { Modal } from './Modal';

const DOCUMENT_TYPES: DocumentType[] = [
  'FIR',
  'WITNESS_STATEMENT',
  'SITE_INSPECTION_REPORT',
  'CCTV_EVIDENCE',
  'SEIZURE_MEMO',
  'FORENSIC_REPORT',
  'INVESTIGATION_REPORT',
  'MEDICAL_REPORT',
  'CHARGE_SHEET_DRAFT',
  'COURT_FILING',
  'LEGAL_NOTICE',
];

const CLASSIFICATIONS: CaseClassification[] = ['RESTRICTED', 'CONFIDENTIAL', 'SECRET', 'TOP_SECRET'];

type Phase = 'SELECT' | 'RUNNING' | 'DONE' | 'REJECTED';

/**
 * Evidence intake.
 *
 * The stages shown are the stages the server actually ran, with the values it
 * actually produced — the fingerprint, the signature, the object key, the
 * ledger block. Nothing here is a timed animation.
 */
export function DocumentUploadModal({
  caseId,
  onClose,
  onUploaded,
}: {
  caseId: string;
  onClose: () => void;
  onUploaded: (document: DocumentItem) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [documentType, setDocumentType] = useState<DocumentType>('WITNESS_STATEMENT');
  const [classification, setClassification] = useState<CaseClassification>('CONFIDENTIAL');

  const [phase, setPhase] = useState<Phase>('SELECT');
  const [pipeline, setPipeline] = useState<PipelineStep[]>([]);
  const [created, setCreated] = useState<DocumentItem | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!file) return;
    setPhase('RUNNING');
    setError(null);

    const form = new FormData();
    form.append('file', file);
    form.append('caseId', caseId);
    form.append('documentType', documentType);
    form.append('classification', classification);

    try {
      const result = await api.upload(form);
      setPipeline(result.pipeline);
      setCreated(result.document);
      setPhase('DONE');
      onUploaded(result.document);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Intake failed.');
      setPhase('REJECTED');
    }
  };

  return (
    <Modal
      title="Register evidence object"
      icon={<UploadCloud className="h-4 w-4 text-gold-400" />}
      onClose={onClose}
      width="max-w-3xl"
      footer={
        phase === 'SELECT' ? (
          <>
            <button type="button" onClick={onClose} className="btn-secondary">
              Cancel
            </button>
            <button type="button" onClick={submit} disabled={!file} className="btn-primary">
              <UploadCloud className="h-4 w-4" />
              Register &amp; anchor
            </button>
          </>
        ) : (
          <button type="button" onClick={onClose} className="btn-primary">
            {phase === 'DONE' ? 'Done' : 'Close'}
          </button>
        )
      }
    >
      <div className="space-y-5 p-5">
        {phase === 'SELECT' && (
          <>
            <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-gov-700 bg-gov-950 px-4 py-8 text-center transition-colors hover:border-gold-500/60">
              <UploadCloud className="h-8 w-8 text-slate-500" />
              <span className="text-sm font-semibold text-slate-200">
                {file ? file.name : 'Choose a file to register'}
              </span>
              <span className="text-[11px] text-slate-500">
                {file
                  ? `${(file.size / 1024).toFixed(1)} KB · ${file.type || 'unknown type'}`
                  : 'The exact bytes you submit are what gets fingerprinted and signed'}
              </span>
              <input
                type="file"
                className="sr-only"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              />
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="documentType" className="field-label">
                  Document type
                </label>
                <select
                  id="documentType"
                  value={documentType}
                  onChange={(event) => setDocumentType(event.target.value as DocumentType)}
                  className="input"
                >
                  {DOCUMENT_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {type.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="classification" className="field-label">
                  Classification
                </label>
                <select
                  id="classification"
                  value={classification}
                  onChange={(event) => setClassification(event.target.value as CaseClassification)}
                  className="input"
                >
                  {CLASSIFICATIONS.map((level) => (
                    <option key={level} value={level}>
                      {level.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <p className="rounded border border-gov-800 bg-gov-950 p-3 text-[11px] leading-relaxed text-slate-400">
              On submission the file is scanned, fingerprinted with SHA-256, signed with the platform RSA key,
              written to the evidence vault and anchored on the ledger. Each stage reports its real output below.
            </p>
          </>
        )}

        {phase === 'RUNNING' && (
          <div className="flex flex-col items-center gap-3 py-12 text-slate-300">
            <Loader2 className="h-8 w-8 animate-spin text-gold-400" />
            <p className="text-sm font-semibold">Running the intake pipeline…</p>
            <p className="text-[11px] text-slate-500">Scanning, fingerprinting, signing, storing and anchoring.</p>
          </div>
        )}

        {phase === 'REJECTED' && (
          <div className="space-y-3 rounded-lg border border-rose-900 bg-rose-950/40 p-4">
            <p className="flex items-center gap-2 text-sm font-bold text-rose-300">
              <AlertTriangle className="h-4 w-4" />
              Intake rejected
            </p>
            <p className="text-xs leading-relaxed text-rose-200/90">{error}</p>
            <p className="text-[11px] text-slate-400">
              The rejection was written to the audit log. The object was not admitted to the vault.
            </p>
            <button type="button" onClick={() => setPhase('SELECT')} className="btn-secondary">
              Try another file
            </button>
          </div>
        )}

        {phase === 'DONE' && created && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-lg border border-emerald-900 bg-emerald-950/30 p-4">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-emerald-300">Evidence registered</p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-300">
                  <FileText className="h-3.5 w-3.5" />
                  <span className="font-mono text-gold-400">{created.id}</span>
                  <span className="text-slate-500">·</span>
                  <span>{created.title}</span>
                </p>
              </div>
            </div>

            <PipelineTrace steps={pipeline} />
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Renders each pipeline stage with the values the server returned for it. */
export function PipelineTrace({ steps }: { steps: PipelineStep[] }) {
  return (
    <ol className="space-y-2">
      {steps.map((step, index) => (
        <li key={step.id} className="rounded-md border border-gov-800 bg-gov-950 p-3">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] font-bold text-gold-500">
              {String(index + 1).padStart(2, '0')}
            </span>
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
            <span className="flex-1 text-[13px] font-semibold text-slate-100">{step.label}</span>
            <span className="font-mono text-[10px] tabular-nums text-slate-500">{step.durationMs} ms</span>
          </div>

          <p className="mt-1 pl-6 text-[11px] leading-snug text-slate-400">{step.detail}</p>

          <dl className="mt-2 space-y-1 pl-6">
            {Object.entries(step.evidence).map(([key, value]) => (
              <div key={key} className="flex gap-2 text-[10px]">
                <dt className="w-28 shrink-0 font-mono uppercase tracking-wide text-slate-500">{key}</dt>
                <dd className="min-w-0 flex-1 break-all font-mono text-slate-300">{value}</dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
    </ol>
  );
}
