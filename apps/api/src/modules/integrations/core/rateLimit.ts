import { redis } from '../../../lib/redis.js';

/**
 * Chiquvchi rate limit (9.2.4): token bucket, Lua skript bilan atomar.
 * Kalit `rl:{kind}:{integrationId}[:{chatId}]`. Natija — kutish kerak bo'lgan ms (0 = ruxsat).
 * Provayder `429`/flood qaytarsa — `pauseAccount` (`rl:pause:{integrationId}`).
 */

const LUA = `
local key = KEYS[1]
local rate = tonumber(ARGV[1])
local cap = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
local s = redis.call('HMGET', key, 't', 'ts')
local tokens = tonumber(s[1])
local ts = tonumber(s[2])
if tokens == nil then tokens = cap; ts = now end
tokens = math.min(cap, tokens + (now - ts) * rate / 1000)
local wait = 0
if tokens >= 1 then
  tokens = tokens - 1
else
  wait = math.ceil((1 - tokens) * 1000 / rate)
end
redis.call('HSET', key, 't', tokens, 'ts', now)
redis.call('PEXPIRE', key, math.ceil(cap * 1000 / rate) + 1000)
return wait
`;

/** Bitta tokenni olishga urinadi. `> 0` — shuncha ms kutib qayta urinish kerak (token olinmadi). */
export async function takeToken(key: string, perSec: number, now = Date.now()): Promise<number> {
  if (perSec <= 0) return 0;
  const wait = (await redis.eval(LUA, 1, `rl:${key}`, perSec, Math.max(1, perSec), now)) as number;
  return Number(wait) || 0;
}

/** Bir nechta chelakdan (akkaunt + chat) — hammasi ruxsat bersa 0, aks holda eng katta kutish. */
export async function takeTokens(buckets: Array<{ key: string; perSec: number }>): Promise<number> {
  let wait = 0;
  for (const b of buckets) wait = Math.max(wait, await takeToken(b.key, b.perSec));
  return wait;
}

const pauseKey = (integrationId: string) => `rl:pause:${integrationId}`;

export async function pauseAccount(integrationId: string, seconds: number): Promise<void> {
  if (seconds > 0) await redis.set(pauseKey(integrationId), '1', 'EX', Math.ceil(seconds));
}

/** Akkaunt navbati to'xtatilgan bo'lsa qolgan ms. */
export async function pausedFor(integrationId: string): Promise<number> {
  const ttl = await redis.pttl(pauseKey(integrationId));
  return ttl > 0 ? ttl : 0;
}
