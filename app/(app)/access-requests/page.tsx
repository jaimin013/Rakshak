import { KeyRound } from 'lucide-react';
import { requireActor } from '@/lib/auth/session';
import { listBreakGlassRequests } from '@/lib/authz/break-glass-queries';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { GrantControls } from '@/components/authz/grant-controls';

export const dynamic = 'force-dynamic';

export default async function AccessRequestsPage() {
  const actor = await requireActor();
  const requests = await listBreakGlassRequests(actor);
  const canApprove = actor.orgType === 'POLICE';

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          <KeyRound className="h-5 w-5 text-muted-foreground" aria-hidden />
          Break-glass access
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {canApprove
            ? 'Requests for emergency access to documents outside a person’s clearance or case assignment.'
            : 'Your requests for emergency access.'}
        </p>
      </div>

      {requests.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          No requests. Break-glass is raised from a document you cannot open, and always
          requires a stated reason.
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {requests.map((request) => (
            <li key={request.id}>
              <Card className={`p-4 ${request.active ? 'border-pending/40 bg-pending/5' : ''}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    tone={
                      request.active
                        ? 'pending'
                        : request.status === 'GRANTED'
                          ? 'neutral'
                          : request.status === 'DENIED'
                            ? 'breached'
                            : 'neutral'
                    }
                  >
                    {request.active ? 'ACTIVE' : request.status.toLowerCase()}
                  </Badge>
                  <span className="text-sm font-medium">{request.documentTitle}</span>
                  <span className="hash text-xs text-muted-foreground">
                    {request.caseNumber ?? ''}
                  </span>
                </div>

                <p className="mt-2 text-sm">
                  <span className="text-muted-foreground">Requested by </span>
                  {request.requestedByName}
                  <span className="text-muted-foreground">
                    {' '}
                    on{' '}
                    {request.createdAt.toLocaleString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </p>

                <blockquote className="mt-2 border-l-2 border-border pl-3 text-sm text-muted-foreground">
                  {request.reason}
                </blockquote>

                {request.status === 'GRANTED' ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    Granted by {request.grantedByName} ·{' '}
                    {request.active
                      ? `expires ${request.expiresAt?.toLocaleString('en-IN')}`
                      : `expired ${request.expiresAt?.toLocaleString('en-IN')}`}
                  </p>
                ) : null}

                {canApprove && request.status === 'PENDING' ? (
                  <GrantControls
                    requestId={request.id}
                    isOwnRequest={request.requestedById === actor.id}
                  />
                ) : null}
              </Card>
            </li>
          ))}
        </ul>
      )}

      <p className="text-xs leading-relaxed text-muted-foreground">
        A grant expires automatically and is checked against the database clock on every
        request, so it lapses without anyone remembering to revoke it. Nobody can approve their
        own request. Every request, grant, denial and subsequent access is recorded in the audit
        log under the break-glass reason.
      </p>
    </div>
  );
}
