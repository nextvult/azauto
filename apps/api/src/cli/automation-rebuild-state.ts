/**
 * `pnpm automation:rebuild-state` (6.4.11): `AutomationClientState` proyeksiyasini hamma mijozlar
 * uchun 2-modul `getConversationState` dan quradi (yangi o'rnatish, import yoki zaxiradan
 * tiklashdan keyin). Takror ishga tushirish xavfsiz: faqat yangiroq qiymatlar yoziladi.
 */
import { prisma } from '../lib/prisma.js';
import { closeAllRedis } from '../lib/redis.js';
import { reconcileActiveClients } from '../modules/automation/rules/state_reconcile.rule.js';

async function main() {
  const r = await reconcileActiveClients(null);
  console.log(`Tayyor: ${r.scanned} ta mijoz ko'rildi, ${r.fixed} tasi tuzatildi.`);
}

try {
  await main();
} finally {
  await prisma.$disconnect();
  await closeAllRedis();
}
