import { describe, expect, it } from 'vitest';
import { dispatchFor } from './outbox-publish';

const QUEUES = { ocr: 'ocr' };

function row(topic: string, payload: Record<string, unknown>) {
  return { id: 'outbox-1', topic, aggregate_id: 'agg-1', payload };
}

/**
 * The outbox dispatcher decides what work an audit event starts. It is the only
 * link between a request and the worker, so a wrong answer here means either a
 * document that never becomes searchable or a job fired for something that
 * needs none.
 */
describe('dispatchFor', () => {
  it('starts OCR when a document is uploaded', () => {
    expect(dispatchFor(row('audit.document_upload', { versionId: 'v1' }), QUEUES)).toEqual({
      queue: 'ocr',
      data: { versionId: 'v1' },
    });
  });

  it('starts OCR for a new version too — a revision is new content', () => {
    expect(
      dispatchFor(row('audit.document_version_create', { versionId: 'v2' }), QUEUES),
    ).toEqual({ queue: 'ocr', data: { versionId: 'v2' } });
  });

  it('starts nothing for events that are only records', () => {
    for (const topic of [
      'audit.login',
      'audit.download',
      'audit.view',
      'audit.access_denied',
      'audit.case_create',
    ]) {
      expect(dispatchFor(row(topic, { versionId: 'v1' }), QUEUES), topic).toBeNull();
    }
  });

  it('refuses to dispatch an upload event with no version id rather than guessing', () => {
    expect(dispatchFor(row('audit.document_upload', {}), QUEUES)).toBeNull();
    expect(dispatchFor(row('audit.document_upload', { versionId: 42 }), QUEUES)).toBeNull();
    expect(dispatchFor(row('audit.document_upload', { versionId: null }), QUEUES)).toBeNull();
  });

  it('ignores an unrecognised topic instead of throwing', () => {
    // A new audit action must never stop the outbox draining — that would stall
    // every other event behind it.
    expect(dispatchFor(row('audit.something_added_later', { versionId: 'v1' }), QUEUES)).toBeNull();
  });
});
