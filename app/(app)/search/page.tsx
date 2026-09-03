import Link from 'next/link';
import { Search as SearchIcon } from 'lucide-react';
import { runSearch } from '@/lib/search/actions';
import { requireActor } from '@/lib/auth/session';
import { clearanceLabel } from '@/lib/authz/classification';
import { ClassificationBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Snippet } from '@/components/search/snippet';

export const dynamic = 'force-dynamic';

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  const actor = await requireActor();
  const query = (q ?? '').trim();
  const outcome = query.length >= 2 ? await runSearch(query) : null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Search</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Across cases you are assigned to, at clearance{' '}
          {clearanceLabel(actor.clearanceLevel)}. Keyword and meaning are searched together.
        </p>
      </div>

      <form method="get" className="flex gap-2">
        <Input
          name="q"
          defaultValue={query}
          placeholder="Seal tampering at the warehouse, or a witness name"
          className="flex-1"
          autoFocus
        />
        <Button type="submit">
          <SearchIcon className="h-4 w-4" aria-hidden />
          Search
        </Button>
      </form>

      {outcome ? (
        <>
          <p className="text-xs text-muted-foreground">
            {outcome.hits.length === 0
              ? 'No matches.'
              : `${outcome.hits.length} passage${outcome.hits.length === 1 ? '' : 's'}`}{' '}
            · {outcome.tookMs} ms
            {outcome.degraded ? ' · keyword only — the semantic index is unavailable' : ''}
          </p>

          {outcome.hits.length === 0 ? (
            <Card className="p-8 text-center text-sm text-muted-foreground">
              Nothing matched. Documents on cases you are not assigned to, and documents above
              your clearance, are excluded by the database query itself — they are not searched,
              hidden, or counted.
            </Card>
          ) : (
            <ul className="flex flex-col gap-3">
              {outcome.hits.map((hit) => (
                <li key={hit.key}>
                  <Link href={`/documents/${hit.documentId}`} className="block">
                    <Card className="p-4 transition-colors hover:border-ring">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="hash text-xs text-muted-foreground">
                          {hit.caseNumber}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {hit.docType.replace(/_/g, ' ').toLowerCase()}
                        </span>
                        <ClassificationBadge classification={hit.classification} />
                        <span className="ml-auto text-[11px] text-muted-foreground">
                          page {hit.pageNo}
                        </span>
                      </div>

                      <h2 className="mt-1.5 font-medium">{hit.title}</h2>
                      <Snippet text={hit.snippet} />

                      <p className="mt-2 text-[11px] text-muted-foreground">
                        {describeMatch(hit.ranks)}
                      </p>
                    </Card>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <Card className="p-8 text-sm text-muted-foreground">
          <p>
            Two searches run at once and their rankings are merged: exact wording, including
            fuzzy matching for names spelled inconsistently across a file, and meaning, which
            finds a passage about a broken seal from a query about tampering — and finds Gujarati
            or Hindi text from an English query.
          </p>
          <p className="mt-3">
            Your permissions are part of the database query, not a filter over its results. A
            document you are not cleared for does not appear, is not counted, and does not shift
            the ranking of anything else.
          </p>
        </Card>
      )}
    </div>
  );
}

/** Which branches found a result — useful for judging why something ranked. */
function describeMatch(ranks: Record<string, number>): string {
  const parts: string[] = [];
  if (ranks['lexical'] !== undefined) parts.push(`wording (#${ranks['lexical']})`);
  if (ranks['semantic'] !== undefined) parts.push(`meaning (#${ranks['semantic']})`);
  return parts.length === 2
    ? `Matched on ${parts.join(' and ')}`
    : `Matched on ${parts[0] ?? 'unknown'}`;
}
