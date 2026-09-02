'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, FileSearch, Loader2, Shield, XCircle } from 'lucide-react';
import { api } from '@/lib/client/api';

interface VerifyResult {
  found: boolean;
  detail: string;
  documentId?: string;
  documentType?: string;
  registeredOn?: string;
  registeringAuthority?: string;
  classification?: string;
  certificateSerial?: string;
  ledger?: { txId?: string; blockNumber?: number; anchoredAt?: string };
  integrity?: { status: string; signatureValid: boolean; hashMatches: boolean } | null;
}

/**
 * Public verification portal.
 *
 * Open to anyone holding a document fingerprint — typically defence counsel or
 * a court registry. It confirms provenance and integrity and discloses nothing
 * about the case itself.
 */
export default function VerifyPage() {
  const [hash, setHash] = useState('');
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lookup = async (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult((await api.publicVerify(trimmed)) as unknown as VerifyResult);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Lookup failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen px-4 py-10">
      <div className="mx-auto w-full max-w-3xl space-y-6">
        <header className="space-y-3 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-gold-400/40 bg-gradient-to-br from-gold-500 to-amber-700 shadow-gov-glow">
            <Shield className="h-7 w-7 stroke-[2.5] text-gov-950" />
          </div>
          <div>
            <h1 className="font-mono text-xl font-extrabold tracking-wider text-slate-100">
              RAKSHAK verification portal
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Confirm that a document fingerprint is registered on the evidence ledger.
            </p>
          </div>
        </header>

        <section className="panel p-5">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              lookup(hash);
            }}
            className="space-y-3"
          >
            <label htmlFor="hash" className="field-label">
              SHA-256 document fingerprint
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="hash"
                value={hash}
                onChange={(event) => setHash(event.target.value)}
                placeholder="Paste the 64-character fingerprint printed on the document"
                className="input flex-1 font-mono text-xs"
              />
              <button type="submit" disabled={busy || !hash.trim()} className="btn-primary shrink-0">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSearch className="h-4 w-4" />}
                Verify
              </button>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-500">
              This portal returns provenance and integrity only. Document contents and case details are never
              disclosed here, whatever the fingerprint resolves to.
            </p>
          </form>
        </section>

        {error && (
          <p role="alert" className="rounded border border-rose-900 bg-rose-950/60 px-4 py-3 text-xs text-rose-300">
            {error}
          </p>
        )}

        {result && (
          <section
            className={`panel overflow-hidden border ${
              result.found ? 'border-emerald-900' : 'border-amber-900'
            }`}
          >
            <div
              className={`flex items-start gap-3 p-5 ${
                result.found ? 'bg-emerald-950/30' : 'bg-amber-950/30'
              }`}
            >
              {result.found ? (
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-400" />
              ) : (
                <XCircle className="mt-0.5 h-6 w-6 shrink-0 text-amber-400" />
              )}
              <div className="min-w-0">
                <p className={`font-mono text-sm font-bold ${result.found ? 'text-emerald-300' : 'text-amber-300'}`}>
                  {result.found ? 'FINGERPRINT REGISTERED' : 'NOT FOUND ON LEDGER'}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-300">{result.detail}</p>
              </div>
            </div>

            {result.found && (
              <dl className="divide-y divide-gov-800 border-t border-gov-800">
                <Row label="Document reference" value={result.documentId} mono />
                <Row label="Document type" value={result.documentType?.replace(/_/g, ' ')} />
                <Row label="Registering authority" value={result.registeringAuthority} />
                <Row label="Registered on" value={result.registeredOn?.replace('T', ' ').slice(0, 19)} mono />
                <Row label="Signing certificate" value={result.certificateSerial} mono />
                <Row label="Ledger transaction" value={result.ledger?.txId} mono />
                <Row label="Ledger block" value={result.ledger?.blockNumber?.toString()} mono />
                <Row
                  label="Integrity status"
                  value={result.integrity?.status}
                  tone={result.integrity?.status === 'VERIFIED' ? 'good' : 'bad'}
                  mono
                />
              </dl>
            )}
          </section>
        )}

        <p className="flex items-center justify-center gap-4 text-center text-[11px] text-slate-500">
          <Link href="/dashboard" className="text-gold-400 hover:underline">
            Back to console
          </Link>
          <span aria-hidden>·</span>
          <Link href="/login" className="text-gold-400 hover:underline">
            Officer sign-in
          </Link>
        </p>
      </div>
    </div>
  );
}

function Row({
  label,
  value,
  mono,
  tone,
}: {
  label: string;
  value?: string;
  mono?: boolean;
  tone?: 'good' | 'bad';
}) {
  if (!value) return null;
  const colour = tone === 'good' ? 'text-emerald-400' : tone === 'bad' ? 'text-rose-400' : 'text-slate-200';
  return (
    <div className="flex flex-col gap-1 px-5 py-2.5 sm:flex-row sm:items-center sm:gap-4">
      <dt className="w-52 shrink-0 font-mono text-[10px] uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className={`min-w-0 break-all text-[12px] ${mono ? 'font-mono' : ''} ${colour}`}>{value}</dd>
    </div>
  );
}
