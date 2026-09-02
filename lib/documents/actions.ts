'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { db } from '@/db';
import { writeAuditEvent } from '@/lib/audit/write';
import { authorize, loadCaseResource, loadDocumentResource } from '@/lib/authz';
import { requestContext, requireActor } from '@/lib/auth/session';
import { ingestDocument, reviseDocument } from './ingest';
import { UnsupportedUploadError } from './sanitise';
import { documents } from '@/db/schema';
import { CLASSIFICATIONS } from '@/lib/authz/classification';

/** 256 MB. Video statements are large; a hard cap still belongs at the boundary. */
const MAX_UPLOAD_BYTES = 256 * 1024 * 1024;

const fileSchema = z
  .instanceof(File)
  .refine((file) => file.size > 0, 'The file is empty.')
  .refine((file) => file.size <= MAX_UPLOAD_BYTES, 'That file exceeds the 256 MB limit.');

const uploadSchema = z.object({
  caseId: z.string().uuid(),
  docType: z.enum(documents.docType.enumValues),
  title: z.string().trim().min(3).max(200),
  classification: z.enum(CLASSIFICATIONS),
  occurredAt: z.coerce.date(),
  file: fileSchema,
});

export type UploadResult =
  | { ok: true; documentId: string; sha256: string; deduplicated: boolean }
  | { ok: false; error: string };

/**
 * Upload. Authorisation first, then ingest — never the reverse, and never a
 * check that happens after the bytes are already in the vault.
 */
export async function uploadDocument(
  _prev: UploadResult | null,
  formData: FormData,
): Promise<UploadResult> {
  const actor = await requireActor();
  const context = await requestContext();

  const parsed = uploadSchema.safeParse({
    caseId: formData.get('caseId'),
    docType: formData.get('docType'),
    title: formData.get('title'),
    classification: formData.get('classification'),
    occurredAt: formData.get('occurredAt'),
    file: formData.get('file'),
  });

  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: issue ? `${issue.path.join('.')}: ${issue.message}` : 'Invalid input' };
  }
  const input = parsed.data;

  const caseResource = await loadCaseResource(db, input.caseId);
  if (!caseResource) return { ok: false, error: 'Case not found.' };

  const decision = await authorize(db, actor, 'document:create', caseResource);
  if (!decision.allowed) {
    await recordDenial(actor.id, input.caseId, 'document:create', decision.rule, context);
    return { ok: false, error: decision.reason };
  }

  // A document cannot be classified above the clearance of the person filing
  // it — otherwise an officer could create a record they immediately cannot
  // read, and would have to break glass to see their own upload.
  const { classificationLevel } = await import('@/lib/authz/classification');
  if (classificationLevel(input.classification) > actor.clearanceLevel) {
    return {
      ok: false,
      error: `You cannot classify a document ${input.classification} above your own clearance.`,
    };
  }

  const file = input.file;
  const bytes = new Uint8Array(await file.arrayBuffer());

  try {
    const result = await ingestDocument(db, actor, {
      caseId: input.caseId,
      docType: input.docType,
      title: input.title,
      classification: input.classification,
      mimeType: file.type || 'application/octet-stream',
      fileName: file.name,
      bytes,
      occurredAt: input.occurredAt,
      ip: context.ip,
      userAgent: context.userAgent,
    });

    revalidatePath(`/cases/${input.caseId}`);
    return {
      ok: true,
      documentId: result.documentId,
      sha256: result.sha256,
      deduplicated: result.deduplicated,
    };
  } catch (error) {
    if (error instanceof UnsupportedUploadError) return { ok: false, error: error.message };
    return { ok: false, error: 'The upload could not be stored.' };
  }
}

const reviseSchema = z.object({
  documentId: z.string().uuid(),
  changeReason: z.string().trim().min(10).max(500),
  occurredAt: z.coerce.date(),
  file: fileSchema,
});

export async function reviseDocumentAction(
  _prev: UploadResult | null,
  formData: FormData,
): Promise<UploadResult> {
  const actor = await requireActor();
  const context = await requestContext();

  const parsed = reviseSchema.safeParse({
    documentId: formData.get('documentId'),
    changeReason: formData.get('changeReason'),
    occurredAt: formData.get('occurredAt'),
    file: formData.get('file'),
  });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return {
      ok: false,
      error:
        issue?.path[0] === 'changeReason'
          ? 'State why this revision was made, in at least ten characters. It is recorded permanently.'
          : (issue?.message ?? 'Invalid input'),
    };
  }
  const input = parsed.data;

  const resource = await loadDocumentResource(db, input.documentId);
  if (!resource) return { ok: false, error: 'Document not found.' };

  const decision = await authorize(db, actor, 'document:revise', resource);
  if (!decision.allowed) {
    await recordDenial(actor.id, resource.caseId, 'document:revise', decision.rule, context);
    return { ok: false, error: decision.reason };
  }

  const bytes = new Uint8Array(await input.file.arrayBuffer());

  try {
    const result = await reviseDocument(db, actor, {
      documentId: input.documentId,
      caseId: resource.caseId,
      mimeType: input.file.type || 'application/octet-stream',
      fileName: input.file.name,
      bytes,
      changeReason: input.changeReason,
      occurredAt: input.occurredAt,
      ip: context.ip,
      userAgent: context.userAgent,
    });

    revalidatePath(`/documents/${input.documentId}`);
    return {
      ok: true,
      documentId: result.documentId,
      sha256: result.sha256,
      deduplicated: result.deduplicated,
    };
  } catch (error) {
    if (error instanceof UnsupportedUploadError) return { ok: false, error: error.message };
    const message = error instanceof Error ? error.message : '';
    if (message.includes('same bytes')) {
      return { ok: false, error: 'That file is byte-identical to the current version.' };
    }
    return { ok: false, error: 'The revision could not be stored.' };
  }
}

async function recordDenial(
  actorId: string,
  caseId: string,
  attemptedAction: string,
  rule: string,
  context: { ip: string | null; userAgent: string | null },
): Promise<void> {
  await db.transaction(async (tx) => {
    await writeAuditEvent(tx, {
      actorId,
      action: 'ACCESS_DENIED',
      resourceType: 'CASE',
      resourceId: caseId,
      caseId,
      ip: context.ip,
      userAgent: context.userAgent,
      reason: rule,
      payload: { attemptedAction },
    });
  });
}
