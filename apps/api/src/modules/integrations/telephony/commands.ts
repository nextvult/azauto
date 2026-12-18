import { randomUUID } from 'node:crypto';
import { createRedis, redis } from '../../../lib/redis.js';
import { emitTo, rooms } from '../../../lib/socket.js';

/**
 * Buyruqlar navbati (9.10.3, 9.10.4): Redis ro'yxati, uzun so'rov (`BLPOP`) bilan olinadi.
 * Buyruq `ttlSec` ichida olinmasa eskiradi (`EXPIRED`); ro'yxat kaliti 60 s dan keyin o'chadi.
 */

export interface DialCommand {
  id: string;
  type: 'DIAL';
  phone: string;
  extension?: string;
  userId: string;
  clientId?: string | null;
  createdAt: string;
  expiresAt: string;
}

const metaKey = (id: string) => `tel:cmd:${id}`;

export async function pushCommand(
  listKey: string,
  input: Omit<DialCommand, 'id' | 'type' | 'createdAt' | 'expiresAt'>,
  ttlSec: number,
): Promise<DialCommand> {
  const now = Date.now();
  const cmd: DialCommand = {
    id: randomUUID(),
    type: 'DIAL',
    ...input,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ttlSec * 1000).toISOString(),
  };
  await redis
    .multi()
    .rpush(listKey, JSON.stringify(cmd))
    .expire(listKey, 60)
    .set(metaKey(cmd.id), JSON.stringify({ userId: cmd.userId, status: 'QUEUED' }), 'EX', 120)
    .exec();
  return cmd;
}

/** Eskirmagan birinchi buyruq yoki `null` (`waitSec` gacha kutadi). */
export async function takeCommand(listKey: string, waitSec: number): Promise<DialCommand | null> {
  const deadline = Date.now() + waitSec * 1000;
  let conn: ReturnType<typeof createRedis> | null = null;
  try {
    for (;;) {
      let raw: string | null;
      const left = Math.ceil((deadline - Date.now()) / 1000);
      if (left <= 0) {
        raw = await redis.lpop(listKey);
      } else {
        conn ??= createRedis({ maxRetriesPerRequest: null });
        const r = await conn.blpop(listKey, left);
        raw = r?.[1] ?? null;
      }
      if (!raw) return null;
      const cmd = JSON.parse(raw) as DialCommand;
      if (Date.parse(cmd.expiresAt) > Date.now()) return cmd;
      await setCommandStatus(cmd.id, 'EXPIRED');
      if (left <= 0) return null;
    }
  } finally {
    if (conn) conn.disconnect();
  }
}

/** Buyruq natijasi → xodimga socket `telephony.dial_status`. */
export async function setCommandStatus(
  id: string,
  status: string,
  error?: string,
): Promise<{ userId: string } | null> {
  const raw = await redis.get(metaKey(id));
  if (!raw) return null;
  const meta = JSON.parse(raw) as { userId: string };
  await redis.set(metaKey(id), JSON.stringify({ ...meta, status }), 'EX', 120);
  emitTo(rooms.user(meta.userId), 'telephony.dial_status', {
    commandId: id,
    status,
    ...(error ? { error } : {}),
  });
  return meta;
}
