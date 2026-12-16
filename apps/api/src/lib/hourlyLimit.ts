import { randomUUID } from 'node:crypto';
import { redis } from './redis.js';

/**
 * Sirpanuvchi bir soatlik limit (8.9.11): Redis sorted set, a'zo — chaqiruv vaqti. 9-modul AI va
 * ovoz limitlari ham shuni ishlatadi. `consume` limitni band qiladi; chaqiruv muvaffaqiyatsiz
 * bo'lsa `release` bilan qaytariladi (xato chaqiruv limitga sanalmaydi).
 */
const WINDOW_MS = 3600_000;

export interface HourlyLimitResult {
  ok: boolean;
  limit: number;
  used: number;
  retryAfterSec: number;
  /** Muvaffaqiyatsiz chaqiruvdan keyin band qilingan joyni qaytarish. */
  release: () => Promise<void>;
}

const LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local win = tonumber(ARGV[2])
local max = tonumber(ARGV[3])
local member = ARGV[4]
redis.call('ZREMRANGEBYSCORE', key, '-inf', now - win)
local used = redis.call('ZCARD', key)
if used >= max then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  return {0, used, tonumber(oldest[2] or now)}
end
redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, win)
return {1, used + 1, now}
`;

export async function consumeHourlyLimit(
  key: string,
  userId: string,
  max: number,
  now = Date.now(),
): Promise<HourlyLimitResult> {
  const k = `lim:${key}:${userId}`;
  const member = `${now}:${randomUUID()}`;
  const [ok, used, oldest] = (await redis.eval(LUA, 1, k, now, WINDOW_MS, max, member)) as [
    number,
    number,
    number,
  ];
  return {
    ok: ok === 1,
    limit: max,
    used,
    retryAfterSec: ok === 1 ? 0 : Math.max(1, Math.ceil((oldest + WINDOW_MS - now) / 1000)),
    release: async () => {
      if (ok === 1) await redis.zrem(k, member);
    },
  };
}
