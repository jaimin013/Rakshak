import Link from 'next/link';
import { CheckCircle2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { requireActor } from '@/lib/auth/session';
import { auditOverview, listAuditEvents } from '@/lib/audit/queries';
import { Card, CardContent } from '@/components/ui/card';

export const dynamic = 'force-dynamic';

/** Actions that hand over or reveal document content, marked for scanning. */
const ACCESS_ACTIONS = new Set(['VIEW', 'DOWNLOAD', 'ASK', 'SEARCH']);

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ case?: string }>;
}) {
  const { case: caseId } = await searchParams;
  const actor = await requireActor();

  const [overview, events] = await Promise.all([
    auditOverview(),
    listAuditEvents(actor, { caseId, limit: 200 }),
  ]);

  const verified = overview.chainStatus === 'VERIFIED';

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Audit log</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Events on cases you are authorised for, and every event recording your own actions.
        </p>
      </div>

      <Card
        className={`p-4 ${
          verified ? 'border-verified/30 bg-verified/5' : 'border-breached/30 bg-breached/5'
        }`}
      >
        <div className="flex items-center gap-2">
          {verified ? (
            <ShieldCheck className="h-5 w-5 text-verified" aria-hidden />
          ) : (
            <ShieldAlert className="h-5 w-5 text-breached" aria-hidden />
          )}
          <span
            className={`text-sm font-semibold tracking-wide ${
              verified ? 'text-verified' : 'text-breached'
            }`}
          >
            {overview.chainStatus.replace(/_/g, ' ')}
          </span>
        </div>

        <p className="mt-2 text-sm text-muted-foreground">{overview.chainDetail}</p>

        {overview.rootHash ? (
          <dl className="mt-3 flex flex-col gap-1 border-t border-border pt-3 text-[11px] text-muted-foreground">
            <div>
              <dt className="inline">Root </dt>
              <dd className="hash inline">{overview.rootHash}</dd>
            </div>
            <div>
              <dt className="inline">Signed </dt>
              <dd className="inline">
                {overview.signedAt?.toLocaleString('en-IN')} by {overview.keyId}
              </dd>
            </div>
            {overview.awaitingCheckpoint > 0 ? (
              <div>
                {overview.awaitingCheckpoint} event
                {overview.awaitingCheckpoint === 1 ? '' : 's'} recorded since, not yet attested —
                the next checkpoint is signed within five minutes.
              </div>
            ) : null}
            {!overview.externallyAnchored ? (
              <div>
                Signed and stored by this system. The signature proves the log has not been
                altered without the key; the root is not published outside this operator&rsquo;s
                control.
              </div>
            ) : null}
          </dl>
        ) : null}
      </Card>

      <Card>
        <CardContent className="p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-4 py-2 font-medium">#</th>
                <th className="px-4 py-2 font-medium">When</th>
                <th className="px-4 py-2 font-medium">Who</th>
                <th className="px-4 py-2 font-medium">Action</th>
                <th className="px-4 py-2 font-medium">Case</th>
                <th className="px-4 py-2 font-medium">Detail</th>
              </tr>
            </thead>
            <tbody>
              {events.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    No audit events you are authorised to see.
                  </td>
                </tr>
              ) : (
                events.map((event) => (
                  <tr key={event.seq} className="border-b border-border last:border-0">
                    <td className="px-4 py-2 align-top">
                      <span className="hash text-[11px] text-muted-foreground">{event.seq}</span>
                      {event.attested ? (
                        <CheckCircle2
                          className="ml-1 inline h-3 w-3 text-verified"
                          aria-label="covered by a signed checkpoint"
                        />
                      ) : null}
                    </td>
                    <td className="px-4 py-2 align-top text-xs text-muted-foreground">
                      {event.occurredAt.toLocaleString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-4 py-2 align-top text-xs">
                      {event.actorName ?? <span className="text-muted-foreground">system</span>}
                    </td>
                    <td className="px-4 py-2 align-top">
                      <span
                        className={`text-xs font-medium ${
                          event.action === 'ACCESS_DENIED'
                            ? 'text-breached'
                            : ACCESS_ACTIONS.has(event.action)
                              ? 'text-primary'
                              : ''
                        }`}
                      >
                        {event.action.replace(/_/g, ' ').toLowerCase()}
                      </span>
                    </td>
                    <td className="px-4 py-2 align-top text-xs">
                      {event.caseId ? (
                        <Link
                          href={`/cases/${event.caseId}`}
                          className="hash text-muted-foreground hover:text-foreground"
                        >
                          {event.caseNumber ?? '—'}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2 align-top text-xs text-muted-foreground">
                      {event.reason ? event.reason.replace(/_/g, ' ').toLowerCase() : ''}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <p className="text-xs leading-relaxed text-muted-foreground">
        Each row carries a leaf hash over its own fields, and a tick marks rows covered by a
        signed Merkle checkpoint. The log is append-only: the database refuses to update,
        delete or truncate it, and an edit forced past that would change the recomputed root and
        be reported here as CHECKPOINT INVALID.
      </p>
    </div>
  );
}
