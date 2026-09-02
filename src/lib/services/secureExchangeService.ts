import { SecureDisclosurePackage, User } from '@/types';
import { SEED_SECURE_PACKAGES } from '../seedData';
import { auditStore } from './auditStore';

const STORAGE_KEY_PKGS = 'rakshak_secure_packages_v1';

export class SecureExchangeService {
  private static instance: SecureExchangeService;
  private packages: SecureDisclosurePackage[] = SEED_SECURE_PACKAGES;
  private listeners: (() => void)[] = [];

  private constructor() {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(STORAGE_KEY_PKGS);
      if (saved) {
        try { this.packages = JSON.parse(saved); } catch { this.packages = SEED_SECURE_PACKAGES; }
      }
    }
  }

  public static getInstance(): SecureExchangeService {
    if (!SecureExchangeService.instance) {
      SecureExchangeService.instance = new SecureExchangeService();
    }
    return SecureExchangeService.instance;
  }

  public getPackages(): SecureDisclosurePackage[] {
    return [...this.packages];
  }

  public getPackageById(id: string): SecureDisclosurePackage | undefined {
    return this.packages.find(p => p.id === id || p.packageId === id);
  }

  public async createPackage(
    caseId: string,
    caseTitle: string,
    recipientName: string,
    recipientEmail: string,
    recipientOrganization: string,
    expirationHours: number,
    watermarkText: string,
    requireMFA: boolean,
    allowDownload: boolean,
    documentIds: string[],
    user: User
  ): Promise<SecureDisclosurePackage> {
    const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const expiresAtDate = new Date(Date.now() + expirationHours * 60 * 60 * 1000);
    const expiresAt = expiresAtDate.toISOString().replace('T', ' ').substring(0, 19);

    const pkgNum = Math.floor(10000 + Math.random() * 89999);
    const pkgId = `PKG-RAK-${pkgNum}`;

    const newPackage: SecureDisclosurePackage = {
      id: `PKG-${Date.now()}`,
      packageId: pkgId,
      caseId,
      caseTitle,
      recipientName,
      recipientEmail,
      recipientOrganization,
      createdById: user.id,
      createdByName: user.name,
      createdAt: timestamp,
      expiresAt,
      status: 'ACTIVE',
      watermarkText,
      requireMFA,
      allowDownload,
      documentIds,
      accessCount: 0,
      downloadCount: 0,
    };

    this.packages.unshift(newPackage);
    this.save();
    this.notify();

    await auditStore.logEvent(
      user,
      'SHARE',
      pkgId,
      'DISCLOSURE_PACKAGE',
      'SUCCESS',
      `Created Secure Disclosure Package ${pkgId} for ${recipientOrganization} (${recipientName}). Expires in ${expirationHours}h.`,
      caseId
    );

    return newPackage;
  }

  public async revokePackage(pkgId: string, user: User): Promise<void> {
    const pkg = this.packages.find(p => p.id === pkgId || p.packageId === pkgId);
    if (pkg) {
      pkg.status = 'REVOKED';
      this.save();
      this.notify();

      await auditStore.logEvent(
        user,
        'EXPIRE_PACKAGE',
        pkg.packageId,
        'DISCLOSURE_PACKAGE',
        'SUCCESS',
        `Manually revoked Secure Disclosure Package ${pkg.packageId}.`,
        pkg.caseId
      );
    }
  }

  private save() {
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_PKGS, JSON.stringify(this.packages));
    }
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  private notify() {
    this.listeners.forEach(l => l());
  }
}

export const secureExchangeService = SecureExchangeService.getInstance();
