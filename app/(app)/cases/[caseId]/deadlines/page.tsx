import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { db } from '@/db';
import { requireActor } from '@/lib/auth/session';
import { getCase } from '@/lib/cases/queries';
import { listDeadlines } from '@/lib/bnss/deadlines';
import { Card, CardContent } from '@/components/ui/card';
import { DeadlineList } from '@/components/bnss/deadline-list';

export const dynamic = 'force-dynamic';

export default async function DeadlinesPage({
  params,
}: {
  params: Promise<{ caseId: string }>;
}) {
  const { caseId } = await params;
  const actor = await requireActor();

  const record = await getCase(actor, caseId);
  if (!record) notFound();

  const deadlines = await listDeadlines(db, caseId);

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
        <h1 className="mt-2 text-xl font-semibold tracking-tight">Statutory clock</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Counted from FIR registration on{' '}
          {record.openedAt.toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
          . Maximum punishment {record.maxPunishmentYears} years, which decides the chargesheet
          period and whether a forensic visit is mandatory.
        </p>
      </div>

      <Card>
        <CardContent className="pt-5">
          <DeadlineList deadlines={deadlines} />
        </CardContent>
      </Card>

      <p className="text-xs leading-relaxed text-muted-foreground">
        These are the deadlines the Bharatiya Nagarik Suraksha Sanhita, 2023 imposes on the
        investigation, computed from the dates on this case. They are a working aid, not legal
        advice, and the section reference is shown so the basis for each can be checked. Filing a
        document of the type that discharges a deadline marks it satisfied automatically.
      </p>
    </div>
  );
}
