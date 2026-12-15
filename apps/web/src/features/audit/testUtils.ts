import { uuid } from '@/lib/uuid';
import type { AuditEntry } from './types';

let n = 0;

export function makeAuditEntry(over: Partial<AuditEntry> = {}): AuditEntry {
  n += 1;
  return {
    id: uuid(),
    actorId: null,
    action: 'setting.update',
    entityType: 'Setting',
    entityId: 'company.name:GLOBAL',
    before: null,
    after: null,
    ip: null,
    requestId: null,
    createdAt: `2026-12-01T10:${String(n % 60).padStart(2, '0')}:00.000Z`,
    ...over,
  };
}
