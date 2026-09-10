'use client';

import { getCurrentUser } from './session';
import type { AuditAction, AuditEvent, Case, ChainOfCustodyEvent, DocumentItem, SecureDisclosurePackage } from '@/types';
import type { AccessDecision } from '../access-policy';
import {
  browserStore,
  type IntegrityReport,
  type PipelineStep,
  type PlatformStatus,
} from './browser-store';
import type { CaseLensAnswer } from './caselens-browser';

export type { IntegrityReport, PipelineStep, PlatformStatus, CaseLensAnswer };

/** Thrown for any operation failure, carrying a descriptive message. */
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

export const api = {
  status: async (): Promise<PlatformStatus> => {
    return browserStore.status();
  },

  publicKey: async (): Promise<{ algorithm: string; certificateSerial: string; publicKeyPem: string }> => {
    return browserStore.publicKey();
  },

  listCases: async (): Promise<{ cases: Case[] }> => {
    const cases = await browserStore.listCases();
    return { cases };
  },

  getCase: async (
    caseId: string,
  ): Promise<{ case: Case; documents: DocumentItem[]; custody: ChainOfCustodyEvent[] }> => {
    const result = await browserStore.getCase(caseId);
    if (!result) throw new ApiError(404, `Case ${caseId} not found`);
    return result;
  },

  listDocuments: async (caseId?: string): Promise<{ documents: DocumentItem[] }> => {
    const documents = await browserStore.listDocuments(caseId);
    return { documents };
  },

  getDocument: async (
    documentId: string,
  ): Promise<{ document: DocumentItem; custody: ChainOfCustodyEvent[]; access: AccessDecision }> => {
    const user = getCurrentUser();
    const result = await browserStore.getDocument(documentId, user);
    if (!result) throw new ApiError(404, `Document ${documentId} not found`);
    return result;
  },

  upload: async (form: FormData): Promise<{ document: DocumentItem; pipeline: PipelineStep[] }> => {
    try {
      const user = getCurrentUser();
      return await browserStore.upload(form, user);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Upload failed';
      throw new ApiError(400, msg);
    }
  },

  verifyDocument: async (documentId: string): Promise<IntegrityReport> => {
    const report = await browserStore.verifyDocument(documentId);
    if (!report) throw new ApiError(404, `Document ${documentId} not found`);
    return report;
  },

  tamperDrill: async (
    documentId: string,
    restore: boolean,
  ): Promise<{ objectKey: string; bytes: number; tampered: boolean }> => {
    const result = await browserStore.tamperDrill(documentId, restore);
    if (!result) throw new ApiError(404, `Document ${documentId} not found`);
    return result;
  },

  redact: async (
    documentId: string,
    fields: string[],
  ): Promise<{ document: DocumentItem; pipeline: PipelineStep[] }> => {
    const user = getCurrentUser();
    const result = await browserStore.redact(documentId, fields, user);
    if (!result) throw new ApiError(404, `Document ${documentId} not found`);
    return result;
  },

  listAudit: async (limit = 200): Promise<{ total: number; events: AuditEvent[] }> => {
    return browserStore.listAudit(limit);
  },

  recordAudit: async (input: {
    action: AuditAction;
    targetId: string;
    details: string;
    targetType?: AuditEvent['targetType'];
    result?: AuditEvent['result'];
    caseId?: string;
  }): Promise<AuditEvent> => {
    const user = getCurrentUser();
    return browserStore.recordAudit({ ...input, user });
  },

  listPackages: async (): Promise<{ packages: SecureDisclosurePackage[] }> => {
    const packages = await browserStore.listPackages();
    return { packages };
  },

  createPackage: async (input: Record<string, unknown>): Promise<{ package: SecureDisclosurePackage }> => {
    const user = getCurrentUser();
    const pkg = await browserStore.createPackage(input, user);
    return { package: pkg };
  },

  revokePackage: async (packageId: string): Promise<{ package: SecureDisclosurePackage }> => {
    const user = getCurrentUser();
    const pkg = await browserStore.revokePackage(packageId, user);
    if (!pkg) throw new ApiError(404, `Package ${packageId} not found`);
    return { package: pkg };
  },

  verifyAuditChain: async (): Promise<{
    valid: boolean;
    totalEvents: number;
    verifiedCount: number;
    brokenAtEventId?: string;
    detail: string;
  }> => {
    return browserStore.verifyAuditChain();
  },

  publicVerify: async (hash: string): Promise<Record<string, unknown> & { found: boolean; detail: string }> => {
    return browserStore.publicVerify(hash);
  },

  askCaseLens: async (caseId: string, question: string): Promise<CaseLensAnswer> => {
    const user = getCurrentUser();
    return browserStore.askCaseLens(caseId, question, user);
  },

  resetStore: async (): Promise<void> => {
    browserStore.reset();
  },
};
