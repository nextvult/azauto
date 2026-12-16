# apps/web — holat

Har sessiyada avval [`../../FRONTEND.md`](../../FRONTEND.md), keyin shu fayl o'qiladi.

## Hozir: F0–F6 maket dizaynida, jonli sinovdan o'tdi (2026-12-16)
F0 poydevor 2026-12-15 da tugadi, F1–F6 ni 14 feature agenti parallel yozdi va ikki Birlashtiruvchi `app/` qatlamida ulab chiqdi. 2026-12-16: hammasi birinchi marta haqiqiy brauzer (puppeteer + Chrome) va haqiqiy backend bilan sinaldi (10 sinovchi + 5 tuzatuvchi agent), kritik/yuqori xavfsizlik zaifligi topilmadi. Keyin foydalanuvchi HTML maketni (branch `Abdulloh`, `maket/`) yakuniy dizayn deb tasdiqladi va u real saytga o'tkazildi (8 dizayn agenti + rejachi); F13 kutilmadi. Dizayndan keyin yakuniy qayta sinov 4 agent (Yakun-1…4) bilan o'tkazildi. Jurnal: [`docs/sessiyalar/2026-12-15.md`](docs/sessiyalar/2026-12-15.md). Imzolar va ulash tartibi: [`src/SHARTNOMA.md`](src/SHARTNOMA.md).

