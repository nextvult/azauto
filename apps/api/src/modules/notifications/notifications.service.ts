import type { NotificationsQuery, Segment } from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { afterCommit, Prisma, prisma, type Db, type Tx } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { emitTo, rooms } from '../../lib/socket.js';
import { uuidv7 } from '../../lib/uuid.js';
import { getSetting } from '../settings/settings.service.js';
import { listActiveWithPermission, listSegmentStaff } from '../users/users.service.js';
import { sendLocalizedPush } from './push.service.js';
import { requireNotificationType, shortRetentionTypes } from './registry.js';

/** Ilova ichidagi bildirishnomalar (3.16). */

type Opts = { tx?: Tx };

// --- Qabul qiluvchilar (3.16.3) ---

const DIR_TTL_SEC = 300;
const dirKey = (segment: Segment) => `users:segment:${segment}`;

interface Directory {
  /** Segmentdagi faol xodimlar (roli segmentga tegishli). */
  staff: string[];
  /** `notifications.allClients` ruxsati bor faol xodimlar (`createdAt` tartibida). */
  admins: string[];
}

/** Segment bo'yicha faol xodimlar keshi (`users:segment:{segment}`), `user.*` da tozalanadi. */
async function directory(segment: Segment, db: Db): Promise<Directory> {
  const cached = await redis.get(dirKey(segment));
  if (cached) return JSON.parse(cached) as Directory;
  const [staff, admins] = await Promise.all([
    listSegmentStaff(segment, db),
    listActiveWithPermission('notifications.allClients', {}, db),
  ]);
  const dir = { staff: staff.map((u) => u.id), admins: admins.map((u) => u.id) };
  await redis.set(dirKey(segment), JSON.stringify(dir), 'EX', DIR_TTL_SEC);
  return dir;
}

export async function invalidateUserDirectory(): Promise<void> {
  await redis.del(dirKey('RETAIL'), dirKey('WHOLESALE'));
}

export interface Recipients {
  /** Qator oladiganlar (asosiy + admin nusxasi). */
  all: string[];
  /** Push oladiganlar (faqat asosiy, 3.16.3 1–3). */
  push: string[];
  segment: Segment | null;
}

/** `resolveRecipients` (3.16.3). */
export async function resolveRecipients(
  input: {
    type: string;
    clientId?: string | undefined;
    userIds?: string[] | undefined;
    actorId?: string | undefined;
  },
  db: Db = prisma,
): Promise<Recipients> {
  const def = requireNotificationType(input.type);
  const client = input.clientId
    ? await db.client.findUnique({
        where: { id: input.clientId },
        select: { segment: true, ownerId: true, deletedAt: true },
      })
    : null;
  const segment = client?.segment ?? null;
  const dir = await directory(segment ?? 'RETAIL', db);
  let primary: string[];
  if (def.audience === 'CLIENT') {
    if (!client || client.deletedAt) return { all: [], push: [], segment };
    const active = new Set([...dir.staff, ...dir.admins]);
    if (client.ownerId && active.has(client.ownerId)) primary = [client.ownerId];
    else if (dir.staff.length) primary = dir.staff;
    else primary = dir.admins;
  } else {
    primary = [...new Set(input.userIds ?? [])];
  }
  const adminCopy = await getSetting('notifications.adminCopy');
  const copy = adminCopy ? dir.admins.filter((id) => !primary.includes(id)) : [];
  const notActor = (id: string) => id !== input.actorId;
  const push = primary.filter(notActor);
  return { all: [...push, ...copy.filter(notActor)], push, segment };
}

// --- notify() (3.16.4) ---

export interface NotifyInput {
  type: string;
  clientId?: string | undefined;
  dealId?: string | undefined;
  taskId?: string | undefined;
  userIds?: string[] | undefined;
  data: Record<string, unknown>;
  actorId?: string | undefined;
}

interface InsertedRow {
  id: string;
  userId: string;
  count: number;
  createdAt: Date;
  lastAt: Date;
  inserted: boolean;
}

/**
 * `notify` (S.2.8). Qabul qiluvchilar chaqiruvchi tranzaksiyasida aniqlanadi, yozish commit'dan
 * keyin (bekor bo'lsa — bildirishnoma ham ketmaydi). Hamma qabul qiluvchiga bitta SQL.
 */
