/**
 * Zod sozlamasi — kirish nuqtalarida (`main.tsx`, `publicFormMain.tsx`) BIRINCHI import qilinadi.
 * `jitless`: zod obyekt sxemalari uchun `new Function` bilan tezkor parser yasamaydi. CSP'da
 * `unsafe-eval` yo'q — zod buni `new Function` sinovi bilan aniqlardi va brauzer CSP buzilishi
 * xabarini yozardi (zararsiz, lekin konsolni ifloslaydi). Qiymat sxema YARATILGANDA o'qiladi.
 *
 * Nega `z.config()` emas: zod boshlang'ich yuklanishda yo'q (lazy chunk'larda), uni bu yerda import
 * qilish asosiy ilova va ochiq forma bundle'iga ~4 KB qo'shadi (forma byudjetdan oshadi). Zod o'z
 * global sozlamasini `globalThis.__zod_globalConfig` da saqlaydi va yuklanganda mavjudini oladi
 * (`zod/v4/core/core.js`) — shu obyekt oldindan to'ldiriladi. `zodSetup.test.ts` zod yangilanganda
 * ham `config().jitless === true` ekanini tekshiradi.
 */
const g = globalThis as { __zod_globalConfig?: Record<string, unknown> };
g.__zod_globalConfig = { ...g.__zod_globalConfig, jitless: true };

export {};
