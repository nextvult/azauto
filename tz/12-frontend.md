# F. Frontend (`apps/web`)

Modullararo nomlar va imzolar: [13-shartnomalar.md](13-shartnomalar.md). Zid kelsa, shartnoma ustun.

Manba: `../01-umumiy-rollar-sozlamalar.md` 1, 3, 5-bo'limlar. Umumiy qoidalar: [01-arxitektura.md](01-arxitektura.md) (A.2, A.5, A.6, A.9). API: [02-modul-0-asos.md](02-modul-0-asos.md), [03-modul-1-mijozlar-lidlar.md](03-modul-1-mijozlar-lidlar.md).

Bandlar **F.M.K** ko'rinishida: F — frontend, M — bo'lim, K — band.

---

## F.1. Maqsad va chegara

F.1.1. **Dizayn yo'q.** Dizayn keyin keladi. **23.12.2026 dan: dizaynni loyiha o'zi qiladi (F.16.19).** Bu hujjat faqat arxitektura, ma'lumot oqimi va xatti-harakatni belgilaydi.

F.1.2. **Headless qoidasi.** Komponentlar dizaynga bog'lanmaydi:
- Mantiq (hook'lar, holat, ruxsat, forma, sinxronlash) va ko'rinish (JSX + stil) alohida fayllarda.
- Feature kodi UI kutubxonasini to'g'ridan-to'g'ri import qilmaydi. U faqat `apps/web/src/ui/` dagi nozik o'ram komponentlarini oladi (`Button`, `Input`, `Dialog`, `Table`, `Toast`, `Spinner`…). Dizayn tizimi kelganda faqat `ui/` ichi almashadi.
- Hozircha `ui/` ichida stilsiz, aniq `role`/`aria` li oddiy HTML elementlar bor. Ranglar, o'lchamlar, shriftlar kodda yozilmaydi: faqat CSS o'zgaruvchilari (`--color-*`, `--space-*`, `--radius-*`) orqali, qiymatlari bitta `ui/tokens.css` faylida.
- Matn kodda yozilmaydi, faqat i18n kaliti (F.12).

F.1.3. **Kompaniyaga xos narsa kodga yozilmaydi** (A.1.2): nom, logotip, voronka bosqichlari, mijoz manbalari, viloyatlar, yo'qotish sabablari — hammasi API'dan (`/settings/public`, `/pipeline/stages`, `/custom-fields`) olinadi.

F.1.4. **Kirmaydi:** Android qobiq ilovalari (manba 5.1, 5.2) va telefoniya ilovasi. Bu loyihada faqat brauzer va PWA.

F.1.5. **Toza interfeys (23.12.2026, loyiha egasi qarori).** CRM o'zi tushunarli bo'lishi kerak: ekranda faqat ma'lumot va amallar turadi, ularni tushuntiradigan doimiy matn bo'lmaydi.
1. **Sahifa nomi bir marta**, yuqori panelda (F.12.6). Sahifa ichida sarlavha takrorlanmaydi: sarlavha, ikonka va tavsifli «sahifa boshi» bloki yo'q. Sahifaning amal tugmalari («Yangi murojaat», «+ Mijoz») va tablari sahifa tepasidagi bitta qatorda turadi.
2. **Tavsif va yo'riqnoma matnlari yo'q.** Sahifa, tab, bo'lim, kartochka, jadval va oyna ostidagi tushuntirishlar ham, «X ni bosing», «tanlang va javob yozing», «sudrab o'tkazing», «Enter — yuborish» kabi yo'riqlar ham bo'lmaydi. Ranglar va belgilar ma'nosini tushuntiradigan doimiy legenda ham yo'q.
3. **Ruxsat etilgan matnlar:**
   - maydon nomi va tugma nomi;
   - sanoq va qiymat;
   - xato xabari (faqat xato bo'lganda);
   - maydon cheklovi, masalan «Kamida 8 belgi» (faqat xato chiqqanda yoki maydon ichidagi `placeholder` sifatida);
   - bo'sh holat: bitta qisqa satr, masalan «Murojaat yo'q»;
   - tasdiqlash oynasida amal oqibati haqida bitta gap (o'chirish, qaytarib bo'lmaydigan amal);
   - namuna ma'lumot belgisi (modul ulanguncha).
4. **Belgi va ikonka ma'nosi** faqat `title`/`aria-label` (sichqoncha olib borilganda) orqali beriladi. Ikonkali tugma nomi `aria-label` da majburiy (F.15 kirish imkoniyati).
5. Yangi sahifa va komponentlar shu qoida bo'yicha yoziladi. Tekshiruvda sahifadagi har matn uchun «bu ma'lumotmi, amalmi yoki xatomi?» deb so'raladi: hech biri bo'lmasa, matn olib tashlanadi.

---

## F.2. Stack

Versiyalar loyiha boshlanganda eng so'nggi **barqaror** versiyaga qotiriladi va `package.json`da aniq yoziladi (A.2).

| Qatlam | Texnologiya |
|---|---|
| UI | React 19 |
| Yig'ish | Vite (eng so'nggi barqaror), TypeScript `strict: true`, ESM |
| Ma'lumot olish | TanStack Query (React Query) |
| Marshrut | React Router (data router, `createBrowserRouter`) |
| Validatsiya | Zod. Sxemalar `packages/shared`dan olinadi, frontendda qayta yozilmaydi |
| Forma | React Hook Form + `@hookform/resolvers/zod` |
| Realtime | `socket.io-client` |
| i18n | `i18next` + `react-i18next` (uz, ru) |
| Ro'yxat virtualizatsiyasi | `@tanstack/react-virtual` |
| Test | Vitest + Testing Library + MSW (+ `jsdom`) |
| PWA | `vite-plugin-pwa` (Workbox, `injectManifest`) |
| Lint | ESLint (flat config) + Prettier, backend bilan bir xil sozlama |

F.2.1. Holat boshqaruvi: **server holati faqat TanStack Query'da**. Mijoz holati (menyu yig'ilgani, tema, til, ovoz, tanlangan segment, yangi versiya bayrog'i) — `zustand` kabi kichik store yoki React Context. Server ma'lumotini store'ga ko'chirish taqiqlanadi.

F.2.2. **Taqiqlar** (ESLint qoidasi bilan majburlanadi, `no-restricted-globals`/`no-restricted-imports`):
- `fetch()`, `XMLHttpRequest`, `axios` — faqat `src/api/client.ts` ichida ruxsat. Komponent, hook va feature papkalarida taqiqlangan.
- `localStorage`/`sessionStorage`da token yozish taqiqlangan (A.6). Boshqa maqsadlar uchun (til, tema) faqat `src/lib/storage.ts` orqali.
- `if (role === 'ADMIN')` taqiqlangan; faqat ruxsat kaliti (0.2, F.7).
- `any` taqiqlangan.

---

## F.3. Papka tuzilishi

```
apps/web/
├─ index.html
├─ vite.config.ts
├─ public/                     # ikonkalar, manifest tasvirlari
└─ src/
   ├─ main.tsx                 # ildiz: providerlar
   ├─ app/
   │  ├─ providers.tsx         # QueryClient, Router, I18n, Auth, Socket, Toast
   │  ├─ router.tsx            # marshrutlar jadvali (F.8)
   │  ├─ layout/               # Shell (menyu, yuqori panel), AuthLayout, banner'lar
   │  └─ guards/               # RequireAuth, RequirePermission, RequireSegment
   ├─ api/
   │  ├─ client.ts             # apiClient (F.4), yagona fetch joyi
   │  ├─ errors.ts             # ApiError, xato kodi → i18n kaliti
   │  ├─ queryClient.ts        # QueryClient sozlamasi (F.5.1)
   │  └─ keys.ts               # query key fabrikalari (F.5.2)
   ├─ auth/
   │  ├─ authStore.ts          # access token (xotira), foydalanuvchi, holat
   │  ├─ refresh.ts            # single-flight refresh (F.4.3)
   │  ├─ useAuth.ts, usePermission.ts, <Can/>
   │  └─ broadcast.ts          # tablar orasidagi xabar (logout)
   ├─ realtime/
   │  ├─ socket.ts             # ulanish, qayta ulanish
   │  └─ handlers/             # modul bo'yicha hodisa → kesh qoidalari (F.6)
   ├─ features/                # modul bo'yicha, har biri mustaqil
   │  ├─ auth/                 # login sahifasi, akkaunt oynasi
   │  ├─ users/                # xodimlar (0-modul)
   │  ├─ settings/             # sozlamalar sahifasi va bo'limlar
   │  ├─ audit/
   │  ├─ pipeline/             # voronka bosqichlari (1-modul)
   │  ├─ deals/                # savdo doskasi, yangi kelganlar, murojaat amallari
   │  ├─ clients/              # ro'yxat, karta, savat, birlashtirish
   │  ├─ lead-sources/         # lid manbalari, ochiq forma
   │  ├─ custom-fields/
   │  └─ …                     # keyingi modullar shu tartibda qo'shiladi
   │     # har feature ichida:
   │     #   api.ts        — apiClient chaqiruvlari (sof funksiyalar)
   │     #   queries.ts    — useXxxQuery, useXxxMutation hook'lari
   │     #   keys.ts       — shu feature'ning query key'lari
   │     #   components/   — headless/mantiq komponentlari
   │     #   pages/        — marshrut sahifalari (lazy)
   │     #   *.test.tsx
   ├─ ui/                      # dizayn qatlami (F.1.2): faqat shu yer almashadi
   ├─ i18n/                    # uz.json, ru.json (nomlar maydoni bo'yicha), index.ts
   ├─ pwa/                     # sw.ts, install.ts, push.ts, update.ts
   ├─ lib/                     # debounce, format (sana, pul), storage, useOnline
   └─ test/                    # MSW handlerlari, test utilitalari
```

F.3.1. Qoida: `features/A` `features/B` ichiga kirmaydi. Umumiy narsa `lib/`, `ui/` yoki `packages/shared`ga chiqariladi. Poydevor qatlamlari (`api`, `auth`, `realtime`) feature'larni import qilmaydi. Hodisa → kesh qoidalari (F.6) har feature o'z `realtime.ts` faylida ro'yxatdan o'tkazadi (`registerRealtimeHandlers`).

F.3.2. `packages/shared`dan olinadi: Zod sxemalar (so'rov/javob), enumlar (`Role`, `Segment`, `DealStatus`…), `PERMISSIONS`, `ROLE_PERMISSIONS`, xato kodlari ro'yxati. API javobi `schema.parse` bilan **ishlab chiqishda** tekshiriladi (F.4.6), shunda backend va frontend ajralib ketsa darhol ko'rinadi.

---

## F.4. API qatlami va auth oqimi

### F.4.1. `apiClient`

Yagona kirish nuqtasi: `api.get/post/patch/put/delete(path, { query, body, signal, segment?, schema? })`.

- Bazaviy manzil `/api/v1`. Dev'da Vite proxy, productionda bitta domen ostida (F.4.9).
- Har so'rovga: `Authorization: Bearer <accessToken>` (xotiradan), `X-Segment` (F.9, faqat `segment.switch` ruxsati bor xodimda), `Accept-Language`, `credentials: 'same-origin'`.
- Har so'rovga `X-Client-Version: <VITE_APP_VERSION>` (S.2.13). `POST/PUT/PATCH/DELETE` da qiymat serverdagi `MIN_CLIENT_VERSION`dan kichik bo'lsa server `426 CLIENT_OUTDATED` qaytaradi (F.13.4); `GET` o'tadi.
- `X-User-Action` (faollik hisobi, 5.7.2) faqat shu `apiClient`da, bitta joyda qo'yiladi: oxirgi 60 soniyada shu tabda foydalanuvchi harakati (`pointerdown`, `keydown`, `touchstart`) bo'lgan bo'lsa `GET`ga `1`; foydalanuvchi bosmagan avtomatik `POST`ga (masalan socket hodisasidan keyingi «o'qildi» belgisi) `0`. Fondagi qayta so'rovlar sarlavhasiz ketadi. Boshqa joyda qo'lda berilmaydi.
- `Idempotency-Key` (uuid) buyurtma yaratish (4.8.1) va do'kon buyurtmasi (8.3.5) so'rovlariga qo'yiladi; qayta yuborishda (retry, F.11) shu kalit saqlanadi.
- Javob `X-Request-Id` ushlab olinadi va xato obyektiga qo'shiladi (qo'llab-quvvatlashga ko'rsatish uchun).
- Xato javob (A.5.3) `ApiError { status, code, message, details, requestId }` ga aylantiriladi. UI `message`ni emas, `code` bo'yicha i18n matnini ko'rsatadi (A.4.10).
- Tarmoq xatosi (javob yo'q) `ApiError { code: 'NETWORK' }`, vaqt tugashi `ApiError { code: 'TIMEOUT' }`.
- `AbortSignal` TanStack Query'dan uzatiladi (so'rov bekor qilinsa tarmoq ham to'xtaydi).
- Fayl yuklab olish (`clients/export.csv`) `api.download(path, query)` orqali: Authorization sarlavhasi kerak bo'lgani uchun oddiy `<a href>` ishlamaydi. Natija `Blob` bo'lib saqlanadi.
- `keepalive: true` variant: `api.post(..., { keepalive: true })`, sahifa yopilayotganda avtosaqlashni yuborish uchun (F.11.3).

### F.4.2. Access token va auth holati

- Access token **faqat modul darajasidagi o'zgaruvchida (xotirada)**: `authStore`. `localStorage`, `sessionStorage`, IndexedDB, cookie'ga yozilmaydi (A.6). Sahifa yangilansa token yo'qoladi va refresh orqali qayta olinadi (F.4.4).
- Holatlar: `booting` → `authenticated` | `anonymous`. `booting` paytida marshrutlar render qilinmaydi, faqat yuklanish ko'rsatkichi.
- `authStore.user` = `/auth/me` javobi `{ id, login, name, role, segment, permissions, locale, extension, phone }`. Login javobidagi `user` ham shu shaklga keltiriladi.
- Refresh cookie `rt` (`httpOnly`, `SameSite=Strict`, `Path=/api/v1/auth`) JavaScript'ga ko'rinmaydi. Frontend uni faqat brauzer orqali yuboradi.

### F.4.3. 401 va single-flight refresh

`apiClient` ichidagi qoida:

1. So'rov `401` qaytardi. `error.code` o'qiladi.
2. **Faqat `AUTH_TOKEN_EXPIRED` va `AUTH_TOKEN_INVALID`** da refresh uriniladi. (`AUTH_TOKEN_INVALID` ham: sahifa yangilangandan keyin xotirada token yo'q, lekin cookie bor.)
3. `AUTH_SESSION_REPLACED` va `AUTH_SESSION_REVOKED` da refresh **urinilmaydi**: darhol `forceLogout(reason)` (F.4.5).
4. **Single-flight:** `refresh.ts` ichida bitta `inflight: Promise<string> | null`.
   - Birinchi 401 `POST /auth/refresh` ni boshlaydi va promise'ni `inflight`ga qo'yadi.
   - Bir vaqtda kelgan boshqa 401'lar yangi refresh boshlamaydi, shu promise'ni kutadi.
   - Promise tugagach (muvaffaqiyat yoki xato) `inflight = null`.
5. Refresh muvaffaqiyatli: yangi token xotiraga yoziladi, kutayotgan hamma so'rov **bir marta** yangi token bilan qaytadan yuboriladi. Qayta yuborilgan so'rov yana 401 bersa, qayta refresh qilinmaydi (cheksiz sikl yo'q): `forceLogout('AUTH_SESSION_REVOKED')`.
6. Refresh `401` qaytarsa: hamma kutayotgan so'rov `ApiError` bilan rad etiladi va `forceLogout(code)`.
7. Refresh tarmoq xatosi yoki 5xx bilan tugasa: **chiqarib yuborilmaydi**. Kutayotgan so'rovlar `NETWORK` xatosi bilan tugaydi, offline banner (F.10) chiqadi, aloqa tiklangach so'rov qayta uriniladi.
8. `POST /auth/login`, `/auth/refresh` ning o'zi 401 bersa refresh siklga kirmaydi.
9. **Oldindan yangilash:** token `exp`iga 60 soniya qolganda keyingi so'rov oldidan refresh boshlanadi (bir xil single-flight orqali). Maqsad: 401 va qayta urinishni kamaytirish. `exp` token payload'idan o'qiladi (imzo tekshirilmaydi, faqat vaqt uchun).
10. Ikki tab: har tab o'z xotirasiga ega, ikkalasi refresh qilsa backend 10 soniyalik «bir vaqtda» oynasini ushlaydi (0.6.8), shuning uchun tablar orasida token uzatilmaydi. Faqat logout hodisasi tablarga uzatiladi (F.4.5).

### F.4.4. Ishga tushirish (boot)

1. Ilova ochiladi, `authStore.status = 'booting'`.
2. `POST /auth/refresh` (cookie bilan). Muvaffaqiyatli bo'lsa → token xotiraga → `GET /auth/me` → `authenticated`. 401 bo'lsa → `anonymous`, `/login`.
3. `authenticated` bo'lgach parallel: `GET /settings/public`, `GET /pipeline/stages`, `GET /custom-fields` (qaysi biri ruxsatga to'g'ri kelsa), keyin socket ulanadi (F.6.1).
4. Til: `user.locale` bor bo'lsa shu, bo'lmasa brauzerda saqlangan tanlov, bo'lmasa `company.defaultLocale` (manba 3.3: tanlov shu brauzerda eslab qolinadi).
5. Login sahifasiga kelganda `booting` jarayoni refresh'ni sinaydi. Cookie yo'q bo'lsa jim `anonymous` (xato ko'rsatilmaydi).

### F.4.5. Chiqish va majburiy chiqish

**Logout (xodim bosdi, manba 1.3):**
1. `POST /auth/logout` yuboriladi (javob 204 har doim). Xato bo'lsa ham mahalliy tozalash davom etadi.
2. `authStore` tozalanadi, **TanStack Query keshi to'liq o'chiriladi** (`queryClient.clear()`), socket uziladi, avtosaqlash navbati tozalanadi.
3. `BroadcastChannel('auth')` orqali boshqa tablarga `logout` yuboriladi, ular ham 2-qadamni bajarib `/login`ga o'tadi.
4. `/login`ga o'tiladi. Boshqa qurilmalarga ta'sir yo'q.

**`forceLogout(reason)`** (server sessiyani yopgan, serverga so'rov yuborilmaydi):
- `AUTH_SESSION_REPLACED` → `/login?reason=replaced`. Login sahifasi tepasida ogohlantirish: «Bu login bilan boshqa kompyuterdan kirildi, shuning uchun bu yerdagi sessiya yopildi. Agar bu siz bo'lmasangiz — adminga ayting va parolni almashtiring.» (manba 1.1; matn i18n kalitida, telefon qurilmada «kompyuter» o'rniga qurilma turiga qarab ham shu matn ishlatilmaydi, bitta matn).
- `AUTH_SESSION_REVOKED` → `/login?reason=revoked`: «Sessiya yopildi. Qayta kiring.»
- Boshqa sabab → sababsiz `/login`.
- Qayta kirgach, kiritilmay qolgan o'zgarishlar haqida F.11.4.

**`session.revoked { reason }` socket hodisasi** (0.6.7) kelsa, shu `forceLogout(reason)` chaqiriladi. `reason` → xato kodi xaritasi: `REPLACED` → `AUTH_SESSION_REPLACED`; `LOGOUT` (boshqa tabdan) → sababsiz; qolganlari → `AUTH_SESSION_REVOKED`.

### F.4.6. Zod bilan tekshirish
- So'rov tanasi yuborishdan oldin shared sxema bilan `parse` qilinadi (forma darajasida ham).
- Javob: development va test rejimida `schema.parse` (xato bo'lsa konsolda va testda yiqiladi). Productionda `safeParse`, xato bo'lsa log yuboriladi, lekin ilova ishlashda davom etadi.
- 400 `VALIDATION_ERROR` `details.fields` forma maydonlariga `setError` bilan joylanadi (`mapFieldErrors` yordamchisi, hamma formada bir xil).

### F.4.7. Xato kodlaridan matn
`errors.ts`: har xato kodi (`AUTH_*`, `USER_*`, `DEAL_*`, `CLIENT_*`, `STAGE_*`, …) uchun `errors.<KOD>` i18n kaliti. Kalit topilmasa umumiy `errors.UNKNOWN` + `requestId`. `500 INTERNAL` da faqat «Kutilmagan xato» va `requestId` ko'rsatiladi (A.5.3). `details`dagi qiymatlar (masalan `CLIENT_EXISTS.clientId`, `DEAL_ALREADY_TAKEN.ownerName`) matnga interpolyatsiya qilinadi. `429` da `Retry-After` sarlavhasi `ApiError.retryAfter` (soniya) bo'ladi.

### F.4.8. Login formasi (manba 1.1)
- Maydonlar: login, parol (yonida ko'rsatish/yashirish tugmasi). Ikkalasi majburiy.
- Yuborishdan oldin login normallashtiriladi: kichik harf, chekkadagi bo'shliq olinadi, ichidagi ortiqcha bo'shliqlar bittaga keltiriladi.
- `deviceType`: ekran kengligi emas, qurilma turi: PWA yoki mobil `userAgent` (telefon/planshet) bo'lsa `MOBILE`, aks holda `WEB`.
- Yuborilganda tugma band, natija kelgach qaytadi.
- Muvaffaqiyatli kirishda **har doim bosh sahifaga** o'tiladi (oxirgi ochiq sahifa emas). Bosh sahifa: Savdo (F.8, `/deals`), chunki Ish stoli 7-moduldan keyin paydo bo'ladi; 7-modul ulangach `/` Ish stoliga o'zgaradi.
- Xatolar: `AUTH_INVALID_CREDENTIALS` → «Login yoki parol noto'g'ri.»; `AUTH_TOO_MANY_ATTEMPTS` → «Juda ko'p urinish. 15 daqiqadan keyin qayta urining.» (daqiqa `Retry-After`dan hisoblanadi, tugmada teskari sanoq, tugagach tugma ochiladi).
- `?reason=replaced|revoked` ogohlantirishi (F.4.5).
- Brend bloki (shior, belgilar) — faqat bezak, mantiqqa kirmaydi, dizayner beradi. Matnlari i18n'da.
- Allaqachon `authenticated` bo'lsa `/login` bosh sahifaga yo'naltiradi.

### F.4.9. Domen va cookie
Refresh cookie `SameSite=Strict` va `Path=/api/v1/auth` bo'lgani uchun web va API **bir saytda (same-site)** turishi shart: productionda bitta domen ostida (`/api` reverse proxy orqali). Development'da Vite `server.proxy` `/api` va `/socket.io` ni backendga yo'naltiradi. Alohida domendagi frontend qo'llab-quvvatlanmaydi (Qarorlar F.16.1).

### F.4.10. Parol almashtirish («Mening akkauntim», manba 1.4)
- Oyna: xodim ismi, login, ichki raqam (bo'lsa) ko'rinadi. Maydonlar: hozirgi parol, yangi parol (≥ 8), yangi parol takrori.
- Mijoz tomonida tekshiriladi: takror mos kelmasa «Yangi parollar bir xil emas», qisqa bo'lsa «Yangi parol kamida 8 belgi bo'lsin». Serverdan: `AUTH_PASSWORDS_MISMATCH`, `AUTH_CURRENT_PASSWORD_WRONG` → «Hozirgi parol noto'g'ri».
- Muvaffaqiyatda javobdagi yangi `accessToken` xotiraga yoziladi (0.6.10), joriy qurilma ishlashda davom etadi. Boshqa qurilmalar `session.revoked` oladi.
- Shu oynada «Ilova qilib o'rnatish» (F.13.3) va «Chiqish» tugmalari.
- `GET /auth/sessions` va `DELETE /auth/sessions/:id` — oynada «Mening sessiyalarim» ro'yxati (qurilma turi, brauzer, oxirgi faollik) va yopish tugmasi.

---

## F.5. TanStack Query qoidalari

### F.5.1. `QueryClient` standartlari
| Parametr | Qiymat | Sabab |
|---|---|---|
| `staleTime` (umumiy) | 30 s | Jonli yangilanish socket orqali keladi, ortiqcha qayta so'rov kerak emas |
| `gcTime` | 5 daqiqa | |
| `refetchOnWindowFocus` | `true` | Sahifa fon holatidan qaytganda yangilanadi (manba 3.8) |
| `refetchOnReconnect` | `true` | Aloqa tiklanganda |
| `retry` | so'rovlar: `NETWORK`/`TIMEOUT`/5xx da 2 marta (eksponensial, 1 s, 2 s); 4xx da 0 | |
| `retry` mutatsiyalar | 0. Avtomatik qayta yuborilmaydi (faqat F.11 avtosaqlash navbati o'zi qayta uradi) | Ikki marta yaratish xavfi |

Qatlamga qarab `staleTime`:
| Ma'lumot | `staleTime` | Izoh |
|---|---|---|
| `/auth/me`, `/settings/public`, `/pipeline/stages`, `/custom-fields` | 5 daqiqa | Kam o'zgaradi. `settings.updated` socket hodisasi bekor qiladi |
| `deals/board`, `deals/unsorted`, `clients` ro'yxatlari | 15 s | Socket bilan yangilanadi |
| Mijoz kartasi | 30 s | |
| Tarix (`events`), audit | 60 s | |
| `GET /users` | 60 s | |

F.5.1.1. Global xato ushlagich (`QueryCache.onError`, `MutationCache.onError`): `401 SESSION_*` → `forceLogout`; `403 FORBIDDEN` → «Ruxsat yo'q» toast va `/auth/me` ni qayta olish (ruxsat o'zgargan bo'lishi mumkin); `NETWORK`/`TIMEOUT` → F.10; boshqalar — hook o'zi hal qiladi (`meta.silent: true` bo'lsa global toast yo'q).

### F.5.2. Query key fabrikasi
Hamma key **faqat fabrikadan** olinadi. Qo'lda massiv yozish taqiqlangan (ESLint qoidasi: `useQuery({ queryKey: [` shaklini rad etadi).

Qoidalar:
- Birinchi element — modul (`'deals'`), ikkinchisi — tur (`'board'`, `'detail'`, `'list'`), keyin parametrlar obyekti.
- **Segment key'ning ichida**: segmentga bog'liq hamma query'da `segment` parametri bor. Admin segmentni almashtirganda eski keshdan noto'g'ri ma'lumot ko'rinmaydi (F.9).
- Parametrlar obyekti tartibsiz (TanStack Query o'zi xeshlaydi), lekin `undefined` maydonlar olib tashlanadi.

```ts
// features/deals/keys.ts
export const dealKeys = {
  all:      (s: Segment) => ['deals', s] as const,
  board:    (s: Segment, f: BoardFilters) => ['deals', s, 'board', f] as const,
  column:   (s: Segment, stageId: string, f: BoardFilters & { old: boolean }) =>
              ['deals', s, 'column', stageId, f] as const,
  unsorted: (s: Segment) => ['deals', s, 'unsorted'] as const,
};
export const clientKeys = {
  all:     (s: Segment) => ['clients', s] as const,
  list:    (s: Segment, f: ClientListFilters) => ['clients', s, 'list', f] as const,
  counts:  (s: Segment, f: { q?: string; ownerId?: string }) => ['clients', s, 'counts', f] as const,
  detail:  (id: string) => ['clients', 'detail', id] as const,       // segment kerak emas: id noyob
  events:  (id: string) => ['clients', 'detail', id, 'events'] as const,
  trash:   (s: Segment) => ['clients', s, 'trash'] as const,
};
export const settingsKeys = { all: ['settings'] as const, public: ['settings', 'public'] as const };
export const authKeys     = { me: ['auth', 'me'] as const, sessions: ['auth', 'sessions'] as const };
```
Boshqa fabrikalar: `userKeys`, `pipelineKeys(segment)`, `customFieldKeys`, `leadSourceKeys`, `distributionKeys(segment)`, `auditKeys`. Yangi modul shu naqshda o'z fabrikasini qo'shadi.

F.5.2.1. **Bekor qilish (invalidate) qoidasi.** Mutatsiyadan keyin keng prefiks bilan: `invalidateQueries({ queryKey: clientKeys.all(segment) })`. Aniq key bilan faqat bitta yozuv uchun. Faol bo'lmagan query'lar qayta so'ralmaydi (`refetchType: 'active'` standart), shuning uchun keng prefiks arzon.

### F.5.3. Hook'lar naqshi
- `useXxxQuery(params)` va `useXxxMutation()` — faqat `features/*/queries.ts`da. Komponent `apiClient`ni ham to'g'ridan-to'g'ri chaqirmaydi (F.2.2).
- Query funksiyasi `({ signal }) => api.get(path, { query, signal, schema })`.
- Mutatsiya `onSettled`da tegishli query'larni bekor qiladi. Muvaffaqiyat toast'i hook'da emas, chaqiruvchi komponentda.
- `select` bilan keraksiz qayta render kamaytiriladi; `placeholderData: keepPreviousData` filtr/qidiruv o'zgarganda ro'yxat «yo'qolib qolmasligi» uchun.
- Qidiruv (`q`) kamida 2 belgi (1.13.2) va 250 ms debounce bilan yuboriladi. 2 belgidan qisqa bo'lsa so'rov yuborilmaydi (`enabled: false`).

### F.5.4. Kursorli ro'yxatlar (`useInfiniteQuery`)
A.5.2 shakli: `{ items, nextCursor }`.

```ts
useInfiniteQuery({
  queryKey,
  queryFn: ({ pageParam, signal }) => api.get(path, { query: { ...filters, cursor: pageParam, limit }, signal }),
  initialPageParam: undefined as string | undefined,
  getNextPageParam: (last) => last.nextCursor ?? undefined,
})
```
- `limit`: mijozlar 20 (1.13.1), doska ustuni 20 (1.6.3), tarix/audit 50 (A.5.2 standarti).
- «Yana yuklash» tugmasi yoki pastga yetganda avtomatik (IntersectionObserver, `useInfiniteScroll` hook'i). Ikki marta bir vaqtda `fetchNextPage` chaqirilmaydi (`isFetchingNextPage` tekshiriladi).
- Sahifalarni `items` bo'yicha tekislash `useFlatItems(data)` yordamchisida; takroriy `id` (socket tufayli joy almashgan yozuv) birinchisini qoldirib olib tashlanadi.
- `maxPages` o'rnatilmaydi (kursor bilan oldingi sahifalarni qayta yuklash murakkab); uzun ro'yxat xotirasi virtualizatsiya bilan hal qilinadi (F.14).
- Filtr o'zgarsa, key o'zgaradi va ro'yxat boshidan boshlanadi (kursor eskirmaydi).
- Tarix (`/clients/:id/events`) va chat tipidagi «eski xabarlar»: yuqoriga aylantirilganda keyingi sahifa; scroll holati sakramasligi uchun yuklangandan keyin scroll pozitsiyasi tiklanadi.
- **Doska** (1.6): `useQuery(board)` har ustunning birinchi sahifasini oladi (`items` + `nextCursor`). Ustun pastiga yetganda shu ustun uchun `useInfiniteQuery(column)` yoqiladi va birinchi sahifa `initialData` sifatida `board` javobidan olinadi (`structuralSharing` bilan). `oldCount > 0` bo'lsa ustun oxirida «Eskilar (N)» tugmasi: `old=true` bilan alohida `column` query.

### F.5.5. Optimistic update va 409 versiya ziddiyati

**Qaysi amallar optimistic:** tez va qaytariladigan, ishonchi yuqori amallar:
- Doskada bosqichni o'zgartirish (`PATCH /deals/:id/stage`, kartani ustunlar orasida sudrash);
- Muhim belgisini qo'yish/olish (`PUT/DELETE /clients/:id/star`);
- «Javob kerak» belgisi (`mark-unread`);
- Mashina tanlash (`PATCH /deals/:id`).

**Optimistic EMAS** (server javobini kutadi, tugma band): `accept` (poyga, 1.9.2), `win`, `lose`, `spam`, `reopen`, `assign`, `merge`, `move-segment`, `trash`, `restore`, hamma yaratish va o'chirish amallari, `settings` va `users` o'zgarishlari.

**Naqsh** (TanStack Query `onMutate` / `onError` / `onSettled`):
1. `onMutate`: tegishli query'larni `cancelQueries`; hozirgi keshni `previous` sifatida saqlash; keshni darhol o'zgartirish (`setQueryData`); `{ previous }` ni kontekstga qaytarish.
2. `onError`: `previous` bilan keshni qaytarish (rollback); xato turi bo'yicha qaror (pastda).
3. `onSettled`: tegishli query'larni `invalidate` (server haqiqatiga moslash).

**`version`:** har `PATCH`/amalga yozuvning keshdagi `version` qiymati yuboriladi (A.5.4). Muvaffaqiyatli javobdagi yangi `version` keshga yoziladi. Doska kartochkasida `version` bo'lishi shart (backend 1.6.4 maydonlariga `version` qo'shilishi kerak, Qarorlar F.16.2).

**409 `CONFLICT` (versiya eskirgan) bilan ishlash:**
1. Rollback (optimistic o'zgarish qaytariladi).
2. Yozuv serverdan qayta olinadi (`invalidate` + kutish): yangi `version` va maydonlar keladi.
3. **Avtomatik qayta yuborilmaydi.** Foydalanuvchiga toast: «Yozuv boshqa xodim tomonidan o'zgartirildi. Yangi holat yuklandi, amalni qayta bajaring.» (`errors.CONFLICT`).
4. Istisno — kichik, mustaqil maydonlar (yulduzcha, `mark-unread`): `version` yangilangach **bir marta** avtomatik qayta yuboriladi, chunki ular boshqa maydonlarga bog'liq emas va foydalanuvchi niyati aniq.
5. Formada (mijoz kartasi `PATCH /clients/:id`, avtosaqlash) 409 bo'lsa F.11.5 qoidasi: forma yopilmaydi, foydalanuvchi o'z kiritgan qiymatini yo'qotmaydi, o'zgargan maydonlar yangi serverdagi qiymat bilan solishtirib ko'rsatiladi («Sizniki / Serverdagi» tanlash).

**Boshqa 409 kodlari** (`CONFLICT` emas, aniq biznes kodlari) optimistic emas amallarda keladi va aniq xatti-harakat bor:
| Kod | Xatti-harakat |
|---|---|
| `DEAL_ALREADY_TAKEN` (accept) | Toast «Mijozni {ownerName} oldi». Qator navbatdan olib tashlanadi (`deal.accepted` hodisasi ham shuni qiladi) |
| `DEAL_ACTIVE_EXISTS` (reopen) | Xato matni oynada, oyna ochiq qoladi |
| `DEAL_WON_ONLY_FROM_ORDER` (win) | «Sotildi» tugmasi o'rniga «Buyurtma yaratish» tavsiyasi (4-modul ulangunga qadar faqat xato matni) |
| `CLIENT_EXISTS` (yaratish) | Mavjud mijoz kartasini ochish taklifi (`details.clientId`) |
| `CLIENT_PHONE_TAKEN` | Maydon xatosi + o'sha kartaga havola; segment almashtirishda «avval birlashtiring» taklifi |
| `STAGE_NOT_EMPTY` | Voronka sozlamasida shu bosqich yonida xato, saqlanmaydi |

### F.5.6. Prefetch va yuklash tartibi (manba 3.8)
- Ilova ochilganda avval yengil holat (`me`, `settings/public`, `pipeline/stages`) — sahifa tez ochiladi.
- Menyudagi sanoqlar (o'qilmagan suhbatlar, muddati o'tgan vazifalar, yangi kelganlar soni) alohida yengil so'rovlar va socket orqali yangilanadi (modul API'lari ulanganda).
- Katta ro'yxatlar sahifa ochilganda **bo'lak-bo'lak** yuklanadi (kursor). Global «Ma'lumot yuklanmoqda…» belgisi: `useIsFetching()` > 0 va ro'yxatlar yuklanayotgan bo'lsa pastki chapda ko'rsatiladi; xato bo'lsa «Ma'lumot to'liq yuklanmadi — qayta urinilmoqda…». Qidiruv yuklanish tugamasdan ishlatilsa: «Qidiruv to'liq emas — ma'lumot yuklanmoqda…».
- Mijoz ro'yxatida qator ustiga hover/focus bo'lsa `clients/:id` `prefetchQuery` (200 ms kechikish bilan).
- Tarix «oxirgi 45 kun» (manba 3.8): bu backend chegarasi (2-modul). Frontend faqat «Eski xabarlar» tugmasi/yuqoriga aylantirish bilan keyingi sahifani oladi.

---

## F.6. Socket.IO va keshni yangilash

### F.6.1. Ulanish
- Faqat `authenticated` bo'lgach ulanadi. Token handshake'da `auth: (cb) => cb({ token: authStore.accessToken })` funksiyasi bilan beriladi, shunda har qayta ulanishda **joriy** token ketadi.
- Transport: avval WebSocket, `polling` zaxira.
- Token yangilanganda (refresh) mavjud ulanish uzilmaydi. Server tokenni faqat ulanishda tekshiradi; qayta ulanishda yangi token ishlatiladi.
- `connect_error` da xato `AUTH_TOKEN_EXPIRED`/`AUTH_TOKEN_INVALID` bo'lsa → single-flight refresh → qayta ulanish. `AUTH_SESSION_*` bo'lsa → `forceLogout`.
- Qayta ulanish: eksponensial kechikish (1 s dan 10 s gacha). **Qayta ulangandan keyin** (`connect` hodisasi birinchisidan keyin): o'tkazib yuborilgan hodisalar bo'lishi mumkin, shuning uchun faol (ekranda ochiq) query'larning hammasi `invalidateQueries` bilan qayta olinadi. Faqat `me` va `settings` ham.
- Xonalarga a'zolikni **server** hal qiladi (A.9: `user:`, `session:`, `segment:`, `admins`). Frontend xonaga qo'lda qo'shilmaydi. Admin segmentni almashtirganda `segment.switch` hodisasi/`X-Segment` orqali xona o'zgarishi kerak: `socket.emit('segment.set', { segment })` (Qarorlar F.16.3; A.9 va S.2.13 ga kiritilgan, ruxsat `segment.switch`).
- Ulanish holati `useSocketStatus()` orqali beriladi: `connected | connecting | disconnected`. Uzoq vaqt (> 10 s) `disconnected` bo'lsa F.10 «Server bilan aloqa yo'q» banneri.

### F.6.2. Hodisa → kesh qoidalari
A.9: hodisada faqat ID va o'zgargan qism keladi, nomi `modul.hodisa`. Frontend qoidasi (**standart: bekor qilish**; faqat arzon va aniq holatda keshni to'g'ridan-to'g'ri yozish):

| Hodisa | Qoida |
|---|---|
| `session.revoked { reason }` | `forceLogout(reason)` (F.4.5) |
| `settings.updated { keys }` | `settingsKeys` va tegishli registr bo'yicha: `company.*` → `settings.public`; `deals.lostReasons`, `clients.*`, `vehicles.types` → `settings.public`; `leads.*` → `settings.all`. `me` ham bekor qilinmaydi |
| `client.created` | `clientKeys.list(segment)`, `counts`, `deals.board` bekor (faol bo'lsa) |
| `client.updated { clientId, fields }` | `clientKeys.detail(clientId)` bekor. Ro'yxatdagi qator: agar `fields` ro'yxat maydonlaridan birini o'z ichiga olsa `clientKeys.list` bekor. Shu mijoz kartasi hozir **tahrirlanayotgan** bo'lsa (forma `dirty`), kartaga yozilmaydi, F.11.5 «boshqa xodim o'zgartirdi» belgisi chiqadi |
| `client.assigned { clientIds, from, to }` | `clients.list`, `counts`, `deals.board`, `deals.unsorted`, har `clientId` uchun `detail` (faol bo'lsa) bekor. `to === me` bo'lsa «Sizga biriktirildi» toast |
| `client.segment_moved` | Joriy segment bo'yicha ro'yxat/doska/detail bekor; ochiq karta shu mijozniki va segment boshqa bo'lsa karta yopiladi va «Mijoz boshqa bo'limga o'tkazildi» ko'rsatiladi |
| `client.merged { primaryId, secondaryId }` | `detail(secondaryId)` o'chiriladi (`removeQueries`); ochiq bo'lsa `primaryId` kartasiga yo'naltiriladi. Ro'yxatlar bekor |
| `client.trashed`, `client.restored { clientIds }` | `list`, `counts`, `trash`, `board` bekor; ochiq karta trashed bo'lsa yopiladi |
| `deal.created` | `deals.unsorted`, `deals.board` (tegishli ustun), `counts` bekor |
| `deal.stage_changed { dealId, from, to }` | **To'g'ridan-to'g'ri yozish:** doska keshida kartochkani `from` ustunidan `to` ustuniga ko'chirish, ikki ustun `count` ni ±1. Kartochka keshda topilmasa yoki `to` ustuni yuklanmagan bo'lsa, shu ustun query'si bekor qilinadi. `sumUzs` ni frontend hisoblamaydi: ustun yig'indisi uchun `board` bekor qilinadi (debounce 500 ms) |
| `deal.accepted { dealId, userId }` | `deals.unsorted` keshidan qatorni olib tashlash (`setQueryData` bilan filter). `userId !== me` bo'lsa qator «boshqa xodim oldi» bilan yo'qoladi. `unsortedCount` ni 1 ga kamaytirish |
| `deal.closed { dealId, status }` | `board` va `unsorted` bekor; ochiq karta bo'lsa `detail` bekor |
| `form.submitted` | `deals.unsorted` / `board` bekor; ovozli signal (F.12.4) |
| `deal.reopened { dealId, clientId }` | `board` va `unsorted` bekor; ochiq karta bo'lsa `detail` bekor |
| `deal.primary_task_changed { dealId, clientId, primaryTask }` (3-modul chaqiradi) | **To'g'ridan-to'g'ri yozish:** doska keshidagi kartochkaning `primaryTask` maydoni almashtiriladi; kartochka keshda yo'q bo'lsa hech narsa qilinmaydi |

**Keyingi modullar hodisalari** (S.4.2; qoida bir xil: standart bekor qilish, ko'rinish uchun sahifa ochilganda yangilanadi). Payload shakli va xonalar S.4.2 da, modul fayllarida batafsil:

| Hodisa | Qoida |
|---|---|
| `message.created`, `message.updated` (2-modul) | Ochiq suhbat (`conv:{clientId}`) xabarlar keshi bekor yoki xabar qo'shiladi; `message.updated` da shu xabar bekor |
| `conversation.updated`, `conversation.removed` (2-modul) | `inbox` ro'yxati va o'qilmaganlar soni bekor; `removed` da qator olib tashlanadi |
| `task.created`, `task.updated`, `task.completed`, `task.cancelled`, `task.due` (3-modul) | `tasks` ro'yxati va hisoblagich bekor; ochiq mijoz kartasidagi vazifalar bloki bekor |
| `notification.created`, `notification.updated`, `notifications.read`, `badges.changed` (3-modul) | Qo'ng'iroq ro'yxati va menyu sanoq belgilari (`NavItem.badge`) bekor; ovozli signal (F.12.4) |
| `order.*`, `invoice.*`, `receipt.*`, `quote.saved`, `exchange_rate.changed` (4-modul) | Tegishli `orders`/`payments` ro'yxati va ochiq buyurtma bekor |
| `attendance.state`, `payroll.changed`, `schedule.changed`, `dayoff.changed` (5-modul) | Davomat/oylik/jadval keshi bekor |
| `automation.*`, `follow_up_chain.changed` (6-modul) | Avtomatika sozlamalari holati; doska kartochkasidagi zanjir qadami (F.8.2) bekor |
| `shop.order_*` (8-modul) | Do'kon buyurtmalari ro'yxati bekor |
| `integration.status`, `telephony.*` (9-modul) | Kanal holati nishoni; qo'ng'iroq jiringlash oynasi (`telephony.ringing`, `telephony.ring_ended`) |

F.6.2.1. **Yig'ish (coalesce):** bir xil query'ni bekor qilish so'rovlari 300 ms oynada birlashtiriladi (`debounce` + `Set<key>`), 30 ta hodisa 30 ta so'rov bermasin.
F.6.2.2. **O'z amalimning aks-sadosi:** o'zim bajargan mutatsiyaning hodisasi ham menga keladi. Optimistic keshni bu ikki marta o'zgartirmasligi uchun to'g'ridan-to'g'ri yozish qoidalari **idempotent** (kartochka allaqachon `to` ustunida bo'lsa hech narsa qilinmaydi).
F.6.2.3. **Ruxsat:** server operatorga faqat u ko'ra oladigan yozuv hodisasini yuboradi (A.9, 1.16.2). Frontend qo'shimcha filtrlamaydi; kelgan hodisa — ko'rinadigan yozuv.
F.6.2.4. Hodisa kelganda tegishli sahifa **yopiq** bo'lsa (faol observer yo'q), kesh `invalidate` bilan faqat eskirgan deb belgilanadi (qayta so'rov yo'q), ochilganda yangilanadi.
F.6.2.5. Hodisa tartibi ishonchsiz deb hisoblanadi: `version` kesh qiymatidan eski bo'lsa (hodisada `version` bo'lsa), hodisa e'tiborsiz qoldiriladi.
F.6.2.6. **Jonli yangilanish paytida tahrirlanayotgan forma qayta chizilmaydi** (manba 3.8): ochiq oyna/forma ichidagi `dirty` maydonlar socket tufayli o'zgarmaydi. Faqat «Boshqa xodim o'zgartirdi — yangilash» nishoni chiqadi.

### F.6.3. «Kim hozir qaysi mijozni ochgan» (manba 3.8)
Mijoz kartasi ochilganda `socket.emit('conversation.join', { clientId })`, yopilganda `conversation.leave { clientId }`; karta ochiq turganda vaqti-vaqti bilan `presence.ping { clientId }`, yozayotganda `presence.typing { clientId, typing }` (2.14, S.2.13). Server `presence.changed` hodisasini yuboradi (payload `{ clientId, viewers, typers }`, 2.14.3). Karta tepasida «{ism} shu mijoz bilan ishlayapti» ko'rsatkichi. Bu hodisalar **2-modul (suhbatlar)** bilan birga backendda qilinadi; 0–1 modulda frontend faqat hodisa nomlari ro'yxatini (`realtime/events.ts`) va bo'sh ko'rsatkich komponentini tayyorlaydi (Qarorlar F.16.4).

---

## F.7. Ruxsatlar bo'yicha himoya

F.7.1. Manba: `/auth/me` dagi `permissions: Permission[]` (0.3.5). `authStore`da `Set<Permission>` ko'rinishida. Yangilanish: login, refresh'dan keyingi `me`, `403` dan keyin, va `user.updated` turidagi hodisa (rol/ruxsat o'zgarsa server sessiyani yopadi, 0.5.5, shuning uchun alohida ruxsat hodisasi kerak emas).

F.7.2. API:
```ts
const can = usePermission('clients.assign');            // boolean
const canAll = usePermissions(['a.b', 'c.d']);          // AND (0.3.3)
<Can permission="clients.export">…</Can>                // yashiradi
<Can permission="…" fallback="disable">…</Can>          // o'chirilgan holatda ko'rsatadi
```
Kalitlar `packages/shared` dagi `Permission` turidan; noto'g'ri kalit — kompilyatsiya xatosi.

F.7.3. **Marshrut himoyasi:** `router.tsx` har marshrutga `handle: { permission?: Permission | Permission[], anyOf?: Permission[], segments?: Segment[] }` beradi. `RequirePermission` guard'i yo'q ruxsatda `/403` (sahifa «Ruxsat yo'q») ko'rsatadi, URL o'zgarmaydi. Menyu punkti ham xuddi shu `handle`dan olinadi: marshrut ro'yxati va menyu **bitta manbadan**.

F.7.4. **Tugma himoyasi:** ruxsati yo'q amal tugmasi **yashiriladi** (`<Can>`). Istisno: ruxsat yo'qligini bilish foydali bo'lgan joyda (masalan eksport) o'chirilgan holat va tushuntirish ko'rsatiladi (dizayner hal qiladi, mantiq `fallback` prop'i orqali).

F.7.5. **Faqat qulaylik.** Ruxsat serverda tekshiriladi (A.4.3). Frontend yashirishi xavfsizlik emas. Server `403 FORBIDDEN` qaytarsa F.5.1.1 qoidasi (toast + `me` ni qayta olish).

F.7.6. **Ruxsatdan tashqari shartlar** (rol emas, ma'lumot shartlari) alohida hisoblanadi:
- Segment almashtirish va ko'chirish: `clients.moveToWholesale` (admin va operator), `clients.moveToRetail` (admin va optom menejer) (1.14.5, 1.17). Tugma faqat joriy segmentga mos yo'nalish uchun ko'rsatiladi.
- `deals.reopenSpam`: `SPAM` murojaatni qayta ochish tugmasi faqat shu ruxsat bilan.
- `clients.history`: kartada «Tarix» bo'limi.
- `clients.readAll`: doska va mijozlar ro'yxatida «Mas'ul» filtri (admin).
- `users.manage`, `sessions.manage`, `settings.manage`, `audit.read` — Sozlamalar bo'limlari.
- `clients.merge`, `clients.assign`, `clients.export`, `clients.trash` — mos tugmalar.

F.7.7. Rol nomi UI uchun (`Admin`, `Operator`…) i18n'dan olinadi; mantiq `role`ga qaramaydi (0.2).

---

## F.8. Marshrutlar va sahifalar

Marshrutlar `React.lazy` / React Router `lazy` bilan **route darajasida** bo'linadi (F.14.1). Menyu tartibi manba 3.1 dagidek, faqat hozir mavjud modullar ko'rinadi; qolganlari modul ulanganda `router.tsx`ga qo'shiladi.

### F.8.1. 0- va 1-modul sahifalari (aniq)

| Yo'l | Sahifa | Ruxsat | API |
|---|---|---|---|
| `/login` | Kirish | ochiq | `POST /auth/login`, `POST /auth/refresh` |
| `/403` | Ruxsat yo'q | kirgan | — |
| `*` | Topilmadi | — | — |
| (oyna) Mening akkauntim | Parol, sessiyalar, o'rnatish, chiqish | kirgan | `GET /auth/me`, `POST /auth/change-password`, `GET/DELETE /auth/sessions`, `POST /auth/logout` |
| `/deals` | **Savdo doskasi** (kanban) | kirgan (CRM roli) | `GET /deals/board`, `GET /deals/board/stages/:stageId`, `GET /pipeline/stages`, `PATCH /deals/:id/stage`, `POST /deals/:id/win|lose|spam|reopen|mark-unread`, `PATCH /deals/:id`, `GET /users?…` (mas'ul filtri, `users.readBasic`), `POST /clients` |
| `/deals/unsorted` | **Yangi kelganlar** (navbat) | kirgan | `GET /deals/unsorted`, `POST /deals/:id/accept`, `POST /clients/assign` (admin, `clients.assign`) |
| `/clients` | **Mijozlar** ro'yxati va tablar | kirgan | `GET /clients`, `GET /clients/counts`, `POST /clients`, `GET /clients/export.csv` (`clients.export`), `POST /clients/trash` (`clients.trash`), `POST /clients/merge` (`clients.merge`), `POST /clients/assign` |
| `/clients/trash` | Savat | `clients.trash` | `GET /clients/trash`, `POST /clients/:id/restore` |
| `/clients/:id` | **Mijoz kartasi** (alohida sahifa/oyna, F.8.3) | kirgan | `GET /clients/:id`, `PATCH /clients/:id`, `GET/POST /clients/:id/vehicles`, `PATCH/DELETE /vehicles/:id`, `PUT/DELETE /clients/:id/star`, `POST /clients/:id/move-segment`, `GET /clients/:id/events` (`clients.history`), `GET/POST /clients/:id/complaints`, `POST /complaints/:id/resolve`, `POST /clients/:id/product-requests`, `POST /product-requests/:id/resolve`, `GET /custom-fields`, deal amallari |
| `/settings` | Sozlamalar (bo'limlar ro'yxati, qidiruv) | `settings.read` yoki `settings.manage` | `GET /settings` |
| `/settings/company` | Kompaniya (nom, logotip, vaqt zonasi, ish vaqti, segmentlar, til, valyuta) | `settings.manage` | `GET/PATCH /settings`, `DELETE /settings/:key` |
| `/settings/security` | Xavfsizlik (urinishlar limiti, sessiya kunlari) | `settings.manage` | `GET/PATCH /settings` |
| `/settings/pipeline` | **Voronka bosqichlari** (Dona/Optom almashtirgichi shu sahifada) | `settings.manage` | `GET/PUT /pipeline/stages` |
| `/settings/distribution` | **Murojaatlarni taqsimlash** (Dona/Optom) | `settings.manage` | `GET/PUT /distribution`, `GET /users?…` |
| `/settings/lead-sources` | **Lid manbalari** va forma konstruktori | `settings.manage` | `GET/POST /lead-sources`, `PATCH/DELETE /lead-sources/:id`, `GET /custom-fields` |
| `/settings/custom-fields` | **Mijoz maydonlari** | `settings.manage` | `GET/PUT /custom-fields` |
| `/settings/lists` | Ro'yxatlar: yo'qotish sabablari, viloyatlar, manbalar, mashina turlari, optom narx turlari, o'z telefonlarim | `settings.manage` | `GET/PATCH /settings` (`deals.lostReasons`, `clients.regions`, `clients.sources`, `vehicles.types`, `wholesale.priceTypes`, `company.ownPhones`) |
| `/settings/users` | **Xodimlar va loginlar** | `users.manage` | `GET/POST /users`, `GET/PATCH/DELETE /users/:id`, `POST /users/:id/password`, `GET/DELETE /users/:id/sessions` (`sessions.manage`) |
| `/settings/audit` | **Aralashuvlar / audit jurnali** | `audit.read` | `GET /audit` |
| `/f/:slug` | **Ochiq forma** (login talab qilinmaydi, alohida yengil bundle) | ochiq | `GET/POST /api/public/forms/:slug` (`/api/v1` emas, F.8.4) |

### F.8.2. Keyingi modullar (modul nomi bilan)
Har biri o'z TZ'si tasdiqlangach batafsil yoziladi. Quyidagi yo'llar menyu manba 3.1 bilan mos:

| Yo'l | Sahifa | Qaysi modul API'si |
|---|---|---|
| `/` | Ish stoli (bosh sahifa) | 7-modul (analitika, ish stoli) |
| `/inbox`, `/inbox/:clientId` | Suhbatlar (yagona inbox, chat, ichki izoh, shablonlar) | 2-modul |
| `/tasks` | Vazifalar, eslatmalar | 3-modul |
| `/notifications` (oyna) | Bildirishnomalar (qo'ng'iroq) | 3-modul |
| `/orders`, `/orders/new` | Savdo: buyurtmalar, yangi buyurtma | 4-modul |
| `/payments` | To'lovlar (cheklar) | 4-modul / 9-modul (AI o'qishi) |
| `/staff`, `/staff/payroll` (Mening oyligim) | Xodimlar, davomat, oylik | 5-modul |
| `/settings/attendance`, `/settings/payroll` | Davomat zonalari, oylik stavkalari | 5-modul |
| `/shop-orders` | Mobil do'kon buyurtmalari (xodim tomoni) | 8-modul |
| `/shop-app/*` | Mijozlar do'koni (alohida kirish `shop.html`) | 8-modul |
| `/settings/shop` | Do'kon sozlamalari, bannerlar | 8-modul |
| `/analytics` | Analitika | 7-modul |
| `/settings/auto-messages`, `/settings/templates`, `/settings/reminders`, `/settings/automation` | Avtoxabarlar, tayyor javoblar, eslatma va smena, avtomatika qoidalari | 6-modul (2-modul shablonlar) |
| `/settings/channels/{telegram,telegram-accounts,whatsapp,instagram,messenger,sms}`, `/settings/ai`, `/settings/stt`, `/settings/coach`, `/settings/phone` | Kanallar, AI, nutq matnga o'girish, murabbiy, telefoniya (`/settings/payments` «Onlayn to'lov» — olib tashlandi, F.16.17) | 9-modul (integratsiyalar) |
| `/settings/backup`, `/settings/system`, `/settings/rules-book` | Zaxira va CSV import/eksport, tizim holati, kelishilgan qoidalar | 7-modul |

Savdo doskasi kartochkasidagi zanjir qadami 6-modul API'sidan olinadi: `GET /api/v1/automation/follow-up-chains?dealIds=` (1-modul 6-modulni chaqirmaydi). Vazifa oynasidagi «SMS eslatma» ham 6-modulniki: `GET|POST /api/v1/automation/reminder-sms/:taskId`.

Bu sahifalar tegishli modul ulangan bo'lsa menyuda ko'rinadi (modul bo'lmasa menyu punkti qo'shilmaydi). Menyu punkti sanoq belgisi (o'qilmagan, muddati o'tgan) modul ulanganda `NavItem.badge` hook'i orqali qo'shiladi.

### F.8.3. Mijoz kartasi (`/clients/:id`)
- Doskadan, ro'yxatdan, qidiruvdan ochilganda sahifa ustida **oyna (modal route)** sifatida: `/clients/:id` URL'i o'zgaradi, orqaga tugmasi oynani yopadi. To'g'ridan-to'g'ri havolada to'liq sahifa.
- Bo'limlar: asosiy ma'lumot (ism, telefonlar, viloyat, manba, til), qo'shimcha maydonlar, mashinalar, manzillar, optom profili (faqat `WHOLESALE` segmentda), faol murojaat va yopilganlar, shikoyat va tovar so'rovlari, tarix (`clients.history`).
- Mobilda (≤ 680 px) chap panel «ⓘ» tugmasi bilan ochiladi (manba 3.10).
- Tahrirlash avtosaqlash bilan (F.11), alohida «Saqlash» tugmasi yo'q (manba 3.8).
- Kartani ochganda `GET /clients/:id`; ochiq vaqtida `client.updated` hodisasi F.6.2 qoidasi bilan.
- Mijoz boshqa xodimniki bo'lsa, faqat ko'rish: yozish cheklovi 2-modulda; karta tahriri (1.5) ruxsat berilgan.

### F.8.4. Ochiq forma (`/f/:slug`)
- Alohida kichik kirish nuqtasi: auth, socket, TanStack Query shell'siz (faqat `fetch` o'rniga ham `apiClient`ning `public` varianti: `api.publicGet/publicPost`, tokensiz va refresh'siz).
- `GET /api/public/forms/:slug` → forma ko'rinishi. `404 FORM_NOT_FOUND` → «Forma topilmadi».
- Maydonlar `form.fields`dan dinamik: `TEXT`, `PHONE`, `TEXTAREA`, `required`. Yashirin honeypot maydon `website` (ko'rinmaydi, foydalanuvchi to'ldirmaydi, bo'sh yuboriladi).
- `200 { ok: true }` → «✅ Rahmat! Arizangiz qabul qilindi…» (matn i18n'da; kompaniyaga xos qismi forma sozlamasidan). `400` → maydon xatolari, `429` → «Ko'p ariza yuborildi, keyinroq urinib ko'ring».
- Til: brauzer tili, uz/ru. Logotip `company.logoUrl`.

### F.8.5. Doska (kanban) xatti-harakati
- Ustunlar `GET /deals/board`dan; har ustunda `count`, `sumUzs` (matn, `Decimal`; formatlash `Intl.NumberFormat`, songa aylantirib hisoblanmaydi), 20 ta kartochka, `nextCursor`, `oldCount`.
- Sudrash va tashlash: **headless** hook `useBoardDnd` (`@dnd-kit/core` ostida, `ui/` orqali ochiladi). Tashlanganda `PATCH /deals/:id/stage` optimistic (F.5.5). Klaviatura bilan ham ishlaydi (menyudan «Bosqichga o'tkazish»). Telefonda sudrash o'rniga kartochka menyusi ishlatiladi.
- Yopilgan (`WON`, `LOST`) ustunlar `includeClosed` tanlanganda ko'rinadi. Spam doskada ko'rinmaydi (1.7.4).
- Filtrlar: `q`, `noTask`, `ownerId` (faqat `clients.readAll`), `includeClosed`. Filtr holati URL query'sida (`?q=…&owner=…`), shuning uchun havolani ulashsa bo'ladi.
- Yopish amallari (`win`, `lose`, `spam`, `reopen`) oyna orqali: `lose` da sabab `settings.public → deals.lostReasons` ro'yxatidan; `requiresComment`/`requiresProduct` bayroqlariga qarab izoh yoki tovar matni majburiy (forma darajasida shared sxema bilan).
- `primaryTask` hozircha `null` (3-modul ulangunga qadar), kartochka bu maydonni xavfsiz ko'rsatadi.

### F.8.6. «Yangi kelganlar»
- Ro'yxat `lastActivityAt asc` (eng uzoq kutgan tepada). Qatorda: mijoz, kanal, oxirgi xabar vaqti va matni, **Qabul qilish** tugmasi.
- Qabul qilish: tugma band → `POST /deals/:id/accept`. Muvaffaqiyatda karta ochiladi yoki doskaga o'tiladi (sozlama emas, standart: qator yo'qoladi, toast). `409 DEAL_ALREADY_TAKEN` → F.5.5 jadvali.
- Admin: qator tanlash va «Xodimga berish…» (`POST /clients/assign`, sabab majburiy, 1–500 belgi).
- Menyuda «Yangi kelganlar» soni: `board.unsortedCount`dan va `deal.created`/`deal.accepted` hodisalaridan.
- `leads.unsortedEnabled = false` bo'lsa (segment) sahifa menyuda yo'q.

### F.8.7. Mijozlar sahifasi
- Tablar: `ALL`, `BOUGHT`, `NOT_BOUGHT`, `REQUESTS_PENDING`, `REQUESTS_RESOLVED`, `COMPLAINTS_OPEN`, `COMPLAINTS_RESOLVED`. Sonlar `GET /clients/counts` dan (bitta so'rov).
- Qidiruv: yuqori panel global qidiruvi va sahifa qidiruvi (F.12.5). Operatorda «Mas'ul» filtri yo'q (1.5).
- Ommaviy amallar: tanlash → «Mas'ul tayinlash» (`clients.assign`), «Savatga» (`clients.trash`), «Eksport» (`clients.export`, `api.download`).
- Yangi mijoz: ism, telefon, mashina (ixtiyoriy). `409 CLIENT_EXISTS` → mavjud kartani ochish taklifi.
- Birlashtirish: ikki mijoz tanlanadi → asosiy tanlanadi → tasdiqlash oynasi (qaytarib bo'lmasligi haqida ogohlantirish) → `POST /clients/merge`.
- Ro'yxat virtualizatsiya bilan (F.14.2).

---

## F.9. Segment va `X-Segment`

F.9.1. `authStore.user.segment` — xodimning standart segmenti (0.2.1). Admin bo'lmaganda **o'zgarmaydi**, almashtirgich ko'rinmaydi, `X-Segment` yuborilmaydi (yuborilsa ham server e'tiborsiz qoldiradi).

F.9.2. **Admin** (`segment.switch` ruxsati): xodim menyusida «Savdo turi: Dona | Optom» almashtirgichi (manba 3.2). Tanlangan segment `segmentStore`da (zustand). Standart `RETAIL` (0.2.1). Tanlov shu brauzerda `storage` orqali eslab qolinadi.

F.9.3. `apiClient` har so'rovga `X-Segment: <joriy segment>` qo'shadi, agar xodimda `segment.switch` bo'lsa. Segmentga bog'liq bo'lmagan so'rovlar (`/auth/*`, `/users`, `/audit`) ham yuboradi: server e'tiborsiz qoldiradi, istisno kodi kerak emas.

F.9.4. `company.segments`da `WHOLESALE` o'chiq bo'lsa (0.2.2) almashtirgich ko'rinmaydi va segment doim `RETAIL`.

F.9.5. **Almashtirganda:**
1. `segmentStore.segment` o'zgaradi.
2. Query key'lar segmentni o'z ichiga olgani uchun (F.5.2) yangi segment uchun yangi so'rovlar ketadi, eski keshga tegilmaydi (qaytib kelsa darhol ko'rinadi, `staleTime`dan keyin yangilanadi).
3. Ochiq mijoz kartasi boshqa segmentniki bo'lsa yopiladi. Marshrut ichidagi `:id` sahifalar ro'yxatga qaytariladi.
4. `socket.emit('segment.set', { segment })` (F.6.1).
5. Menyu pastki qismi joriy bo'limni ko'rsatadi: «Dona» yoki «Optom».
6. Sozlamalarda segmentli bo'limlar (Voronka, Taqsimlash) o'z almashtirgichiga ega va ular **yuqori panel segmentidan mustaqil**: sahifa ichidagi tanlov faqat shu sahifaning so'rovlariga `X-Segment` sifatida `segment` parametri bilan beriladi (`api.get(…, { segment })` qiymati sarlavhani bekor qiladi). Bu ish manba 4-bo'lim: «Dona | Optom almashtirgichi bu sahifaning ham yuqorisida».

F.9.6. Segmentga bog'liq UI (optom profili bo'limi mijoz kartasida, «Optom»ga ko'chirish tugmasi, `wholesale.priceTypes`) joriy segment bo'yicha ko'rsatiladi.

---

## F.10. Aloqa holati va banner'lar (manba 3.6, 3.8)

Hamma banner'lar `app/layout/Banners.tsx`da, ularning **holati** alohida hook'larda, ko'rinishi dizayn qatlamida. Ustuvorlik (bir vaqtda ko'p bo'lsa tepadan pastga): Yangi versiya (majburiy) → Offline → Server bilan aloqa yo'q → Sekin aloqa.

| Banner | Qachon | Matn (i18n kaliti) | Xatti-harakat |
|---|---|---|---|
| **Offline** | `navigator.onLine === false` yoki `offline` hodisasi | «⚠ Internet aloqasi yo'q. Xabarlar aloqa tiklangach yuboriladi.» | `online` hodisasi bilan yo'qoladi; faol query'lar `invalidate` (TanStack `onlineManager` ham ulanadi) |
| **Server bilan aloqa yo'q** | Saqlash so'rovi `NETWORK`/`TIMEOUT` yoki 5xx bilan tugadi, yoki socket > 10 s uzilgan | «Server bilan aloqa yo'q. O'zgarishlar aloqa tiklanganda saqlanadi.» | Avtosaqlash navbati har **5 soniyada** qayta uradi (F.11.4). Tiklanganda «Aloqa tiklandi — saqlandi» toast |
| **Sekin aloqa (1)** | So'rov **0,3 s** dan uzoq | Sahifa sarlavhasi yonida aylanuvchi belgi + tepada yupqa chiziq | Faol so'rovlar soni `useIsFetching()+useIsMutating()` bo'yicha |
| **Sekin aloqa (2)** | So'rov **4 s** dan oshdi | Pastda «Aloqa sekin — kutilmoqda…» | So'rov tugaganda yo'qoladi |
| **Server javob bermadi** | So'rov **15 s** (Qarorlar F.16.5) ichida javob yo'q (`TIMEOUT`) | «Server javob bermadi. Internetni tekshiring.» | **Qayta urinish** tugmasi: xato bergan query'ni `refetch`, mutatsiyani qayta yuborish (faqat ruxsat etilgan, F.11 navbatidagilarni) |
| **Yangi versiya** | F.13.4 | «✨ Yangi versiya bor — Yangilash» | Yopsa bo'ladi |
| **Yangilash kerak** (majburiy) | Backend versiya mos kelmasligi (F.13.4) | «Yangilash kerak — CRM yangi versiyasi qo'yilgan, o'zgarishlar saqlanmayapti» | Yopib bo'lmaydi, qizil |

F.10.1. «So'rovni boshlagan tugma javob kelguncha band turadi» (manba): mutatsiya hook'idan `isPending` har tugmaga uzatiladi (`<Button loading>`), band paytda `onClick` e'tiborsiz. Forma tugmalari `formState.isSubmitting` va `isPending` ikkalasini hisobga oladi.

F.10.2. Sekin aloqa o'lchovi `apiClient`da: so'rov boshlanish vaqti `performance.now()`, `NetworkActivityStore` (faol so'rovlar va eng eski boshlanish vaqti) taymerlar (300 ms, 4 s, 15 s) bilan yangilanadi. Davomiy `setInterval` emas, faqat faol so'rov bo'lganda taymer ishlaydi.

F.10.3. **PWA oflayn sahifa** (manba 3.6, 5.3): service worker navigatsiya so'rovi tarmoqqa chiqmasa, oddiy «Internet aloqasi yo'q — aloqa tiklangach o'zi ochiladi» sahifasini beradi (statik HTML, precache). Aloqa tiklanganda `online` hodisasi bilan sahifa o'zi qayta yuklanadi. **Ma'lumotlar oflayn keshlanmaydi** (API javoblari service worker keshiga tushmaydi).

F.10.4. Telefon qobiq ilovasidagi (Android) «Qayta urinish» va har 5 soniyada tekshirish — frontend ilovasining ishi emas (F.1.4).

---

## F.11. Avtomatik saqlash (manba 3.8: ~0,4 s)

F.11.1. **Qamrov.** Avtosaqlash faqat **tahrirlash formalari** uchun: mijoz kartasi maydonlari (`PATCH /clients/:id`), mashina maydonlari, qo'shimcha maydonlar, optom profili. Amalli tugmalar (`win`, `lose`, `assign`), yaratish formalari va **Sozlamalar** formalari avtosaqlashga kirmaydi: ular aniq «Saqlash»/amal tugmasi bilan (manba 3.8: «faqat Sozlamalar ichidagi ayrim formalarda “Saqlash” bor»). Foydalanuvchi o'zgartirgan sozlama `PATCH /settings` ni «Saqlash» bilan yuboradi; sozlama formalari butun bo'lim bo'yicha `items[]` bilan bitta tranzaksiya (0.7.4).

F.11.2. **`useAutosave(options)`** (`lib/autosave.ts`): 
- `debounceMs: 400`.
- Maydon o'zgarishlari (`dirty` maydonlar) yig'iladi, 400 ms jim turilgach **bitta** `PATCH` bilan yuboriladi: faqat o'zgargan maydonlar + joriy `version`.
- Yuborish paytida yangi o'zgarish bo'lsa, u keyingi `PATCH` ga navbatga turadi. Bir yozuv uchun bir vaqtda bitta so'rov (ketma-ket, tartib saqlanadi). Har muvaffaqiyatdan keyin `version` yangilanadi (aks holda o'z `PATCH`imiz 409 beradi).
- Matn maydonlarida (input/textarea) har tugma bosilganda emas, debounce bilan; `select`, `checkbox`, `date` kabilarda o'zgarish zahoti yuboriladi (debounce 0, lekin baribir navbat orqali).
- Holat ko'rsatkichi: `idle | dirty | saving | saved | error` (`useAutosaveStatus`), UI «Saqlanmoqda… / Saqlandi / Xato» deb ko'rsatadi (dizayn keyin).
- Validatsiya: yuborishdan oldin shared Zod sxema bilan; xato bo'lsa so'rov yuborilmaydi, maydon xatosi ko'rinadi, qiymat navbatda qolmaydi.

F.11.3. **Oyna yopilganda** (manba 3.8): `pagehide` va `visibilitychange: hidden` hodisalarida navbatdagi o'zgarishlar darhol `keepalive: true` bilan yuboriladi (`api.patch(…, { keepalive: true })`; tana 64 KB dan kichik bo'lishi shart, brauzer cheklovi). Garantiya yo'q: «saqlashga harakat qiladi» (manba). Bundan tashqari `beforeunload` da yuborilmagan o'zgarish bo'lsa brauzer standart ogohlantirishi chiqadi.

F.11.4. **Aloqa yo'q paytida:**
- `NETWORK`/`TIMEOUT`/5xx: o'zgarishlar xotiradagi navbatda qoladi (diskka yozilmaydi, F.10.3: oflayn saqlanmaydi), banner «Server bilan aloqa yo'q. O'zgarishlar aloqa tiklanganda saqlanadi.» chiqadi.
- Har **5 soniyada** qayta uriniladi; muvaffaqiyatda «Aloqa tiklandi — saqlandi».
- Sahifa yangilansa yoki yopilsa, xotiradagi navbat yo'qoladi (shuning uchun `beforeunload` ogohlantirishi).
- **Sessiya tugagan bo'lsa** (`forceLogout`): navbatdagi saqlanmagan o'zgarishlar `sessionStorage`ga **parolsiz**, faqat `{ entity, id, fields }` ko'rinishida yoziladi. Qayta kirgach, shu yozuv uchun «Kiritilmay qolgan o'zgarishlar bor: Qo'llash | Bekor qilish» taklifi chiqadi (manba 1.2 → 3.8). `Qo'llash` bosilsa yuboriladi, `version` farq qilsa F.11.5. Token yoki boshqa maxfiy narsa yozilmaydi; `logout` (xodim o'zi chiqdi) da bu yozuv saqlanmaydi.

F.11.5. **409 (versiya ziddiyati) formada:**
1. Forma yopilmaydi, kiritilgan qiymatlar o'chmaydi.
2. Yozuv serverdan qayta olinadi.
3. Mahalliy `dirty` maydonlar va serverdagi qiymat bir-biridan farq qilsa, har maydon uchun tanlov: «Sizniki» (qayta yuboriladi, yangi `version` bilan) yoki «Serverdagi» (mahalliy o'zgarish tashlanadi).
4. Farq qilmasa (boshqa xodim boshqa maydonni o'zgartirgan): avtomatik birlashtiriladi (`version` yangilanadi, mahalliy maydonlar yangi `version` bilan qayta yuboriladi, 1 marta).
5. `client.updated` socket hodisasi kelsa va forma `dirty` bo'lsa, F.6.2.6 qoidasi.

F.11.6. Bir formada ikki xodim bir vaqtda yozishining oldini olish alohida: «shu mijoz bilan … ishlayapti» ko'rsatkichi (F.6.3).

---

## F.12. i18n, tema, ovoz, qidiruv, klaviatura

### F.12.1. i18n (uz/ru, manba 3.3)
- `i18next`. Tillar: `uz` (lotin), `ru`. Standart — `company.defaultLocale` (`uz`).
- Fayllar nomlar maydoni bo'yicha: `common`, `auth`, `errors`, `deals`, `clients`, `settings`, `users`… Namespace lazy yuklanadi (feature bilan birga).
- Kalitlar **mantiqiy** (`deals.board.empty`), matn kalit sifatida emas. Tarjima yetishmasa `uz`ga qaytadi, development'da konsolda ogohlantirish. Yetishmayotgan kalitlar CI'da skript bilan tekshiriladi (`pnpm i18n:check`: uz va ru kalitlari teng bo'lishi shart).
- Almashtirgich xodim menyusida «UZ | RU». Almashtirilganda matn **qayta yuklamasdan** o'zgaradi.
- Tanlov **shu brauzerda** eslab qolinadi (manba 3.3: boshqa qurilmaga o'tmaydi) va `user.locale`dan ustun. Tanlov serverga yozilmaydi (manba shunday), `user.locale` faqat boshlang'ich qiymat.
- Sana va son: `Intl.DateTimeFormat`/`NumberFormat` joriy til va `company.timezone` bilan. Vaqt UTC'da keladi (A.4.6), ko'rsatishda **kompaniya vaqt zonasi** (`company.timezone`), brauzer zonasi emas. Pul qiymatlari satr (`Decimal`) bo'lib keladi, frontend ularni `number`ga aylantirmaydi (faqat ko'rsatish uchun format).
- Backend matn emas, **kod** qaytaradi (A.4.10): xato va bildirishnomalar matni shu fayllardan.
- Mijozga yuboriladigan xabar tili (avtoxabar, shablon) interfeys tilidan alohida (manba 3.3) — 2-modulda.
- Bosqich nomlari: `PipelineStage.nameUz`/`nameRu` dan joriy tilga qarab tanlanadi (ruscha bo'sh bo'lsa o'zbekcha, 1.3.4).

### F.12.2. Tema (manba 3.4)
- Standart **qorong'i**. Xodim menyusida «Qorong'i fon» tugmasi. `data-theme="dark|light"` `<html>`da, CSS o'zgaruvchilari shunga qarab almashadi (qiymatlarni dizayner beradi).
- Tanlov brauzerda eslab qolinadi; login sahifasi ham shuni hisobga oladi. Sahifa chiqishidan oldin `index.html`dagi kichik inline skript temani o'rnatadi (miltillashsiz).

### F.12.3. Ovozli bildirishnoma (manba 3.4)
- Menyuda yoqish/o'chirish; holat brauzerda eslab qolinadi. Yoqilganda brauzer ekran bildirishnomasiga ruxsat so'raladi (F.13.5).
- Signal turlari: yangi xabar (ikki ohangli), o'tkazib yuborilgan qo'ng'iroq va xodimga ogohlantirish (boshqa signal), forma arizasi (qo'ng'iroq ohangi). Ovoz fayllari `public/sounds/`.
- Brauzer avtoplay cheklovi: foydalanuvchi birinchi marta sahifa bilan o'zaro ta'sir qilmaguncha ovoz chalmaydi; `AudioContext` birinchi bosishda «ochiladi».
- Qoida: operatorga faqat o'zining yoki mas'ulsiz mijozlar hodisalari bo'yicha signal; bu server hodisasining o'zi shunday filtrlangani uchun (F.6.2.3) frontend qo'shimcha filtrlamaydi.
- Hodisa → signal xaritasi `realtime/sounds.ts`da; 0–1 modulda faqat `form.submitted` va `deal.created` (yangi kelganlarga). Qolganlari (xabar, qo'ng'iroq) 2- va 9-modullarda.

### F.12.4. Global qidiruv (manba 3.2, Ctrl+K)
- Yuqori panelda qidiruv maydoni. **Ctrl+K** (macOS: Cmd+K) maydonga o'tadi. Kamida 2 belgi, debounce 250 ms.
- 0–1 modulda manba: `GET /clients?q=` (limit 8). Buyurtma natijalari (raqam bo'yicha, 4 tagacha) 4-modul va yagona `GET /search` (7-modul) ulanganda qo'shiladi.
- Natija ro'yxati: ↑/↓ bilan tanlash, **Enter** — birinchi (yoki tanlangan) natija kartasi, **Esc** — tozalash va yopish. Bosilsa mijoz kartasi ochiladi.
- Kirill/lotin farqsiz qidiruvni **backend** qiladi (1.13.2); frontend so'rovni o'zgartirmay yuboradi.

### F.12.5. Klaviatura (manba 3.11)
`lib/hotkeys.ts` (bitta markaziy ro'yxatdan). **Ctrl+K** — qidiruv; **Esc** — eng ustki ochiq oyna/qidiruv yopiladi (oyna steki). Chatdagi `/` va Ctrl+V — 2-modul. Matn maydonida yozilayotganda harf klavishlari qisqartmalari ishlamaydi.

### F.12.6. Yuqori panel va menyu
- Chap menyu: guruhlar **Asosiy**, **Savdo**, **Boshqaruv** (admin bo'lmaganlarga «Shaxsiy», faqat «Mening oyligim», 5-modul). Yig'ish tugmasi (tanlov brauzerda eslab qolinadi). Ekran ≤ 1100 px da ikonka ko'rinishi; telefonda (≤ 680 px) chap menyu yo'q, uning o'rnida pastki tab panel (F.14.4, F.16.23). Pastki qism: kompaniya nomi (`company.name`) va joriy bo'lim (Dona/Optom). Manbadagi «KALODKA.UZ CRM» yozuvi kodga yozilmaydi (A.1.2).
- Yuqori panel: sahifa nomi va yo'l (breadcrumb, `route.handle.title`) — sahifa nomi ko'rinadigan yagona joy (F.1.5), global qidiruv, «+ Buyurtma» (4-modul), davomat tugmasi (5-modul), tizim holati belgisi (9-modul, faqat admin), bildirishnoma qo'ng'irog'i (3-modul), xodim menyusi.
- Xodim menyusi: ism va rol; Mening akkauntim; Ko'rinish (Savdo turi — faqat `segment.switch`, Til, Qorong'i fon, Ovozli bildirishnoma); Tizim («Yangilash», «Ilova qilib o'rnatish» kerak bo'lganda); Chiqish.
- Hozirgi modullarda ishlaydigan qismi: sahifa nomi, qidiruv, xodim menyusi, segment almashtirgichi. Qolgan joylar modul ulanganda to'ldiriladigan **slot**lar (`TopBar.slots`).

---

## F.13. PWA, bildirishnomalar, yangi versiya

### F.13.1. Manifest (manba 5.3)
`vite-plugin-pwa`: `name = company.name` emas, statik manifest ishlab chiqarish vaqtida; ammo kompaniya nomi/ikonka har mijozga xos bo'lgani uchun manifest **build vaqtida `.env` (`VITE_APP_NAME`, ikonkalar papkasi)dan** yig'iladi (Qarorlar F.16.6). `display: standalone`, `start_url: /`, `scope: /`, `theme_color`/`background_color` — dizayn tokenlaridan. Yorliqlar (`shortcuts`): «Suhbatlar» (`/inbox`, 2-modul ulanganda) va «Savdo» (`/deals`). Ikonkalar 192/512 va `maskable`.

### F.13.2. Service worker
- `injectManifest` rejimi, `src/pwa/sw.ts`: statik fayllar (JS, CSS, shrift, ikonka, oflayn sahifa) **precache**.
- **API va Socket.IO so'rovlari keshlanmaydi** (`NetworkOnly`). Navigatsiya: tarmoq, yiqilsa oflayn sahifa (F.10.3). Maxfiy ma'lumot hech qachon service worker keshiga tushmaydi.
- `/api/*` va `/socket.io/*` service worker `fetch` ushlagichidan istisno.

### F.13.3. O'rnatish
`beforeinstallprompt` ushlanadi va saqlanadi. «Ilova qilib o'rnatish» tugmasi (xodim menyusida va «Mening akkauntim»da) **faqat hali o'rnatilmagan bo'lsa** (`display-mode: standalone` emas va hodisa bor) ko'rinadi; bosilsa `prompt()`. O'rnatilgan ilovada «↻ Yangilash» tugmasi (sahifani qayta yuklaydi, yangi versiya bo'lsa service worker'ni yangilaydi).

### F.13.4. Yangi versiya (manba 3.8)
- Ikki manba:
  1. Service worker yangilanishi: yangi SW `waiting` holatiga o'tdi (`registerType: 'prompt'`).
  2. Backend versiyasi: har API javobida `X-App-Version` sarlavhasi (Qarorlar F.16.7). Yig'ilgan frontend `import.meta.env.VITE_APP_VERSION` bilan solishtiriladi.
- Yengil holat: «✨ Yangi versiya bor — Yangilash» paneli (yopsa bo'ladi). «Yangilash» bosilsa: yuborilmagan o'zgarishlar bo'lsa avval navbat yuboriladi (F.11), keyin `skipWaiting` + sahifa qayta yuklanadi.
- **Majburiy (qizil, yopib bo'lmaydi):** server API versiyasi mos kelmasa (`426` kodi `CLIENT_OUTDATED` (S.2.13) yoki `X-Min-Client-Version` > hozirgi). Bu holatda mutatsiyalar bloklanadi (o'zgarishlar saqlanmasligi aniq) va panel «Yangilash kerak — CRM yangi versiyasi qo'yilgan, o'zgarishlar saqlanmayapti» chiqadi.
- Version tekshiruvi: sahifa fokusga qaytganda va har 10 daqiqada SW `update()`.

### F.13.5. Web Push (manba 5.4)
- Faqat brauzer qo'llasa (`serviceWorker`, `PushManager`, `Notification`). Ilovani ochgandan **~4 soniya** keyin, ruxsat hali berilmagan (`Notification.permission === 'default'`) bo'lsa taklif: «🔔 Yangi xabar va qo'ng'iroqlar telefoningizga bildirishnoma bo'lib kelsinmi? [Yoqish] [Keyin]».
- «Keyin» → 3 kun qayta so'ralmaydi (vaqt belgisi brauzerda). Ruxsat `denied` bo'lsa so'ralmaydi.
- «Yoqish» → `Notification.requestPermission()` → `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })`. VAPID ochiq kalit `GET /api/v1/push/vapid-public-key`dan (backend 3-modul, Qarorlar F.16.8). Obuna `POST /push/subscriptions` bilan yuboriladi (qurilma turi, `userAgent`). Chiqishda `DELETE /api/v1/push/subscriptions` (tana `{ endpoint }`). Bir xodimda bir nechta qurilma bo'lishi mumkin; yaroqsiz obunalarni server o'chiradi.
- `push` hodisasi SW'da: `{ title, body, tag, data: { clientId, url } }` ko'rsatiladi. **CRM oynasi ochiq va ko'rinib turgan bo'lsa bildirishnoma ko'rsatilmaydi** (`clients.matchAll({ type: 'window' })` va `visibilityState === 'visible'`), ovoz/belgi yetarli (manba 5.4).
- `notificationclick`: ochiq oyna bo'lsa fokus va `data.url`ga `postMessage` bilan o'tish; bo'lmasa `clients.openWindow(data.url)` (masalan `/inbox/:clientId`).
- Bu bo'lim 0–1 modulda **faqat obuna va ko'rsatish mexanizmi**. Hodisalarni (yangi xabar, qo'ng'iroq…) yuboradigan backend 2-, 3-, 9-modullarda; shuning uchun Web Push yoqish taklifi `VITE_PUSH_ENABLED` bayrog'i bilan ulanadi.

### F.13.6. Ekran bildirishnomasi (orqa fon, manba 3.4)
Ovozli bildirishnoma yoqilgan, sahifa orqa fonda (`document.hidden`) bo'lsa socket hodisasi uchun `new Notification(...)` (Web Push bo'lmagan holat). Bosilsa oyna fokuslanadi va tegishli mijoz ochiladi.

---

## F.14. Tezlik va mobil ko'rinish

### F.14.1. Kod bo'lish
- **Route darajasida lazy**: har sahifa `lazy: () => import('./pages/…')` (React Router) yoki `React.lazy`. Birinchi yuklanadigan bundle: auth, shell, login, router. Sahifa kodi faqat kirilganda.
- Og'ir kutubxonalar (drag-and-drop, forma konstruktori, grafik) faqat kerakli sahifada import qilinadi.
- `manualChunks`: `react`, `tanstack`, `i18n`, `socket` alohida. Ochiq forma (`/f/:slug`) alohida kirish nuqtasi (F.8.4).
- Menyu punktiga hover/focus bo'lganda shu sahifa chunk'i `prefetch` qilinadi.
- Byudjet: boshlang'ich JS (gzip) ≤ 200 KB (CI'da `size-limit` bilan tekshiriladi, Qarorlar F.16.9).
- `Suspense` chegarasi sahifa darajasida, `ErrorBoundary` har marshrutda (xato bo'lsa «Nimadir xato ketdi» + `requestId` + qayta urinish).

### F.14.2. Virtualizatsiya
- `@tanstack/react-virtual` bilan: Mijozlar ro'yxati, Yangi kelganlar, doska ustunlari (ustun 20 dan ko'p kartochka to'plasa), Tarix, Audit, Xodimlar ro'yxati. Bu 50 dan ko'p qator bo'lishi mumkin bo'lgan har ro'yxat uchun qoida.
- Qator balandligi o'zgaruvchan bo'lsa `measureElement`. Qidiruv natijalari (8 ta) virtualizatsiyasiz.
- Virtual ro'yxat `useInfiniteQuery` bilan: oxirgi 5 qator ko'ringanda `fetchNextPage`.
- Klaviatura va ekran o'qish moslamasi: virtualizatsiya `role="list"`, `aria-rowcount`, `aria-rowindex` bilan.

### F.14.3. Boshqa
- Doska kartochkalari `React.memo`, `key = dealId`. Socket yangilanishi faqat o'zgargan kartochkani qayta chizadi (`select` + strukturaviy bo'lishish).
- Rasmlar `loading="lazy"`, `avatarUrl` uchun o'lcham belgilangan.
- Shrift: tizim shriftlari yoki dizayner bergan `font-display: swap`.
- `React.StrictMode` development'da yoqiq; effektlar tozalanadi (socket va taymerlar).

### F.14.4. Telefon ko'rinishi (≤ 680 px, manba 3.10)
- Breakpoint **680 px** `ui/tokens.css`da bitta o'zgaruvchi va `useIsMobile()` hook'ida (`matchMedia('(max-width: 680px)')`).
- **Pastki tab panel** (F.16.23): ekran pastida 4 ta asosiy bo'lim (Suhbatlar, Savdo, Vazifalar, Mijozlar — xodimga ruxsat berilganlari; yetmasa menyudagi keyingi punktlar) va «Yana» tugmasi. «Yana» pastdan ochiladigan ro'yxatda qolgan barcha menyu punktlarini ko'rsatadi. Sanoq belgilari tab ikonkasida ham chiqadi, «Yana» ichidagilar yig'indisi «Yana» ustida. Panel iPhone pastki chizig'i uchun `safe-area-inset-bottom` ni hisobga oladi. Mijoz kartasida chap panel «ⓘ» tugmasi bilan ochiladi. Chat to'liq kenglikda, xabarga bosganda javob/nusxa tugmalari (2-modul). Yozish maydoni o'zi kattalashadi; klaviatura ochilganda chat sakramaydi (`visualViewport` va `100dvh`).
- **Doska:** ustunlar gorizontal aylantiriladi (scroll-snap). Sudrash o'rniga kartochka menyusi (F.8.5).
- **Telefonda yashiriladigan Sozlamalar bo'limlari:** Telegram, Telegram akkaunt, WhatsApp, Instagram, Messenger, SMS, AI yordamchi, Ovoz → matn, Zaxira va tarix (manba 3.10; «Onlayn to'lov» olib tashlandi, F.16.17). Sozlamalar marshrut `handle: { desktopOnly: true }` bilan belgilanadi; mobilda menyuda ko'rinmaydi, havola orqali ochilsa «Bu bo'lim faqat kompyuterda» sahifasi.
- Touch maqsadlar kamida 44 px (dizayn kelganda tokenlar bilan).
- `viewport-fit=cover`, xavfsiz hududlar (`env(safe-area-inset-*)`) CSS tokenlarida.
- Hover'ga tayanadigan funksiya yo'q (prefetch hover'da bo'lsa ham, asosiy amal hover'siz ishlaydi).

---

## F.15. Test

F.15.0. Vitest + Testing Library (`@testing-library/react`, `user-event`, `jest-dom`) + **MSW** (`msw/node`, testda; brauzerda faqat dev'da ixtiyoriy).

F.15.0.1. **Qoida:** har feature uchun kamida: muvaffaqiyatli holat, xato holati (kod bo'yicha matn) va ruxsat yo'q holati (A.4.11 ruhida). Test dizayn markupiga emas, **rol va matn (i18n kaliti qiymati)** bo'yicha (`getByRole`, `getByLabelText`).

F.15.0.2. **MSW:** `src/test/handlers/` modul bo'yicha. Handlerlar `packages/shared` Zod sxemalaridan **javob yasaydi** (factory: `makeClient()`, `makeDeal()`), shunda backend sxemasi o'zgarsa test yiqiladi. `onUnhandledRequest: 'error'`: kutilmagan so'rov testni yiqitadi (komponent ichidagi yashirin `fetch`ni ham ushlaydi).

F.15.0.3. Test utilitasi `renderWithProviders(ui, { route, user, permissions, segment })`: yangi `QueryClient` (`retry: false`, `gcTime: Infinity`), `MemoryRouter`, i18n (uz), auth holati, soxta socket (`createMockSocket()`: hodisani qo'lda `emit` qilish).

Majburiy test ro'yxati (0- va 1-modul):

| № | Soha | Tekshiruv |
|---|---|---|
| T1 | `apiClient` | Authorization, `X-Segment` (faqat `segment.switch`da), `X-Request-Id` xato obyektida |
| T2 | Refresh | Bir vaqtda 5 so'rov `AUTH_TOKEN_EXPIRED` oladi → `POST /auth/refresh` **bir marta**, 5 so'rov qayta yuboriladi |
| T3 | Refresh | Refresh 401 → `forceLogout`, kesh tozalanadi, `/login` |
| T4 | Refresh | Qayta yuborilgan so'rov yana 401 → cheksiz sikl yo'q |
| T5 | Refresh | Refresh tarmoq xatosi → chiqarilmaydi, banner |
| T6 | Sessiya | `AUTH_SESSION_REPLACED` → `/login?reason=replaced` + ogohlantirish matni; refresh urinilmaydi |
| T7 | Sessiya | Socket `session.revoked` → xuddi shu |
| T8 | Logout | `POST /auth/logout` yuboriladi, kesh tozalanadi; ikkinchi tab (`BroadcastChannel`) ham chiqadi |
| T9 | Login | Normallashtirish (`"  ALI   Vali "` → `"ali vali"`), tugma band, `429` da teskari sanoq, muvaffaqiyatda bosh sahifa |
| T10 | Boot | Cookie bor → `me` → shell; cookie yo'q → `/login` (xatosiz) |
| T11 | Ruxsat | `<Can>` yashiradi; marshrut `RequirePermission` → `/403`; `403` javob `me`ni qayta oladi |
| T12 | Segment | Admin almashtirganda yangi key bilan so'rov ketadi, eski keshga tegilmaydi; operatorda almashtirgich yo'q |
| T13 | Query | Key fabrikalari: segment key ichida; qo'lda key yozish ESLint'da yiqiladi |
| T14 | Infinite | `nextCursor` bilan keyingi sahifa, takrorlar olib tashlanadi, filtr o'zgarsa boshidan |
| T15 | Optimistic | Bosqichni sudrash: darhol ko'rinadi; xato bo'lsa rollback |
| T16 | 409 | `CONFLICT`: rollback + qayta olish + toast, avtomatik qayta yuborilmaydi; yulduzchada bir marta qayta yuboriladi |
| T17 | 409 | `DEAL_ALREADY_TAKEN` → «{ownerName}» matni va qator yo'qoladi |
| T18 | Socket | `deal.stage_changed` kartochkani ustunlar orasida ko'chiradi (idempotent); `deal.accepted` navbatdan qatorni olib tashlaydi; `client.updated` dirty formaga yozmaydi |
| T19 | Socket | Qayta ulanishda faol query'lar bekor qilinadi |
| T20 | Avtosaqlash | 400 ms debounce (fake timers): 5 tez o'zgarish → 1 `PATCH`; yuborish paytidagi o'zgarish ketma-ket; `version` yangilanadi |
| T21 | Avtosaqlash | Tarmoq xatosi → banner, 5 s da qayta uriniladi, tiklanganda «saqlandi» |
| T22 | Avtosaqlash | 409 → forma yopilmaydi, tanlov chiqadi |
| T23 | Banner | 0,3 s / 4 s / 15 s bosqichlari (fake timers); offline hodisasi |
| T24 | i18n | uz/ru almashadi, tanlov saqlanadi, kalitlar teng (`i18n:check`) |
| T25 | Forma | `VALIDATION_ERROR.details.fields` maydonlarga joylanadi |
| T26 | Doska | `lose` da `requiresComment` bo'lsa izoh majburiy; `OTHER` → izoh, `OUT_OF_STOCK` → tovar matni |
| T27 | Mijozlar | `CLIENT_EXISTS` → mavjud kartani ochish; qidiruv < 2 belgida so'rov yo'q |
| T28 | Ochiq forma | Honeypot bo'sh yuboriladi; `404`, `400`, `429` holatlari |
| T29 | Lint | Komponentda `fetch` yozilsa ESLint xato beradi (qoida testi) |
| T30 | PWA | SW API'ni keshlamaydi (Workbox marshrut unit-testi); oflayn sahifa precache'da |

F.15.1. Test turlari: birlik (hook, yordamchi), komponent, **integratsiya** (sahifa + MSW + soxta socket). Brauzer E2E (Playwright) keyin, dizayn tugagach (Qarorlar F.16.10).
F.15.2. Qamrov chegarasi: `api/`, `auth/`, `realtime/`, `lib/autosave` uchun qatorlar ≥ 90%; qolganida chegara yo'q, lekin har sahifada asosiy oqim testi bor.
F.15.3. `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm i18n:check` CI'da majburiy (A.8).

---

## F.16. Qarorlar

Manbada qanday bo'lsa, shunday qilinadi (0.13 qoidasi). Quyidagilar manbada yo'q yoki backend bilan kelishilishi kerak bo'lgan texnik qarorlar. Ochiq savol yo'q.

| № | Qaror |
|---|---|
| F.16.1 | Web va API **bir saytda** (bitta domen, `/api` reverse proxy). `SameSite=Strict` cookie shuni talab qiladi (A.6). Alohida domen qo'llab-quvvatlanmaydi |
| F.16.2 | Doska kartochkasi (1.6.4) maydonlariga **`version`** qo'shiladi, aks holda optimistic bosqich o'zgartirishda `version` bo'lmaydi. 1-modul backend'iga qo'shimcha; 1.6.4 ga kiritildi |
| F.16.3 | Admin segmentni almashtirganda socket xonasi uchun `socket.emit('segment.set', { segment })` (faqat `segment.switch` ruxsatida, server tekshiradi). A.9 ga qo'shimcha; 0–1 modul backend'ida `segment:*` xonasi `X-Segment`ga emas, ulanishdagi `segment` parametriga bog'liq bo'lgani uchun zarur |
| F.16.4 | «Kim qaysi mijozni ochgan» (`presence.*`) 2-modul bilan qilinadi. 0–1 modulda faqat hodisa nomlari va bo'sh komponent |
| F.16.5 | So'rov vaqt tugashi **15 soniya** (manba «javob umuman bo'lmasa» deydi, raqam bermaydi). Sozlama `VITE_REQUEST_TIMEOUT_MS`, standart 15000 |
| F.16.6 | PWA manifesti nomi va ikonkalari **build vaqtida** `.env`dan (bitta mijoz = alohida build/deploy, A.1.1). Ish vaqtida o'zgarmaydi |
| F.16.7 | Backend har javobda `X-App-Version` va `X-Min-Client-Version` beradi; eski mijozning yozuvchi so'roviga (`X-Client-Version` < `MIN_CLIENT_VERSION`) `426 CLIENT_OUTDATED` qaytaradi. Sarlavha nomlari S.2.13 da. Backend'ga qo'shimcha, 12-bandga bog'liq |
| F.16.8 | Web Push (VAPID kalit, `/push/*`) backendi 3-modulda (9-modulda faqat FCM). Frontend mexanizmi hozir tayyorlanadi, `VITE_PUSH_ENABLED=false` bo'lsa yoqilmaydi |
| F.16.9 | Boshlang'ich bundle byudjeti 200 KB gzip |
| F.16.10 | E2E (Playwright) dizayn tugagach qo'shiladi; hozir faqat MSW bilan integratsiya testlari |
| F.16.11 | Bosh sahifa 7-modulgacha `/deals` (Savdo); keyin `/` Ish stoli |
| F.16.12 | Menyu va marshrut **bitta ro'yxatdan** (`router.tsx` `handle`), modul bo'lmasa punkt qo'shilmaydi |
| F.16.13 | Til tanlovi, tema, ovoz, menyu yig'ilishi — faqat brauzerda (manba 3.3, 3.4, 3.1). `user.locale` boshlang'ich qiymat xolos |
| F.16.14 | Mijozga yuboriladigan xabar tili va telefoniya (MicroSIP/Android) bu hujjat doirasidan tashqari |
| F.16.15 | UI kutubxonasi tanlanmaydi: dizayner tizimi kelguncha `ui/` oddiy HTML + tokenlar; dizayn tizimi `ui/` ichini almashtiradi, feature kodi o'zgarmaydi (F.1.2) |
| F.16.16 | **16.12.2026, loyiha egasi qarori:** «Pochta hisoblash» (`/post-calc`), «Katalog (FMSI)» (`/catalog`) va «Kuryer va usta» (`/delivery`) sahifalari va menyu bandlari loyihadan olib tashlandi; manbada bor, lekin bu mijozga kerak emas. Ularning socket hodisalari (`delivery.*`, `courier.*`, `master_work.*`, `catalog.*`) ham yo'q. Oddiy tovarlar katalogi (4-modul) va mobil do'kon (8-modul) qoladi |
| F.16.17 | **18.12.2026, loyiha egasi qarori: Payme va Click onlayn to'lov integratsiyalari loyihadan olib tashlandi.** Frontendda: `/settings/payments` («Onlayn to'lov»: Payme/Click ulash, oxirgi 15 to'lov) sahifasi va menyu bandi olib tashlandi. «To'lovlar» (`/payments`, cheklar) va buyurtmadagi qo'lda to'lovlar qoladi |
| F.16.18 | **23.12.2026, loyiha egasi qarori: toza interfeys (F.1.5).** Sahifa ichidagi takror sarlavha, sahifa, tab va bo'lim tavsiflari, «X ni bosing» kabi yo'riqlar va doimiy legendalar olib tashlanadi. Sahifa nomi faqat yuqori panelda turadi. Sabab: tavsiflar ekranni to'ldirib, CRM'ni murakkab ko'rsatardi; ish quroli o'zi tushunarli bo'lishi kerak. Bu qoida TZ'dagi boshqa bandlardan (masalan chatdagi «Enter — yuborish» yo'rig'i) ustun |
| F.16.19 | **23.12.2026, loyiha egasi qarori: dizayn tashqaridan kutilmaydi, loyihaning o'zida to'liq qilinadi (F13 bosqichi).** Yagona dizayn tizimi `docs/dizayn-tizimi.md` da yoziladi: ranglar, shrift, oraliqlar va komponentlarning yagona ko'rinishi (tab, filtr qatori, jadval, kartochka, tugma, oyna), telefon ko'rinishi. U `ui/tokens.css` va `ui/` komponentlariga qo'llanadi; feature kodi faqat `ui/` o'ramlarini ishlatadi (F.1.2 o'zgarmaydi). Bir xil vazifadagi elementlarning ko'rinishi bitta bo'ladi. F.1.5 toza interfeys qoidasi saqlanadi. F.16.15 dagi «dizayner tizimi kelguncha» sharti bekor |
| F.16.20 | **23.12.2026:** yuqori panel (qidiruv, davomat) zod sxemalarini dinamik yuklaydi (`app/layout/loadTopBarSchemas.ts`), shunda boshlang'ich bundle 200 KB ichida qoladi (F.16.9) |
| F.16.21 | **23.12.2026:** javob Zod sxemalari `packages/shared/src/responses-*.ts` fayllarida (F.3.2); frontend javobni shular bilan tekshiradi |
| F.16.22 | **23.12.2026:** modullar feature kodiga qo'shilmaydi, slot orqali ulanadi: mijoz kartasi slotlari (`automation`, `shopAccount`, `telephony`), doska kartochkasidagi `ChainStep` sloti, chat slotlari (`registerChatComposerTools`, `registerChatMessageExtra`) |
| F.16.23 | **23.12.2026 (loyiha egasi qarori):** telefonda chap ikonka ustuni o'rniga pastki tab panel (F.12.6, F.14.4). Sabab: ikonka ustuni tor ekranda 56 px joy oladi va ikonkalar nomsiz; pastki panel bir qo'l bilan ishlashga qulay |
| F.16.24 | **23.12.2026 (dizayn B3, `docs/dizayn-tadqiqot.md`):** bitta sirt va 1 px ajratgich (karta ichida karta yo'q, filtr qatori kartasiz); tablar faqat `PageTabs` va `Segmented`; amal tugmasi tablar qatorida o'ngda, telefonda asosiy amal — FAB; «Vazifa yo'q» belgisi qoladi (manba 2.2), lekin kichik ⚠ ikonka; telefonda «Yana» — pastki varaq, xodim menyusi va «+ Buyurtma» shu yerda, yuqori panelda faqat nom, qidiruv, qo'ng'iroq; telefonda jadval — kartochka-qatorlar, oynalar — pastki varaq; chat ochilganda tab panel yashiriladi |
