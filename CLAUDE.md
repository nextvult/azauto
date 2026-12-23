# azauto — loyiha qoidalari (har sessiyada avtomatik o'qiladi)

**Avval [HOLAT.md](HOLAT.md) ni o'qing**: unda hozir nima qilinayotgani va keyingi qadamlar yozilgan.

## Loyiha nima
KALODKA CRM'ga xuddi o'xshash CRM'ni noldan quramiz. Manba tavsifi repo ildizida: `00-MUNDARIJA.md` … `06-telefoniya-va-boshqalar.md`. Ombor qismi kirmaydi.
- Bu **qayta ishlatiladigan shablon**: boshqa mijozga CRM kerak bo'lsa, shuni nusxalab ishlatamiz. Kompaniyaga xos narsa (nom, brendlar, bosqichlar, stavkalar) **kodga yozilmaydi**, hammasi Sozlamalarda.
- Har mijozga alohida server va alohida baza (single-tenant).
- **Jamoa: bitta odam — Miraziz** (loyiha egasi, backend ham, frontend ham). 23.12.2026 gacha frontendni Abdulloh alohida branchda qurgan; uning ishi `miraziz` ga birlashtirilgan, ikki kishilik qoidalar `docs/arxiv/` da.
- Dizayn keyin keladi; ungacha frontend dizaynsiz, `ui/` o'ramlari bilan quriladi (tz/12, F.1).

## Ish tartibi
1. TZ (`tz/` papkasi) modulma-modul yoziladi. TZ'ni faqat loyiha egasi o'zgartiradi; kod TZ'dan chetga chiqsa, yo TZ «Qarorlar»iga yoziladi, yo kod TZ'ga qaytariladi.
2. Backend modullari ketma-ket quriladi (0–9 tayyor).
3. Frontend tayyor backend modullari ustiga quriladi: bosqichlar F0–F13 (pastda).
4. Pullik va qiyin integratsiyalar (Telegram, Instagram, WhatsApp, SMS, telefoniya, AI, 1C) **eng oxirida**. Payme/Click loyihadan olib tashlangan (18.12.2026).
5. Backend javobi TZ'dan farq qilsa yoki frontendga yangi maydon kerak bo'lsa — endi o'zimiz to'g'ridan-to'g'ri tuzatamiz (backend + frontend + TZ bitta commitlar to'plamida). Hal bo'lmagan masalalar `HOLAT.md` «Ochiq» bandida; eski so'rovlar tarixi `docs/frontend-sorovlar.md`.

## Foydalanuvchi bilan ishlash
- Foydalanuvchi bilan o'zbek tilida, qisqa gaplashiladi.
- **Mustaqil ishlang:** professional muhandis sifatida o'zingiz qaror qiling va savol bilan to'xtab qolmang. Qarorlarni TZ'ning «Qarorlar» bandiga yozing.
- Ishni parallel agentlarga bo'ling: murakkab ishga Opus/high, oddiyiga Sonnet/medium. Har agentga nom bering, foydalanuvchiga kim nima qilayotganini ayting va [HOLAT.md](HOLAT.md) ga yozing.
- Foydalanuvchiga faqat qisqa hisobot bering.
- **Bosqich tugagach, keyingi bosqichni boshlashdan oldin to'xtang va foydalanuvchiga hisobot bering.** Keyingi bosqich foydalanuvchi aytgandan keyin boshlanadi. Bosqich ichidagi mayda qarorlarni esa o'zingiz qilasiz.
- Manbada qanday bo'lsa, shunday qiling. Manbada yo'q cheklov qo'shmang.
- **Har ish qadamidan keyin [HOLAT.md](HOLAT.md) yangilanadi.** Yangi sessiya faqat shu fayllardan davom etadi.

