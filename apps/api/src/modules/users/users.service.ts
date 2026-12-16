import {
  ROLES,
  ROLE_PERMISSIONS,
  ROLE_SEGMENT,
  type Permission,
  type Role,
  type Segment,
  type UserCreateBody,
  type UserListQuery,
  type UserUpdateBody,
} from '@azauto/shared';
import type { Actor, RequestMeta } from '../../lib/actor.js';
import { metaOf } from '../../lib/actor.js';
import { domainEvents, type DomainEvents } from '../../lib/domainEvents.js';
import { AppError } from '../../lib/errors.js';
import { hashPassword } from '../../lib/password.js';
import {
  advisoryLock,
  isUniqueViolation,
  prisma,
  transaction,
  uniqueViolationTarget,
  type Db,
  type Prisma,
  type Tx,
} from '../../lib/prisma.js';
import { writeAudit } from '../audit/audit.service.js';
import { isRoleAllowed } from '../auth/segment.js';
import { listOpenSessions, revokeAllUserSessions } from '../auth/session.service.js';

/** «Admin» — `users.manage` ruxsatli rol (rol nomi bilan solishtirilmaydi). */
const ADMIN_ROLES: Role[] = ROLES.filter((r) => ROLE_PERMISSIONS[r].has('users.manage'));
const isAdminRole = (role: Role) => ADMIN_ROLES.includes(role);
const ADMIN_LOCK = 'users:admins';

export const userFullSelect = {
  id: true,
  login: true,
  name: true,
  role: true,
  isActive: true,
  phone: true,
  extension: true,
  locale: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  version: true,
} satisfies Prisma.UserSelect;

export const userBasicSelect = {
  id: true,
  name: true,
  role: true,
  isActive: true,
} satisfies Prisma.UserSelect;

type FullUser = Prisma.UserGetPayload<{ select: typeof userFullSelect }>;

function translateUnique(err: unknown): never {
  if (isUniqueViolation(err)) {
    const target = uniqueViolationTarget(err);
    if (target.includes('extension')) throw new AppError('USER_EXTENSION_TAKEN');
    throw new AppError('USER_LOGIN_TAKEN');
  }
  throw err;
}

async function assertRoleAllowed(role: Role): Promise<void> {
  if (!(await isRoleAllowed(role)))
    throw new AppError('USER_ROLE_NOT_ALLOWED', { details: { role } });
}

async function otherActiveAdmins(tx: Tx, exceptId: string): Promise<number> {
  return tx.user.count({
    where: { id: { not: exceptId }, role: { in: ADMIN_ROLES }, isActive: true, deletedAt: null },
  });
}

/** Admin o'zgarishlarini ketma-ket bajarish uchun qulf va «oxirgi admin» tekshiruvi (0.5.5.2). */
async function assertNotLastAdmin(tx: Tx, target: { id: string; role: Role; isActive: boolean }) {
  if (!isAdminRole(target.role) || !target.isActive) return;
  if ((await otherActiveAdmins(tx, target.id)) === 0) throw new AppError('USER_LAST_ADMIN');
}

// --- O'qish ---

export async function listUsers(query: UserListQuery, full: boolean) {
  const where: Prisma.UserWhereInput = {
    deletedAt: null,
    ...(query.role ? { role: query.role } : {}),
    ...(query.isActive !== undefined ? { isActive: query.isActive } : {}),
    ...(query.q
      ? {
          OR: [
            { name: { contains: query.q, mode: 'insensitive' } },
            ...(full ? [{ login: { contains: query.q, mode: 'insensitive' } } as const] : []),
          ],
        }
      : {}),
    ...(query.cursor ? { id: { gt: query.cursor } } : {}),
  };
  const rows = await prisma.user.findMany({
    where,
    orderBy: { id: 'asc' },
    take: query.limit + 1,
    select: full ? userFullSelect : userBasicSelect,
  });
  const items = rows.slice(0, query.limit);
  return { items, nextCursor: rows.length > query.limit ? (items.at(-1)?.id ?? null) : null };
}

export async function getUser(id: string): Promise<FullUser> {
  const u = await prisma.user.findFirst({ where: { id, deletedAt: null }, select: userFullSelect });
  if (!u) throw new AppError('NOT_FOUND');
  return u;
}

// --- Yaratish ---

