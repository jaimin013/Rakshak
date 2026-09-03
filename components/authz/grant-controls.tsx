'use client';

import { useActionState } from 'react';
import { denyBreakGlass, grantBreakGlass, type BreakGlassResult } from '@/lib/authz/break-glass';
import { Button } from '@/components/ui/button';

/** Approve or refuse a break-glass request. Never your own. */
export function GrantControls({
  requestId,
  isOwnRequest,
}: {
  requestId: string;
  isOwnRequest: boolean;
}) {
  const [grantState, grant] = useActionState<BreakGlassResult | null, FormData>(
    grantBreakGlass,
    null,
  );
  const [denyState, deny] = useActionState<BreakGlassResult | null, FormData>(
    denyBreakGlass,
    null,
  );

  if (isOwnRequest) {
    return (
      <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">
        This is your own request. Another officer must decide it — a grant that names one
        person is an override, not an oversight.
      </p>
    );
  }

  const error = (grantState && !grantState.ok && grantState.error) ||
    (denyState && !denyState.ok && denyState.error);

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
      <form action={grant} className="flex items-center gap-2">
        <input type="hidden" name="requestId" value={requestId} />
        <select
          name="hours"
          defaultValue="4"
          className="h-8 rounded border border-input bg-surface px-2 text-xs"
          aria-label="Grant duration"
        >
          <option value="1">1 hour</option>
          <option value="4">4 hours</option>
          <option value="12">12 hours</option>
          <option value="24">24 hours</option>
        </select>
        <Button type="submit" size="sm">
          Grant
        </Button>
      </form>

      <form action={deny}>
        <input type="hidden" name="requestId" value={requestId} />
        <Button type="submit" size="sm" variant="outline">
          Deny
        </Button>
      </form>

      {error ? <p className="text-xs text-breached">{error}</p> : null}
    </div>
  );
}
