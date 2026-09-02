'use client';

import { useMemo, useState } from 'react';
import { Activity, CheckCircle2, Link2, Loader2, ShieldCheck, XCircle } from 'lucide-react';
import type { AuditAction, AuditEvent } from '@/types';
import { api } from '@/lib/client/api';
import { useResource } from '@/lib/client/useResource';
import { useCurrentUser } from '@/lib/client/session';

type ChainResult = Awaited<ReturnType<typeof api.verifyAuditChain>>;

const ACTIONS: (AuditAction | 'ALL')[] = [
  'ALL', 'LOGIN', 'VIEW', 'UPLOAD', 'VERIFY', 'REDACT', 'SHARE', 'ACCESS_DENIED', 'EMERGENCY_BREAK_GLASS',
];

export default function AuditPage() {
  const user = useCurrentUser();
  const audit = useResource(() => api.listAudit(300), [user.id]);

  const [actionFilter, setActionFilter] = useState<AuditAction | 'ALL'>('ALL');
  const [query, setQuery] = useState('');
  const [chain, setChain] = useState<ChainResult | null>(null);
  const [verifying, setVerifying] = useState(false);

  const filtered = useMemo(() => {
    const events = audit.data?.events ?? [];
    const needle = query.trim().toLowerCase();
    return events.filter((event) => {
      const matchesAction = actionFilter === 'ALL' || event.action === actionFilter;
      const matchesQuery =
        !needle ||
        `${event.userName} ${event.targetId} ${event.details} ${event.userId}`.toLowerCase().includes(needle);
      return matchesAction && matchesQuery;
    });
  }, [audit.data, actionFilter, query]);

  const runChainVerification = async () => {
    setVerifying(true);
    try {
      setChain(await api.verifyAuditChain());
    } finally {
      setVerifying(false);
    }
  };

  return (
    <>
      <section className="panel p-5">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-base font-bold text-slate-100">
              <Activity className="h-5 w-5 text-gold-400" />
              Cryptographic audit trail
            </h1>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-400">
              Every record commits to the hash of the record before it. Editing, deleting or reordering any entry
              breaks the chain from that point forward, and verification reports exactly where.
            </p>
            <p className="mt-1.5 font-mono text-[11px] text-slate-500">
              hash(n) = SHA-256( hash(n−1) │ timestamp │ officer │ action │ target │ result │ detail )
            </p>
          </div>

          <button type="button" onClick={runChainVerification} disabled={verifying} className="btn-primary shrink-0">
            {verifying ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
            Verify chain integrity
          </button>
        </div>

        {chain && (
          <div
            className={`mt-4 flex items-start gap-3 rounded-lg border p-4 ${
              chain.valid ? 'border-emerald-900 bg-emerald-950/30' : 'border-rose-800 bg-rose-950/40'
            }`}
          >
            {chain.valid ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
            ) : (
              <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
            )}
            <div className="min-w-0">
              <p className={`font-mono text-sm font-bold ${chain.valid ? 'text-emerald-300' : 'text-rose-300'}`}>
                {chain.valid ? 'AUDIT CHAIN INTACT' : 'AUDIT CHAIN BROKEN'}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-300">{chain.detail}</p>
              <p className="mt-1 font-mono text-[10px] text-slate-500">
                {chain.verifiedCount} of {chain.totalEvents} records verified
                {chain.brokenAtEventId ? ` · first failure at ${chain.brokenAtEventId}` : ''}
              </p>
            </div>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-header flex-wrap gap-3">
          <h2 className="panel-title">Audit records</h2>
          <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter by officer, target or detail…"
              className="input max-w-xs py-1.5 text-xs"
            />
            <select
              value={actionFilter}
              onChange={(event) => setActionFilter(event.target.value as AuditAction | 'ALL')}
              className="input w-auto py-1.5 text-xs"
              aria-label="Filter by action"
            >
              {ACTIONS.map((action) => (
                <option key={action} value={action}>
                  {action === 'ALL' ? 'All actions' : action.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left">
            <thead>
              <tr className="border-b border-gov-800 bg-gov-950 font-mono text-[10px] uppercase tracking-wide text-slate-500">
                <th className="px-4 py-2.5 font-semibold">Timestamp</th>
                <th className="px-4 py-2.5 font-semibold">Officer</th>
                <th className="px-4 py-2.5 font-semibold">Action</th>
                <th className="px-4 py-2.5 font-semibold">Target</th>
                <th className="px-4 py-2.5 font-semibold">Detail</th>
                <th className="px-4 py-2.5 font-semibold">Chain</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gov-800/70">
              {audit.loading && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-500">
                    Loading audit records…
                  </td>
                </tr>
              )}
              {!audit.loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-500">
                    No records match the current filter.
                  </td>
                </tr>
              )}
              {filtered.map((event) => (
                <AuditRow key={event.id} event={event} />
              ))}
            </tbody>
          </table>
        </div>

        <p className="border-t border-gov-800 px-4 py-2.5 font-mono text-[10px] text-slate-500">
          Showing {filtered.length} of {audit.data?.total ?? 0} records · newest first
        </p>
      </section>
    </>
  );
}

function AuditRow({ event }: { event: AuditEvent }) {
  const denied = event.result === 'ACCESS_DENIED' || event.result === 'FAILURE';

  return (
    <tr className="align-top hover:bg-gov-850/40">
      <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-slate-400">
        {event.timestamp.replace('T', ' ').slice(0, 19)}
      </td>
      <td className="px-4 py-2.5">
        <span className="block text-[12px] font-semibold text-slate-200">{event.userName}</span>
        <span className="font-mono text-[10px] text-slate-500">{event.userId}</span>
      </td>
      <td className="whitespace-nowrap px-4 py-2.5">
        <span
          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
            denied
              ? 'border border-rose-900 bg-rose-950 text-rose-400'
              : 'border border-gov-700 bg-gov-850 text-slate-300'
          }`}
        >
          {event.action.replace(/_/g, ' ')}
        </span>
      </td>
      <td className="px-4 py-2.5 font-mono text-[11px] text-gold-400">{event.targetId}</td>
      <td className="max-w-md px-4 py-2.5 text-[11px] leading-snug text-slate-300">{event.details}</td>
      <td className="px-4 py-2.5">
        <span className="flex items-center gap-1 font-mono text-[10px] text-slate-500" title={`hash ${event.hash}`}>
          <Link2 className="h-3 w-3 text-emerald-500" />
          {event.hash.slice(0, 10)}…
        </span>
      </td>
    </tr>
  );
}
