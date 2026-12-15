# apps/web — holat

Har sessiyada avval [`../../FRONTEND.md`](../../FRONTEND.md), keyin shu fayl o'qiladi.

## Hozir: F0 «Poydevor» — ✅ TUGADI (2026-12-15)
6 agent parallel yozdi (jurnal: [`docs/sessiyalar/2026-12-15.md`](docs/sessiyalar/2026-12-15.md)); imzolar: [`src/SHARTNOMA.md`](src/SHARTNOMA.md) (endi F1+ uchun ma'lumotnoma).

**Tayyor (qatlamlar bo'yicha):**
- **lib, ui, i18n:** asbob-uskuna, `ui/` o'ramlari va tokenlar, i18n (7 namespace, uz+ru), `storage`, `format`, `hotkeys`, `debounce`, `uuid`, `useOnline`, `useIsMobile`, ESLint taqiqlari.
- **api, auth:** `apiClient` (timeout, `X-Segment`/`X-App-Version`, 426, single-flight refresh), xatolar va `errorMessage`, `networkActivity`, `version`; token xotirada, `boot/login/logout/forceLogout/changePassword`, tablar orasida logout.
- **Query:** `queryClient` (global ushlagichlar), `keys`, `useInfiniteList`, `useSearchTerm`, boot so'rovlari (`me`, public settings, bosqichlar, maxsus maydonlar).
- **realtime:** `socket` (handshake `token`+`segment`, qayta ulanish), `registry` (coalesce), `handlers/core` (`session.revoked`, `settings.updated`), `sounds` xaritasi.
- **Avtosaqlash:** `useAutosave` (navbat, 409 ziddiyat, `sessionStorage` pending), `Banners`, `GlobalFetchIndicator`.
- **app (Shell):** `providers`, `router` jadvali (`page()`, menyu shu jadvaldan), guard'lar (auth, ruxsat, segment, desktopOnly), `Shell/Sidebar/TopBar/UserMenu`, segment almashtirgich, preferences, 403/404/xato sahifalari, `renderWithProviders`/`renderRoutes`/`renderApp`.

**Yakuniy tekshiruv** (asosiy sessiya o'zi ishlatdi): `typecheck` toza; `lint` toza; `test` 30 fayl / 359 test o'tdi; `i18n:check` 7 namespace teng; `build` o'tdi; `prettier --check apps/web` toza. Bundle (gzip): react 97,1 KB, index 48,8 KB, i18n 21,2 KB, socket 12,9 KB, tanstack 10,0 KB: jami boshlang'ich ≈190 KB (byudjet 200 KB, F.16.9).

**Ochiq qoldiqlar:**
- Coverage chegarasini yoqish (`vitest.config.ts` da hali izohda, F.15.2).
- `size-limit` sozlanmagan; bundle byudjetga yaqin (≈190/200 KB), yangi og'ir bog'liqlik qo'shishdan oldin o'lchash.
- **Brauzerda qo'lda va haqiqiy backend bilan tekshirilmagan:** hammasi MSW va soxta socket bilan.
- PWA / service worker F6 da (`useBanners` ichida `TODO(F6)`).
- Banner va indikator stillari (dizayn kelganda).
- Avtosaqlash sessiya ulanishi (`onSessionEnd(handleAutosaveSessionEnd)`) ikki joyda: `useBanners` va `providers.tsx`. Zararsiz, bittaga keltirish mumkin.
- Backend javob sxemalari shared'da yo'q (BACKENDGA-SOROVLAR №1); savollar №5–9 ochiq.

**TZ'da yozilmagan joylardagi qarorlar** (F.x «Qarorlar» ga ko'chirish uchun):
- Boot'da tarmoq xatosi (NETWORK/TIMEOUT/5xx): `anonymous` qilib chiqarilmaydi, 1→2→4→8→10 s oralig'ida qayta uriniladi (yoki `online` hodisasi).
- Login'dan keyin `GET /auth/me` chaqiriladi (login javobidagi `user` to'liq emas, BACKENDGA-SOROVLAR №2).
- `/auth/logout` 401 siklga kirmaydi (refresh urinilmaydi); xato bo'lsa ham mahalliy tozalash.
- Til tartibi: brauzerda saqlangan tanlov → `user.locale` → `company.defaultLocale` → `uz`.
- Ovoz standarti o'chiq (`storage.sound === true` bo'lsa chalinadi).
- `settings.updated` xaritasi talqini: ommaviy kalit (`company.*`, `clients.*`, `deals.lostReasons`, `vehicles.types`) → `settings.public`; qolgani yoki ro'yxatda yo'q → butun `settings`; `me` bekor qilinmaydi.
- Coalesce oynasi birinchi hodisadan boshlanadi (300 ms), keyingilar uzaytirmaydi.
- 409 dan keyin avtosaqlash qayta yuborganda yana 409 kelsa → `error` (cheksiz sikl yo'q).
- `useCustomFieldsQuery` `?all=true` bilan, key segmentdan mustaqil.
- Rol lint qoidasi faqat rol nomi literal'i bilan solishtirishni ushlaydi (o'zgaruvchi orqali solishtirish ushlanmaydi).

