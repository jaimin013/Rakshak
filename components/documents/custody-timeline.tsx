import type { CustodyEntry } from '@/lib/documents/queries';

const LABELS: Record<string, string> = {
  REGISTERED: 'Registered',
  VERSION_CREATED: 'New version filed',
  TRANSFERRED: 'Transferred',
  EXAMINED: 'Examined',
  SEALED: 'Sealed',
  RELEASED_TO_COURT: 'Released to court',
  TAMPER_DRILL: 'Tamper drill',
};

/**
 * Bitemporal by display, not only by storage.
 *
 * Where the two times differ, both are shown. A statement taken on 17 August
 * and uploaded on 3 September is not a record with one date and a discrepancy —
 * it is a record with two correct dates, and hiding either invites the question
 * in court that this system exists to answer.
 */
export function CustodyTimeline({ entries }: { entries: CustodyEntry[] }) {
  if (entries.length === 0) {
    return <p className="text-sm text-muted-foreground">No custody events recorded.</p>;
  }

  return (
    <ol className="flex flex-col gap-4">
      {entries.map((entry) => {
        const lag = entry.recordedAt.getTime() - entry.occurredAt.getTime();
        const lagDays = Math.round(lag / 86_400_000);

        return (
          <li key={entry.id} className="border-l-2 border-border pl-4">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-sm font-medium">
                {LABELS[entry.eventType] ?? entry.eventType}
              </span>
              {entry.versionNo !== null ? (
                <span className="text-xs text-muted-foreground">v{entry.versionNo}</span>
              ) : null}
            </div>

            <p className="mt-0.5 text-sm text-muted-foreground">
              {entry.fromUserName ? `${entry.fromUserName} → ` : ''}
              {entry.toUserName ?? '—'}
            </p>

            {entry.reason ? <p className="mt-1 text-sm">{entry.reason}</p> : null}

            <dl className="mt-1.5 flex flex-wrap gap-x-5 gap-y-0.5 text-[11px] text-muted-foreground">
              <div className="flex gap-1.5">
                <dt>Occurred</dt>
                <dd className="font-medium">{formatDateTime(entry.occurredAt)}</dd>
              </div>
              <div className="flex gap-1.5">
                <dt>Recorded</dt>
                <dd className="font-medium">{formatDateTime(entry.recordedAt)}</dd>
              </div>
              {lagDays >= 1 ? (
                <div className="text-pending">
                  entered {lagDays} day{lagDays === 1 ? '' : 's'} after the event
                </div>
              ) : null}
            </dl>
          </li>
        );
      })}
    </ol>
  );
}

function formatDateTime(date: Date): string {
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
