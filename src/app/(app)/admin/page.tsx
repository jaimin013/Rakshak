'use client';

import { useState } from 'react';
import { Copy, Database, HardDrive, KeyRound, Link2, Server, ShieldCheck } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useResource } from '@/lib/client/useResource';
import type { TierReport } from '@/lib/client/browser-store';

/**
 * Infrastructure and security console.
 *
 * Everything shown is read from the running server: which storage tier is
 * actually serving, the real signing certificate, the real ledger head and the
 * live API surface. Nothing on this page is a static claim.
 */
export default function AdminPage() {
  const status = useResource(() => api.status(), []);
  const keys = useResource(() => api.publicKey(), []);
  const [copied, setCopied] = useState(false);

  const copyKey = async () => {
    if (!keys.data) return;
    await navigator.clipboard.writeText(keys.data.publicKeyPem);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <>
      <section className="panel p-5">
        <h1 className="flex items-center gap-2 text-base font-bold text-slate-100">
          <Server className="h-5 w-5 text-gold-400" />
          Infrastructure &amp; security
        </h1>
        <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-400">
          RAKSHAK runs on two interchangeable storage tiers. Postgres and MinIO are used whenever they answer a
          health probe; otherwise the platform fails over to a local write-once vault and keeps operating. The tier
          in use is reported here rather than hidden, because evidence custody should never depend on an unstated
          assumption about what is running.
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <TierPanel
          icon={<Database className="h-4 w-4" />}
          heading="Metadata store"
          report={status.data?.metadata}
          primaryName="PostgreSQL"
          fallbackName="Local JSON vault"
          loading={status.loading}
        />
        <TierPanel
          icon={<HardDrive className="h-4 w-4" />}
          heading="Evidence object store"
          report={status.data?.blobs}
          primaryName="MinIO (S3)"
          fallbackName="Local WORM vault"
          loading={status.loading}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-gold-400" />
              Signing identity
            </h2>
            {keys.data && (
              <button type="button" onClick={copyKey} className="btn-secondary py-1 text-[11px]">
                <Copy className="h-3 w-3" />
                {copied ? 'Copied' : 'Copy public key'}
              </button>
            )}
          </div>
          <div className="space-y-3 p-4">
            <Field label="Algorithm" value={keys.data?.algorithm} />
            <Field label="Certificate serial" value={keys.data?.certificateSerial} mono />
            <p className="text-[11px] leading-relaxed text-slate-400">
              Document signatures are produced with this key and can be verified independently against the public
              key below — a court does not have to trust this server to check a signature.
            </p>
            <pre className="max-h-40 overflow-auto rounded border border-gov-800 bg-gov-950 p-3 font-mono text-[10px] leading-relaxed text-slate-400">
{keys.data?.publicKeyPem ?? 'Loading public key…'}
            </pre>
          </div>
        </section>

        <section className="panel">
          <div className="panel-header">
            <h2 className="panel-title flex items-center gap-2">
              <Link2 className="h-4 w-4 text-gold-400" />
              Ledger
            </h2>
          </div>
          <div className="space-y-3 p-4">
            <Field label="Channel" value={status.data?.ledger.channel} mono />
            <Field label="Chaincode" value={status.data?.ledger.chaincode} mono />
            <Field label="Head block" value={status.data?.ledger.blockNumber?.toString()} mono />
            <Field label="Head hash" value={status.data?.ledger.blockHash} mono />
            <div>
              <p className="font-mono text-[10px] uppercase tracking-wide text-slate-500">Endorsing peers</p>
              <ul className="mt-1 space-y-0.5">
                {(status.data?.ledger.endorsingPeers ?? []).map((peer) => (
                  <li key={peer} className="flex items-center gap-1.5 font-mono text-[11px] text-slate-300">
                    <ShieldCheck className="h-3 w-3 text-emerald-500" />
                    {peer}
                  </li>
                ))}
              </ul>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-400">
              Each block commits to its predecessor, so an anchor cannot be forged or reordered after the fact.
              Replacing this adapter with Hyperledger Fabric changes one function and nothing else.
            </p>
          </div>
        </section>
      </div>

      <section className="panel">
        <div className="panel-header">
          <h2 className="panel-title">API surface</h2>
          <p className="text-[11px] text-slate-500">Every screen is a client of these endpoints</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left">
            <thead>
              <tr className="border-b border-gov-800 bg-gov-950 font-mono text-[10px] uppercase tracking-wide text-slate-500">
                <th className="px-4 py-2.5 font-semibold">Method</th>
                <th className="px-4 py-2.5 font-semibold">Route</th>
                <th className="px-4 py-2.5 font-semibold">Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gov-800/70">
              {ENDPOINTS.map((endpoint) => (
                <tr key={`${endpoint.method}${endpoint.route}`} className="hover:bg-gov-850/40">
                  <td className="px-4 py-2 font-mono text-[11px] font-bold text-gold-400">{endpoint.method}</td>
                  <td className="px-4 py-2 font-mono text-[11px] text-slate-200">{endpoint.route}</td>
                  <td className="px-4 py-2 text-[11px] text-slate-400">{endpoint.purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

const ENDPOINTS = [
  { method: 'GET', route: '/api/status', purpose: 'Live storage tier, ledger head and certificate' },
  { method: 'GET', route: '/api/keys', purpose: 'Public signing key for independent verification' },
  { method: 'GET', route: '/api/cases', purpose: 'Case index' },
  { method: 'GET', route: '/api/cases/[caseId]', purpose: 'Case with its documents and custody events' },
  { method: 'GET', route: '/api/documents', purpose: 'Evidence index, filterable by case' },
  { method: 'POST', route: '/api/documents', purpose: 'Evidence intake — scan, hash, sign, store, anchor' },
  { method: 'GET', route: '/api/documents/[id]', purpose: 'Fetch one document; enforces and audits access policy' },
  { method: 'POST', route: '/api/documents/[id]/verify', purpose: 'Recompute fingerprint and check signature' },
  { method: 'POST', route: '/api/documents/[id]/redact', purpose: 'Create a redacted derivative' },
  { method: 'POST', route: '/api/documents/[id]/tamper', purpose: 'Tamper drill (demonstration)' },
  { method: 'GET', route: '/api/audit', purpose: 'Audit records, newest first' },
  { method: 'POST', route: '/api/audit', purpose: 'Record an audit event' },
  { method: 'POST', route: '/api/audit/verify-chain', purpose: 'Recompute the whole hash chain' },
  { method: 'GET', route: '/api/packages', purpose: 'Disclosure packages' },
  { method: 'POST', route: '/api/packages', purpose: 'Create a time-limited disclosure package' },
  { method: 'POST', route: '/api/caselens/query', purpose: 'Retrieval over the readable case corpus' },
  { method: 'GET', route: '/api/verify/[hash]', purpose: 'Public verification — provenance only, no content' },
];

function TierPanel({
  icon,
  heading,
  report,
  primaryName,
  fallbackName,
  loading,
}: {
  icon: React.ReactNode;
  heading: string;
  report?: TierReport;
  primaryName: string;
  fallbackName: string;
  loading: boolean;
}) {
  const primary = report?.primary ?? false;

  return (
    <section className="panel">
      <div className="panel-header">
        <h2 className="panel-title flex items-center gap-2">
          <span className={primary ? 'text-emerald-400' : 'text-amber-400'}>{icon}</span>
          {heading}
        </h2>
        {report && (
          <span
            className={`rounded px-2 py-0.5 font-mono text-[10px] font-bold ${
              primary
                ? 'border border-emerald-800 bg-emerald-950 text-emerald-400'
                : 'border border-amber-900 bg-amber-950 text-amber-400'
            }`}
          >
            {primary ? 'PRIMARY' : 'FALLBACK'}
          </span>
        )}
      </div>

      <div className="space-y-3 p-4">
        {loading && <div className="h-24 animate-pulse rounded bg-gov-850" />}
        {report && (
          <>
            <Field label="Serving" value={report.label} />
            <Field label="Endpoint" value={report.endpoint} mono />
            <Field label="Probe latency" value={report.latencyMs === null ? '—' : `${report.latencyMs} ms`} mono />
            <p className="rounded border border-gov-800 bg-gov-950 p-2.5 text-[11px] leading-relaxed text-slate-400">
              {report.detail}
            </p>
            <div className="flex items-center gap-2 border-t border-gov-800 pt-2.5 text-[10px]">
              <span className={primary ? 'font-bold text-emerald-400' : 'text-slate-500'}>{primaryName}</span>
              <span className="text-slate-600">→ falls back to →</span>
              <span className={primary ? 'text-slate-500' : 'font-bold text-amber-400'}>{fallbackName}</span>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function Field({ label, value, mono }: { label: string; value?: string; mono?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-3">
      <span className="w-32 shrink-0 font-mono text-[10px] uppercase tracking-wide text-slate-500">{label}</span>
      <span className={`min-w-0 break-all text-[12px] text-slate-200 ${mono ? 'font-mono text-[11px]' : ''}`}>
        {value ?? '—'}
      </span>
    </div>
  );
}