async function insertUser(tx: Tx, input: UserCreateBody, meta: RequestMeta): Promise<FullUser> {
  const passwordHash = await hashPassword(input.password);
  let user: FullUser;
  try {
    user = await tx.user.create({
      data: {
        login: input.login,
        passwordHash,
        name: input.name,
        role: input.role,
        phone: input.phone ?? null,
        extension: input.extension ?? null,
        ...(input.locale ? { locale: input.locale } : {}),
      },
      select: userFullSelect,
    });
  } catch (err) {
    translateUnique(err);
  }
  const { id, login, name, role, isActive, phone, extension, locale } = user;
  await writeAudit(tx, meta, {
    action: 'user.create',
    entityType: 'User',
    entityId: id,
    after: { login, name, role, isActive, phone, extension, locale },
  });
  await domainEvents.emit('user.created', { userId: id, role, isActive }, { tx });
  return user;
}

export async function createUser(actor: Actor, input: UserCreateBody): Promise<FullUser> {
  await assertRoleAllowed(input.role);
  return transaction((tx) => insertUser(tx, input, metaOf(actor)));
}

/**
 * Birinchi admin (0.5.6): faqat bazada hech qanday (o'chirilmagan) admin bo'lmasa.
 * API orqali chaqirilmaydi — faqat `pnpm create-admin`.
 */
export async function createFirstAdmin(input: { login: string; name: string; password: string }) {
  return transaction(async (tx) => {
    await advisoryLock(tx, ADMIN_LOCK);
    const admins = await tx.user.count({ where: { role: { in: ADMIN_ROLES }, deletedAt: null } });
    if (admins > 0) throw new Error('ADMIN_EXISTS');
    return insertUser(
      tx,
      { ...input, role: 'ADMIN', phone: null, extension: null },
      { actorId: null },
    );
  });
}

// --- Tahrirlash ---

export async function updateUser(
  actor: Actor,
  id: string,
  input: UserUpdateBody,
): Promise<FullUser> {
  const meta = metaOf(actor);
  return transaction(async (tx) => {
    await advisoryLock(tx, ADMIN_LOCK);
    const target = await tx.user.findFirst({
      where: { id, deletedAt: null },
      select: userFullSelect,
    });
    if (!target) throw new AppError('NOT_FOUND');
    if (target.version !== input.version) {
      throw new AppError('CONFLICT', { details: { version: target.version } });
    }

    const roleChanged = input.role !== undefined && input.role !== target.role;
    const deactivated = input.isActive === false && target.isActive;
    const loginChanged = input.login !== undefined && input.login !== target.login;

    if (roleChanged && isAdminRole(target.role) && !isAdminRole(input.role!)) {
      await assertNotLastAdmin(tx, target);
    }
    if (deactivated) await assertNotLastAdmin(tx, target);
    if (target.id === actor.userId && (roleChanged || deactivated)) {
      throw new AppError('USER_SELF_PROTECTION');
    }
    if (roleChanged) await assertRoleAllowed(input.role!);

    const data: Prisma.UserUpdateManyMutationInput = { version: { increment: 1 } };
    if (input.login !== undefined) data.login = input.login;
    if (input.name !== undefined) data.name = input.name;
    if (input.role !== undefined) data.role = input.role;
    if (input.phone !== undefined) data.phone = input.phone;
    if (input.extension !== undefined) data.extension = input.extension;
    if (input.isActive !== undefined) data.isActive = input.isActive;
    if (input.locale !== undefined) data.locale = input.locale;

    try {
      const res = await tx.user.updateMany({ where: { id, version: input.version }, data });
      if (res.count !== 1) throw new AppError('CONFLICT');
    } catch (err) {
      translateUnique(err);
    }
    const updated = await tx.user.findUniqueOrThrow({ where: { id }, select: userFullSelect });

    const { before, after } = pickChanged(target, updated);
    await writeAudit(tx, meta, {
      action: 'user.update',
      entityType: 'User',
      entityId: id,
      before,
      after,
    });

    // 0.5.5.3: rol, faolsizlantirish, login o'zgarishi → hamma sessiya darhol yopiladi.
    if (roleChanged || deactivated || loginChanged) {
      await revokeAllUserSessions(id, 'USER_CHANGED', meta, { tx });
    }
    const changes: DomainEvents['user.updated']['changes'] = {};
    if ('role' in after) changes.role = updated.role;
    if ('isActive' in after) changes.isActive = updated.isActive;
    if ('name' in after) changes.name = updated.name;
    if ('locale' in after) changes.locale = updated.locale;
    if ('login' in after) changes.login = updated.login;
    if (Object.keys(changes).length) {
      await domainEvents.emit('user.updated', { userId: id, changes }, { tx });
    }
    return updated;
  });
}

const AUDITED_FIELDS = [
  'login',
  'name',
  'role',
  'isActive',
  'phone',
  'extension',
  'locale',
] as const;

