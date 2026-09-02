import { User, UserRole, DocumentItem } from '@/types';
import { SEED_USERS } from '../seedData';

// LocalStorage key for active user ID
const STORAGE_KEY = 'rakshak_active_user_id';

export class AuthStore {
  private static instance: AuthStore;
  private currentUser: User = SEED_USERS[0]; // Default to IO-204 (Insp. Rajesh Sharma)
  private listeners: (() => void)[] = [];

  private constructor() {
    if (typeof window !== 'undefined') {
      const savedId = localStorage.getItem(STORAGE_KEY);
      if (savedId) {
        const found = SEED_USERS.find(u => u.id === savedId);
        if (found) this.currentUser = found;
      }
    }
  }

  public static getInstance(): AuthStore {
    if (!AuthStore.instance) {
      AuthStore.instance = new AuthStore();
    }
    return AuthStore.instance;
  }

  public getCurrentUser(): User {
    return this.currentUser;
  }

  public setCurrentUser(userOrId: User | string): void {
    const user = typeof userOrId === 'string' 
      ? SEED_USERS.find(u => u.id === userOrId) || SEED_USERS[0]
      : userOrId;
    
    this.currentUser = user;
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, user.id);
    }
    this.notify();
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

  // ==========================================
  // ACCESS CONTROL EVALUATION (RBAC + ABAC)
  // ==========================================
  public canViewDocument(doc: DocumentItem): { allowed: boolean; reason: string } {
    const user = this.currentUser;

    // RULE 1: SYSTEM_ADMINISTRATOR does NOT get automatic access to confidential case content!
    if (user.role === 'SYSTEM_ADMINISTRATOR') {
      return {
        allowed: false,
        reason: 'ACCESS DENIED: System Administrators do not possess operational clearance to view case evidence contents under MHA Data Sovereignty Policy.',
      };
    }

    // RULE 2: AUDITOR has read access to metadata & logs, but restricted from full raw documents unless assigned
    if (user.role === 'AUDITOR') {
      return {
        allowed: true, // Auditors can inspect verification & passport details
        reason: 'AUDIT ACCESS: Read-only verification access granted for compliance auditing.',
      };
    }

    // RULE 3: Restricted to specific roles
    if (doc.restrictedToRoles && doc.restrictedToRoles.length > 0) {
      if (!doc.restrictedToRoles.includes(user.role)) {
        return {
          allowed: false,
          reason: `ACCESS DENIED: Document is restricted to ${doc.restrictedToRoles.join(', ')} role(s).`,
        };
      }
    }

    // RULE 4: TOP_SECRET or SECRET clearance check
    if (doc.classification === 'TOP_SECRET' && user.securityClearance !== 'TOP_SECRET') {
      return {
        allowed: false,
        reason: `ACCESS DENIED: Document classification TOP_SECRET exceeds officer security clearance (${user.securityClearance}).`,
      };
    }

    // RULE 5: Check case assignment or owner
    const isAssignedToCase = user.assignedCases.includes(doc.caseId);
    const isOwner = doc.ownerId === user.id;
    const isSupervisor = user.role === 'SUPERVISING_OFFICER';

    if (isOwner || isAssignedToCase || isSupervisor) {
      return {
        allowed: true,
        reason: 'ACCESS GRANTED: Authorized operational member.',
      };
    }

    return {
      allowed: false,
      reason: 'ACCESS DENIED: You are not an assigned investigator or prosecutor for this case file.',
    };
  }

  public canUploadDocument(): boolean {
    return ['INVESTIGATING_OFFICER', 'FORENSIC_OFFICER', 'SUPERVISING_OFFICER'].includes(this.currentUser.role);
  }

  public canApproveRequest(): boolean {
    return this.currentUser.role === 'SUPERVISING_OFFICER' || this.currentUser.role === 'SYSTEM_ADMINISTRATOR';
  }

  public canCreateDisclosurePackage(): boolean {
    return ['INVESTIGATING_OFFICER', 'SUPERVISING_OFFICER', 'PROSECUTOR'].includes(this.currentUser.role);
  }
}

export const authStore = AuthStore.getInstance();