export async function notify(input: NotifyInput, opts: Opts = {}): Promise<{ recipients: number }> {
  const def = requireNotificationType(input.type);
  const r = await resolveRecipients(input, opts.tx ?? prisma);
  if (!r.all.length) return { recipients: 0 };
  const run = () => write(input, r, def.push);
  if (opts.tx) {
    afterCommit(opts.tx, () =>
      run().catch((err: unknown) => logger.error({ err, type: input.type }, 'notify xato')),
    );
  } else {
    await run();
  }
  return { recipients: r.all.length };
}

async function write(input: NotifyInput, r: Recipients, push: boolean): Promise<void> {
  const ids = r.all.map(() => uuidv7());
  const data = JSON.stringify(input.data ?? {});
  const rows = await prisma.$queryRaw<InsertedRow[]>`
    INSERT INTO "Notification" AS n
      (id, "userId", type, segment, "clientId", "dealId", "taskId", data, count, "isRead",
       "createdAt", "lastAt")
    SELECT x.id, x.u, ${input.type}, ${r.segment}::"Segment", ${input.clientId ?? null}::uuid,
      ${input.dealId ?? null}::uuid, ${input.taskId ?? null}::uuid, ${data}::jsonb, 1, false,
      now(), now()
    FROM unnest(${ids}::uuid[], ${r.all}::uuid[]) AS x(id, u)
    ON CONFLICT ("userId", type, "clientId") WHERE (NOT "isRead") AND ("clientId" IS NOT NULL)
    DO UPDATE SET count = n.count + 1, "lastAt" = now(), data = EXCLUDED.data
    RETURNING n.id, n."userId", n.count, n."createdAt", n."lastAt", (n.xmax = 0) AS inserted`;

  const client = input.clientId
    ? await prisma.client.findUnique({
        where: { id: input.clientId },
        select: { id: true, name: true },
      })
    : null;
  for (const row of rows) {
    const to = rooms.user(row.userId);
    if (row.inserted) {
      emitTo(to, 'notification.created', {
        id: row.id,
        type: input.type,
        segment: r.segment,
        client,
        dealId: input.dealId ?? null,
        taskId: input.taskId ?? null,
        data: input.data ?? {},
        count: row.count,
        isRead: false,
        createdAt: row.createdAt,
        lastAt: row.lastAt,
      });
    } else {
      emitTo(to, 'notification.updated', { id: row.id, count: row.count, lastAt: row.lastAt });
    }
    emitTo(to, 'badges.changed', { keys: ['notifications'] });
  }

  if (push && r.push.length && client) {
    const text = typeof input.data?.text === 'string' ? input.data.text : '';
    await sendLocalizedPush(
      r.push,
      input.type,
      { client: client.name, text },
      {
        url: `/clients/${client.id}${input.type === 'NEW_MESSAGE' ? '?open=chat' : ''}`,
        tag: `client:${client.id}:${input.type}`,
      },
    ).catch((err: unknown) => logger.error({ err }, "push navbatga qo'yilmadi"));
  }
}

// --- O'qilgan qilish ---

function emitRead(rows: Array<{ id: string; userId: string }>): void {
  const byUser = new Map<string, string[]>();
  for (const r of rows) byUser.set(r.userId, [...(byUser.get(r.userId) ?? []), r.id]);
  for (const [userId, ids] of byUser) {
    emitTo(rooms.user(userId), 'notifications.read', { ids });
    emitTo(rooms.user(userId), 'badges.changed', { keys: ['notifications'] });
  }
}

/**
 * `markClientNotificationsRead` (3.16.6): hamma xodimlar uchun. `types` bo'sh bo'lmasa — faqat
 * shu turlar; ichki chaqiruvda `undefined` — hamma turlar (savat, 3.14).
 */
export async function markClientNotificationsRead(
  input: { clientId: string; types?: string[] | undefined },
  opts: Opts = {},
): Promise<void> {
  const run = async () => {
    const types = input.types ? Prisma.sql`AND type = ANY(${input.types}::text[])` : Prisma.empty;
    const rows = await prisma.$queryRaw<Array<{ id: string; userId: string }>>`
      UPDATE "Notification" SET "isRead" = true, "readAt" = now()
      WHERE "clientId" = ${input.clientId}::uuid AND NOT "isRead" ${types}
      RETURNING id, "userId"`;
    emitRead(rows);
  };
  if (opts.tx) {
    afterCommit(opts.tx, () =>
      run().catch((err: unknown) => logger.error({ err }, "bildirishnomalar o'qilmadi")),
    );
  } else {
    await run();
  }
}

