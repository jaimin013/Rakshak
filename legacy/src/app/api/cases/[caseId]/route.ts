import { getRepository } from '@/lib/server/bootstrap';
import { fail, ok } from '@/lib/server/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: { caseId: string } }) {
  const repository = await getRepository();
  const record = await repository.getCase(params.caseId);
  if (!record) return fail(404, `Case ${params.caseId} not found.`);

  const documents = await repository.listDocuments(params.caseId);
  const documentIds = new Set(documents.map((document) => document.id));

  const custody = (await repository.listCustodyEvents()).filter((event) => documentIds.has(event.documentId));

  return ok({
    case: { ...record, documentCount: documents.length },
    documents,
    custody,
  });
}
