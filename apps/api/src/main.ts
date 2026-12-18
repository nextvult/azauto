import { createServer } from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { prisma } from './lib/prisma.js';
import { closeQueues } from './lib/queue.js';
import { closeAllRedis } from './lib/redis.js';
import { closeSocket, initSocket } from './lib/socket.js';
import { resolveSegment } from './modules/auth/segment.js';
import { authenticateAccessToken } from './modules/auth/session.service.js';
import { registerListeners } from './modules/listeners.js';
import { settingsStore } from './modules/settings/settings.service.js';
// --- 5-modul ---
import { scheduleCache } from './modules/staff/schedule.cache.js';
// --- 7-modul ---
import { startWatchdog } from './modules/monitor/monitor.service.js';

registerListeners();
await settingsStore.subscribe();
await scheduleCache.subscribe(); // --- 5-modul --- jadval keshi invalidatsiyasi (5.5.2)

const app = createApp();
const server = createServer(app);

initSocket(server, {
  corsOrigins: env.WEB_ORIGIN,
  authenticate: async (token, segment) => {
    const actor = await authenticateAccessToken(token, segment, { ip: '', requestId: 'socket' });
    return {
      userId: actor.userId,
      sessionId: actor.sessionId,
      role: actor.role,
      segment: actor.segment,
      permissions: actor.permissions,
    };
  },
  resolveSegment: async (identity, requested) => {
    if (!identity.permissions.has('segment.switch')) return null;
    const seg = await resolveSegment(identity.role, identity.permissions, requested);
    return seg === requested ? seg : null;
  },
});

// --- 7-modul (7.7.4): worker o'lganini API sezadi ---
const stopWatchdog = startWatchdog();

server.listen(env.PORT, () => {
  logger.info({ port: env.PORT, version: env.APP_VERSION }, 'API ishga tushdi');
});

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, "API to'xtatilmoqda");
  const force = setTimeout(() => process.exit(1), 10_000);
  force.unref();
  stopWatchdog();
  await closeSocket(); // http serverni ham yopadi
  await settingsStore.unsubscribe();
  await scheduleCache.unsubscribe(); // --- 5-modul ---
  await closeQueues();
  await closeAllRedis();
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
