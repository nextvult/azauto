import { uuid } from '@/lib/uuid';
import type { InterventionEntry } from './interventions';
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

let m = 0;

/** `GET /interventions` qatori (interventions.service.ts `listInterventions` shaklida). */
export function makeIntervention(over: Partial<InterventionEntry> = {}): InterventionEntry {
  m += 1;
  return {
    id: uuid(),
    createdAt: `2026-12-01T09:${String(m % 60).padStart(2, '0')}:00.000Z`,
    localDate: '2026-12-01',
    kind: 'MESSAGE',
    user: { id: uuid(), name: 'Ali Operator' },
    owner: { id: uuid(), name: "Vali Mas'ul" },
    client: { id: uuid(), name: 'Mijoz Bir', number: 100 + m },
    reasonCode: 'OWNER_BUSY',
    comment: null,
    reasonGivenAt: '2026-12-01T09:00:00.000Z',
    firstMessageId: uuid(),
    firstText: 'Salom, buyurtmangiz tayyor',
    messageCount: 1,
    callId: null,
    callDurationSec: null,
    ...over,
  };
}