// --- API (3.16.5) ---

function encodeCursor(at: Date, id: string): string {
  return Buffer.from(JSON.stringify([at.toISOString(), id])).toString('base64url');
}
function decodeCursor(s: string): { at: Date; id: string } {
  try {
    const [at, id] = JSON.parse(Buffer.from(s, 'base64url').toString()) as [string, string];
    const d = new Date(at);
    if (Number.isNaN(d.getTime()) || !/^[0-9a-f-]{36}$/.test(id)) throw new Error('bad');
    return { at: d, id };
  } catch {
    throw validationError({ cursor: ['INVALID'] });
  }
}

export async function listNotifications(actor: Actor, q: NotificationsQuery) {
  const cur = q.cursor ? decodeCursor(q.cursor) : null;
  const rows = await prisma.notification.findMany({
    where: {
      userId: actor.userId,
      ...(cur ? { OR: [{ lastAt: { lt: cur.at } }, { lastAt: cur.at, id: { lt: cur.id } }] } : {}),
    },
    orderBy: [{ lastAt: 'desc' }, { id: 'desc' }],
    take: q.limit + 1,
  });
  const page = rows.slice(0, q.limit);
  const clientIds = [...new Set(page.map((r) => r.clientId).filter((x): x is string => !!x))];
  const clients = new Map(
    (
      await prisma.client.findMany({
        where: { id: { in: clientIds } },
        select: { id: true, name: true },
      })
    ).map((c) => [c.id, c]),
  );
  const last = page.at(-1);
  return {
    items: page.map((r) => ({
      id: r.id,
      type: r.type,
      segment: r.segment,
      client: r.clientId ? (clients.get(r.clientId) ?? null) : null,
      dealId: r.dealId,
      taskId: r.taskId,
      data: r.data,
      count: r.count,
      isRead: r.isRead,
      createdAt: r.createdAt,
      lastAt: r.lastAt,
    })),
    nextCursor: rows.length > q.limit && last ? encodeCursor(last.lastAt, last.id) : null,
  };
}

export async function unreadCount(userId: string): Promise<number> {
  return prisma.notification.count({ where: { userId, isRead: false } });
}

export async function markRead(actor: Actor, id: string): Promise<void> {
  const n = await prisma.notification.findFirst({
    where: { id, userId: actor.userId },
    select: { isRead: true },
  });
  if (!n) throw new AppError('NOTIFICATION_NOT_FOUND');
  if (n.isRead) return;
  const { count } = await prisma.notification.updateMany({
    where: { id, userId: actor.userId, isRead: false },
    data: { isRead: true, readAt: new Date() },
  });
  if (count) emitRead([{ id, userId: actor.userId }]);
}

export async function markAllRead(actor: Actor): Promise<void> {
  await prisma.notification.updateMany({
    where: { userId: actor.userId, isRead: false },
    data: { isRead: true, readAt: new Date() },
  });
  emitTo(rooms.user(actor.userId), 'notifications.read', { all: true });
  emitTo(rooms.user(actor.userId), 'badges.changed', { keys: ['notifications'] });
}

// --- Saqlash muddati (3.16.7) ---

const CLEANUP_BATCH = 10_000;

async function deleteBatched(where: Prisma.Sql): Promise<number> {
  let total = 0;
  for (;;) {
    const n = await prisma.$executeRaw`
      DELETE FROM "Notification" WHERE id IN (
        SELECT id FROM "Notification" WHERE ${where} LIMIT ${CLEANUP_BATCH})`;
    total += n;
    if (n < CLEANUP_BATCH) return total;
  }
}

export async function cleanupNotifications(now = new Date()): Promise<number> {
  const ret = await getSetting('notifications.retention');
  const short = shortRetentionTypes();
  const shortBefore = new Date(now.getTime() - ret.newMessageDays * 86_400_000);
  const longBefore = new Date(now.getTime() - ret.otherDays * 86_400_000);
  const a = await deleteBatched(
    Prisma.sql`type = ANY(${short}::text[]) AND "lastAt" < ${shortBefore}`,
  );
  const b = await deleteBatched(
    Prisma.sql`type <> ALL(${short}::text[]) AND "lastAt" < ${longBefore}`,
  );
  return a + b;
}
