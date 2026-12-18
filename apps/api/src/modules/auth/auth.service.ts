import {
  canAccessCrm,
  normalizeLogin,
  passwordField,
  permissionsOf,
  type ChangePasswordBody,
  type LoginBody,
} from '@azauto/shared';
import type { Actor, RequestMeta } from '../../lib/actor.js';
import { metaOf } from '../../lib/actor.js';
import { AppError, fromZod } from '../../lib/errors.js';
import { ACCESS_TOKEN_TTL_SECONDS, signAccessToken, verifyAccessToken } from '../../lib/jwt.js';
import { hashPassword, verifyDummy, verifyPassword } from '../../lib/password.js';
import { randomToken, sha256 } from '../../lib/crypto.js';
import { advisoryLock, prisma, transaction } from '../../lib/prisma.js';
import { writeAudit } from '../audit/audit.service.js';
import { getSetting } from '../settings/settings.service.js';
import { assertNotBlocked, clearFailures, registerFailure } from './loginLimiter.js';
import { resolveSegment } from './segment.js';
import {
  revokeAllUserSessions,
  revokedError,
  revokeSession,
  revokeSessionsTx,
} from './session.service.js';

/** Bir vaqtda ketgan ikki refresh so'rovi uchun oyna (0.6.8). */
export const REFRESH_REUSE_GRACE_MS = 10_000;

export interface ClientInfo {
  ip: string;
  userAgent: string | null;
  requestId: string;
}

export interface IssuedRefresh {
  token: string;
  expiresAt: Date;
}

const metaFromClient = (c: ClientInfo, actorId: string | null): RequestMeta => ({
  actorId,
  ip: c.ip,
  requestId: c.requestId,
});

/** POST /auth/login (0.6.3). */
export async function login(input: LoginBody, client: ClientInfo) {
  await assertNotBlocked(client.ip);

  const login = normalizeLogin(input.login);
  const user = await prisma.user.findFirst({
    where: { login, deletedAt: null },
    omit: { passwordHash: false },
  });
  const passwordOk = user
    ? await verifyPassword(user.passwordHash, input.password)
    : await verifyDummy(input.password);

  if (!user || !passwordOk || !user.isActive || !canAccessCrm(user.role)) {
    await registerFailure(client.ip);
    // Tranzaksiyasiz (0.8.2): faqat login matni, parolsiz.
    await writeAudit(prisma, metaFromClient(client, null), {
      action: 'auth.login_failed',
      entityType: 'User',
      entityId: user?.id ?? null,
      after: { login },
    });
    throw new AppError('AUTH_INVALID_CREDENTIALS');
  }

  await clearFailures(client.ip);
  const permissions = permissionsOf(user.role);
  const sessionDays = await getSetting('security.sessionDays');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + sessionDays * 86_400_000);
  const refreshToken = randomToken(32);
  const meta = metaFromClient(client, user.id);

  const session = await transaction(async (tx) => {
    // Bir xodim + qurilma turi bo'yicha parallel kirishlar navbat bilan.
    await advisoryLock(tx, `login:${user.id}:${input.deviceType}`);
    if (!permissions.has('auth.multiDevice')) {
      // «Bir login — bitta joy» (0.6.5): shu qurilma turidagi ochiq sessiyalar yopiladi.
      const old = await tx.session.findMany({
        where: { userId: user.id, deviceType: input.deviceType, revokedAt: null },
        select: { id: true, userId: true },
      });
      await revokeSessionsTx(tx, old, 'REPLACED', meta);
    }
    const s = await tx.session.create({
      data: {
        userId: user.id,
        deviceType: input.deviceType,
        refreshTokenHash: sha256(refreshToken),
        userAgent: client.userAgent?.slice(0, 500) ?? null,
        ip: client.ip,
        createdAt: now,
        lastUsedAt: now,
        expiresAt,
      },
      select: { id: true },
    });
    await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: now } });
    await writeAudit(tx, meta, {
      action: 'auth.login',
      entityType: 'User',
      entityId: user.id,
      after: { sessionId: s.id, deviceType: input.deviceType },
    });
    return s;
  });

  const accessToken = await signAccessToken({
    sub: user.id,
    sid: session.id,
    role: user.role,
    tv: user.tokenVersion,
  });
  return {
    body: {
      accessToken,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      // `GET /auth/me` bilan bir xil shakl (F.4.2).
      user: {
        id: user.id,
        login: user.login,
        name: user.name,
        role: user.role,
        segment: await resolveSegment(user.role, permissions, undefined),
        permissions: [...permissions],
        locale: user.locale,
        extension: user.extension,
        phone: user.phone,
      },
    },
    refresh: { token: refreshToken, expiresAt } satisfies IssuedRefresh,
  };
}

