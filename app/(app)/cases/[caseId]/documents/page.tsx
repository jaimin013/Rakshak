import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { requireActor } from '@/lib/auth/session';
import { getCase } from '@/lib/cases/queries';
import { listDocuments } from '@/lib/documents/queries';
import { ClassificationBadge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { UploadForm } from '@/components/documents/upload-form';
import { formatBytes } from '@/components/documents/version-graph';

export const dynamic = 'force-dynamic';

export default async function CaseDocumentsPage({
  params,
}: {
  params: Promise<{ caseId: string }>;
}) {
  const { caseId } = await params;
  const actor = await requireActor();

  const record = await getCase(actor, caseId);
  if (!record) notFound();

  const documentList = await listDocuments(actor, caseId);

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
        <h1 className="mt-2 text-xl font-semibold tracking-tight">Documents</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {documentList.length} document{documentList.length === 1 ? '' : 's'} visible at your
          clearance. Records above it are not listed or counted here.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="flex flex-col gap-3">
          {documentList.length === 0 ? (
            <Card className="p-8 text-center text-sm text-muted-foreground">
              No documents yet.
            </Card>
          ) : (
            documentList.map((item) => (
              <Link key={item.id} href={`/documents/${item.id}`} className="block">
                <Card className="p-4 transition-colors hover:border-ring">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-muted-foreground">
                          {item.docType.replace(/_/g, ' ').toLowerCase()}
                        </span>
                        <ClassificationBadge classification={item.classification} />
                      </div>
                      <h2 className="mt-1 truncate font-medium">{item.title}</h2>
                      <code className="hash mt-1 block text-[11px] text-muted-foreground">
                        {item.currentSha256}
                      </code>
                    </div>
                    <div className="shrink-0 text-right text-xs text-muted-foreground">
                      <div>v{item.currentVersionNo}</div>
                      <div className="mt-1">
                        {item.sizeBytes !== null ? formatBytes(item.sizeBytes) : ''}
                      </div>
                    </div>
                  </div>
                </Card>
              </Link>
            ))
          )}
        </div>

        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-sm">Register a document</CardTitle>
          </CardHeader>
          <CardContent>
            <UploadForm caseId={caseId} maxClassification={actor.clearanceLevel} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
