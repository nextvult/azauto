import { afterAll, beforeEach, vi } from 'vitest';
import { prisma, queryStats } from '../src/lib/prisma.js';
import { closeQueues } from '../src/lib/queue.js';
import { closeAllRedis, redis } from '../src/lib/redis.js';
import { settingsStore } from '../src/modules/settings/settings.service.js';

let tables: string | null = null;

/** Har test oldidan: bazadagi hamma jadvallar va Redis (test bazasi) tozalanadi. */
beforeEach(async () => {
  vi.useRealTimers();
  if (!tables) {
    const rows = await prisma.$queryRaw<Array<{ tablename: string }>>`
      SELECT tablename FROM pg_tables
      WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
    tables = rows.map((r) => `"${r.tablename}"`).join(', ');
  }
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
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
