/**
 * `pnpm secrets:rotate` (9.2.2): hamma `Integration.secretsEnc` qiymatlarini joriy
 * `ENCRYPTION_KEY` (`ENCRYPTION_KEY_ID`) bilan qayta shifrlaydi. Eski kalitlar
 * `ENCRYPTION_KEYS_OLD` da turishi shart (o'qish uchun). Maxfiy qiymat chiqarilmaydi.
 */
import { prisma } from '../lib/prisma.js';
import { closeAllRedis } from '../lib/redis.js';
import { rotateAllSecrets } from '../modules/integrations/core/integrations.service.js';

try {
  const r = await rotateAllSecrets();
  console.log(`Qayta shifrlandi: ${r.rotated} / ${r.total}`);
} finally {
  await prisma.$disconnect();
  await closeAllRedis();
}
