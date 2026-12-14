import type { DeviceType, Permission, Role, Segment } from '@azauto/shared';

/** Amalni kim bajaryapti (A.4.1). Servislar Express'ni bilmaydi, shuni oladi. */
export interface Actor {
  userId: string;
  sessionId: string;
  role: Role;
  permissions: ReadonlySet<Permission>;
  segment: Segment;
  deviceType: DeviceType;
  ip: string;
  requestId: string;
}

/** Audit va log uchun so'rov ma'lumoti. CLI/worker'da `actorId = null`. */
export interface RequestMeta {
  actorId: string | null;
  ip?: string | null;
  requestId?: string | null;
  userAgent?: string | null;
}

export function metaOf(actor: Actor): RequestMeta {
  return { actorId: actor.userId, ip: actor.ip, requestId: actor.requestId };
}

export const SYSTEM_META: RequestMeta = { actorId: null };
