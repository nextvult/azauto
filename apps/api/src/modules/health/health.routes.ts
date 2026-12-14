import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';

async function check(fn: () => Promise<unknown>, timeoutMs = 2000): Promise<'ok' | 'error'> {
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      fn(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
      }),
    ]);
    return 'ok';
  } catch {
    return 'error';
  } finally {
    clearTimeout(timer);
  }
}

/** GET /api/v1/health — load balancer uchun: `{ status, db, redis }`. */
export const healthRouter = Router();
healthRouter.get('/', async (_req, res) => {
  const [db, cache] = await Promise.all([
    check(() => prisma.$queryRaw`SELECT 1`),
    check(() => redis.ping()),
  ]);
  const ok = db === 'ok' && cache === 'ok';
  res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'error', db, redis: cache });
});
