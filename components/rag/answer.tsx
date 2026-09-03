import Link from 'next/link';
import { AlertTriangle, FileText, Info } from 'lucide-react';
import { segmentAnswer, type AskResult } from '@/lib/rag';
import { Card } from '@/components/ui/card';

/**
 * The disclaimer, shown with every answer and never dismissible.
 *
 * Invariant 7's purpose is that a reader can check the claim rather than trust
 * it. This banner is the other half: it states what the output is not, next to
 * the output, every time — because an investigator reading a fluent paragraph
 * under a government logo will otherwise reasonably treat it as a finding.
 */
export function AssistantBanner() {
  return (
    <div className="flex items-start gap-2 rounded border border-pending/30 bg-pending/5 px-3 py-2">
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-pending" aria-hidden />
      <p className="text-xs leading-relaxed">
        <span className="font-medium">
          AI-generated investigative assistance — not official evidence or a legal conclusion.
        </span>{' '}
        Every claim is linked to the page the assistant was reading — which lets you check
        it, but does not by itself mean that page supports the claim. Open them. The assistant
        reads only documents you are already cleared for, and can neither modify records nor
        grant access.
      </p>
    </div>
  );
}

export function Answer({ result }: { result: AskResult }) {
  if (result.status !== 'ANSWERED' || !result.answer) {
    return <FailedAnswer result={result} />;
  }

  const segments = segmentAnswer(result.answer, result.citations);

  return (
    <div className="flex flex-col gap-4">
      <Card className="p-4">
        <p className="whitespace-pre-wrap text-sm leading-relaxed">
          {segments.map((segment, index) =>
            segment.citation ? (
              <Link
                key={index}
                href={`/documents/${segment.citation.documentId}`}
                className="mx-0.5 inline-flex items-baseline gap-0.5 rounded bg-primary/10 px-1 py-0.5 align-baseline text-[11px] font-medium text-primary no-underline hover:bg-primary/20"
                title={`${segment.citation.title} — version ${segment.citation.versionNo}, page ${segment.citation.pageNo}`}
              >
                {segment.citation.title.slice(0, 28)}
                {segment.citation.title.length > 28 ? '…' : ''} v{segment.citation.versionNo} p
                {segment.citation.pageNo}
              </Link>
            ) : (
              <span key={index}>{segment.text}</span>
            ),
          )}
        </p>

        {result.retried ? (
          <p className="mt-3 border-t border-border pt-2 text-[11px] text-muted-foreground">
            The first attempt was rejected (
            {result.retryReason === 'NO_CITATIONS'
              ? 'it cited nothing'
              : 'it cited a passage that was not supplied'}
            ) and the model was asked again.
          </p>
        ) : null}
      </Card>

      <details className="text-xs">
        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
          What the assistant read ({result.passages.length} passage
          {result.passages.length === 1 ? '' : 's'})
        </summary>
        <ul className="mt-2 flex flex-col gap-1.5 border-l-2 border-border pl-3">
          {result.passages.map((passage) => (
            <li key={`${passage.versionId}:${passage.pageNo}`}>
              <Link
                href={`/documents/${passage.documentId}`}
                className="flex items-baseline gap-1.5 text-muted-foreground hover:text-foreground"
              >
                <FileText className="h-3 w-3 shrink-0 translate-y-0.5" aria-hidden />
                <span>
                  #{passage.index} {passage.title} — v{passage.versionNo}, page {passage.pageNo}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-2 pl-3 text-[11px] text-muted-foreground">
          These are the only documents the assistant saw. They were selected by the same
          permission-filtered query that search uses, so nothing above your clearance was
          retrieved.
        </p>
      </details>
    </div>
  );
}

/**
 * A failure is reported as a failure. In particular an answer that could not be
 * cited is discarded rather than shown with a caveat — showing it would produce
 * exactly the uncited artefact the citation rule exists to prevent.
 */
function FailedAnswer({ result }: { result: AskResult }) {
  const isFault = result.status !== 'NO_CONTEXT';

  return (
    <Card
      className={`p-4 ${isFault ? 'border-breached/30 bg-breached/5' : ''}`}
    >
      <div className="flex items-start gap-2">
        {isFault ? (
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-breached" aria-hidden />
        ) : (
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        )}
        <div>
          <p className="text-sm font-medium">
            {result.status === 'NO_CONTEXT'
              ? 'No relevant document found'
              : result.status === 'UNCITED_AFTER_RETRY'
                ? 'The answer was discarded'
                : 'The assistant is unavailable'}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">{result.detail}</p>

          {result.status === 'UNCITED_AFTER_RETRY' ? (
            <p className="mt-2 text-xs text-muted-foreground">
              The model produced text twice without usable citations. An uncited answer about an
              investigation is worse than none, so it is not shown. Try a narrower question, or
              search the documents directly.
            </p>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