function pickChanged(a: FullUser, b: FullUser) {
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const f of AUDITED_FIELDS) {
    if (a[f] !== b[f]) {
      before[f] = a[f];
      after[f] = b[f];
    }
  }
  return { before, after };
}

// --- Parol berish va o'chirish ---

export async function setUserPassword(actor: Actor, id: string, password: string): Promise<void> {
  const meta = metaOf(actor);
  const passwordHash = await hashPassword(password);
  await transaction(async (tx) => {
    const target = await tx.user.findFirst({
      where: { id, deletedAt: null },
      select: { id: true },
    });
    if (!target) throw new AppError('NOT_FOUND');
    await tx.user.update({ where: { id }, data: { passwordHash, version: { increment: 1 } } });
    await writeAudit(tx, meta, {
      action: 'user.password_reset',
      entityType: 'User',
      entityId: id,
      before: { passwordHash: '' },
      after: { passwordHash },
    });
    await revokeAllUserSessions(id, 'ADMIN_ACTION', meta, { tx });
  });
}

export async function deleteUser(actor: Actor, id: string): Promise<void> {
  const meta = metaOf(actor);
  await transaction(async (tx) => {
    await advisoryLock(tx, ADMIN_LOCK);
    const target = await tx.user.findFirst({
      where: { id, deletedAt: null },
      select: userFullSelect,
    });
    if (!target) throw new AppError('NOT_FOUND');
    await assertNotLastAdmin(tx, target);
    if (target.id === actor.userId) throw new AppError('USER_SELF_PROTECTION');
    await tx.user.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false, version: { increment: 1 } },
    });
    await writeAudit(tx, meta, {
      action: 'user.delete',
      entityType: 'User',
      entityId: id,
      before: {
        login: target.login,
        name: target.name,
        role: target.role,
        isActive: target.isActive,
      },
    });
    await revokeAllUserSessions(id, 'USER_CHANGED', meta, { tx });
    await domainEvents.emit('user.deleted', { userId: id }, { tx });
  });
}

// --- Boshqa modullar uchun o'qish servislari (S.3.1) ---

export interface UserBasic {
  id: string;
  name: string;
  role: Role;
  isActive: boolean;
  locale: string;
}

/** `users.getBasic`: o'chirilganlar ham qaytadi (tarixda ism ko'rinishi uchun). */
export async function getBasicUsers(ids: string[], db: Db = prisma): Promise<UserBasic[]> {
  const unique = [...new Set(ids)];
  if (!unique.length) return [];
  return db.user.findMany({
    where: { id: { in: unique } },
    select: { id: true, name: true, role: true, isActive: true, locale: true },
  });
}

/** `users.listSegmentStaff`: segmentga mos roldagi faol xodimlar, `createdAt` tartibida (S.3.1). */
export async function listSegmentStaff(segment: Segment, db: Db = prisma): Promise<UserBasic[]> {
  const roles = ROLES.filter((r) => ROLE_SEGMENT[r] === segment);
  return db.user.findMany({
    where: { role: { in: roles }, isActive: true, deletedAt: null },
    orderBy: { createdAt: 'asc' },
    select: { id: true, name: true, role: true, isActive: true, locale: true },
  });
}

/**
 * `users.listActiveWithPermission` (S.3.1): ruxsat kaliti bor roldagi faol xodimlar, `createdAt`
 * tartibida. `segment` berilsa — roli shu segmentga tegishli yoki segmentsiz (admin) xodimlar.
 * Rol nomi bilan solishtirilmaydi (0.2).
 */
export async function listActiveWithPermission(
  permission: Permission,
  o: { segment?: Segment } = {},
  db: Db = prisma,
): Promise<UserBasic[]> {
  const roles = ROLES.filter(
    (r) =>
      ROLE_PERMISSIONS[r].has(permission) &&
      (!o.segment || ROLE_SEGMENT[r] === null || ROLE_SEGMENT[r] === o.segment),
  );
  if (!roles.length) return [];
  return db.user.findMany({
    where: { role: { in: roles }, isActive: true, deletedAt: null },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: { id: true, name: true, role: true, isActive: true, locale: true },
  });
}

// --- Boshqa xodim sessiyalari (`sessions.manage`) ---

export async function listUserSessions(id: string) {
  await getUser(id);
  return listOpenSessions(id);
}

export async function revokeUserSessions(actor: Actor, id: string): Promise<void> {
  await getUser(id);
  await revokeAllUserSessions(id, 'ADMIN_ACTION', metaOf(actor));
}
