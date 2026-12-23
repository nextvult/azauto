# apps/web — holat

Har sessiyada avval [`../../FRONTEND.md`](../../FRONTEND.md), keyin shu fayl o'qiladi.

## Hozir: F7 (4-modul: sotuv) tugadi — buyurtmalar va to'lovlar haqiqiy API'da (2026-12-18)

Loyiha egasi 18.12 da `FRONTEND.md` boshida yozdi: backendda 0–8-modullar tayyor, namuna (`demo.ts`) sahifalarni haqiqiy API'ga ulash mumkin; buyurtmadagi kuryer maydonlari olib tashlanadi. `origin/miraziz` yana merge qilindi (`bb317a8`). `main` ga tegilmaydi (birlashtirishni Miraziz qiladi).

**F7 (Quruvchi-F7A, F7B, F7C, Birlashtiruvchi-F7):**
- `features/orders`: ro'yxat (kursor, sanoqlar, qidiruv), buyurtma oynasi (tugmalar server `can` bo'yicha), yaratish (`preview` + `Idempotency-Key`), «Mijozga berildi», bekor qilish (sabab majburiy), online to'lov havolasi, optom (bosqichlar, «Tayyor» oynasi, nasiya to'lovi va void, doska `/orders?view=board`, «Ro'yxatni qo'yish»), mijoz kartasida «Xaridlar» (`GET /clients/:id/purchases`, `orders` sloti). `demo.ts`, `CourierDialog`, yetkazish bloki, 5 bosqichli usta olib tashlandi.
- `features/payments`: `GET /receipts` (kursor; `status` va `match` ikki alohida filtr, summa filtri), bog'lash/uzish, tasdiqlash/bekor qilish, «Chekni topish». Backendda yo'q narsalar (statistika plitkalari, «Manba» filtri, chip sanoqlari, soxta chek rasmi) olib tashlandi. Sahifa ruxsati `receipts.manage`.
- Umumiy: orders va payments realtime ro'yxatga olindi (`order.wholesale_stage_changed` qo'shildi), 4-modul xato kodlari umumiy `errors.json` da.
- **`/products` («Tovar bazasi») ULANMADI:** TZ F.8.2 va manba 3.1 menyusida bunday sahifa yo'q — namuna bilan turibdi, loyiha egasiga savol yozilgan.

