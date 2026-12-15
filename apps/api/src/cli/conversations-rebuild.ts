/**
 * `pnpm conversations:rebuild` (2.4.4): `Conversation` qatorlarini `Message`, `Client` va `Deal`dan
 * to'liq qayta hisoblash (import yoki zaxiradan tiklashdan keyin). Takror ishga tushirish xavfsiz.
 */
import { prisma, transaction } from '../lib/prisma.js';
import { closeAllRedis } from '../lib/redis.js';
import { recomputeConversation } from '../modules/conversations/append.js';

const BATCH = 500;

async function main() {
  let cursor: string | undefined;
  let n = 0;
  for (;;) {
    const ids = await prisma.client.findMany({
      where: cursor ? { id: { gt: cursor } } : {},
      select: { id: true },
      orderBy: { id: 'asc' },
      take: BATCH,
    });
    if (!ids.length) break;
    for (const { id } of ids) {
      await transaction((tx) => recomputeConversation(id, tx));
      n++;
    }
    cursor = ids.at(-1)!.id;
    console.log(`… ${n} ta mijoz`);
  }
  console.log(`Tayyor: ${n} ta mijozning suhbat qatori qayta hisoblandi.`);
}

try {
  await main();
} finally {
  await prisma.$disconnect();
  await closeAllRedis();
}
