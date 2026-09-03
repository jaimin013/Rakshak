import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FileText, Sparkles } from 'lucide-react';
import { requireActor } from '@/lib/auth/session';
import { getCase } from '@/lib/cases/queries';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export const dynamic = 'force-dynamic';

export default async function CasePage({ params }: { params: Promise<{ caseId: string }> }) {
  const { caseId } = await params;
  const actor = await requireActor();

  // getCase applies the visibility predicate in SQL, so an unauthorised case and
  // a nonexistent one produce the same 404 — the response cannot be used to
  // confirm that a case exists.
  const record = await getCase(actor, caseId);
  if (!record) notFound();

  return (
    <div className="flex flex-col gap-6">
      <header>
        <div className="flex items-center gap-2">
          <span className="hash text-xs text-muted-foreground">{record.caseNumber}</span>
          <Badge>{record.status.replace(/_/g, ' ').toLowerCase()}</Badge>
        </div>
        <h1 className="mt-1 text-xl font-semibold tracking-tight">{record.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {record.policeStation} · {record.jurisdiction} · FIR{' '}
          <span className="hash">{record.firId}</span> registered{' '}
          {record.openedAt.toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
        </p>
      </header>

      <div className="grid gap-4 md:grid-cols-3">
        <Link href={`/cases/${record.id}/documents`} className="md:col-span-2">
          <Card className="h-full transition-colors hover:border-ring">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <FileText className="h-4 w-4 text-muted-foreground" aria-hidden />
                Documents
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                {record.documentCount === 0
                  ? 'No documents you are cleared to see. Register the first one.'
                  : `${record.documentCount} document${record.documentCount === 1 ? '' : 's'} visible at your clearance.`}
              </p>
            </CardContent>
          </Card>
        </Link>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Offence</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {record.offenceSections.length > 0 ? (
              <ul className="flex flex-col gap-1 text-sm">
                {record.offenceSections.map((section) => (
                  <li key={section} className="hash text-xs">
                    {section}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No sections recorded.</p>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              Maximum punishment {record.maxPunishmentYears} years
            </p>
          </CardContent>
        </Card>
      </div>

      <Link href={`/cases/${record.id}/ask`}>
        <Card className="transition-colors hover:border-ring">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm">
              <Sparkles className="h-4 w-4 text-primary" aria-hidden />
              Ask about this case
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Question the documents you are cleared to read. Every answer cites the document
              and page it came from — advisory only, never a legal conclusion.
            </p>
          </CardContent>
        </Card>
      </Link>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Assigned officers</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-border">
            {record.members.map((member) => (
              <li key={member.userId} className="flex items-center justify-between py-2 text-sm">
                <span>
                  {member.rank} {member.name}
                </span>
                <span className="text-xs text-muted-foreground">
                  {member.role.replace(/_/g, ' ').toLowerCase()}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            Registered by {record.createdByName}. Unassignment is recorded rather than deleted, so a
            past action can still be explained by the assignment that was active at the time.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
