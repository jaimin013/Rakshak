'use client';

import Link from 'next/link';
import {
  Activity,
  ArrowUpRight,
  ChevronRight,
  Database,
  FileText,
  FolderKanban,
  ShieldCheck,
  ShieldAlert,
} from 'lucide-react';
import { api } from '@/lib/client/api';
import { useResource } from '@/lib/client/useResource';
import { useCurrentUser } from '@/lib/client/session';
import { StatCard } from '@/components/common/StatCard';
import { EvidenceLifecycle } from '@/components/system/EvidenceLifecycle';
import { ClassificationBadge } from '@/components/common/SecurityBadge';

export default function DashboardPage() {
  const user = useCurrentUser();

  // Keyed on the officer so switching identity re-reads under the new clearance.
  const cases = useResource(() => api.listCases(), [user.id]);
  const documents = useResource(() => api.listDocuments(), [user.id]);
  const audit = useResource(() => api.listAudit(6), [user.id]);
  const status = useResource(() => api.status(), [user.id]);

  const allDocuments = documents.data?.documents ?? [];
  const allCases = cases.data?.cases ?? [];

  const assignedCases = allCases.filter((record) => user.assignedCases.includes(record.id));
  const verifiedCount = allDocuments.filter((document) => document.integrityStatus === 'VERIFIED').length;
  const verifiedPercent = allDocuments.length
    ? Math.round((verifiedCount / allDocuments.length) * 100)
    : 0;
  const deniedEvents = (audit.data?.events ?? []).filter((event) => event.result === 'ACCESS_DENIED').length;

  return (
    <>
      <section className="panel flex flex-col justify-between gap-4 bg-gradient-to-r from-gov-900 via-gov-850 to-gov-900 p-5 md:flex-row md:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-bold uppercase tracking-wide text-gold-400">
              Officer command session
            </span>
            <span className="rounded border border-emerald-800 bg-gov-950 px-2 py-0.5 font-mono text-[10px] text-emerald-400">
              MFA AUTHENTICATED
            </span>
          </div>
          <h1 className="mt-1 text-lg font-bold text-slate-100">Welcome back, {user.name}</h1>
          <p className="text-xs text-slate-400">
            {user.roleTitle} · {user.department} · clearance{' '}
            <span className="font-mono text-slate-300">{user.securityClearance}</span>
          </p>
        </div>

        <Link href="/cases/CR-2026-005821" className="btn-primary shrink-0">
          <FolderKanban className="h-4 w-4" />
          Open Operation Safeguard
        </Link>
      </section>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard
          label="Cases assigned"
          value={assignedCases.length}
          caption={`${allCases.length} case files on this node`}
          icon={FolderKanban}
          loading={cases.loading}
        />
        <StatCard
          label="Evidence objects"
          value={allDocuments.length}
          caption="Registered in the evidence vault"
          icon={FileText}
          loading={documents.loading}
        />
        <StatCard
          label="Integrity verified"
          value={`${verifiedPercent}%`}
          caption={`${verifiedCount} of ${allDocuments.length} fingerprints matched`}
          icon={ShieldCheck}
          tone={verifiedPercent === 100 ? 'positive' : 'caution'}
          loading={documents.loading}
        />
        <StatCard
          label="Audit records"
          value={audit.data?.total ?? 0}
          caption="Hash-linked, append-only"
          icon={Activity}
          loading={audit.loading}
        />
        <StatCard
          label="Access denials"
          value={deniedEvents}
          caption="In the most recent activity"
          icon={ShieldAlert}
          tone={deniedEvents > 0 ? 'critical' : 'neutral'}
          loading={audit.loading}
        />
      </div>

      <EvidenceLifecycle />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="panel lg:col-span-2">
          <div className="panel-header">
            <h2 className="panel-title flex items-center gap-2">
              <FolderKanban className="h-4 w-4 text-gold-400" />
              Investigation workspaces
            </h2>
            <Link href="/cases" className="flex items-center gap-1 font-mono text-xs text-gold-400 hover:underline">
              All cases ({allCases.length})
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="divide-y divide-gov-800/80 p-2">
            {cases.loading && <SkeletonRows />}
            {!cases.loading && allCases.length === 0 && (
              <p className="p-6 text-center text-xs text-slate-500">No case files available.</p>
            )}
            {allCases.map((record) => (
              <div key={record.id} className="flex items-start justify-between gap-4 rounded p-3 hover:bg-gov-850/50">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                    <Link href={`/cases/${record.id}`} className="font-bold text-gold-400 hover:underline">
                      {record.id}
                    </Link>
                    <span className="text-slate-500">{record.caseType}</span>
                    <ClassificationBadge classification={record.classification} />
                  </div>
                  <h3 className="truncate text-sm font-bold text-slate-100">{record.title}</h3>
                  <p className="line-clamp-1 text-xs text-slate-400">{record.description}</p>
                  <p className="font-mono text-[10px] text-slate-500">
                    Lead {record.leadOfficerName} · {record.policeStation} · {record.documentCount} documents
                  </p>
                </div>

                <Link href={`/cases/${record.id}`} className="btn-secondary shrink-0">
                  Open
                  <ChevronRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ))}
          </div>
        </section>

        <div className="space-y-6">
          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title flex items-center gap-2">
                <Database className="h-4 w-4 text-gold-400" />
                Infrastructure
              </h2>
              <Link href="/admin" className="font-mono text-[11px] text-gold-400 hover:underline">
                Details
              </Link>
            </div>
            <div className="space-y-2.5 p-4">
              {status.data ? (
                <>
                  <TierLine label="Metadata" report={status.data.metadata} />
                  <TierLine label="Object store" report={status.data.blobs} />
                  <div className="border-t border-gov-800 pt-2.5 font-mono text-[11px] text-slate-400">
                    <p>Signing cert {status.data.certificateSerial}</p>
                    <p>Ledger head block {status.data.ledger.blockNumber}</p>
                  </div>
                </>
              ) : (
                <div className="h-24 animate-pulse rounded bg-gov-850" />
              )}
            </div>
          </section>

          <section className="panel">
            <div className="panel-header">
              <h2 className="panel-title flex items-center gap-2">
                <Activity className="h-4 w-4 text-emerald-400" />
                Live audit stream
              </h2>
              <Link href="/audit" className="font-mono text-[11px] text-gold-400 hover:underline">
                Full log
              </Link>
            </div>
            <ul className="space-y-2 p-4">
              {audit.loading && <SkeletonRows count={4} />}
              {(audit.data?.events ?? []).map((event) => (
                <li key={event.id} className="rounded border border-gov-850 bg-gov-950 p-2.5">
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                    <span className="text-slate-500">{event.timestamp.slice(11, 19)}</span>
                    <span
                      className={
                        event.result === 'ACCESS_DENIED' || event.result === 'FAILURE'
                          ? 'font-bold text-rose-400'
                          : 'font-bold text-emerald-400'
                      }
                    >
                      {event.action}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-slate-300">{event.details}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}

function TierLine({ label, report }: { label: string; report: { label: string; primary: boolean; detail: string } }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] text-slate-400">{label}</span>
        <span className="flex items-center gap-1.5">
          <span className="font-mono text-[11px] text-slate-200">{report.label}</span>
          <span
            className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold ${
              report.primary
                ? 'border border-emerald-800 bg-emerald-950 text-emerald-400'
                : 'border border-amber-900 bg-amber-950 text-amber-400'
            }`}
          >
            {report.primary ? 'LIVE' : 'LOCAL'}
          </span>
        </span>
      </div>
      <p className="mt-0.5 text-[10px] leading-snug text-slate-500">{report.detail}</p>
    </div>
  );
}

function SkeletonRows({ count = 3 }: { count?: number }) {
  return (
    <>
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="h-14 animate-pulse rounded bg-gov-850/60" />
      ))}
    </>
  );
}
