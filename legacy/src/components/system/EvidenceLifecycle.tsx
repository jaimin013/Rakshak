import { FileSignature, Fingerprint, Link2, ScanLine, ShieldCheck, UploadCloud } from 'lucide-react';

const STAGES = [
  { icon: UploadCloud, title: 'Register', detail: 'Officer submits the file against a case they are assigned to.' },
  { icon: ScanLine, title: 'Scan', detail: 'Content is screened before it is allowed into the vault.' },
  { icon: Fingerprint, title: 'Fingerprint', detail: 'SHA-256 computed over the exact bytes received.' },
  { icon: FileSignature, title: 'Sign', detail: 'Fingerprint signed with the platform RSA-2048 key.' },
  { icon: ShieldCheck, title: 'Store', detail: 'Bytes written write-once to MinIO, or the local vault.' },
  { icon: Link2, title: 'Anchor', detail: 'Fingerprint committed to the hash-linked ledger.' },
];

/**
 * The evidence lifecycle, stated once and plainly.
 *
 * Every stage here is a real step in the intake pipeline — the same six stages
 * report their actual outputs when a document is uploaded.
 */
export function EvidenceLifecycle() {
  return (
    <section className="panel p-4" aria-label="Evidence lifecycle">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="panel-title">How evidence enters RAKSHAK</h2>
        <p className="text-[11px] text-slate-500">Every upload runs all six stages</p>
      </div>

      <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {STAGES.map((stage, index) => {
          const Icon = stage.icon;
          return (
            <li key={stage.title} className="rounded-md border border-gov-800 bg-gov-950 p-3">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] font-bold text-gold-500">{String(index + 1).padStart(2, '0')}</span>
                <Icon className="h-3.5 w-3.5 text-gold-400" />
                <span className="text-[12px] font-bold text-slate-100">{stage.title}</span>
              </div>
              <p className="mt-1.5 text-[11px] leading-snug text-slate-400">{stage.detail}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
