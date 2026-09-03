import Link from 'next/link';
import { FileQuestion } from 'lucide-react';
import { Card } from '@/components/ui/card';

/**
 * Shown for a document that does not exist *or* that this actor may not see —
 * deliberately the same page, because distinguishing them would confirm the
 * existence of a record the reader was told nothing about.
 *
 * The break-glass route is offered from the case, not from here, for the same
 * reason: a request form keyed to this document id would itself be an
 * acknowledgement that the document exists.
 */
export default function DocumentNotFound() {
  return (
    <Card className="mx-auto max-w-lg p-8 text-center">
      <FileQuestion className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden />
      <h1 className="mt-3 text-lg font-medium">Not available</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        This document does not exist, or is outside your case assignment or clearance. The
        response is the same either way — telling you which would itself disclose something.
      </p>
      <p className="mt-3 text-sm text-muted-foreground">
        If you believe you need access and the matter is urgent, raise a break-glass request
        from the case it belongs to. It requires a stated reason, is decided by another
        officer, and expires on its own.
      </p>
      <div className="mt-4 flex justify-center gap-4 text-sm">
        <Link href="/cases" className="text-primary underline-offset-4 hover:underline">
          Your cases
        </Link>
        <Link href="/access-requests" className="text-primary underline-offset-4 hover:underline">
          Break-glass requests
        </Link>
      </div>
    </Card>
  );
}
