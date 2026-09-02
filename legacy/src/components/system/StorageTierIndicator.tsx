'use client';

import { Database, HardDrive } from 'lucide-react';
import { api } from '@/lib/client/api';
import { useResource } from '@/lib/client/useResource';

/**
 * Live storage-tier readout in the sidebar footer.
 *
 * RAKSHAK runs on Postgres + MinIO when they are reachable and on its local
 * vault when they are not. Which tier is serving is a real operational fact, so
 * it is shown rather than hidden — the platform stays fully functional either
 * way, and that is the point worth making.
 */
export function StorageTierIndicator() {
  const { data } = useResource(() => api.status(), []);

  const metadataPrimary = data?.metadata.primary ?? false;
  const blobPrimary = data?.blobs.primary ?? false;

  return (
    <div className="space-y-2 border-t border-gov-800 bg-gov-950 px-3 py-3">
      <p className="font-mono text-[10px] font-bold uppercase tracking-widest text-slate-500">Storage tier</p>

      <TierRow
        icon={<Database className="h-3.5 w-3.5" />}
        name={data?.metadata.label ?? 'Resolving…'}
        primary={metadataPrimary}
        detail={data?.metadata.detail}
      />
      <TierRow
        icon={<HardDrive className="h-3.5 w-3.5" />}
        name={data?.blobs.label ?? 'Resolving…'}
        primary={blobPrimary}
        detail={data?.blobs.detail}
      />

      {data && (
        <p className="pt-1 font-mono text-[10px] leading-relaxed text-slate-500">
          {data.documentCount} objects · block {data.ledger.blockNumber}
        </p>
      )}
    </div>
  );
}

function TierRow({
  icon,
  name,
  primary,
  detail,
}: {
  icon: React.ReactNode;
  name: string;
  primary: boolean;
  detail?: string;
}) {
  return (
    <div className="flex items-center gap-2" title={detail}>
      <span className={primary ? 'text-emerald-400' : 'text-amber-400'}>{icon}</span>
      <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-300">{name}</span>
      <span
        className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] font-bold ${
          primary
            ? 'border border-emerald-800 bg-emerald-950 text-emerald-400'
            : 'border border-amber-900 bg-amber-950 text-amber-400'
        }`}
      >
        {primary ? 'LIVE' : 'LOCAL'}
      </span>
    </div>
  );
}
