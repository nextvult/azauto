import { AppError } from '../../lib/errors.js';
import { redis } from '../../lib/redis.js';
import { getSetting } from '../settings/settings.service.js';

/** Urinishlar limiti (0.6.4). Raqamlar `security.loginRateLimit` sozlamasidan. */
const failKey = (ip: string) => `auth:fail:${ip}`;
const blockKey = (ip: string) => `auth:block:${ip}`;

export async function assertNotBlocked(ip: string): Promise<void> {
  const ttl = await redis.pttl(blockKey(ip));
  if (ttl > 0) {
    const retryAfter = Math.ceil(ttl / 1000);
    throw new AppError('AUTH_TOO_MANY_ATTEMPTS', {
      headers: { 'Retry-After': String(retryAfter) },
      details: { retryAfter },
    });
  }
}

export async function registerFailure(ip: string): Promise<void> {
  const { maxAttempts, windowMinutes } = await getSetting('security.loginRateLimit');
  const ttl = windowMinutes * 60;
  const res = await redis.multi().incr(failKey(ip)).expire(failKey(ip), ttl, 'NX').exec();
  const count = Number(res?.[0]?.[1] ?? 0);
  if (count >= maxAttempts) await redis.set(blockKey(ip), '1', 'EX', ttl);
}

export async function clearFailures(ip: string): Promise<void> {
  await redis.del(failKey(ip));
}
