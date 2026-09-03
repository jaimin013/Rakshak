import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Sparkles } from 'lucide-react';
import { requireActor } from '@/lib/auth/session';
import { getCase } from '@/lib/cases/queries';
import { runAsk } from '@/lib/rag/actions';
import { clearanceLabel } from '@/lib/authz/classification';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Answer, AssistantBanner } from '@/components/rag/answer';

export const dynamic = 'force-dynamic';

const SUGGESTIONS = [
  'What did the site supervisor say about the gate pass?',
  'What is the discrepancy in the seal?',
  'Summarise what each witness observed on the night of 11 August.',
];

export default async function AskPage({
  params,
  searchParams,
}: {
  params: Promise<{ caseId: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const { caseId } = await params;
  const { q } = await searchParams;
  const actor = await requireActor();

  const record = await getCase(actor, caseId);
  if (!record) notFound();

  const question = (q ?? '').trim();
  const result = question.length >= 3 ? await runAsk(question, { caseId }) : null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href={`/cases/${caseId}`}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
          {record.caseNumber}
        </Link>
        <h1 className="mt-2 flex items-center gap-2 text-xl font-semibold tracking-tight">
          <Sparkles className="h-5 w-5 text-primary" aria-hidden />
          Ask about this case
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Answers are drawn only from documents on this case that you are cleared to read, at
          clearance {clearanceLabel(actor.clearanceLevel)}.
        </p>
      </div>

      <AssistantBanner />

      <form method="get" className="flex gap-2">
        <Input
          name="q"
          defaultValue={question}
          placeholder="What did the supervisor say about the gate register?"
          className="flex-1"
          autoFocus
        />
        <Button type="submit">Ask</Button>
      </form>

      {result ? (
        <>
          <p className="text-xs text-muted-foreground">
            {result.tookMs} ms{result.model ? ` · ${result.model}` : ''}
          </p>
          <Answer result={result} />
        </>
      ) : (
        <Card className="p-5 text-sm text-muted-foreground">
          <p className="mb-3">Try:</p>
          <ul className="flex flex-col gap-2">
            {SUGGESTIONS.map((suggestion) => (
              <li key={suggestion}>
                <Link
                  href={`/cases/${caseId}/ask?q=${encodeURIComponent(suggestion)}`}
                  className="text-primary underline-offset-2 hover:underline"
                >
                  {suggestion}
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs">
            The assistant cannot change any record, grant access, or read a document you are not
            cleared for. Its context is built by the same permission-filtered query that powers
            search, before the model sees anything.
          </p>
        </Card>
      )}
    </div>
  );
}
