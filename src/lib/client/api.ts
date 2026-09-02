'use client';

import { getCurrentUser } from './session';
import type { AuditAction, AuditEvent, Case, ChainOfCustodyEvent, DocumentItem, SecureDisclosurePackage } from '@/types';
import type { AccessDecision } from '../access-policy';
import type { IntegrityReport, PipelineStep } from '../server/repository';
import type { PlatformStatus } from '../server/bootstrap';
import type { CaseLensAnswer } from '../server/caselens';

export type { IntegrityReport, PipelineStep, PlatformStatus, CaseLensAnswer };

/** Thrown for any non-2xx response, carrying the server's own message. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly payload: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('x-rakshak-user', getCurrentUser().id);

  const response = await fetch(path, { ...init, headers, cache: 'no-store' });
  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new ApiError(response.status, body?.error ?? `Request failed (${response.status})`, body);
  }
  return body as T;
}

export const api = {
  status: () => request<PlatformStatus>('/api/status'),

  publicKey: () => request<{ algorithm: string; certificateSerial: string; publicKeyPem: string }>('/api/keys'),

  listCases: () => request<{ cases: Case[] }>('/api/cases'),

  getCase: (caseId: string) =>
    request<{ case: Case; documents: DocumentItem[]; custody: ChainOfCustodyEvent[] }>(
      `/api/cases/${encodeURIComponent(caseId)}`,
    ),

  listDocuments: (caseId?: string) =>
    request<{ documents: DocumentItem[] }>(`/api/documents${caseId ? `?caseId=${encodeURIComponent(caseId)}` : ''}`),

  getDocument: (documentId: string) =>
    request<{ document: DocumentItem; custody: ChainOfCustodyEvent[]; access: AccessDecision }>(
      `/api/documents/${encodeURIComponent(documentId)}`,
    ),

  upload: (form: FormData) =>
    request<{ document: DocumentItem; pipeline: PipelineStep[] }>('/api/documents', {
      method: 'POST',
      body: form,
    }),

  verifyDocument: (documentId: string) =>
    request<IntegrityReport>(`/api/documents/${encodeURIComponent(documentId)}/verify`, { method: 'POST' }),

  tamperDrill: (documentId: string, restore: boolean) =>
    request<{ objectKey: string; bytes: number; tampered: boolean }>(
      `/api/documents/${encodeURIComponent(documentId)}/tamper`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ restore }),
      },
    ),

  redact: (documentId: string, fields: string[]) =>
    request<{ document: DocumentItem; pipeline: PipelineStep[] }>(
      `/api/documents/${encodeURIComponent(documentId)}/redact`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ fields }),
      },
    ),

  listAudit: (limit = 200) => request<{ total: number; events: AuditEvent[] }>(`/api/audit?limit=${limit}`),

  recordAudit: (input: {
    action: AuditAction;
    targetId: string;
    details: string;
    targetType?: AuditEvent['targetType'];
    result?: AuditEvent['result'];
    caseId?: string;
  }) =>
    request<AuditEvent>('/api/audit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    }),

  listPackages: () => request<{ packages: SecureDisclosurePackage[] }>('/api/packages'),

  createPackage: (input: Record<string, unknown>) =>
    request<{ package: SecureDisclosurePackage }>('/api/packages', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    }),

  revokePackage: (packageId: string) =>
    request<{ package: SecureDisclosurePackage }>(
      `/api/packages/${encodeURIComponent(packageId)}/revoke`,
      { method: 'POST' },
    ),

  verifyAuditChain: () =>
    request<{ valid: boolean; totalEvents: number; verifiedCount: number; brokenAtEventId?: string; detail: string }>(
      '/api/audit/verify-chain',
      { method: 'POST' },
    ),

  publicVerify: (hash: string) =>
    request<Record<string, unknown> & { found: boolean; detail: string }>(
      `/api/verify/${encodeURIComponent(hash)}`,
    ),

  askCaseLens: (caseId: string, question: string) =>
    request<CaseLensAnswer>('/api/caselens/query', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ caseId, question }),
    }),
};
