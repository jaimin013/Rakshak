import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { asc, sql } from 'drizzle-orm';
import { db } from '@/db';
import { custodyEvents } from '@/db/schema';
import { requireActor } from '@/lib/auth/session';
import { getCase } from '@/lib/cases/queries';
import { visibilityPredicate } from '@/lib/authz/predicate';
import { Card, CardContent } from '@/components/ui/card';
import { CustodyTimeline } from '@/components/documents/custody-timeline';

export const dynamic = 'force-dynamic';

export default async function CustodyPage({
  params,
}: {
  params: Promise<{ caseId: string }>;
}) {
  const { caseId } = await params;
  const actor = await requireActor();

  const record = await getCase(actor, caseId);
  if (!record) notFound();

  // Case-level events (registration) have no document; document-level events
  // are shown only where the actor is cleared for the document itself, so the
  // timeline cannot be used to infer that a protected record exists.
  const entries = await db
    .select({
      id: custodyEvents.id,
      eventType: custodyEvents.eventType,
      fromUserName: sql<string | null>`(SELECT u.name FROM users u WHERE u.id = ${custodyEvents.fromUser})`,
      toUserName: sql<string | null>`(SELECT u.name FROM users u WHERE u.id = ${custodyEvents.toUser})`,
      occurredAt: custodyEvents.occurredAt,
      recordedAt: custodyEvents.recordedAt,
      reason: custodyEvents.reason,
      versionNo: sql<number | null>`(
        SELECT dv.version_no FROM document_versions dv WHERE dv.id = ${custodyEvents.versionId}
      )`,
    })
    .from(custodyEvents)
    .where(
      sql`${custodyEvents.caseId} = ${caseId}::uuid AND (
        ${custodyEvents.documentId} IS NULL
        OR EXISTS (
          SELECT 1 FROM documents d
           WHERE d.id = ${custodyEvents.documentId}
             AND (${visibilityPredicate(actor, sql`d.case_id`, sql`d.classification`)})
        )
      )`,
    )
    .orderBy(asc(custodyEvents.occurredAt));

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
        <h1 className="mt-2 text-xl font-semibold tracking-tight">Chain of custody</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {entries.length} event{entries.length === 1 ? '' : 's'}, in the order they happened in
          the world — not the order the system learned of them.
        </p>
      </div>

      <Card>
        <CardContent className="pt-5">
          <CustodyTimeline entries={entries} />
        </CardContent>
      </Card>

      <p className="text-xs leading-relaxed text-muted-foreground">
        Each event carries two dates. <span className="font-medium">Occurred</span> is when it
        happened; <span className="font-medium">recorded</span> is when this system was told. A
        statement taken on 17 August and uploaded on 3 September has two correct dates, and a
        court cares about both — so where they differ, the gap is shown rather than smoothed
        over. Custody events are append-only: the database refuses to update or delete them.
      </p>
    </div>
  );
}
