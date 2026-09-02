import Link from 'next/link';
import { Plus } from 'lucide-react';
import { requireActor } from '@/lib/auth/session';
import { listCases } from '@/lib/cases/queries';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export const dynamic = 'force-dynamic';

export default async function CasesPage() {
  const actor = await requireActor();
  const caseList = await listCases(actor);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Cases</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {caseList.length === 0
              ? 'You are not assigned to any case.'
              : `${caseList.length} case${caseList.length === 1 ? '' : 's'} you are assigned to.`}
          </p>
        </div>
        {actor.orgType === 'POLICE' ? (
          <Button asChild size="sm">
            <Link href="/cases/new">
              <Plus className="h-4 w-4" aria-hidden />
              Register case
            </Link>
          </Button>
        ) : null}
      </div>

      {caseList.length === 0 ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          Cases appear here once you are assigned to them. Assignment is made by the investigating
          agency; a case you are not assigned to is not listed, counted or searchable.
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {caseList.map((item) => (
            <li key={item.id}>
              <Link href={`/cases/${item.id}`} className="block">
                <Card className="p-4 transition-colors hover:border-ring">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="hash text-xs text-muted-foreground">
                          {item.caseNumber}
                        </span>
                        <Badge>{item.status.replace(/_/g, ' ').toLowerCase()}</Badge>
                      </div>
                      <h2 className="mt-1 truncate font-medium">{item.title}</h2>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {item.policeStation} · {item.jurisdiction} · FIR{' '}
                        <span className="hash">{item.firId}</span>
                      </p>
                      {item.offenceSections.length > 0 ? (
                        <p className="mt-1.5 text-xs text-muted-foreground">
                          {item.offenceSections.join(' · ')}
                        </p>
                      ) : null}
                    </div>
                    <div className="shrink-0 text-right text-xs text-muted-foreground">
                      <div>
                        {item.documentCount} document{item.documentCount === 1 ? '' : 's'}
                      </div>
                      <div className="mt-1">
                        opened{' '}
                        {item.openedAt.toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </div>
                      {item.role ? (
                        <div className="mt-1">{item.role.replace(/_/g, ' ').toLowerCase()}</div>
                      ) : null}
                    </div>
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