/** POST /auth/refresh (0.6.8): rotatsiya va qayta ishlatishni aniqlash. */
export async function refresh(rawToken: string | undefined, client: ClientInfo) {
  if (!rawToken) throw new AppError('AUTH_SESSION_REVOKED');
  const hash = sha256(rawToken);
  const now = new Date();
  const s = await prisma.session.findFirst({
    where: { OR: [{ refreshTokenHash: hash }, { previousTokenHash: hash }] },
    include: {
      user: {
        select: { id: true, role: true, tokenVersion: true, isActive: true, deletedAt: true },
      },
    },
  });
  if (!s) throw new AppError('AUTH_SESSION_REVOKED');
  if (s.revokedAt) throw revokedError(s.revokeReason);
  const meta = metaFromClient(client, s.userId);
  if (s.expiresAt <= now) {
    // 14 kun mutlaq (0.6.1): muddat uzaytirilmaydi.
    await revokeSession(s.id, 'EXPIRED', meta);
    throw new AppError('AUTH_SESSION_REVOKED', { details: { reason: 'EXPIRED' } });
  }
  if (!s.user.isActive || s.user.deletedAt) {
    await revokeSession(s.id, 'USER_CHANGED', meta);
    throw new AppError('AUTH_SESSION_REVOKED');
  }

  const issueAccess = () =>
    signAccessToken({ sub: s.userId, sid: s.id, role: s.user.role, tv: s.user.tokenVersion });

  if (s.refreshTokenHash !== hash) {
    // Oldingi token keldi.
    const sinceRotation = s.rotatedAt ? now.getTime() - s.rotatedAt.getTime() : Infinity;
    if (sinceRotation < REFRESH_REUSE_GRACE_MS) {
      return {
        body: { accessToken: await issueAccess(), expiresIn: ACCESS_TOKEN_TTL_SECONDS },
        refresh: null,
      };
    }
    await revokeSession(s.id, 'REUSE_DETECTED', meta);
    throw new AppError('AUTH_SESSION_REVOKED', { details: { reason: 'REUSE_DETECTED' } });
  }

  const next = randomToken(32);
  const res = await prisma.session.updateMany({
    where: { id: s.id, refreshTokenHash: hash, revokedAt: null },
    data: {
      refreshTokenHash: sha256(next),
      previousTokenHash: hash,
      rotatedAt: now,
      lastUsedAt: now,
    },
  });
  if (res.count === 0) {
    // Parallel so'rov hozirgina aylantirdi — bu ham «bir vaqtdagi ikki so'rov».
    return {
      body: { accessToken: await issueAccess(), expiresIn: ACCESS_TOKEN_TTL_SECONDS },
      refresh: null,
    };
  }
  return {
    body: { accessToken: await issueAccess(), expiresIn: ACCESS_TOKEN_TTL_SECONDS },
    refresh: { token: next, expiresAt: s.expiresAt } satisfies IssuedRefresh,
  };
}

/**
 * POST /auth/logout (0.6.9): joriy sessiya yopiladi. Har doim muvaffaqiyatli (sessiya allaqachon
 * yopilgan yoki token eskirgan bo'lsa ham). Sessiya access token yoki `rt` cookie orqali topiladi.
 */
export async function logout(
  accessToken: string | undefined,
  rawRefresh: string | undefined,
  client: ClientInfo,
): Promise<void> {
  let sessionId: string | null = null;
  let userId: string | null = null;
  if (accessToken) {
    try {
      const claims = await verifyAccessToken(accessToken);
      sessionId = claims.sid;
      userId = claims.sub;
    } catch {
      // eskirgan/yaroqsiz — cookie bo'yicha urinib ko'ramiz
    }
  }
  if (!sessionId && rawRefresh) {
    const hash = sha256(rawRefresh);
    const s = await prisma.session.findFirst({
      where: { OR: [{ refreshTokenHash: hash }, { previousTokenHash: hash }] },
      select: { id: true, userId: true },
    });
    sessionId = s?.id ?? null;
    userId = s?.userId ?? null;
  }
  if (!sessionId) return;
  await transaction(async (tx) => {
    const meta = metaFromClient(client, userId);
    const closed = await revokeSession(sessionId, 'LOGOUT', meta, tx);
    if (closed) {
      await writeAudit(tx, meta, {
        action: 'auth.logout',
        entityType: 'Session',
        entityId: sessionId,
      });
    }
  });
}

/** POST /auth/change-password (0.6.10). */
export async function changePassword(actor: Actor, input: ChangePasswordBody) {
  if (input.newPassword !== input.newPasswordConfirm) throw new AppError('AUTH_PASSWORDS_MISMATCH');
  const parsed = passwordField.safeParse(input.newPassword);
  if (!parsed.success) throw fromZod(parsed.error, 'newPassword');

  await assertNotBlocked(actor.ip);
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: actor.userId },
    omit: { passwordHash: false },
  });
  if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
    await registerFailure(actor.ip);
    throw new AppError('AUTH_CURRENT_PASSWORD_WRONG');
  }
  const passwordHash = await hashPassword(parsed.data);
  const meta = metaOf(actor);
  const tokenVersion = await transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash, version: { increment: 1 } },
    });
    await writeAudit(tx, meta, {
      action: 'auth.password_changed',
      entityType: 'User',
      entityId: user.id,
      before: { passwordHash: user.passwordHash },
      after: { passwordHash },
    });
    return revokeAllUserSessions(user.id, 'PASSWORD_CHANGED', meta, {
      exceptSid: actor.sessionId,
      tx,
    });
  });
  const accessToken = await signAccessToken({
    sub: user.id,
    sid: actor.sessionId,
    role: user.role,
    tv: tokenVersion,
  });
  return { accessToken, expiresIn: ACCESS_TOKEN_TTL_SECONDS };
}

/** GET /auth/me (0.6.11). */
export async function me(actor: Actor) {
  const u = await prisma.user.findUniqueOrThrow({
    where: { id: actor.userId },
    select: {
      id: true,
      login: true,
      name: true,
      role: true,
      locale: true,
      extension: true,
      phone: true,
    },
  });
  return {
    id: u.id,
    login: u.login,
    name: u.name,
    role: u.role,
    segment: actor.segment,
    permissions: [...actor.permissions],
    locale: u.locale,
    extension: u.extension,
    phone: u.phone,
  };
}

/** DELETE /auth/sessions/:id — faqat o'z sessiyasi. */
export async function closeOwnSession(actor: Actor, sessionId: string): Promise<void> {
  const s = await prisma.session.findFirst({
    where: { id: sessionId, userId: actor.userId },
    select: { id: true },
  });
  if (!s) throw new AppError('NOT_FOUND');
  await revokeSession(s.id, 'LOGOUT', metaOf(actor));
}
