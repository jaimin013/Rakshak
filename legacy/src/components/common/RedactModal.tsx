'use client';

import { useState } from 'react';
import { CheckCircle2, Loader2, Scissors } from 'lucide-react';
import type { DocumentItem } from '@/types';
import { api } from '@/lib/client/api';
import { Modal } from './Modal';
import { PipelineTrace } from './DocumentUploadModal';
import type { PipelineStep } from '@/lib/client/api';

const REDACTABLE_FIELDS = [
  { id: 'NAME', label: 'Witness and party names' },
  { id: 'PHONE', label: 'Telephone numbers' },
  { id: 'EMAIL', label: 'Email addresses' },
  { id: 'VEHICLE', label: 'Vehicle registrations' },
  { id: 'ADDRESS', label: 'Postal codes' },
];

/**
 * Court-ordered redaction.
 *
 * Produces a new evidence object rather than editing the original: the
 * derivative is independently fingerprinted, signed and anchored, and records
 * which document it came from. The original stays byte-identical and still
 * verifies, which is what preserves the evidential chain.
 */
export function RedactModal({
  doc,
  onClose,
  onRedactSuccess,
}: {
  doc: DocumentItem;
  onClose: () => void;
  onRedactSuccess: (created: DocumentItem) => void;
}) {
  const [selected, setSelected] = useState<string[]>(['NAME', 'PHONE']);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<DocumentItem | null>(null);
  const [pipeline, setPipeline] = useState<PipelineStep[]>([]);
  const [error, setError] = useState<string | null>(null);

  const toggle = (id: string) =>
    setSelected((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.redact(doc.id, selected);
      setCreated(result.document);
      setPipeline(result.pipeline);
      onRedactSuccess(result.document);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Redaction failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Create redacted derivative"
      icon={<Scissors className="h-4 w-4 text-gold-400" />}
      onClose={onClose}
      footer={
        created ? (
          <button type="button" onClick={onClose} className="btn-primary">
            Done
          </button>
        ) : (
          <>
            <button type="button" onClick={onClose} className="btn-secondary">
              Cancel
            </button>
            <button type="button" onClick={run} disabled={busy || selected.length === 0} className="btn-primary">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Scissors className="h-4 w-4" />}
              Generate derivative
            </button>
          </>
        )
      }
    >
      <div className="space-y-4 p-5">
        <div className="rounded border border-gov-800 bg-gov-850 p-3">
          <span className="block font-mono text-[10px] uppercase text-slate-500">Source document</span>
          <span className="text-sm font-bold text-slate-100">{doc.title}</span>
          <span className="mt-0.5 block font-mono text-[11px] text-gold-400">{doc.id}</span>
        </div>

        {!created && (
          <>
            <fieldset>
              <legend className="field-label">Categories to mask</legend>
              <div className="space-y-1.5">
                {REDACTABLE_FIELDS.map((field) => (
                  <label
                    key={field.id}
                    className="flex cursor-pointer items-center gap-3 rounded border border-gov-800 bg-gov-950 px-3 py-2.5 transition-colors hover:border-gov-700"
                  >
                    <input
                      type="checkbox"
                      checked={selected.includes(field.id)}
                      onChange={() => toggle(field.id)}
                      className="h-4 w-4 accent-gold-500"
                    />
                    <span className="flex-1 text-[13px] text-slate-200">{field.label}</span>
                    <span className="font-mono text-[10px] text-slate-500">{field.id}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <p className="rounded border border-gov-800 bg-gov-950 p-3 text-[11px] leading-relaxed text-slate-400">
              The original evidence object is not modified. The derivative is registered as a new document with its own
              fingerprint, signature and ledger anchor, linked back to {doc.id}.
            </p>
          </>
        )}

        {error && (
          <p role="alert" className="rounded border border-rose-900 bg-rose-950/60 px-3 py-2 text-xs text-rose-300">
            {error}
          </p>
        )}

        {created && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-lg border border-emerald-900 bg-emerald-950/30 p-4">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-emerald-300">Derivative registered</p>
                <p className="mt-0.5 font-mono text-xs text-gold-400">{created.id}</p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Derived from {doc.id}. The original remains unmodified and still verifies.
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
