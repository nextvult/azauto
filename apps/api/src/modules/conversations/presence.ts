import type { Socket } from 'socket.io';
import { logger } from '../../lib/logger.js';
import { prisma } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { emitTo, rooms, type SocketIdentity } from '../../lib/socket.js';
import { getBasicUsers } from '../users/users.service.js';
import { conversationRooms } from './conv.events.js';
import type { Presence, PresenceEntry } from './dto.js';

/**
 * «Kim ochgan / kim yozyapti» (2.14). Redis ZSET `presence:view:{clientId}` va
 * `presence:type:{clientId}`: a'zo `userId:socketId`, ball — tugash vaqti (ms).
 */
export const PRESENCE = { viewTtlMs: 45_000, typeTtlMs: 6_000, keyTtlSec: 60 };

const viewKey = (c: string) => `presence:view:${c}`;
const typeKey = (c: string) => `presence:type:${c}`;
const lastKey = (c: string) => `presence:last:${c}`;

async function entries(key: string, now: number): Promise<Map<string, number>> {
  const raw = await redis.zrangebyscore(key, now, '+inf', 'WITHSCORES');
  const out = new Map<string, number>();
  for (let i = 0; i < raw.length; i += 2) {
    const userId = raw[i]!.split(':')[0]!;
    const exp = Number(raw[i + 1]);
    if ((out.get(userId) ?? 0) < exp) out.set(userId, exp);
  }
  return out;
}

const names = async (ids: string[]) =>
  new Map((await getBasicUsers(ids)).map((u) => [u.id, u.name] as const));

function toList(m: Map<string, number>, n: Map<string, string>): PresenceEntry[] {
  return [...m.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([userId, exp]) => ({
      userId,
      name: n.get(userId) ?? null,
      expiresAt: new Date(exp).toISOString(),
    }));
}

export async function getPresence(clientId: string, now = Date.now()): Promise<Presence> {
  const [v, t] = await Promise.all([
    entries(viewKey(clientId), now),
    entries(typeKey(clientId), now),
  ]);
  const n = await names([...new Set([...v.keys(), ...t.keys()])]);
  return { viewers: toList(v, n), typers: toList(t, n) };
}

/** Ro'yxat sahifasi uchun: bitta Redis `pipeline` (2.5.2). */
export async function getPresenceMany(clientIds: string[]): Promise<Map<string, Presence>> {
  const out = new Map<string, Presence>();
  if (!clientIds.length) return out;
  const now = Date.now();
  const p = redis.pipeline();
  for (const c of clientIds) {
    p.zrangebyscore(viewKey(c), now, '+inf', 'WITHSCORES');
    p.zrangebyscore(typeKey(c), now, '+inf', 'WITHSCORES');
  }
  const res = (await p.exec()) ?? [];
  const parse = (raw: unknown) => {
    const arr = (raw ?? []) as string[];
    const m = new Map<string, number>();
    for (let i = 0; i < arr.length; i += 2) {
      const u = arr[i]!.split(':')[0]!;
      const e = Number(arr[i + 1]);
      if ((m.get(u) ?? 0) < e) m.set(u, e);
    }
    return m;
  };
  const maps = clientIds.map(
    (_, i) => [parse(res[2 * i]?.[1]), parse(res[2 * i + 1]?.[1])] as const,
  );
  const userIds = new Set<string>();
  for (const [v, t] of maps) for (const u of [...v.keys(), ...t.keys()]) userIds.add(u);
  const n = userIds.size ? await names([...userIds]) : new Map<string, string>();
  clientIds.forEach((c, i) => {
    const [v, t] = maps[i]!;
    if (v.size || t.size) out.set(c, { viewers: toList(v, n), typers: toList(t, n) });
  });
  return out;
}

