import { permissionsOf, type DeviceType, type RevokeReason, type Role } from '@azauto/shared';
import type { Actor, RequestMeta } from '../../lib/actor.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { AppError } from '../../lib/errors.js';
import { ACCESS_TOKEN_TTL_SECONDS, verifyAccessToken } from '../../lib/jwt.js';
import { afterCommit, prisma, withTx, type Tx } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { disconnectSession, emitTo, rooms } from '../../lib/socket.js';
import { writeAudit } from '../audit/audit.service.js';
import { resolveSegment } from './segment.js';

/** `sess:{sid}` keshi (0.6.6): TTL = access token muddati + 1 daqiqa. */
export const SESSION_CACHE_TTL_SECONDS = ACCESS_TOKEN_TTL_SECONDS + 60;
export const sessKey = (sid: string) => `sess:${sid}`;

export interface SessionState {
  userId: string;
  tokenVersion: number;
  role: Role;
  isActive: boolean;
  deviceType: DeviceType;
  /** ms (epoch). */
  expiresAt: number;
}

export function revokedError(reason: RevokeReason | null | undefined): AppError {
  return new AppError(reason === 'REPLACED' ? 'AUTH_SESSION_REPLACED' : 'AUTH_SESSION_REVOKED', {
    details: reason ? { reason } : {},
  });
}

/** Redis'dan, bo'lmasa bazadan (va keshga yozib). Yopilgan sessiya → 401. */
export async function loadSessionState(sid: string): Promise<SessionState> {
  const cached = await redis.get(sessKey(sid));
  if (cached) return JSON.parse(cached) as SessionState;

  const s = await prisma.session.findUnique({
    where: { id: sid },
    select: {
      revokedAt: true,
      revokeReason: true,
      expiresAt: true,
      deviceType: true,
      user: {
        select: { id: true, tokenVersion: true, role: true, isActive: true, deletedAt: true },
      },
    },
  });
  if (!s) throw revokedError(null);
  if (s.revokedAt) throw revokedError(s.revokeReason);
  const state: SessionState = {
    userId: s.user.id,
    tokenVersion: s.user.tokenVersion,
    role: s.user.role,
    isActive: s.user.isActive && !s.user.deletedAt,
    deviceType: s.deviceType,
    expiresAt: s.expiresAt.getTime(),
  };
  await redis.set(sessKey(sid), JSON.stringify(state), 'EX', SESSION_CACHE_TTL_SECONDS);
  return state;
}

/**
 * Har so'rovdagi tekshiruv (0.6.6): imzo + muddat, sessiya holati (Redis), `tv` va rol.
 * Oddiy holatda bazaga murojaat yo'q.
 */
export async function authenticateAccessToken(
  token: string,
  requestedSegment: string | undefined,
  meta: { ip: string; requestId: string },
): Promise<Actor> {
  if (!token) throw new AppError('AUTH_TOKEN_INVALID');
  const claims = await verifyAccessToken(token);
  const state = await loadSessionState(claims.sid);
  if (
    state.userId !== claims.sub ||
    !state.isActive ||
    state.tokenVersion !== claims.tv ||
    state.role !== claims.role ||
    state.expiresAt <= Date.now()
  ) {
    throw new AppError('AUTH_SESSION_REVOKED');
  }
  const permissions = permissionsOf(state.role);
  return {
    userId: state.userId,
    sessionId: claims.sid,
    role: state.role,
    permissions,
    segment: await resolveSegment(state.role, permissions, requestedSegment),
    deviceType: state.deviceType,
    ip: meta.ip,
    requestId: meta.requestId,
  };
}

/**
 * Berilgan sessiyalarni `tx` ichida yopish: baza, audit, ichki hodisa; commit'dan keyin
 * Redis keshi o'chiriladi, `session:{sid}` xonasiga `session.revoked { reason }` boradi va socket uziladi.
 */
export async function revokeSessionsTx(
  tx: Tx,
  sessions: ReadonlyArray<{ id: string; userId: string }>,
  reason: RevokeReason,
  meta: RequestMeta,
): Promise<void> {
  if (!sessions.length) return;
  const now = new Date();
  const ids = sessions.map((s) => s.id);
  await tx.session.updateMany({
    where: { id: { in: ids }, revokedAt: null },
    data: { revokedAt: now, revokeReason: reason },
  });
  for (const s of sessions) {
    await writeAudit(tx, meta, {
      action: 'session.revoked',
      entityType: 'Session',
      entityId: s.id,
      after: { userId: s.userId, reason },
    });
    await domainEvents.emit(
      'session.revoked',
      { sessionId: s.id, userId: s.userId, reason },
      { tx },
    );
  }
  afterCommit(tx, async () => {
    await redis.del(...ids.map(sessKey));
    for (const id of ids) {
      emitTo(rooms.session(id), 'session.revoked', { reason });
      disconnectSession(id);
    }
  });
}

/** `revokeSession(sid, reason)` (0.6.7). Allaqachon yopilgan bo'lsa — hech narsa qilmaydi. */
export async function revokeSession(
  sessionId: string,
  reason: RevokeReason,
  meta: RequestMeta,
  tx?: Tx,
): Promise<boolean> {
  return withTx(tx, async (tx) => {
    const s = await tx.session.findFirst({
      where: { id: sessionId, revokedAt: null },
      select: { id: true, userId: true },
    });
    if (!s) return false;
    await revokeSessionsTx(tx, [s], reason, meta);
    return true;
  });
}

/**
 * `revokeAllUserSessions(userId, reason, exceptSid?)` (0.6.7): `tokenVersion + 1` va hamma ochiq
 * sessiya yopiladi. Bitta tranzaksiyada. Yangi `tokenVersion` qaytadi.
 */
export async function revokeAllUserSessions(
  userId: string,
  reason: RevokeReason,
  meta: RequestMeta,
  opts: { exceptSid?: string; tx?: Tx } = {},
): Promise<number> {
  return withTx(opts.tx, async (tx) => {
    const { tokenVersion } = await tx.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
      select: { tokenVersion: true },
    });
    const open = await tx.session.findMany({
      where: {
        userId,
        revokedAt: null,
        ...(opts.exceptSid ? { id: { not: opts.exceptSid } } : {}),
      },
      select: { id: true, userId: true },
    });
    await revokeSessionsTx(tx, open, reason, meta);
    const except = opts.exceptSid;
    // Qolgan sessiya keshida eski tokenVersion bor — yangilanishi uchun o'chiramiz.
    if (except) afterCommit(tx, () => redis.del(sessKey(except)));
    return tokenVersion;
  });
}

export async function listOpenSessions(userId: string, currentSid?: string) {
  const rows = await prisma.session.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      deviceType: true,
      userAgent: true,
      ip: true,
      createdAt: true,
      lastUsedAt: true,
      expiresAt: true,
    },
  });
  return { items: rows.map((r) => ({ ...r, current: r.id === currentSid })) };
}

/** Worker (0.6.12): eski sessiyalarni o'chirish. */
export async function purgeOldSessions(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - 30 * 86_400_000);
  const { count } = await prisma.session.deleteMany({
    where: { OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { lt: cutoff } }] },
  });
  return count;
}