**Keyingi qadam: F1** — foydalanuvchi aytgandan keyin boshlanadi. F1–F6 parallel agentlarga bo'linadi; umumiy fayllarni (`router.tsx`, `i18n/index.ts`, `realtime/handlers`) faqat asosiy sessiya birlashtiradi.

## Versiyalar (aniq qotirilgan)
react/react-dom 19.3.1, vite 8.4.3, @vitejs/plugin-react 6.3.1, typescript 6.0.3, @tanstack/react-query 5.108.7, react-router 8.5.4, zod 4.6.7, react-hook-form 7.93.0, @hookform/resolvers 7.0.16, socket.io-client 4.8.4, i18next 27.2.12, react-i18next 18.0.3, @tanstack/react-virtual 3.15.0, zustand 5.1.0; test: vitest 5.1.2 (+ @vitest/coverage-v8), @testing-library/react 16.3.3, user-event 14.6.15, jest-dom 8.0.0, msw 3.0.10, jsdom 31.3.0; lint: eslint 10.17.0, typescript-eslint 8.75.0, eslint-plugin-react-hooks 7.1.1, eslint-plugin-react-refresh 0.5.8; vite-plugin-pwa 2.0.0 (F6 da ulanadi).
`pnpm-workspace.yaml` dagi `minimumReleaseAge` (1 kun) tufayli i18next, @hookform/resolvers, vite, msw bir pog'ona eski versiyada.

## Poydevor qarorlari
- Import alias `@/` = `src/` (tsconfig `paths`, vite `resolve.alias`).
- Qatlamlar `lib, ui, i18n ← api, auth ← realtime ← app ← features` — mahalliy ESLint qoidasi `azauto/boundaries` (`eslint/boundaries.js`) majburlaydi; nisbiy va `@/` yo'llar ikkalasi tekshiriladi; lazy `import()` cheklanmaydi; testlar ozod. Istisno: `src/lib/infinite.ts` → `@/api/*` (F.5.4).
- Rol taqiqi: rol nomi literal'i bilan solishtirish (`=== 'ADMIN'`, `switch case`, `[...].includes`) — `stage.role === 'NEW'` ruxsat (bosqich roli). Rollar ro'yxati shared `ROLES` bilan testda solishtiriladi.
- `queryKey: [...]` faqat `**/keys.ts` da (testlarda ham ruxsat).
- msw 3: `server.listen({ onUnhandledFrame: 'error' })` (avvalgi `onUnhandledRequest`).
- Backend javob sxemalari shared'da yo'q → vaqtincha `src/test/contracts.ts` (BACKENDGA-SOROVLAR №1).
- `resetAppState()` boshqa modullarni `import.meta.glob` bilan xavfsiz topadi; modul `resetForTests()` eksport qilsa, har testdan keyin avtomatik chaqiriladi.
- `toast.*(matn)` — tarjima qilingan matn oladi; `Field` bola elementga `id/aria-*` ni o'zi beradi.
- CSS (`tokens.css`, `base.css`) `@/ui` barrel'i orqali yuklanadi.

## Fayl xaritasi (Poydevorchi)
`package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `eslint.config.js`, `eslint/boundaries.js`, `index.html`, `.env.example`, `scripts/i18n-check.mjs`, `src/vite-env.d.ts`, `src/ui/**`, `src/i18n/**`, `src/lib/{storage,debounce,format,useOnline,useIsMobile,hotkeys,uuid}.ts`, `src/test/**` (renderWithProviders dan tashqari).

## Buyruqlar
`pnpm --filter @azauto/web typecheck | lint | test | i18n:check | build`; repo ildizidan `pnpm exec prettier --check apps/web`.

## F1 da ko'rib chiqiladigan topilma

- Versiya holati `required` (majburiy yangilanish) bo'lsa `api` yozuvchi so'rovlarni yubormaydi, shu jumladan `POST /auth/logout` ni ham: xodim mahalliy chiqadi, lekin serverdagi sessiya refresh muddati tugaguncha qoladi. `/auth/logout` ni blokdan istisno qilish kerakmi — F1 (kirish va akkaunt) da hal qilinadi.