/** To'plam o'zgargan bo'lsa `presence.changed` (2.14.3). */
async function broadcast(clientId: string): Promise<void> {
  const p = await getPresence(clientId);
  const sig = JSON.stringify([p.viewers.map((x) => x.userId), p.typers.map((x) => x.userId)]);
  const prev = await redis.getset(lastKey(clientId), sig);
  await redis.expire(lastKey(clientId), PRESENCE.keyTtlSec);
  if (prev === sig) return;
  const c = await prisma.conversation.findUnique({
    where: { clientId },
    select: { segment: true, ownerId: true },
  });
  const to = [rooms.conv(clientId), ...(c ? conversationRooms(c) : [])];
  emitTo(to, 'presence.changed', { clientId, ...p });
}

async function mark(kind: 'view' | 'type', clientId: string, member: string, on: boolean) {
  const key = kind === 'view' ? viewKey(clientId) : typeKey(clientId);
  if (on) {
    const ttl = kind === 'view' ? PRESENCE.viewTtlMs : PRESENCE.typeTtlMs;
    await redis
      .multi()
      .zadd(key, Date.now() + ttl, member)
      .zremrangebyscore(key, 0, Date.now())
      .expire(key, PRESENCE.keyTtlSec)
      .exec();
  } else {
    await redis.zrem(key, member);
  }
}

/** Chatni ochish huquqi (2.5.1): joriy segmentdagi o'chirilmagan mijoz. */
async function canOpen(identity: SocketIdentity, clientId: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(clientId)) return false;
  const c = await prisma.client.findFirst({
    where: { id: clientId, segment: identity.segment, deletedAt: null },
    select: { id: true },
  });
  return !!c;
}

interface PresenceSocketData {
  presenceClients?: Set<string>;
}

type Ack = (r: unknown) => void;
const clientIdOf = (msg: unknown) => {
  const v = (msg as { clientId?: unknown } | null)?.clientId;
  return typeof v === 'string' ? v : '';
};

/** Socket hodisalari (2.14.1). `lib/socket` registri orqali ulanadi. */
export function presenceSocketHandler(socket: Socket, identity: SocketIdentity): void {
  const data = socket.data as PresenceSocketData;
  data.presenceClients = new Set();
  const member = `${identity.userId}:${socket.id}`;
  const safe = (fn: () => Promise<void>) => {
    fn().catch((err: unknown) => logger.warn({ err }, 'presence xatosi'));
  };

  socket.on('conversation.join', (msg: unknown, ack?: Ack) =>
    safe(async () => {
      const clientId = clientIdOf(msg);
      if (!(await canOpen(identity, clientId))) {
        ack?.({ ok: false, error: { code: 'CLIENT_NOT_FOUND' } });
        return;
      }
      const join = [rooms.conv(clientId)];
      if (identity.permissions.has('messages.adminNotes')) join.push(rooms.convadm(clientId));
      await socket.join(join);
      data.presenceClients!.add(clientId);
      await mark('view', clientId, member, true);
      await broadcast(clientId);
      ack?.({ ok: true, presence: await getPresence(clientId) });
    }),
  );

  socket.on('conversation.leave', (msg: unknown, ack?: Ack) =>
    safe(async () => {
      const clientId = clientIdOf(msg);
      await socket.leave(rooms.conv(clientId));
      await socket.leave(rooms.convadm(clientId));
      data.presenceClients!.delete(clientId);
      await mark('view', clientId, member, false);
      await mark('type', clientId, member, false);
      await broadcast(clientId);
      ack?.({ ok: true });
    }),
  );

  socket.on('presence.ping', (msg: unknown) =>
    safe(async () => {
      const clientId = clientIdOf(msg);
      if (!data.presenceClients!.has(clientId)) return;
      await mark('view', clientId, member, true);
      await broadcast(clientId);
    }),
  );

  socket.on('presence.typing', (msg: unknown) =>
    safe(async () => {
      const clientId = clientIdOf(msg);
      if (!data.presenceClients!.has(clientId)) return;
      const typing = (msg as { typing?: unknown }).typing === true;
      await mark('type', clientId, member, typing);
      await broadcast(clientId);
    }),
  );

  socket.on('disconnect', () =>
    safe(async () => {
      for (const clientId of data.presenceClients ?? []) {
        await mark('view', clientId, member, false);
        await mark('type', clientId, member, false);
        await broadcast(clientId);
      }
    }),
  );
}
