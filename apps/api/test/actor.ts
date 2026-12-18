import { randomUUID } from 'node:crypto';
import { ROLE_PERMISSIONS, ROLE_SEGMENT, type Role, type Segment } from '@azauto/shared';
import type { Actor } from '../src/lib/actor.js';

/** Servislarni API'siz chaqirish uchun xodim actor'i (sessiya soxta). */
export function actorFor(u: { id: string; role: Role }, segment?: Segment): Actor {
  return {
    userId: u.id,
    sessionId: randomUUID(),
    role: u.role,
    permissions: ROLE_PERMISSIONS[u.role],
    segment: segment ?? ROLE_SEGMENT[u.role] ?? 'RETAIL',
    deviceType: 'WEB',
    ip: '127.0.0.1',
    requestId: randomUUID(),
  };
}
