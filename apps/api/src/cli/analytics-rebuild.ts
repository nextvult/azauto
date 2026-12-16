/**
 * `pnpm analytics:rebuild [--from YYYY-MM-DD --to YYYY-MM-DD]` (7.4.4): agregat jadvallarni qayta
 * hisoblash. Oraliqsiz — butun tarix. 7-modul migratsiyasidan keyin birinchi marta shu ishga
 * tushiriladi. Takror ishga tushirish xavfsiz.
 */
import { prisma } from '../lib/prisma.js';
import { closeAllRedis } from '../lib/redis.js';
import { rollupRebuild } from '../modules/analytics/rollup.js';

const args = process.argv.slice(2);
const opt = (n: string) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3);
};

try {
  const t = Date.now();
  const r = await rollupRebuild({ from: opt('from'), to: opt('to') });
  console.log(`Tayyor: ${r.from} — ${r.to}, ${r.days} kun, ${Date.now() - t} ms`);
} finally {
  await prisma.$disconnect();
  await closeAllRedis();
}
