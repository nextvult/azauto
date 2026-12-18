import { logger } from './lib/logger.js';
import { prisma } from './lib/prisma.js';
import { closeQueues } from './lib/queue.js';
import { closeAllRedis } from './lib/redis.js';
import { useSocketEmitter } from './lib/socket.js';
import { startTgRunner } from './modules/integrations/telegram/mtproto/index.js';
import { registerListeners } from './modules/listeners.js';
import { settingsStore } from './modules/settings/settings.service.js';

/**
 * 9-modul `tg-worker` (9.5.2): Telegram akkauntlarining doimiy MTProto ulanishlari.
 * Oddiy worker'dan alohida, chunki uzoq yashaydigan ulanishlar ish navbatiga mos emas.
 * Bir nechta nusxa ishga tushirilsa raqamlar Redis lock bilan taqsimlanadi.
 */
registerListeners();
useSocketEmitter();
await settingsStore.subscribe();

const tg = startTgRunner();
logger.info('tg-worker ishga tushdi');

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, "tg-worker to'xtayapti");
  await tg.stop();
  await closeQueues();
  await settingsStore.unsubscribe();
  await closeAllRedis();
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
