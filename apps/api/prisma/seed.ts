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
import { upsertVehicleModels } from '../src/modules/clients/clients.service.js';
import { ensureDefaultStages } from '../src/modules/pipeline/pipeline.service.js';
import { updateSettings } from '../src/modules/settings/settings.service.js';

const file = process.env.SEED_SETTINGS_FILE ?? 'prisma/seed.settings.json';

/** 1-modul (1.3.6, 1.4.4): standart voronka bosqichlari va mashina modellari ma'lumotnomasi. */
const VEHICLE_MODELS: Array<[string, string]> = [
  ['Chevrolet', 'Cobalt'],
  ['Chevrolet', 'Nexia 3'],
  ['Chevrolet', 'Lacetti'],
  ['Chevrolet', 'Gentra'],
  ['Chevrolet', 'Spark'],
  ['Chevrolet', 'Malibu'],
  ['Chevrolet', 'Malibu 2'],
  ['Chevrolet', 'Captiva'],
  ['Chevrolet', 'Tracker'],
  ['Chevrolet', 'Onix'],
  ['Chevrolet', 'Equinox'],
  ['Chevrolet', 'Damas'],
  ['Chevrolet', 'Labo'],
  ['Daewoo', 'Nexia'],
  ['Daewoo', 'Matiz'],
  ['Kia', 'K5'],
  ['Kia', 'Sportage'],
  ['Hyundai', 'Elantra'],
  ['Hyundai', 'Sonata'],
  ['Hyundai', 'Tucson'],
  ['Toyota', 'Camry'],
  ['BYD', 'Song Plus'],
  ['BYD', 'Chazor'],
];

async function seedCrm() {
  await ensureDefaultStages();
  const r = await upsertVehicleModels(VEHICLE_MODELS.map(([make, model]) => ({ make, model })));
  console.log(
    `Voronka bosqichlari tayyor; mashina modellari: +${r.created}, yangilandi ${r.updated}.`,
  );
}

async function main() {
  await seedCrm();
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
