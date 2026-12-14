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

/**
 * Worker, qoida yoki boshqa modul nomidan bajarilayotgan amal (S.2.1). `userId` — amalga sabab
 * bo'lgan xodim (bo'lsa).
 */
export interface SystemActor {
  type: 'SYSTEM' | 'AI';
  ruleKey?: string;
  reasonCode?: string;
  userId?: string;
}

/** Servislar qabul qiladigan actor: so'rovdagi xodim yoki tizim. */
export type ServiceActor = Actor | SystemActor;

/** Hodisa va tarixda saqlanadigan qisqa ko'rinish (S.2.1). */
export interface ActorRef {
  type: 'USER' | 'AI' | 'SYSTEM';
  userId?: string;
}

export const SYSTEM_ACTOR: SystemActor = { type: 'SYSTEM' };

export function isUserActor(a: ServiceActor): a is Actor {
  return !('type' in a);
}

export function actorRefOf(a: ServiceActor): ActorRef {
  if (isUserActor(a)) return { type: 'USER', userId: a.userId };
  return a.userId ? { type: a.type, userId: a.userId } : { type: a.type };
}

export function metaOfAny(a: ServiceActor): RequestMeta {
  return isUserActor(a) ? metaOf(a) : { actorId: a.userId ?? null };
}
