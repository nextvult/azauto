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
import { testChannelEnabled } from '../src/config/env.js';
import { upsertVehicleModels } from '../src/modules/clients/clients.service.js';
import { ensureTestChannel } from '../src/modules/conversations/accounts.service.js';
import { ensureDefaultTemplates } from '../src/modules/conversations/templates.service.js';
import { ensureDefaultStages } from '../src/modules/pipeline/pipeline.service.js';
import { ensureDefaultWarehouse } from '../src/modules/sales/catalog.service.js';
import { updateSettings } from '../src/modules/settings/settings.service.js';
// --- 8-modul ---
import { ensureCodeTypes } from '../src/modules/catalog/codeTypes.service.js';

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

/**
 * 2-modul (2.12.6): boshlang'ich tayyor javoblar — umumiy matnlar, admin o'zgartiradi.
 * Jadval bo'sh bo'lsagina yoziladi. SMS shablonlari `[SMS]` kanaliga.
 */
const TEMPLATES = [
  {
    command: 'salom',
    name: 'Salomlashish',
    textUz: 'Assalomu alaykum, {client}! Sizga qanday yordam bera olaman?',
    textRu: 'Здравствуйте, {client}! Чем могу помочь?',
  },
  {
    command: 'avto',
    name: "Mashina so'rash",
    textUz: '{client}, mashinangiz modeli va yilini yozib yuboring, iltimos.',
    textRu: '{client}, напишите, пожалуйста, модель и год вашего автомобиля.',
  },
  {
    command: 'manzil',
    name: 'Manzil',
    textUz: 'Manzilimiz: ... . Ish vaqti: 09:00–20:00.',
    textRu: 'Наш адрес: ... . Время работы: 09:00–20:00.',
  },
  {
    command: 'qayta',
    name: "Qayta bog'lanish",
    textUz: "{client}, ma'lumotni aniqlab, sizga qayta yozaman.",
    textRu: '{client}, уточню информацию и напишу вам.',
  },
  {
    command: 'tayyor',
    name: 'Buyurtma tayyor (SMS)',
    textUz: 'Buyurtmangiz {buyurtma} tayyor. Rahmat!',
    textRu: 'Ваш заказ {buyurtma} готов. Спасибо!',
    channels: ['SMS' as const],
  },
  {
    command: 'yetkazish',
    name: 'Yetkazish (SMS)',
    textUz: "Buyurtmangiz {buyurtma} yo'lda.",
    textRu: 'Ваш заказ {buyurtma} в пути.',
    channels: ['SMS' as const],
  },
  {
    command: 'javobsiz',
    name: 'Javob bermadi (SMS)',
    textUz: "Sizga qo'ng'iroq qildik, javob bo'lmadi. Qulay vaqtda qayta qo'ng'iroq qiling.",
    textRu: 'Мы звонили вам, но не дозвонились. Перезвоните в удобное время.',
    channels: ['SMS' as const],
  },
  {
    command: 'almashtirish',
    name: 'Almashtirish (SMS)',
    textUz: 'Almashtirish uchun mahsulotni chek bilan olib keling.',
    textRu: 'Для обмена принесите товар с чеком.',
    channels: ['SMS' as const],
  },
  {
    command: 'rahmat',
    name: 'Rahmat (SMS)',
    textUz: 'Xaridingiz uchun rahmat, {client}!',
    textRu: 'Спасибо за покупку, {client}!',
    channels: ['SMS' as const],
  },
  {
    command: 'telegramyoq',
    name: "Telegram'da topilmadi (SMS)",
    textUz: "Telegram'da sizni topa olmadik. Bizga yozing: ...",
    textRu: 'Не нашли вас в Telegram. Напишите нам: ...',
    channels: ['SMS' as const],
  },
  {
    command: 'qarz',
    name: 'Qarz (SMS)',
    textUz: 'Hurmatli {client}, qarzingiz: {qarz}.',
    textRu: 'Уважаемый {client}, ваш долг: {qarz}.',
    channels: ['SMS' as const],
  },
];

async function seedConversations() {
  const n = await ensureDefaultTemplates(TEMPLATES);
  console.log(`Tayyor javoblar: +${n}.`);
  if (testChannelEnabled) {
    const acc = await ensureTestChannel();
    console.log(`TEST kanali akkauntlari: ${Object.keys(acc).join(', ')}.`);
  }
}

/** 4.5.1.1: ombor bo'lmasa bitta `MAIN` «Asosiy ombor» (ikkala segment uchun standart). */
async function seedSales() {
  const w = await ensureDefaultWarehouse();
  console.log(`Standart ombor: ${w.id}.`);
}

async function main() {
  await seedCrm();
  await seedConversations();
  await seedSales();
  // --- 8-modul --- (8.9.2): umumiy `FMSI` kod turi (jadval bo'sh bo'lsa).
  await ensureCodeTypes();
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
