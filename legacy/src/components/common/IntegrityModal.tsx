'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, ShieldAlert, ShieldCheck, XCircle } from 'lucide-react';
import type { DocumentItem } from '@/types';
import { api, type IntegrityReport } from '@/lib/client/api';
import { Modal } from './Modal';

/**
 * Integrity verification.
 *
 * "Verify" re-reads the stored bytes on the server, recomputes the SHA-256
 * fingerprint and checks the RSA signature. "Tamper drill" genuinely modifies
 * the stored object, so the failure that follows is a real detection rather
 * than a scripted one — which is the only version of this demo worth showing.
 */
export function IntegrityModal({ doc, onClose }: { doc: DocumentItem; onClose: () => void }) {
  const [report, setReport] = useState<IntegrityReport | null>(null);
  const [busy, setBusy] = useState<'verify' | 'tamper' | 'restore' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tampered, setTampered] = useState(false);

  const verify = useCallback(async () => {
    setBusy('verify');
    setError(null);
    try {
      const result = await api.verifyDocument(doc.id);
      setReport(result);
      setTampered(result.status === 'TAMPERED');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Verification failed.');
    } finally {
      setBusy(null);
    }
  }, [doc.id]);

  useEffect(() => {
    void verify();
  }, [verify]);

  const runDrill = async (restore: boolean) => {
    setBusy(restore ? 'restore' : 'tamper');
    setError(null);
    try {
      await api.tamperDrill(doc.id, restore);
      const result = await api.verifyDocument(doc.id);
      setReport(result);
      setTampered(result.status === 'TAMPERED');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Drill failed.');
    } finally {
      setBusy(null);
    }
  };

  const failed = report?.status === 'TAMPERED';

  return (
    <Modal
      title="Cryptographic integrity verification"
      icon={<ShieldCheck className="h-4 w-4 text-gold-400" />}
      onClose={onClose}
      width="max-w-2xl"
      footer={
        <>
          {tampered ? (
            <button type="button" onClick={() => runDrill(true)} disabled={busy !== null} className="btn-secondary">
              {busy === 'restore' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              Restore original bytes
            </button>
          ) : (
            <button type="button" onClick={() => runDrill(false)} disabled={busy !== null} className="btn-secondary">
              {busy === 'tamper' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldAlert className="h-3.5 w-3.5" />}
              Run tamper drill
            </button>
          )}
          <button type="button" onClick={() => void verify()} disabled={busy !== null} className="btn-primary">
            {busy === 'verify' ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
            Verify now
          </button>
        </>
      }
    >
      <div className="space-y-4 p-5">
        <div className="flex items-center justify-between gap-4 rounded border border-gov-800 bg-gov-850 p-3">
          <div className="min-w-0">
            <span className="block font-mono text-[10px] uppercase text-slate-500">Document</span>
            <span className="truncate text-sm font-bold text-slate-100">{doc.title}</span>
          </div>
          <div className="shrink-0 text-right">
            <span className="block font-mono text-[10px] uppercase text-slate-500">ID</span>
            <span className="font-mono text-sm font-bold text-gold-400">{doc.id}</span>
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded border border-rose-900 bg-rose-950/60 px-3 py-2 text-xs text-rose-300">
            {error}
          </p>
        )}

        {!report && busy === 'verify' && (
          <div className="flex flex-col items-center gap-2 py-10 text-slate-400">
            <Loader2 className="h-6 w-6 animate-spin text-gold-400" />
            <p className="text-xs">Re-reading stored bytes and recomputing the fingerprint…</p>
          </div>
        )}

        {report && (
          <>
            <div
              className={`flex items-start gap-3 rounded-lg border p-4 ${
                failed ? 'border-rose-800 bg-rose-950/40' : 'border-emerald-900 bg-emerald-950/30'
              }`}
            >
              {failed ? (
                <XCircle className="mt-0.5 h-6 w-6 shrink-0 text-rose-400" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-400" />
              )}
              <div className="min-w-0">
                <p className={`font-mono text-sm font-bold ${failed ? 'text-rose-300' : 'text-emerald-300'}`}>
                  {failed ? 'INTEGRITY VERIFICATION FAILED' : 'INTEGRITY VERIFIED'}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-300">{report.detail}</p>
                <p className="mt-1.5 font-mono text-[10px] text-slate-500">
                  {report.bytesInspected} bytes inspected · {report.checkedAt.replace('T', ' ').slice(0, 19)}
                </p>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              <CheckTile label="Fingerprint" passed={report.hashMatches} />
              <CheckTile label="Digital signature" passed={report.signatureValid} />
              <CheckTile label="Ledger anchor" passed={report.ledgerAnchorValid} />
            </div>

            <dl className="space-y-2 rounded border border-gov-800 bg-gov-950 p-3">
              <HashRow label="Registered fingerprint" value={report.storedHash} tone="neutral" />
              <HashRow
                label="Recomputed from vault"
                value={report.recomputedHash || '(object missing)'}
                tone={report.hashMatches ? 'match' : 'mismatch'}
              />
              <div className="flex gap-3 border-t border-gov-800 pt-2 text-[10px]">
                <dt className="w-40 shrink-0 font-mono uppercase text-slate-500">Signing certificate</dt>
                <dd className="font-mono text-slate-300">{report.certificateSerial}</dd>
              </div>
            </dl>

            {tampered && (
              <p className="flex items-start gap-2 rounded border border-amber-900 bg-amber-950/40 p-3 text-[11px] leading-relaxed text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  The tamper drill modified the stored object directly, bypassing the application — the threat model
                  where an attacker reaches the storage layer. The registered fingerprint and signature were left
                  untouched, and the mismatch above is what exposes the change. Restore the original bytes to clear it.
                </span>
              </p>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

function CheckTile({ label, passed }: { label: string; passed: boolean }) {
  return (
    <div
      className={`flex items-center gap-2 rounded border p-2.5 ${
        passed ? 'border-emerald-900 bg-emerald-950/20' : 'border-rose-900 bg-rose-950/20'
      }`}
    >
      {passed ? (
        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
      ) : (
        <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
      )}
      <span className="min-w-0 flex-1 text-[11px] font-semibold text-slate-200">{label}</span>
      <span className={`font-mono text-[10px] font-bold ${passed ? 'text-emerald-400' : 'text-rose-400'}`}>
        {passed ? 'PASS' : 'FAIL'}
      </span>
    </div>
  );
}

function HashRow({ label, value, tone }: { label: string; value: string; tone: 'neutral' | 'match' | 'mismatch' }) {
  const colour =
    tone === 'mismatch' ? 'text-rose-300' : tone === 'match' ? 'text-emerald-300' : 'text-slate-300';
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:gap-3">
      <dt className="w-40 shrink-0 font-mono text-[10px] uppercase text-slate-500">{label}</dt>
      <dd className={`min-w-0 break-all font-mono text-[11px] ${colour}`}>{value}</dd>
    </div>
  );
}