**Qarorlar (F7):**
1. «Yangi buyurtma» bitta oyna (manba 04, 2.2), segment joriy `ctx` dan (F.9); qoralama segment bilan saqlanadi.
2. Jonli xulosa: server `preview` yangi bo'lsa shu, aks holda o'sha formula bilan ekrandagi hisob. Pul `bigint` tiyinda, ROUND_HALF_UP.
3. «Yuborilmadi» qayta yuborish faqat oyna ochiq turganda (fon navbati yo'q).
4. Optom doskasi alohida marshrut emas: `/orders?view=board`.
5. «Mijozga berildi» faqat `{ version }` yuboradi; `PATCH /orders/:id` (izoh, mashina tahriri) qilinmadi.
6. To'lovlar: amallar optimistic emas (F.5.5 ro'yxatida yo'q); mijoz nomi bosilsa `q` bo'yicha suziladi (API'da `clientId` filtri yo'q); `isSuccessful=false` chekda ham «Tasdiqlash» bor (TZ taqiqlamaydi).
7. «Mijozga chatda yuborish» matnni buferga ko'chiradi, xodim o'zi yuboradi (TZ 4.10.3).

**F7 dan qolgan (TZ'da bor, qilinmagan):** «Xaridlar»dagi takliflarni «Buyurtmaga o'tkazish»; «+ Sotuv summasini kiritish»; mijoz kartasi `headerActions` sloti (Prays, Tovarlar, + Buyurtma); doskada bitta ustunni sahifalash (`board/:stage`); AI bilan ro'yxatni tushunish (9-modul); chek rasmi (backend javobida URL yo'q).

**Sinalmagan:** «Payme/Click ulanmagan» holati haqiqiy backendda (dev'da TEST provayderi ulangan — faqat mock bilan); 409 haqiqiy backendda (faqat MSW).

**Tekshiruv (2026-12-18, asosiy sessiya qayta o'tkazdi):** `typecheck` toza; `lint` 0 xato (1 eski ogohlantirish); `test` 156 fayl / 1578 test; `i18n:check` 33 namespace; `prettier` toza; `build` o'tdi; `size`: ilova 192,2/200 KB, CSS 11,9/12, ochiq forma 97,5/100, forma CSS 5,3/8, eng katta lazy CSS 3,9/4. Brauzerda (agentlar; haqiqiy backend, 1440 va 390, uch rol, ru, qorong'i): F7 oqimlari o'tdi, ikki oynada jonli yangilanish ishlaydi.

**Lokal sinov ma'lumoti (`azauto_dev`, «F7» belgili):** ombor «F7 sinov ombori», tovarlar `F7-TOL-1`, `F7-001`, `F7-002`, kurs 12650, mijozlar «F7 To'lov Mijoz», «F7 Buyurtmasiz Mijoz», «F7 Optom Mijoz», buyurtmalar Z1–Z10, 6 chek.

**Keyingi qadam (foydalanuvchi aytgach):** F8 (5-modul: xodimlar, davomat, oylik) → F10 (7-modul: ish stoli, analitika, qidiruv, zaxira, tizim holati) → F11 (6-modul). Saytni soddalashtirish taklifi `BACKENDGA-SOROVLAR.md` da — loyiha egasi javobini kutadi.

## Oldingi: backendning yangi holatiga moslandi (2026-12-18)

`origin/miraziz` merge qilindi (`85c7e2c`; to'qnashuv faqat `pnpm-lock.yaml`, 2-bo'lim 4-qoida bo'yicha). Backendda endi 0–5, 7, 8 (faqat mobil do'kon) modullar bor.

**Moslash (Moslovchi):** backend `MASTER`/`COURIER` rollarini va `canAccessCrm` ni olib tashlagani uchun merge'dan keyin typecheck (11), lint (1) va 10 test yiqildi. Frontenddan olib tashlandi: shu ikki rol, `canAccessCrm`, `AUTH_NO_CRM_ACCESS` ishlovi, usta va kuryer oyligi hamda davomati (bot orqali «Keldim»), «Usta va kuryer» guruhi, `DELIVERY_*`/`COURIER_INACTIVE`/`MASTER_WORK_PENDING` bildirishnomalari, `delivery.*`/`courier.*`/`master_work.*` socket hodisalari (tz/12 F.16.16). Oylik namunasida 6 xodim (fond $2984.37), `SalaryCalc` da `kind` yo'q; davomat usullari 3 ta (Wi‑Fi, GPS, qo'lda).

**Ochiq (loyiha egasi qarori):** buyurtmadagi «Kuryerga berish» oynasi va kuryer/zona maydonlari saqlandi, lekin backend `Order` sxemasida ular yo'q (tz/06 4.25, 48-qaror) — `BACKENDGA-SOROVLAR.md` oxirida.

**F7 va keyingilari BOSHLANMAGAN:** `FRONTEND.md` boshidagi xabar bo'yicha `main` ga birlashtirish tugaguncha yangi bosqich ochilmaydi; birlashtirishni Miraziz qiladi. Abdulloh `main` ga tegmaydi. Ochilgach tartib: F7 (4-modul) → F8 (5) → F10 (7); F11 (6) va F12 (9) backend tayyor bo'lgach.

**Tekshiruv (2026-12-18, asosiy sessiya qayta o'tkazdi):** `typecheck` toza; `lint` 0 xato (1 eski ogohlantirish — `useVirtualizer`); `test` 151 fayl / 1563 test; `i18n:check` 33 namespace; `prettier` toza. Agent hisobotidan: `build` o'tdi; `size`: ilova 192,0/200 KB, CSS 11,9/12, ochiq forma 97,5/100, forma CSS 5,3/8, eng katta lazy CSS 3,9/4. `settings/lists.test` fokus testi bir marta yiqilgan (beqaror).

**Eslatma:** `Abdulloh` (katta harfli) branchi 2026-12-18 da foydalanuvchi buyrug'i bilan o'chirildi — maket asl nusxasi (`maket/`) endi GitHub'da yo'q; pastdagi `git archive origin/Abdulloh maket` ishlamaydi.

## Oldingi: to'liq sinov o'tkazildi va topilgan xatolar tuzatildi (2026-12-16, tun)

Foydalanuvchi topshirig'i: (1) silliqlik ✔; (2) qolgan ishlar ✔; (3) agentlar bilan har element sinovi ✔; (4) topilgan xatolarni tuzatish ✔; (5) chuqur audit — **foydalanuvchi bekor qildi** («chuqur audit zarur emas»; xavfsizlik qismi oldin bajarilgan).

**Sinov (Sinov2 A–G):** 7 sinovchi, 96 topilma (kritik 0, yuqori 10). Sahifa buzilishi va xom tarjima kaliti topilmadi. Hisobotlar sessiya scratchpad'ida edi (saqlanmaydi); mazmuni shu bo'limda va `BACKENDGA-SOROVLAR.md` da.

**Tuzatish (Tuzat-A…G, Tuzat-UI):**
- `ui/`: `Menu` body'ga portal (`ui/placement.ts`; sabab — `.ui-reveal` animatsiyasi `both` → `backwards`); Dialog/Drawer `dirty` + `closeRef` (Esc/fon/× avval «O'zgarishlar saqlanmagan» so'raydi) — hamma formali oynaga ulangan; yopilayotgan fon bosishni yutadi; fokus zaxirasi; Tab menyuni yopadi.
- `app/`: global qidiruv ishlaydi (`app/layout/{useGlobalSearch.ts,globalSearch.tsx,keys.ts}` — sahifalar + mijozlar, combobox); tema Yorug'/Qorong'i/Tizim; ≤1100px da chap menyu ikonka ustuniga yig'iladi (`useIsNarrow`); 403 sahifada «Bosh sahifaga»/«Orqaga»; `index.html` statik splash; yo'l satrida takror nom bitta; davomat bloki «Namuna» deb belgilangan, kun davomida saqlanadi; chiqishda buyurtma qoralamasi o'chadi; CSP `style-src 'self'` (X-5 yopildi); `lib/format.formatDayMonth`, `lib/autosave.autosaveFailureKind`.
- deals: «Eskilar» yig'iladigan bo'lim; summa `1 250 000,50` (`normalizeMoneyInput`); doska fokusda va 60 s da qayta so'raladi (socket hodisasi yo'q — backend so'rovi); ikki marta submit bloki.
- clients: telefon tozalansa PATCH ketmaydi (o'chirish faqat ✕); telefon bo'lagi qidiruvi; birlashtirilgan/savatdagi karta havolasi; `card/historyFormat.ts`; `?open=chat`; 5xx ≠ «Aloqa yo'q».
- conversations: uzun suhbat pastdan ochiladi; qoralama F5 oldidan saqlanadi; tor kenglikda tugmalar ikonkaga yig'iladi; «Suhbat topilmadi» holati.
- tasks/auth: ochiq aloqa vazifasi bo'lsa ogohlantirish va mavjud matn/mas'ul formaga qo'yiladi (backend D-03 ni chetlab o'tadi); qator so'nishi (`useLeavingItems`); bo'sh qidiruv holati; filtr tarixi; login xatosi til bilan tarjima; `AUTH_NO_CRM_ACCESS` matni tayyor.
- sozlamalar: audit tafsiloti o'qiladigan (`audit/diff.ts`), «Obyekt»da nom; xodimlar jadvalida yopishqoq «Amallar»; o'z roli/faolligi o'chiq; sozlama qidiruvida Enter/strelkalar; ro'yxatlarda «Standartga qaytarish».
- orders/payments/delivery/postCalc: hisob-kitob va qoralama tuzatishlari (21 dan 19).
- catalog/products/staff/payroll/analytics/control: namuna filtrga deterministik javob beradi (`buildAnalyticsReport`, `buildControlReport`, invariant testlar); qo'lda davomat hisobi (`payroll/attendance.ts`); CSV import brauzerda (`products/importCsv.ts`); ustun bo'yicha saralash; yolg'on «muvaffaqiyat» xabarlari olib tashlandi.

**Qoldiqlar bosqichi (2026-12-16/17 tun; Qoldiq-1, Qoldiq-2, Barqaror):**
- **Uch sahifa foydalanuvchi buyrug'i bilan BUTUNLAY olib tashlandi:** «Katalog (FMSI)» (`/catalog`), «Pochta hisoblash» (`/post`), «Kuryer va usta» (`/delivery`) — `features/{catalog,postCalc,delivery}`, i18n, marshrutlar, menyu, testlar. Eski manzillar → «Sahifa topilmadi». Chap menyu 13 → 11 band; i18n 36 → 33 namespace. «Tovar bazasi» (`/products`) endi menyuda alohida band (oldin Katalog tabi edi). Buyurtmaning o'zidagi kuryer/yetkazish maydonlari SAQLANDI. `DELIVERY_*` bildirishnomalari `/orders` ga olib boradi; `COURIER_INACTIVE`, `MASTER_WORK_PENDING` havolasiz. `orders.deliver` ruxsat kaliti endi frontendda ishlatilmaydi. Pastdagi eski bo'limlarda bu sahifalar tilga olingan joylar — tarix.
- G-12: `ui/Toaster` pastki panelni (Dialog/Drawer footeri, `data-toast-avoid`) o'lchab, toastni uning ustiga ko'taradi.
- Shartli mount qilingan oynalar (`{open && <Dialog/>}`) hamma joyda `open` prop + `usePresence` ga o'tkazildi (chiqish animatsiyasi, ostiga bosish tushmaydi).
- B-15: suhbat `read` so'rovi bitta ketadi (`conversations/chat/readThrottle.ts`, mijoz bo'yicha modul darajasida).
- Suhbat tablari bir qatorda (sig'masa yonga suriladi); 320px da chat tugmalari sig'adi.
- `src/zodSetup.ts` — zod `jitless` (CSP'da `eval` xabari yo'q; `z.config` importi bundle'ni oshirgani uchun global orqali).
- Beqaror testlar ildizdan tuzatildi: sabab — `RouterProvider` DOMni transition bilan yangilaydi, testlar eski elementni ushlab qolardi (OrdersPage F-04, settings sections). 403 sarlavhasi `useLayoutEffect` ga o'tdi (bir kadr eski nom chiqardi — kichik ilova xatosi).
- «Eskilar» o'zi yopilishi: 26 urinishda takrorlanmadi, kodda sabab yo'q — dev HMR deb baholandi.

**Mustaqil qayta sinov (2026-12-17 tun, Qayta-sinov):** A–J hammasi O'TDI — 90 sahifa × 2 o'lcham (1440, 390) + 12 sozlama bo'limi: sahifa xatosi 0, konsol xatosi 0, xom tarjima kaliti 0, yonga surilish 0, tarmoq 4xx/5xx 0; o'chirilgan uch sahifaga havola qolmagan; menyu joyi, Dialog himoyasi, global qidiruv, mijoz kartasi (`read` 1 ta), suhbatlar (390 va 320), qorong'i + ru, planshet 900px, operator roli. Jiddiy xato yo'q; global qidiruv bo'yicha 2 ta past topilma keyin tuzatildi (Enter birinchi natijani ochadi; bo'shliqli telefon bo'lagi topiladi — `lib/searchTerm.ts`). Cheklov: 390 da `/control` va `/payroll` tablari bosilmadi.

**Ochiq qolganlar (kichik):**
- Ish stoli namunasi (sinov F-18, F-19): namuna matnlari ru tilida o'zbekcha qoladi va namuna «To'lovlar» ro'yxatiga mos kelmaydi — backend moduli ulanganda yo'qoladi.
- Telefon: `+998…` uchun aniq 12 raqam qoidasi — manbada yo'q, foydalanuvchi qarori kutilmoqda.
- Skeletdan kartaga o'tishda chat DOM'i qayta yaratiladi (ma'lumot keshdan) — karta tuzilishini o'zgartirish kerak.
- `/staff` 2,6 ekran.
- Tinch holatda tezlik qayta o'lchovi qilinmagan.
- **Boshlang'ich CSS 11,9/12 KB va ChatPane CSS 3,9/4 KB — chegarada.**

**Tekshiruv (2026-12-17 tun, asosiy sessiya):** `typecheck` toza; `lint` 0 xato (1 ogohlantirish — `useVirtualizer`); `test` 151 fayl / 1565 test; `i18n:check` 33 namespace; `prettier` toza; `build` o'tdi; `size`: ilova 191,6/200 KB, CSS 11,9/12, ochiq forma 97,5/100, forma CSS 5,3/8, eng katta lazy CSS 3,9/4.

## Oldingi: silliqlik bosqichi (2026-12-16, kech)

Foydalanuvchi topshirig'i (tartib): (1) silliqlik ✔; (2) qolgan ishlar ✔ (pastda); (3) agentlar bilan HAR element sinovi — NAVBATDA; (4) topilgan xatolarni tuzatish; (5) katta chuqur audit (xavfsizlik qismi bajarildi).

**Silliqlik (Silliq-1…5):** foydalanuvchi shikoyati — «sahifalar qotib ochilyapti, elementlar ochilishida silliqlik yo'q».
- `ui/`: `Skeleton*` oilasi (120 ms kechikib chiqadi), `Reveal`, `Refreshing`, `ProgressBar`, `usePresence`/`usePresenceValue`, harakat tokenlari; Dialog/Drawer/Menu/Toast chiqish animatsiyasi. Tavsif: [`docs/ish/silliq-ui-api.md`](docs/ish/silliq-ui-api.md), `src/SHARTNOMA.md` «Harakat».
- Sahifa o'tishi: markaziy spinner yo'q (Suspense fallback = `SkeletonPage`), eski sahifa joyida + tepada chiziq, yangi sahifa fade bilan; `ScrollRestoration`; `app/layout/navPreload.ts` — menyu bandiga hover/focus/touchstart da chunk + i18n + `handle.prefetch`, bo'sh vaqtda chunk'lar (sekin tarmoqda o'chiq). `RouteHandle.prefetch` 6 sahifada (deals, clients, inbox, tasks, notifications, settings). `gcTime` 5 → 30 daqiqa.
- Har sahifada mazmunga mos skelet; filtr/tab/qidiruvda eski ma'lumot qoladi (`keepPreviousData` faqat ro'yxatlarda); mijoz kartasi va chatda so'rovlar parallel.
- Ichki tablar (dashboard, analytics, control, payroll, staff, delivery): hamma ichki marshrut bitta `*Section` komponentini beradi → sarlavha/tablar/filtr qayta mount bo'lmaydi.
- `base.css` bo'lindi → `ui/widgets.css` (ochiq forma bundle'iga kirmaydi: forma CSS 7,9 → 5,3 KB).
- O'lchov (production): sekin tarmoqda mijoz kartasi 1381 → 400 ms, suhbat 684 → 399 ms; CPU 4× da doska 1327 → 294 ms (eng uzun long task 771 → 119 ms); spinner ko'rsatgan sahifalar 10–12 → 0. **Ochiq savol:** Silliq-1 ning umumiy o'tish o'lchovida long task soni oshgandek ko'rindi (8–14 → 12–31), lekin mashina band edi va o'lchovlar zid — tinch holatda, idle oldindan yuklashni yoqib/o'chirib qayta o'lchash KERAK.

**Rollar (Yakunlovchi):** ishlatilgan hamma ruxsat kaliti `permissions.ts` da bor. Jadval `router.tsx` boshidagi izohda. Saytga amalda 3 rol kiradi: ADMIN, OPERATOR, WHOLESALE_MANAGER; MASTER va COURIER ruxsatlari bo'sh — backend kiritmaydi («faqat bot»). Admin 13 band / 35 sahifa, operator va optom 16 sahifa brauzerda xatosiz; ruxsatsiz manzil → 403. `homePathFor`/`HomeRedirect`. Sinov xodimlari: `sinov-rol-{admin,operator,optom,usta,kuryer}` / `Sinov-Parol-2026`. Telefonda h1 = sahifaning o'z nomi, kompyuterda ota bo'lim nomi (`topbarHeadingOf`).

**Xavfsizlik auditi (Audit-X):** kritik/yuqori yo'q; 3 o'rta + 5 past. Hisobot: [`docs/ish/audit-xavfsizlik.md`](docs/ish/audit-xavfsizlik.md). Tuzatildi: X-1 (README nginx namunasi), X-2 (namuna telefonlar soxta), X-3 (CSV formula himoyasi — payroll, products), X-4 (davomat chiqishda tozalanadi), X-6 (`safeFileUrl`), X-7 (refresh `sub` ≠ `user.id` → majburiy chiqish), X-8. Ochiq: X-5 (CSP `style-src 'unsafe-inline'` ni olib tashlash mumkin ko'rinadi — brauzerda sinash kerak); `realtime/registry.ts:44` dagi zod log.

**Boshqa tuzatishlar:** `/payroll` xodim hisobi `Drawer` da (`?xodim=`); `/analytics/funnel` manbalar yoyiladi; CSS prefiks to'qnashuvi (`control` `ct-`→`cn-`, `products` `pr-`→`pd-`); telefonda yonga surilish (jadval o'ramlari); `/post` tarif tugmasi o'chiq; `NewOrderPage` CSS 3,9 → 3,0 KB.

**Qolgan ishlar:**
- TO'LIQ SINOV (har sahifa, har tugma/oqim, 3 rol, qorong'i tema, telefon) — hali o'tkazilmagan.
- `app/integration.test.tsx` «/deals doska → mijoz kartasi» testi yuk ostida beqaror (3 tadan 1 yiqiladi, alohida doim o'tadi) — mustahkamlash.
- Tinch holatda tezlik qayta o'lchovi (yuqoridagi ochiq savol).
- Virtual ro'yxatlarda (doska kartochkasi, chat xabari, jadval qatori) paydo/yo'qolish animatsiyasi yo'q; vazifa bajarilganda qator so'nmaydi.
- `index.html` da statik splash yo'q (JS yuklanguncha faqat fon).
- `/staff` 2,6 ekran (xodimlar lentasi).
- tz/12 uchun (backend sessiyasi yangilaydi, `BACKENDGA-SOROVLAR.md` ga qo'shilsin): F.5.1 `gcTime` 30 daqiqa; F.10 sarlavha yonidagi spinner olib tashlangan.
- Chuqur auditning qolgan qismlari: tezlik, a11y, ma'lumot yaxlitligi, kod sifati.

**Tekshiruv (2026-12-16, silliqlikdan keyin):** `typecheck` toza; `lint` 0 xato (1 ogohlantirish); `test` 145 fayl / 1457 test; `i18n:check` 36 namespace; `prettier` toza; `build` o'tdi; `size`: ilova 189,5/200 KB, CSS 11,7/12 (chegarada), ochiq forma 97,6/100, forma CSS 5,3/8, eng katta lazy CSS 3,8/4.

## Oldingi bosqich (2026-12-16 kechqurun): maketga to'liq moslash + yangi sahifalar + sahifalarni bo'lish

Foydalanuvchi buyrug'i bilan hamma agent to'xtatildi va holat shu yerga yozildi. Kod commit va push qilingan (branch `abdulloh`).

**Bajarildi (kod bor, testlar yashil):**
1. **Maketga moslash** (M1–M8): standart tema YORUG' (maketdagidek), 55 rang tokeni maket bilan bittama-bitta teng, chap menyu guruhlari va tartibi maketdagidek (13 band), telefonda 66px ikonka ustuni (drawer olib tashlandi), logotip (`public/brand/logo.png` + `VITE_APP_LOGO`; manba tartibi `company.logoUrl` → env → bosh harf, `app/brand.ts`), yuqori panel («+ Buyurtma», davomat bloki — faqat tab xotirasida, tizim holati belgisi). Mavjud 6 bo'lim (savdo, mijozlar, suhbatlar, vazifalar, bildirishnomalar, sozlamalar, kirish, ochiq forma) maket bilan `getComputedStyle` orqali o'lchab moslandi. `ui/` ga: `PageHeader`, `PageTabs`, `Drawer`, `Section`, `StatCard`, `Chip`, Dialog `description/width/headerExtra`, Menu `icon/tone/separatorBefore/group`, Button `size`, Badge `outline/attention/primary/dot`, Tabs `segment/framed`.
2. **Maketdagi yetishmagan 12 sahifa** (N1–N6): `/dashboard`, `/orders` (+ `/orders/new`), `/payments`, `/catalog`, `/products`, `/post`, `/delivery`, `/staff`, `/payroll`, `/analytics`, `/control`. Kirgandan keyingi sahifa — `/dashboard`.
3. **Sahifalarni bo'lish** (B1–B3; foydalanuvchi: «sahifalarda ma'lumot ko'payib ketgan, yangi sahifalarga bo'l»): `/dashboard/{team,stats}`, `/analytics/{sales,funnel,staff}`, `/control/{staff,alerts,interventions,coach,system}`, `/payroll/{attendance,my,closed}`, `/staff/schedule`, `/delivery/works`, `/tasks/{done,team}`, `/catalog/item/:itemId`, mijoz kartasi tablari URL'da (`/clients/:id/:tab?`, yangi «Qo'shimcha» tabi), «Yangi buyurtma» 5 bosqichli (`?step=`; qoralama `sessionStore.*OrderDraft`, xodimga bog'langan). Chap menyu o'zgarmagan: ichki sahifalar ota band ostida (`PageTabs`).

**MUHIM — namuna ma'lumot:** yangi sahifalarning backendi YO'Q. Ular `features/<nom>/demo.ts` dagi namuna bilan TanStack Query orqali ishlaydi, sahifada «Namuna ma'lumot» belgisi turadi, amallar serverga yozilmaydi. Haqiqiy ma'lumot ishlatilgan joylar: Ish stoli (vazifalar, olinmagan murojaatlar, shikoyatlar, ochiq bitimlar/voronka), Xodimlar jamoa ro'yxati (`/users`), Nazorat (aralashuvlar jurnali, muddati o'tgan vazifalar soni), yangi buyurtmada mijoz qidiruvi. Bu `FRONTEND.md` dagi «faqat tayyor backend moduli uchun sahifa» qoidasidan chetga chiqish — foydalanuvchi talabi bilan. Backend moduli kelganda har feature'da `queries.ts` dagi `queryFn` almashtiriladi.

**TUGALLANMAGAN (keyingi sessiya shu yerdan davom etadi):**
- **Rol cheklovi yangi sahifalarda to'liq emas.** `analytics.read` (analytics, control), `payroll.readAll`, `tasks.readAll` qo'yilgan; qolgan yangi marshrutlar (orders, payments, catalog, products, post, delivery, staff, dashboard) hamma rolga ochiq. Ishlatilgan kalitlar `packages/shared/src/permissions.ts` da haqiqatan borligi TEKSHIRILMAGAN. 5 rol (ADMIN, OPERATOR, WHOLESALE_MANAGER, MASTER, COURIER) bilan kirib sinash QILINMAGAN (Yakunlovchi agent shu ish o'rtasida to'xtatildi).
- **Yangi sahifalar mustaqil sinovdan o'tmagan** (faqat o'zini qurgan agent tekshirgan): har tugma/holat, qorong'i tema (ayniqsa yangi buyurtma bosqichlari, oylik), telefon.
- Yangi sahifalardagi havolalar tekshirilmagan: ma'lum xato — «Chatga o'tish» `/conversations` ga ketadi (to'g'risi `/inbox`); «Tariflarni o'zgartirish» `/settings` ga (tarif bo'limi yo'q).
- `/control` va ichki sahifalarida TopBar h1 «Analitika» bo'lib qoladi (yo'l satri to'g'ri).
- `/payroll` ~2,1 ekran (jadval + tanlangan xodim hisobi) — hisobni `Drawer` ga ko'chirish rejalangan edi. `/analytics/funnel` 1,56 ekran.
- `router.tsx` dagi «<auto>» blok tashqi skript bilan to'ldirilgan — izohlarini tartiblash kerak (testlar yashil).
- Feature'lardagi vaqtinchalik `> .ui-page-tabs { margin-bottom: 16px }` qoidalari (`ui` ga ko'chirish kerak); ishlatilmaydigan `tasks:side.label`.
- Chatdagi «Murojaat» tugmasi maketdagi bosqich tanlagich ko'rinishida, lekin bosqichni almashtirmaydi (backendda `changeDealStage` bor).
- Hujjatlar yangilanmagan: `src/SHARTNOMA.md` (qisman), `BACKENDGA-SOROVLAR.md` (yangi sahifalar uchun kerakli modullar/ruxsat kalitlari, CSV eksportda `owner` ustunida login, `/tasks/counts` xodimlar bo'yicha bitta so'rov), README.
- Byudjetlar chegarada: boshlang'ich CSS 11,5/12 KB, ochiq forma CSS 7,9/8 KB, `NewOrderPage` CSS 3,9/4 KB.

**Maketdan ataylab farqlar:** telefonda teginish nishoni 44px (maketda ~34); brend ostida «CRM · Toshkent» o'rniga segment nomi (sozlamada shahar yo'q); tizim belgisida soxta raqam yo'q; Savdo bandida «Yangi kelganlar» sanog'i qoldi; mijoz kartasi oyna emas, sahifa; maydon chegarasi maket rangida (AA 3:1 bajarilmaydi — foydalanuvchi «to'liq mosla» degani uchun); sahifalar bo'lingani (maketda bitta uzun sahifa).

**Bekor qilingan:** Next.js ga o'tish (foydalanuvchi boshlatib, keyin «React'da qolaversin» dedi) — hech narsa o'zgarmagan.

**Tekshiruv (to'xtatilgan paytda, 2026-12-16):** `typecheck` toza; `lint` 0 xato (1 ogohlantirish); `test` 131 fayl / 1350 test o'tdi; `i18n:check` 36 namespace teng; `prettier` toza; `build` o'tdi; `size`: ilova 185,1/200 KB, CSS 11,5/12, ochiq forma 97,6/100, forma CSS 7,9/8, eng katta lazy CSS 3,9/4.

**Lokal muhit:** kompaniya nomi sozlamada «AZ AVTO» qilingan (API orqali); `apps/web/.env` (gitignore) da `VITE_APP_LOGO=/brand/logo.png`; sinov xodimlari `sinov-*` (parol `Sinov-Parol-2026`), admin `admin`. Maket nusxasi: `git archive origin/Abdulloh maket`.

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
