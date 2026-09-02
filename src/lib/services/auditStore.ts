import { AuditEvent, AuditAction, User } from '@/types';
import { SEED_AUDIT_EVENTS } from '../seedData';
import { computeSHA256 } from './integrityEngine';

const STORAGE_KEY = 'rakshak_audit_events_v1';

export class AuditStore {
  private static instance: AuditStore;
  private events: AuditEvent[] = SEED_AUDIT_EVENTS;
  private listeners: (() => void)[] = [];

  private constructor() {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        try {
          this.events = JSON.parse(saved);
        } catch {
          this.events = SEED_AUDIT_EVENTS;
        }
      }
    }
  }

  public static getInstance(): AuditStore {
    if (!AuditStore.instance) {
      AuditStore.instance = new AuditStore();
    }
    return AuditStore.instance;
  }

  public getEvents(): AuditEvent[] {
    return [...this.events];
  }

  public async logEvent(
    user: User,
    action: AuditAction,
    targetId: string,
    targetType: AuditEvent['targetType'],
    result: AuditEvent['result'],
    details: string,
    caseId?: string
  ): Promise<AuditEvent> {
    const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const lastEvent = this.events[0];
    const previousHash = lastEvent ? lastEvent.hash : '0000000000000000000000000000000000000000000000000000000000000000';
    
    const eventPayload = `${timestamp}|${user.id}|${action}|${targetId}|${result}|${details}|${previousHash}`;
    const hash = await computeSHA256(eventPayload);

    const newEvent: AuditEvent = {
      id: `AUD-${Date.now().toString().substring(7)}`,
      timestamp,
      userId: user.id,
      userName: user.name,
      userRole: user.role,
      department: user.department,
      action,
      targetId,
      targetType,
      caseId,
      result,
      ipAddress: '10.142.18.42',
      details,
      previousHash,
      hash,
    };

    this.events.unshift(newEvent);
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.events));
    }
    this.notify();
    return newEvent;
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

  public verifyChainIntegrity(): { isValid: boolean; brokenAtEventId?: string; totalVerified: number } {
    // Chain check backwards
    for (let i = 0; i < this.events.length - 1; i++) {
      const current = this.events[i];
      const previous = this.events[i + 1];
      if (current.previousHash !== previous.hash) {
        return { isValid: false, brokenAtEventId: current.id, totalVerified: i };
      }
    }
    return { isValid: true, totalVerified: this.events.length };
  }
}

export const auditStore = AuditStore.getInstance();
