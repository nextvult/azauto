import { logger } from '../../lib/logger.js';
import { redis } from '../../lib/redis.js';
import { emitTo } from '../../lib/socket.js';
import { personalRooms } from './staff.events.js';

/**
 * Oylik keshi (5.15). Kalit `payroll:{userId}:{month}:{genUser}:{genAll}`; hisoblagich oshsa
 * eski kalit o'z-o'zidan eskiradi. TTL: joriy oy 60 soniya, o'tgan oylar 1 soat.
 */

export const CURRENT_TTL_SEC = 60;
export const PAST_TTL_SEC = 3600;
const genUserKey = (userId: string) => `payroll:gen:${userId}`;
const GEN_ALL = 'payroll:gen:all';

async function gens(userIds: string[]): Promise<{ all: string; users: Map<string, string> }> {
  const vals = await redis.mget(GEN_ALL, ...userIds.map(genUserKey));
  const users = new Map<string, string>();
  userIds.forEach((id, i) => users.set(id, vals[i + 1] ?? '0'));
  return { all: vals[0] ?? '0', users };
}

const cacheKey = (userId: string, month: string, gu: string, ga: string) =>
  `payroll:${userId}:${month}:${gu}:${ga}`;

/** Bir nechta xodim keshi (bitta `MGET`). Topilmaganlar natijada yo'q. */
export async function readCached<T>(
  userIds: string[],
  month: string,
): Promise<{ hits: Map<string, T>; keys: Map<string, string> }> {
  const hits = new Map<string, T>();
  const keys = new Map<string, string>();
  if (!userIds.length) return { hits, keys };
  try {
    const g = await gens(userIds);
    for (const id of userIds) keys.set(id, cacheKey(id, month, g.users.get(id)!, g.all));
    const vals = await redis.mget(...userIds.map((id) => keys.get(id)!));
    userIds.forEach((id, i) => {
      const v = vals[i];
      if (v) hits.set(id, JSON.parse(v) as T);
    });
  } catch (err) {
    logger.error({ err }, "oylik keshi o'qilmadi");
  }
  return { hits, keys };
}

export async function writeCached(
  entries: Array<{ key: string; value: unknown }>,
  current: boolean,
): Promise<void> {
  if (!entries.length) return;
  try {
    const p = redis.pipeline();
    for (const e of entries) {
      p.set(e.key, JSON.stringify(e.value), 'EX', current ? CURRENT_TTL_SEC : PAST_TTL_SEC);
    }
    await p.exec();
  } catch (err) {
    logger.error({ err }, 'oylik keshi yozilmadi');
  }
}

// --- Invalidatsiya (5.15.2) va socket (5.15.3, debounce 2 soniya) ---

export const SOCKET_DEBOUNCE_MS = 2000;
const pending = new Map<string, NodeJS.Timeout>();

function scheduleSocket(userId: string, month: string | null): void {
  const k = `${userId}|${month ?? ''}`;
  if (pending.has(k)) return;
  const t = setTimeout(() => {
    pending.delete(k);
    emitTo(personalRooms(userId), 'payroll.changed', { userId, month });
  }, SOCKET_DEBOUNCE_MS);
  t.unref();
  pending.set(k, t);
}

export async function bumpUser(userId: string, month: string | null = null): Promise<void> {
  try {
    await redis.incr(genUserKey(userId));
  } catch (err) {
    logger.error({ err, userId }, 'oylik keshi: genUser oshirilmadi');
  }
  scheduleSocket(userId, month);
}

export async function bumpAll(): Promise<void> {
  try {
    await redis.incr(GEN_ALL);
  } catch (err) {
    logger.error({ err }, 'oylik keshi: genAll oshirilmadi');
  }
}
