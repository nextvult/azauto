import { afterAll, beforeEach, vi } from 'vitest';
import { prisma, queryStats } from '../src/lib/prisma.js';
import { closeQueues } from '../src/lib/queue.js';
import { closeAllRedis, redis } from '../src/lib/redis.js';
import { settingsStore } from '../src/modules/settings/settings.service.js';

/** Har test oldidan: bazadagi jadvallar va Redis (test bazasi) tozalanadi. */
beforeEach(async () => {
  vi.useRealTimers();
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "AuditLog", "Session", "Setting", "User" RESTART IDENTITY CASCADE',
  );
  await redis.flushdb();
  settingsStore.invalidateLocal();
  queryStats.count = 0;
});

afterAll(async () => {
  await closeQueues();
  await settingsStore.unsubscribe();
  await closeAllRedis();
  await prisma.$disconnect();
});
