import { Repository } from './repository';
import { seedIfEmpty } from './seed';
import { resolveStorageBackend, type TierReport } from './storage';
import { getCertificateSerial, getPublicKeyPem } from './crypto';
import { ledgerHead } from './ledger';

export interface PlatformStatus {
  metadata: TierReport;
  blobs: TierReport;
  degraded: boolean;
  documentCount: number;
  certificateSerial: string;
  ledger: ReturnType<typeof ledgerHead>;
  bootedAt: string;
}

interface Platform {
  repository: Repository;
  status: PlatformStatus;
}

/**
 * The platform is resolved once per server process and cached. Route handlers
 * await this; storage probing, schema migration and seeding all happen exactly
 * once, on the first request.
 */
let platformPromise: Promise<Platform> | null = null;

async function boot(): Promise<Platform> {
  const backend = await resolveStorageBackend();
  const repository = new Repository(backend.metadata, backend.blobs);
  const { documents } = await seedIfEmpty(repository);

  return {
    repository,
    status: {
      metadata: backend.metadata.report,
      blobs: backend.blobs.report,
      degraded: !backend.metadata.report.primary || !backend.blobs.report.primary,
      documentCount: documents,
      certificateSerial: getCertificateSerial(),
      ledger: ledgerHead(),
      bootedAt: new Date().toISOString(),
    },
  };
}

export function getPlatform(): Promise<Platform> {
  if (!platformPromise) {
    // If boot fails, clear the cache so the next request retries rather than
    // permanently serving a rejected promise.
    platformPromise = boot().catch((error) => {
      platformPromise = null;
      throw error;
    });
  }
  return platformPromise;
}

export async function getRepository(): Promise<Repository> {
  return (await getPlatform()).repository;
}

export async function getPlatformStatus(): Promise<PlatformStatus> {
  const platform = await getPlatform();
  const documents = await platform.repository.listDocuments();
  return { ...platform.status, documentCount: documents.length };
}

export { getPublicKeyPem };
