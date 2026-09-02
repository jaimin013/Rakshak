import { NextResponse, type NextRequest } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { cases, documentVersions, documents } from '@/db/schema';
import { writeAuditEvent } from '@/lib/audit/write';
import { authorize } from '@/lib/authz';
import { requestContext, requireActor, UnauthenticatedError } from '@/lib/auth/session';
import { getOriginalStream } from '@/lib/storage/cas';
import type { Classification } from '@/lib/authz/classification';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The one route that hands over original bytes.
 *
 * Invariant 3: there is no presigned URL. Every byte passes through here, so
 * every transfer is authorised against the live policy and recorded against a
 * named person. A presigned URL would be a bearer token that outlives the
 * check, travels in a chat message, and logs nothing.
 *
 * Order matters and is not negotiable: authorise, then commit the audit event,
 * then open the stream. Auditing after the stream opens would mean a download
 * that begins and never gets recorded if the process dies mid-response.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ versionId: string }> },
): Promise<NextResponse | Response> {
  const { versionId } = await params;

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
      sha256: documentVersions.sha256,
      mimeType: documentVersions.mimeType,
      sizeBytes: documentVersions.sizeBytes,
      versionNo: documentVersions.versionNo,
      documentId: documents.id,
      title: documents.title,
      classification: documents.classification,
      caseId: documents.caseId,
      jurisdiction: cases.jurisdiction,
    })
    .from(documentVersions)
    .innerJoin(documents, eq(documentVersions.documentId, documents.id))
    .innerJoin(cases, eq(documents.caseId, cases.id))
    .where(eq(documentVersions.id, versionId))
    .limit(1);

  // A missing version and an unauthorised one must be indistinguishable, so the
  // 404 below is returned for both. That is why the denial path also answers 404.
  if (!version) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const decision = await authorize(db, actor, 'document:download', {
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
        payload: { attemptedAction: 'document:download', documentId: version.documentId },
      });
    });
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  // Committed before a single byte leaves. DOWNLOAD is a distinct action from
  // VIEW: this hands over the original file, and the two must be countable
  // separately or "every view is counted" means nothing.
  await db.transaction(async (tx) => {
    await writeAuditEvent(tx, {
      actorId: actor.id,
      action: 'DOWNLOAD',
      resourceType: 'DOCUMENT_VERSION',
      resourceId: version.id,
      caseId: version.caseId,
      ip: context.ip,
      userAgent: context.userAgent,
      reason: decision.rule === 'BREAK_GLASS' ? 'BREAK_GLASS' : null,
      payload: {
        documentId: version.documentId,
        versionNo: version.versionNo,
        sha256: version.sha256,
        breakGlassRequestId: decision.breakGlassRequestId ?? null,
      },
    });
  });

  const opened = await getOriginalStream(version.objectKey, version.objectVersionId);
  if (!opened) {
    // The row exists and the object does not. That is an integrity failure, not
    // a 404 — /api/verify reports it as OBJECT_MISSING.
    return NextResponse.json(
      { error: 'OBJECT_MISSING', versionId: version.id },
      { status: 502 },
    );
  }

  const stream = opened.stream as unknown as ReadableStream<Uint8Array>;

  return new Response(stream, {
    headers: {
      'content-type': version.mimeType,
      'content-length': String(version.sizeBytes),
      'content-disposition': `attachment; filename="${downloadName(version.title, version.versionNo, version.mimeType)}"`,
      // The recipient can verify the bytes they received against this without
      // trusting the transport.
      'x-sakshya-sha256': version.sha256,
      'x-sakshya-version': String(version.versionNo),
      'cache-control': 'no-store, private',
      'content-security-policy': "default-src 'none'; sandbox",
      'x-content-type-options': 'nosniff',
    },
  });
}

function downloadName(title: string, versionNo: number, mimeType: string): string {
  const base = title
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 80) || 'document';
  return `${base}-v${versionNo}${extensionFor(mimeType)}`;
}

function extensionFor(mimeType: string): string {
  const map: Record<string, string> = {
    'application/pdf': '.pdf',
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/tiff': '.tif',
    'image/gif': '.gif',
    'audio/mpeg': '.mp3',
    'audio/wav': '.wav',
    'audio/x-wav': '.wav',
    'audio/mp4': '.m4a',
    'audio/ogg': '.ogg',
    'video/mp4': '.mp4',
    'video/quicktime': '.mov',
    'video/webm': '.webm',
    'text/plain': '.txt',
  };
  return map[mimeType] ?? '';
}
