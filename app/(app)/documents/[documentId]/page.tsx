import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Download } from 'lucide-react';
import { requireActor } from '@/lib/auth/session';
import { getDocument } from '@/lib/documents/queries';
import { Badge, ClassificationBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { VersionGraph, formatBytes } from '@/components/documents/version-graph';
import { CustodyTimeline } from '@/components/documents/custody-timeline';
import { IntegrityPanel } from '@/components/documents/integrity-panel';
import { IndexingStatus } from '@/components/documents/indexing-status';
import { PageViewer } from '@/components/documents/page-viewer';
import { verifyVersion } from '@/lib/verify';
import { db } from '@/db';

export const dynamic = 'force-dynamic';

/** Formats the renderer can rasterise. Kept in step with the view route. */
const VIEWABLE = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/tiff',
  'image/gif',
]);

/**
 * The Evidence Passport.
 *
 * Everything a court would ask about this document, on one page: what it is,
 * what it hashes to, who has held it, and how it got to the version you are
 * looking at.
 */
export default async function DocumentPage({
  params,
}: {
  params: Promise<{ documentId: string }>;
}) {
  const { documentId } = await params;
  const actor = await requireActor();

  const record = await getDocument(actor, documentId);
  if (!record) notFound();

  // Verified live on every page load, not read from a cached column. A stored
  // "integrity status" is a claim about the past; this re-reads the object and
  // recomputes the hash now.
  const integrity = record.currentVersionId
    ? await verifyVersion(db, record.currentVersionId)
    : null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link
          href={`/cases/${record.caseId}`}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
          {record.caseNumber}
        </Link>
      </div>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge>{record.docType.replace(/_/g, ' ').toLowerCase()}</Badge>
            <ClassificationBadge classification={record.classification} />
          </div>
          <h1 className="mt-2 text-xl font-semibold tracking-tight">{record.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Filed by {record.createdByName} ·{' '}
            {record.versionCount} version{record.versionCount === 1 ? '' : 's'}
            {record.sizeBytes !== null ? ` · ${formatBytes(record.sizeBytes)}` : ''}
          </p>
        </div>

        {record.currentVersionId ? (
          <Button asChild variant="outline" size="sm">
            <a href={`/api/documents/${record.currentVersionId}/content`}>
              <Download className="h-4 w-4" aria-hidden />
              Download current version
            </a>
          </Button>
        ) : null}
      </header>

      {integrity ? <IntegrityPanel result={integrity} /> : null}

      {record.currentVersionId ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">View</CardTitle>
          </CardHeader>
          <CardContent>
            <PageViewer
              versionId={record.currentVersionId}
              pageCount={record.indexing.pages}
              viewable={VIEWABLE.has(record.mimeType ?? '')}
              mimeType={record.mimeType}
            />
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Indexing</CardTitle>
        </CardHeader>
        <CardContent>
          <IndexingStatus state={record.indexing} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Fingerprint</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <code className="hash block rounded bg-muted px-3 py-2 text-xs">
            {record.currentSha256}
          </code>
          <p className="text-xs leading-relaxed text-muted-foreground">
            This SHA-256 is not metadata about the object — it{' '}
            <em>is</em> the object&rsquo;s address in the vault, at{' '}
            <code className="hash">
              originals/{record.currentSha256?.slice(0, 2)}/{record.currentSha256?.slice(2, 4)}/…
            </code>
            . A single altered byte produces a different hash and therefore a different key, so
            altered content cannot occupy this one.
          </p>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Version history</CardTitle>
          </CardHeader>
          <CardContent>
            <VersionGraph versions={record.versions} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Chain of custody</CardTitle>
          </CardHeader>
          <CardContent>
            <CustodyTimeline entries={record.custody} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