Keyingi qadam foydalanuvchi aytguncha boshlanmaydi (CLAUDE.md: bosqich tugagach to'xtash).

## Bosqichlar

| № | Bosqich | Holat | Nima bor (qisqa) |
|---|---|---|---|
| F0 | Poydevor | tayyor, sinalgan | `lib`, `ui/` (maket tokenlari), i18n, `apiClient`, auth, query, realtime, avtosaqlash, Shell, test infratuzilmasi |
| F1 | 0-modul sahifalari | tayyor, sinalgan | `/login`, «Mening akkauntim», `/settings` (kompaniya, xavfsizlik, ro'yxatlar), xodimlar, aralashuvlar jurnali, audit jurnali |
| F2 | 1-modul: sozlamalar | tayyor, sinalgan | voronka bosqichlari, taqsimlash, lid manbalari va forma konstruktori, mijoz maydonlari; ochiq forma `/f/:slug` (alohida bundle) |
| F3 | 1-modul: savdo | tayyor, sinalgan | `/deals` kanban (HTML5 drag + menyu, optimistic, 409), `/deals/unsorted` (qabul qilish, tayinlash) |
| F4 | 1-modul: mijozlar | tayyor, sinalgan | `/clients` (tablar, virtual jadval, ommaviy amallar, eksport), savat, birlashtirish, mijoz kartasi (avtosaqlash) |
| F5 | 2-modul: suhbatlar | tayyor, sinalgan | `/inbox` + chat (tarix, optimistic yuborish, bir nechta fayl, ichki izoh, `@mention`, reply/forward, qoralama), presence, `/settings/templates` |
| F6 | 3-modul: vazifalar | tayyor, sinalgan | `/tasks`, vazifa oynalari, ommaviy vazifa, bildirishnomalar, menyu sanoqlari, ovoz, PWA va Web Push (kod; haqiqiy push sinalmagan) |
| F7 | 4-modul: sotuv | backend kutilmoqda | buyurtmalar, to'lovlar, pochta hisoblash |
| F8–F12 | 5–9-modullar | backend kutilmoqda | xodimlar, katalog, ish stoli/analitika, avtoxabarlar, kanallar/AI/telefoniya |
| F13 | Dizayn | maket asosida bajarildi | `ui/` tokenlari va o'ramlari maketdan, feature CSS'lari maket ko'rinishida; E2E (Playwright) hali yo'q |

## Tekshiruv
Yakuniy tekshiruv (2026-12-16, yakuniy sinovdan keyin): `typecheck` toza; `lint` 0 xato (1 ogohlantirish: `useVirtualizer`, `NotificationsList`); `test` 113 fayl / 1228 test o'tdi; `i18n:check` 25 namespace teng (uz/ru); `build` o'tdi; `prettier --check` toza.
Bundle (gzip): asosiy ilova 178,0 KB (byudjet 200), ochiq forma 96,6 KB (byudjet 100: chegaraga yaqin), boshlang'ich CSS 9,6 KB (byudjet 12), ochiq forma CSS 6,2 KB (byudjet 8), eng katta lazy CSS 3,2 KB (byudjet 4); `pnpm size` CSS ni ham tekshiradi.

Yakuniy qayta sinov (Yakun-1…4, dizayndan keyin): ~250 element va oqim haqiqiy brauzerda; ~30 xato tuzatildi (asosiylari: summa o'zgargach «Sotildi» 409; chunk yuklanmasa oq ekran; chatda eski xabarlar yuklanganda siljish; karta tablari yashirin; `/clients` CLS 0,11 → 0; composer sakrashi 0,07 → 0,0004; `/settings` kompyuterda maketdagidek ikki ustun). Doska kartochkasi yengillashtirildi (element 1912 → 1668, 4G+CPU4× LCP ~920 → ~815 ms, TBT ~35 → ~17 ms). Tizim NOTE xabarlari (bo'lim almashishi, vazifa bajarilishi) backendda emoji bilan o'zbekcha saqlanadi: frontend tarjima qila olmaydi (BACKENDGA №49).

## Qanday ishga tushiriladi
```
export PATH=$HOME/.nvm/versions/node/v24.24.0/bin:$HOME/.local/bin:$PATH
scripts/dev-services.sh start
cp apps/api/.env.example apps/api/.env   # FILES_DIR, FILE_URL_SECRET, STORAGE_DRIVER ni to'ldiring
pnpm install && (cd apps/api && pnpm exec prisma migrate deploy)
pnpm db:seed && pnpm create-admin
pnpm dev                                  # API :3000
pnpm --filter @azauto/web dev             # Web :5173
```
Buyruqlar: `pnpm --filter @azauto/web typecheck | lint | test | i18n:check | build | size`; ildizdan `pnpm exec prettier --check apps/web`.

## Ochiq qoldiqlar
- **Tezlik (production, dizayndan oldin → keyin):** kirishdan doskagacha 194 → 202 ms; `/login` FCP 140 → 308 ms; `/clients/:id` LCP 192 → 536 ms; `/deals` 4G + CPU 4× LCP 544 → 1088 ms, TBT 9 → 111 ms; doska DOM 3024 → 5104 tugun; jami CSS 8 → 28 KB gzip. Doska sekin qurilmada dizayndan keyin ~2× sekinroq (DOM ko'p). Aylantirish hamma ro'yxatda 60 fps (p95 17 ms, CPU 4×).
- **Ochiq forma bundle'i** chegaraga yaqin (96,6 / 100 KB).
- **`ui/` da umumiy o'ramlar yo'q:** PageHeader, Section, Chip, Avatar feature'larda takror yozilgan (~5 KB CSS); har feature o'z `icons.tsx` ida (umumiysi `ui/icons.tsx`).
- Audit tafsiloti maketda oyna, kodda boshqacha; telefonda menyu drawer animatsiyasiz.
- **Maketda bor-u backendda yo'q funksiyalar QO'SHILMADI:** buyurtmalar tabi va tugmalari, AI tugmalari, kartochkada mashina / mas'ul avatari / «bosqichda N kun», o'ng panellar, qo'ng'iroq/SMS tugmalari, davomat, ovozli xabar.
- **Bo'sh slotlar:** mijoz kartasida `orders` va `headerActions` (4-modul), TopBar'da `order`, `attendance`, `systemStatus`.
- **Chatda qilinmagan:** yulduzcha, «Vazifa qilish», joylashuv/ovoz/stiker, chat ichida qidiruv, xabarni tahrirlash. Mijoz kartasida mas'ulni almashtirish yo'q. Fayl yuklashda foiz ko'rsatilmaydi.
- **`@dnd-kit` yo'q:** doskada HTML5 drag + klaviatura menyusi.
- Coverage chegarasi (`vitest.config.ts`) hali izohda. E2E (Playwright) yo'q.
- Backendga ochiq so'rovlar: [`BACKENDGA-SOROVLAR.md`](BACKENDGA-SOROVLAR.md) (52 band; №1 — javob sxemalari shared'da yo'q, feature'lar vaqtincha o'z turlarini yozgan). F7+ backend kutilmoqda.
- Lokal sinov muhiti: `azauto_dev` bazasida `T1…T10`, `D8`, `F1…F5`, `Y1…Y3` belgili sinov mijozlari va `sinov-*` xodimlari qolgan (parol `Sinov-Parol-2026`); sinov admini `admin`. Tozalash kerak bo'lsa shularni o'chiring.

## Sinalmagan
Quyidagilar haqiqiy muhit talab qiladi va tekshirilmagan:
- haqiqiy Web Push va PWA o'rnatish (HTTPS + haqiqiy qurilma kerak);
- haqiqiy iOS/Android (klaviatura, safe-area); telefon ko'rinishlari faqat brauzerda 390/320 px kenglikda ko'rilgan;
- login limiti (429);
- nginx sarlavhalari (CSP production'da meta orqali sinalgan, nginx tomoni emas);
- ekran o'qish dasturi (a11y faqat avtomatik tekshiruv va qo'lda klaviatura bilan);
- Firefox va Safari (faqat Chrome);
- «Eskilar» ustuni;
- telefoniya turidagi aralashuv;
- server 5xx holatlari;
- haqiqiy 15 daqiqalik token kutish (soatni surib sinalgan).

## Hal qilingan topilma
Majburiy yangilanish (`required`, 426) holatida `/auth/logout` va `/auth/refresh` endi bloklanmaydi (F1, `29c9665`). Sabab: aks holda eskirgan klient serverdagi sessiyani yopa olmasdi. Backend tomonida ham ozod qilish so'ralgan (BACKENDGA-SOROVLAR №5).

## TZ'da yozilmagan qarorlar (F.x «Qarorlar» ga ko'chirish uchun)
**F0:**
- Boot'da tarmoq xatosi (NETWORK/TIMEOUT/5xx): `anonymous` qilib chiqarilmaydi, 1→2→4→8→10 s oralig'ida qayta uriniladi (yoki `online` hodisasi).
- Login'dan keyin `GET /auth/me` chaqiriladi (login javobidagi `user` to'liq emas, №2).
- `/auth/logout` 401 siklga kirmaydi; xato bo'lsa ham mahalliy tozalash.
- Til tartibi: brauzerda saqlangan tanlov → `user.locale` → `company.defaultLocale` → `uz`.
- Ovoz standarti o'chiq (`storage.sound === true` bo'lsa chalinadi).
- `settings.updated`: ommaviy kalit (`company.*`, `clients.*`, `deals.lostReasons`, `vehicles.types`) → `settings.public`; qolgani → butun `settings`; `me` bekor qilinmaydi.
- Coalesce oynasi birinchi hodisadan boshlanadi (300 ms), keyingilar uzaytirmaydi.
- 409 dan keyin avtosaqlash qayta yuborganda yana 409 kelsa → `error` (cheksiz sikl yo'q).
- `useCustomFieldsQuery` `?all=true` bilan, key segmentdan mustaqil.
- Rol lint qoidasi faqat rol nomi literal'i bilan solishtirishni ushlaydi.

**F1–F6:**
- Kirgandan keyin har doim bosh sahifa `/deals` (manba 1.1), oldingi manzilga qaytarilmaydi.
- Sozlamalarda avtosaqlash yo'q (F.11.1): «Saqlash» faqat o'zgargan kalitlarni `version` bilan PATCH qiladi. Mijoz kartasida esa avtosaqlash bor (400 ms).
- «Yangi kelganlar»da qabul qilish (accept) optimistic emas: poyga bo'lishi mumkin (F.5.5). Doskada ko'chirish optimistic.
- Vazifani o'chirish yo'q (TZ shunday).
- TopBar sahifaning yagona `h1` i (`handle.title`); sahifalar takroriy sarlavha chizmaydi, ichki bo'limlar `h2`.
- «Sozlamalar» menyu punkti bo'limlardan istalgiga ruxsat bo'lsa ko'rinadi (`SETTINGS_ANY_OF`); ro'yxatda faqat ruxsat berilganlari.
- Push obunasi chiqishda serverdan DELETE qilinmaydi, faqat mahalliy obuna o'chadi; kirganda obuna serverga qayta yuboriladi.
- Service worker qo'lda yozilgan (`src/pwa/sw.ts`), workbox paketi qo'shilmagan; `/api` va `/socket.io` ushlanmaydi.
- Ochiq forma alohida kirish (`form.html`); productionda nginx `/f/*` ni unga beradi (`location ^~ /f/ { try_files /form.html =404; }`, README).
- `page()` va `RouteHandle` `app/routePage.tsx` ga chiqarilgan: feature `routes.tsx` lari aylanma import (TDZ)siz foydalanadi.
- Feature'lararo ulanish faqat `app/` qatlamida, lazy `import()` va slot registrlari bilan.
- TZ bilan vazifa ziddiyatida TZ ustun.
- Tarmoq xatosida chatdagi xabar `Idempotency-Key` bilan qayta yuboriladi (ikki marta tushmaydi).

**Dizayn (2026-12-16):**
1. HTML maket yakuniy dizayn, F13 kutilmadi (foydalanuvchi qarori).
2. Telefonda menyu ochiladigan panel (drawer): TZ F.12.6 / F.14.4 va maket ikonka ustunini aytadi, lekin chatga joy qolishi uchun drawer tanlandi (yuqori panel 191 → 53 px).
3. «Aralashuvlar jurnali» (`/settings/interventions`, `GET /interventions`) va «Audit jurnali» (`/settings/audit`) ikki alohida sahifa; tz/12:451 bittaga qo'shgan.
4. «Yangi kelganlar» menyu sanog'i vaqtincha `GET /deals/board` dagi `unsortedCount` dan (backend `/badges` kaliti kelguncha, №44).
5. `/settings` kompyuterda birinchi ruxsatli bo'limga yo'naltiradi (maket), telefonda bo'limlar ro'yxati.
6. Standart tema o'zgarmadi: kodda qorong'i (TZ F.12.2), maket yorug'.
7. Shrift tizim steki (Inter fayli qo'shilmadi).
8. Brend: `--color-accent` bitta token; nom va logotip sozlamadan, kirishdan oldin `VITE_APP_NAME`.
9. Maydon chegarasi kontrasti uchun maketdan chetga: `--color-border-control`.
10. Vazifalar sahifasi ustunli doska emas, maketdagidek ustma-ust guruhlar.
11. Maketda bor-u backendda yo'q funksiyalar qo'shilmadi (ro'yxat «Ochiq qoldiqlar» da).

**Jonli sinovda topilib tuzatilgan asosiy xatolar** (to'liq: commit xabarlari `e2677e4`, `cd8044d`): sozlamalar va vazifa tahririda jim ustidan yozish; kartada yolg'on «boshqa xodim o'zgartirdi»; suhbatlar sahifasi ekranga sig'masdi; bir nechta fayl yuborilmasdi; ochiq formada tez bosishda bir nechta ariza; summa o'zgargach «Sotildi» 409; chunk yuklanmasa oq ekran; pending o'zgarishlar boshqa xodimga o'tishi; CSP yo'qligi; source map ochiq; soat farqida refresh bo'roni.

## Poydevor qarorlari
- Import alias `@/` = `src/`.
- Qatlamlar `lib, ui, i18n ← api, auth ← realtime, pwa ← app ← features`: mahalliy ESLint qoidasi `azauto/boundaries`; lazy `import()` cheklanmaydi; testlar ozod; feature test yordamchilari (`testing/`, `test-utils.ts`, `testUtils.ts`) `@/test` ni import qila oladi. Istisno: `src/lib/infinite.ts` → `@/api/*` (F.5.4).
- Rol taqiqi: rol nomi literal'i bilan solishtirish yo'q (`stage.role === 'NEW'` ruxsat).
- `queryKey: [...]` faqat `**/keys.ts` da.
- msw 3: `server.listen({ onUnhandledFrame: 'error' })`.
- Javob sxemalari shared'da yo'q: `src/test/contracts.ts` va feature `types.ts` (№1).
- `resetAppState()` modullarning `resetForTests()` ini avtomatik chaqiradi.
- `toast.*(matn)` — tarjima qilingan matn; `Field` bola elementga `id/aria-*` ni o'zi beradi.
- Paket versiyalari aniq qotirilgan (`^` siz); `pnpm-workspace.yaml` dagi `minimumReleaseAge` tufayli i18next, @hookform/resolvers, vite, msw bir pog'ona eski.

## Jonli sinov natijalari
- 2026-12-16, haqiqiy brauzer (puppeteer + Chrome) va haqiqiy backend: 10 sinovchi (kirish/qobiq, doska, suhbatlar, tezlik/PWA, xavfsizlik, sozlamalar, mijozlar, vazifalar/bildirishnomalar, SEO/a11y/ochiq forma, bo'limlararo oqimlar) + 5 tuzatuvchi. Kritik/yuqori xavfsizlik zaifligi topilmadi; backendga ijobiy tasdiqlar `BACKENDGA-SOROVLAR.md` oxirida.
- Dizayndan keyin yakuniy qayta sinov: 4 agent (Yakun-1…4); tezlik raqamlari «Ochiq qoldiqlar» da.
- Sinalmagan narsalar yuqorida «Sinalmagan» bo'limida.

## Keyingi qadam
1. Foydalanuvchi aytgandan keyin: ochiq qoldiqlarni yopish (doska DOM, `ui/` umumiy o'ramlari) yoki backend F7 tayyor bo'lsa F7 (retsept `src/SHARTNOMA.md` oxirida).
2. Backend sessiyasi `BACKENDGA-SOROVLAR.md` №39–52 ni ko'rib chiqadi.
3. Haqiqiy qurilma/HTTPS da PWA va push, nginx sarlavhalari sinovi (deploy paytida).