## Git va portfolio
- Ish branchi bitta: **`miraziz`** (backend va frontend). Har tugagan ish **commit + push**. Push SSH orqali (`pushurl` sozlangan).
- `main` ga birlashtirish — faqat foydalanuvchi aytganda, **push qilishdan oldin to'xtab hisobot**.
- Commitlar mazmun bo'yicha alohida qilinadi. Xabari batafsil va o'zbekcha: nima, nega, qanday. Format: `feat(api): …`, `feat(web): …`, `docs(tz): …`, `fix: …`. Portfolio uchun kerak.
- Agentlar commit qilmaydi. Commitni faqat asosiy sessiya qiladi (git index to'qnashmasligi uchun). Parallel agentlar alohida worktree'da (`.claude/worktrees/`), alohida baza va Redis indeksi bilan ishlaydi; birlashtirilgach worktree o'chiriladi.
- Har sessiya `docs/sessiyalar/YYYY-MM-DD.md` jurnaliga yoziladi: maqsad, nima qilindi, qarorlar va sabablari, natija. Portfolio uslubida.

## Texnik qarorlar (o'zgarmas)
- **Backend:** Node.js 24 LTS + Express 5 + TypeScript (strict, **ESM**: faqat `import`/`export`, `require` yo'q) + Prisma + PostgreSQL 17 + Redis/BullMQ + Socket.IO + Zod + Pino.
- **Auth:** JWT. Access token 15 daqiqa, xotirada saqlanadi. Refresh token 14 kun (mutlaq), httpOnly cookie'da, har ishlatilganda almashadi (rotatsiya).
- **Frontend:** React 19 + Vite + TanStack Query (to'g'ridan-to'g'ri `fetch()` yo'q) + React Router + i18next (uz/ru).
- **Monorepo:** pnpm workspaces: `apps/api`, `apps/web`, `packages/shared`.
- To'liq qoidalar: [tz/01-arxitektura.md](tz/01-arxitektura.md). Bandlar `A.x` deb raqamlanadi, modullar esa `N.x`. Frontend: [tz/12-frontend.md](tz/12-frontend.md) (`F.x`), modullararo imzolar: [tz/13-shartnomalar.md](tz/13-shartnomalar.md) (`S.x`, modul fayliga zid bo'lsa ustun).

## Frontend qoidalari
- **API haqiqat manbai:** `packages/shared/src/` (Zod sxemalar, enumlar, ruxsatlar, xato kodlari; frontend import qiladi, qayta yozmaydi — F.3.2) → modul TZ'si va «Qarorlar» → `apps/api/src/modules/<modul>/*.routes.ts`, `*.schemas.ts`. Javob sxemasi shared'da yo'q bo'lsa, uni frontend `types.ts` ga ko'chirish o'rniga `packages/shared/src/responses.ts` ga qo'shing.
- **Dizayn bo'lmaguncha:** feature kodi faqat `src/ui/` o'ramlarini ishlatadi; rang va o'lcham faqat `ui/tokens.css` o'zgaruvchilari; matn faqat i18n kaliti; testlar rol va matnga tayanadi (`getByRole`). Dizayn kelganda faqat `ui/` ichi almashadi.
- Har feature o'z papkasida (`src/features/<nom>/`, boshqa feature'ni import qilmaydi, F.3.1). Umumiy fayllar (`router.tsx`, `i18n/*.json`, `realtime/handlers`) ni faqat asosiy sessiya birlashtiradi. Imzolar: `apps/web/src/SHARTNOMA.md`.
- **Tekshiruv (bosqich oxirida):** `pnpm --filter @azauto/web typecheck && lint && test && i18n:check && build && size`.
- Paketni faqat kerakli workspace'ga qo'shing: `pnpm --filter @azauto/web add <paket>`.

| № | Bosqich | Backend moduli | Holat |
|---|---|---|---|
| F0–F6 | Poydevor, 0-modul, voronka, savdo, mijozlar, suhbatlar, vazifalar | 0–3 | ✅ |
| F7 | Sotuv: buyurtmalar, to'lovlar (cheklar) | 4 | ✅ (qoldiqlar `HOLAT.md` da) |
| F8 | Xodimlar: jadval, davomat, oylik, «Mening oyligim» | 5 | ⏳ |
| F10 | Ish stoli, analitika, global qidiruv, zaxira, import/eksport, chop etish, tizim holati | 7 | ⏳ |
| F11 | Avtomatika paneli; mobil do'kon admini | 6, 8 | ⏳ |
| F12 | Integratsiyalar: kanallar, AI, telefoniya, SMS | 9 | ⏳ |
| F13 | Dizayn (`ui/` almashadi), E2E (Playwright) | — | dizayn kelganda |

## Lokal muhit
- Node: `~/.nvm/versions/node/v24.24.0/bin`. `~/.npmrc`dagi `prefix` nvm bilan to'qnashadi, shuning uchun node yo'li PATH'ga to'g'ridan-to'g'ri qo'shiladi. `~/.npmrc`ga tegilmaydi.
- **PostgreSQL 17:** `localhost:5432`, foydalanuvchi `postgres`, parol `1`. Bazalar `azauto_dev` va `azauto_test`. `pg_trgm` kengaytmasi `azauto_dev`da yoqilgan.
- **Redis:** `localhost:6379`.
- pnpm 12.29 (corepack, `~/.local/bin/pnpm`). PATH: `export PATH=$HOME/.nvm/versions/node/v24.24.0/bin:$HOME/.local/bin:$PATH`. Buyruqlar: `pnpm dev` (API, :3000), `pnpm --filter @azauto/web dev` (web, :5173, `/api` va `/socket.io` proxy), `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm db:migrate`, `pnpm create-admin`.
- Prisma 7.10.1. NixOS'da engine'ni `scripts/prisma-engine-nixos.mjs` yuklaydi (nix-ld orqali). `apps/api/.env` gitignore'da (`.env.example` dan nusxa).
- Ishga tushirish: `scripts/dev-services.sh start | stop | status`. Ma'lumotlar `~/.local/share/azauto` papkasida.
- **Testdan keyin** `grep -c "deadlock detected" ~/.local/share/azauto/pg.log` — testlar o'tsa ham deadlock bo'lishi mumkin. Test to'plamini kamida 2 marta yurgizing (beqaror testlar).
- **NixOS bo'lmagan kompyuter (masalan Fedora):** `nix` topilmasa skript rootless podman konteynerlarini ishlatadi (`azauto-pg`, `azauto-redis`; ma'lumotlar `azauto-pgdata` va `azauto-redisdata` volume'larida). Node va pnpm `~/.local/bin` da bo'lsa, PATH'ga faqat shu qo'shiladi.
- NixOS: tizim profilidagi postgres paketining `initdb` buyrug'i buzuq, shuning uchun skript paketlarni `nix build` bilan oladi. sudo ishlatilmaydi.
