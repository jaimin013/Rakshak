import { NextResponse, type NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { cases, documentVersions, documents, organizations, users } from '@/db/schema';
import { writeAuditEvent } from '@/lib/audit/write';
import { authorize } from '@/lib/authz';
import { requestContext, requireActor, UnauthenticatedError } from '@/lib/auth/session';
import { getOriginalBytes } from '@/lib/storage/cas';
import { env } from '@/lib/env';
import type { Classification } from '@/lib/authz/classification';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * In-browser viewing: one page, rendered server-side, watermarked with the
 * viewer's identity. Logged as VIEW.
 *
 * This is why VIEW and DOWNLOAD are separate actions rather than two words for
 * the same event. The download route hands over the original bytes; this hands
 * over a rasterised page carrying the reader's name, id and the moment they
 * opened it. If both returned the same file, "every view is counted" would be
 * an empty claim — every view would be an untraceable copy, and the audit log
 * would record an intent rather than a fact.
 *
 * The original is never modified: the watermark is applied to a rendering, and
 * the stored object still hashes to its recorded SHA-256 (invariant 1).
 */
const VIEWABLE = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/tiff',
  'image/gif',
]);

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ versionId: string; pageNo: string }> },
): Promise<NextResponse | Response> {
  const { versionId, pageNo } = await params;
  const page = Number.parseInt(pageNo, 10);
  if (!Number.isInteger(page) || page < 1) {
    return NextResponse.json({ error: 'Bad page' }, { status: 400 });
  }

  let actor;
  try {
    actor = await requireActor();
  } catch (error) {
    if (error instanceof UnauthenticatedError) {
      return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
    }
    throw error;
  }

  const context = await requestContext();

  const [version] = await db
    .select({
      id: documentVersions.id,
      objectKey: documentVersions.objectKey,
      objectVersionId: documentVersions.objectVersionId,
      mimeType: documentVersions.mimeType,
      versionNo: documentVersions.versionNo,
      documentId: documents.id,
      classification: documents.classification,
      caseId: documents.caseId,
      jurisdiction: cases.jurisdiction,
    })
    .from(documentVersions)
    .innerJoin(documents, eq(documentVersions.documentId, documents.id))
    .innerJoin(cases, eq(documents.caseId, cases.id))
    .where(eq(documentVersions.id, versionId))
    .limit(1);

  // A missing version and an unauthorised one answer identically.
  if (!version) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  const decision = await authorize(db, actor, 'document:view', {
    kind: 'document',
    id: version.documentId,
    caseId: version.caseId,
    classification: version.classification as Classification,
    jurisdiction: version.jurisdiction,
  });

  if (!decision.allowed) {
    await db.transaction(async (tx) => {
      await writeAuditEvent(tx, {
        actorId: actor.id,
        action: 'ACCESS_DENIED',
        resourceType: 'DOCUMENT_VERSION',
        resourceId: version.id,
        caseId: version.caseId,
        ip: context.ip,
        userAgent: context.userAgent,
        reason: decision.rule,
        payload: { attemptedAction: 'document:view', pageNo: page },
      });
    });
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  if (!VIEWABLE.has(version.mimeType)) {
    return NextResponse.json(
      { error: 'NOT_VIEWABLE', mimeType: version.mimeType },
      { status: 415 },
    );
  }

  // Committed before the page is rendered, so a view cannot be served and go
  // unrecorded if the renderer fails or the process dies mid-response.
  const viewedAt = new Date();
  await db.transaction(async (tx) => {
    await writeAuditEvent(tx, {
      actorId: actor.id,
      action: 'VIEW',
      resourceType: 'DOCUMENT_VERSION',
      resourceId: version.id,
      caseId: version.caseId,
      ip: context.ip,
      userAgent: context.userAgent,
      reason: decision.rule === 'BREAK_GLASS' ? 'BREAK_GLASS' : null,
      payload: {
        documentId: version.documentId,
        versionNo: version.versionNo,
        pageNo: page,
        breakGlassRequestId: decision.breakGlassRequestId ?? null,
      },
    });
  });

  const bytes = await getOriginalBytes(version.objectKey, version.objectVersionId);
  if (!bytes) {
    return NextResponse.json({ error: 'OBJECT_MISSING' }, { status: 502 });
  }

  const watermark = await buildWatermark(actor.id, viewedAt);

  const form = new FormData();
  form.append('file', new Blob([bytes as BlobPart], { type: version.mimeType }), 'page');
  form.append('page', String(page));
  form.append('watermark', watermark);

  let rendered: Response;
  try {
    rendered = await fetch(`${env().OCR_URL}/render`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    return NextResponse.json({ error: 'RENDERER_UNAVAILABLE' }, { status: 503 });
  }

  if (!rendered.ok) {
    const status = rendered.status === 404 ? 404 : 502;
    return NextResponse.json({ error: 'RENDER_FAILED' }, { status });
  }

  return new Response(rendered.body, {
    headers: {
      'content-type': 'image/png',
      'x-page-count': rendered.headers.get('x-page-count') ?? '1',
      // Never cached: a cached page image is one that could be re-shown to a
      // different viewer, or after the viewer's access was revoked.
      'cache-control': 'no-store, private',
      'content-security-policy': "default-src 'none'; sandbox",
      'x-content-type-options': 'nosniff',
    },
  });
}

/**
 * The watermark text: who is looking, and when.
 *
 * The id is abbreviated because the mark has to stay readable across a page
 * without obscuring it, and the first and last groups are enough to match
 * against the audit row that records this view.
 */
async function buildWatermark(actorId: string, at: Date): Promise<string> {
  const [profile] = await db
    .select({ name: users.name, rank: users.rank, org: organizations.name })
    .from(users)
    .innerJoin(organizations, eq(users.orgId, organizations.id))
    .where(eq(users.id, actorId))
    .limit(1);

  const shortId = `${actorId.slice(0, 8)}…${actorId.slice(-4)}`;
  const stamp = at.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const who = profile ? `${profile.rank} ${profile.name}` : actorId;
  return `${who} · ${shortId} · ${stamp} IST`;
}
