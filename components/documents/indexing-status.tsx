import { FileText, FileWarning, Hourglass, ImageOff, ScanText } from 'lucide-react';
import type { IndexingState } from '@/lib/documents/queries';

const COPY: Record<
  IndexingState['status'],
  { label: string; icon: typeof FileText; explanation: string }
> = {
  indexed: {
    label: 'Searchable',
    icon: ScanText,
    explanation:
      'Text extracted and embedded. This document is reachable from search and can be cited by page.',
  },
  text_only: {
    label: 'Text extracted, embedding pending',
    icon: FileText,
    explanation:
      'Found by keyword search now; semantic search once the embedding job completes.',
  },
  pending: {
    label: 'Awaiting extraction',
    icon: Hourglass,
    explanation:
      'Queued for the worker. The original is already stored, hashed and locked — indexing only affects whether it can be found by searching.',
  },
  unreadable: {
    label: 'Cannot be read',
    icon: FileWarning,
    explanation:
      'The stored file could not be opened for text extraction — it is corrupt or malformed. ' +
      'The original bytes are held and verifiable exactly as filed; only the search index is affected. ' +
      'Re-filing a readable copy as a new version is the remedy.',
  },
  no_text: {
    label: 'No text layer',
    icon: ImageOff,
    explanation:
      'This format carries no extractable text — a photograph, or an audio or video recording. It is findable by its title and metadata, not by its contents.',
  },
};

/**
 * Reports indexing state plainly, including the states that never resolve.
 *
 * A photograph has no text and never will; showing it a spinner forever would
 * be a lie about the system's progress. Distinguishing "no text layer" from
 * "still working" is the difference between a user waiting and a user knowing.
 */
export function IndexingStatus({ state }: { state: IndexingState }) {
  const copy = COPY[state.status];
  const Icon = copy.icon;

  return (
    <div className="flex items-start gap-2.5">
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0">
        <p className="text-sm font-medium">{copy.label}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{copy.explanation}</p>

        {state.status === 'unreadable' && state.lastError ? (
          <p className="mt-1.5 rounded border border-border bg-muted px-2 py-1 text-[11px] text-muted-foreground">
            {state.lastError.slice(0, 160)}
          </p>
        ) : null}

        {state.pages > 0 ? (
          <p className="mt-1.5 text-xs text-muted-foreground">
            {state.pages} page{state.pages === 1 ? '' : 's'} of text
            {state.chunks > 0 ? `, ${state.chunks} indexed passage${state.chunks === 1 ? '' : 's'}` : ''}
            {state.languages.length > 0 && state.languages[0] !== 'unknown'
              ? ` · ${state.languages.join(', ')}`
              : ''}
          </p>
        ) : null}
      </div>
    </div>
  );
}
