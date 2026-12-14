import { Redis, type RedisOptions } from 'ioredis';
import { env } from '../config/env.js';
import { logger } from './logger.js';

const clients = new Set<Redis>();

/** Yangi ulanish (pub/sub, BullMQ uchun alohida ulanish kerak). */
export function createRedis(opts: RedisOptions = {}): Redis {
  const client = new Redis(env.REDIS_URL, { lazyConnect: false, ...opts });
  client.on('error', (err) => logger.error({ err }, 'redis xatosi'));
  clients.add(client);
  client.once('end', () => clients.delete(client));
  return client;
}

/** Asosiy buyruqlar ulanishi (kesh, sessiya, limitlar). */
export const redis = createRedis();

export async function closeAllRedis(): Promise<void> {
  await Promise.all(
    [...clients].map(async (c) => {
      try {
        await c.quit();
      } catch {
        c.disconnect();
      }
    }),
  );
  clients.clear();
}
