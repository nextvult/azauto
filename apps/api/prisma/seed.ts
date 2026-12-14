/**
 * Boshlang'ich sozlamalar (A.8 `pnpm db:seed`). Standart qiymatlar kodda (registr), bazaga faqat
 * mijozga xos qiymat yoziladi. Fayl: `SEED_SETTINGS_FILE` (standart `prisma/seed.settings.json`),
 * ko'rinishi: `{ "company.name": "AzAuto", "company.timezone": "Asia/Tashkent" }`.
 * Kalitlar registr bo'yicha tekshiriladi. Takror ishga tushirish xavfsiz.
 */
import { existsSync, readFileSync } from 'node:fs';
import { SETTINGS_REGISTRY, isSettingKey } from '@azauto/shared';
import { prisma } from '../src/lib/prisma.js';
import { closeAllRedis } from '../src/lib/redis.js';
import { updateSettings } from '../src/modules/settings/settings.service.js';

const file = process.env.SEED_SETTINGS_FILE ?? 'prisma/seed.settings.json';

async function main() {
  if (!existsSync(file)) {
    console.log(
      `${file} yo'q — hamma sozlamalar standart qiymatda (${Object.keys(SETTINGS_REGISTRY).length} ta kalit).`,
    );
    return;
  }
  const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
  const items = Object.entries(raw).map(([key, value]) => {
    if (!isSettingKey(key)) throw new Error(`Noma'lum sozlama: ${key}`);
    return { key, scope: 'GLOBAL' as const, value };
  });
  if (!items.length) return;
  await updateSettings(items, { actorId: null });
  console.log(`Sozlamalar yozildi: ${items.map((i) => i.key).join(', ')}`);
}

try {
  await main();
} finally {
  await prisma.$disconnect();
  await closeAllRedis();
}
console.log('Birinchi admin: pnpm create-admin --login admin --name "Admin"');
