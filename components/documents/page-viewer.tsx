'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight, Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * The in-browser viewer.
 *
 * Each page is fetched as a separate authorised request, so every page turn is
 * an audited VIEW rather than one event for the whole document. That matters
 * in an investigation: "she opened page 3 of the protected statement at 22:14"
 * is a different fact from "she opened the document".
 *
 * The banner is not decoration. A reader who does not know the page is
 * watermarked may screenshot it believing the copy is anonymous.
 */
export function PageViewer({
  versionId,
  pageCount,
  viewable,
  mimeType,
}: {
  versionId: string;
  pageCount: number;
  viewable: boolean;
  mimeType: string | null;
}) {
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!viewable) {
    return (
      <p className="text-sm text-muted-foreground">
        {mimeType?.startsWith('audio/') || mimeType?.startsWith('video/')
          ? 'A recording cannot be rendered as a page. Download it to play it — the download is recorded against your name.'
          : 'This format cannot be rendered for viewing. Download it instead; the download is recorded.'}
      </p>
    );
  }

  if (!open) {
    return (
      <div>
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          <Eye className="h-4 w-4" aria-hidden />
          View in browser
        </Button>
        <p className="mt-2 text-xs text-muted-foreground">
          Opens a watermarked rendering carrying your name and the time. Each page you turn is
          recorded separately. Viewing does not hand over the original file — downloading does,
          and is recorded as a different action.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => {
            setFailed(false);
            setPage((p) => Math.max(1, p - 1));
          }}
        >
          <ChevronLeft className="h-4 w-4" aria-hidden />
          Previous
        </Button>
        <span className="text-xs text-muted-foreground">
          Page {page}
          {pageCount > 0 ? ` of ${pageCount}` : ''}
        </span>
        <Button
          variant="outline"
          size="sm"
          disabled={pageCount > 0 && page >= pageCount}
          onClick={() => {
            setFailed(false);
            setPage((p) => p + 1);
          }}
        >
          Next
          <ChevronRight className="h-4 w-4" aria-hidden />
        </Button>
      </div>

      {failed ? (
        <p className="rounded border border-breached/30 bg-breached/5 p-3 text-sm text-breached">
          That page could not be rendered.
        </p>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={`${versionId}-${page}`}
          src={`/api/documents/${versionId}/pages/${page}`}
          alt={`Page ${page}, watermarked with your name and the time you opened it`}
          className="w-full rounded border border-border bg-surface"
          onError={() => setFailed(true)}
        />
      )}

      <p className="text-xs text-muted-foreground">
        This rendering carries your name, your user id and the time you opened it. A screenshot
        carries them too.
      </p>
    </div>
  );
}
