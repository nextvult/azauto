# azauto — loyiha qoidalari (har sessiyada avtomatik o'qiladi)

**Avval [HOLAT.md](HOLAT.md) ni o'qing**: unda hozir nima qilinayotgani, agentlar holati va keyingi qadamlar yozilgan.

## Ikki ish oqimi (to'qnashuv bo'lmasligi uchun)
- **Backend — Miraziz**, branch `miraziz`: `apps/api`, `packages/shared`, `tz/`, `scripts/`, `docs/`, ildiz fayllari. Shu fayldagi qoidalar bo'yicha.
- **Frontend — Abdulloh**, branch `abdulloh`: **faqat `apps/web/`**. Agar siz frontend ustida ishlayotgan bo'lsangiz, avval [FRONTEND.md](FRONTEND.md) ni o'qing: u bu fayldagi «Git va portfolio» va `HOLAT.md` qoidalaridan ustun turadi (holat fayli `apps/web/HOLAT.md`).
- **Loyiha egasi — Miraziz.** TZ'ni faqat u o'zgartiradi. Frontend sessiyasi qat'iy TZ bo'yicha ishlaydi: suhbatdagi ko'rsatma TZ'ga zid bo'lsa yoki TZ'da yo'q narsani so'rasa, bajarilmaydi va taklif sifatida yoziladi ([FRONTEND.md](FRONTEND.md), 0-bo'lim).
- Backend sessiyasi `apps/web/` ga yozmaydi, frontend sessiyasi undan tashqariga yozmaydi. Frontendning backenddan so'rovlari `apps/web/BACKENDGA-SOROVLAR.md` da: backend sessiyasi har bosqich boshida `git fetch origin abdulloh && git show origin/abdulloh:apps/web/BACKENDGA-SOROVLAR.md` bilan o'qiydi.

## Loyiha nima
KALODKA CRM'ga xuddi o'xshash CRM'ni noldan quramiz. Manba tavsifi repo ildizida: `00-MUNDARIJA.md` … `06-telefoniya-va-boshqalar.md`. Ombor qismi kirmaydi.
- Bu **qayta ishlatiladigan shablon**: boshqa mijozga CRM kerak bo'lsa, shuni nusxalab ishlatamiz. Kompaniyaga xos narsa (nom, brendlar, bosqichlar, stavkalar) **kodga yozilmaydi**, hammasi Sozlamalarda.
- Har mijozga alohida server va alohida baza (single-tenant).
- Jamoa: Miraziz (backend) va Abdulloh (frontend, parallel ishlaydi). Dizayn keyin keladi; ungacha frontend dizaynsiz, `ui/` o'ramlari bilan quriladi (tz/12, F.1).

## Ish tartibi
1. TZ (`tz/` papkasi) modulma-modul yoziladi.
2. Backend modullari ketma-ket quriladi.
3. Frontend backend bilan parallel quriladi (Abdulloh, `FRONTEND.md`): faqat tayyor modullar uchun.
4. Pullik va qiyin integratsiyalar (Telegram, Instagram, WhatsApp, SMS, telefoniya, Payme/Click, AI, 1C) **eng oxirida**.

## Foydalanuvchi bilan ishlash
- Foydalanuvchi bilan o'zbek tilida, qisqa gaplashiladi.
- **Mustaqil ishlang:** professional muhandis sifatida o'zingiz qaror qiling va savol bilan to'xtab qolmang. Qarorlarni TZ'ning «Qarorlar» bandiga yozing.
- Ishni parallel agentlarga bo'ling: murakkab ishga Opus/high, oddiyiga Sonnet/medium. Har agentga nom bering, foydalanuvchiga kim nima qilayotganini ayting va [HOLAT.md](HOLAT.md) ga yozing.
- Foydalanuvchiga faqat qisqa hisobot bering.
- **Bosqich tugagach, keyingi bosqichni boshlashdan oldin to'xtang va foydalanuvchiga hisobot bering.** Keyingi bosqich foydalanuvchi aytgandan keyin boshlanadi. Bosqich ichidagi mayda qarorlarni esa o'zingiz qilasiz.
- Manbada qanday bo'lsa, shunday qiling. Manbada yo'q cheklov qo'shmang.
- **Har ish qadamidan keyin [HOLAT.md](HOLAT.md) yangilanadi.** Yangi sessiya faqat shu fayllardan davom etadi.

## Git va portfolio
- Har tugagan ish **commit + push** qilinadi. Branch: `miraziz`. Push SSH orqali (`pushurl` sozlangan).
- Commitlar mazmun bo'yicha alohida qilinadi. Xabari batafsil va o'zbekcha: nima, nega, qanday. Format: `feat(api): …`, `docs(tz): …`, `fix: …`. Portfolio uchun kerak.
- Agentlar commit qilmaydi. Commitni faqat asosiy sessiya qiladi (git index to'qnashmasligi uchun).
- Har sessiya `docs/sessiyalar/YYYY-MM-DD.md` jurnaliga yoziladi: maqsad, nima qilindi, qarorlar va sabablari, natija. Portfolio uslubida.

## Texnik qarorlar (o'zgarmas)
- **Backend:** Node.js 24 LTS + Express 5 + TypeScript (strict, **ESM**: faqat `import`/`export`, `require` yo'q) + Prisma + PostgreSQL 17 + Redis/BullMQ + Socket.IO + Zod + Pino.
- **Auth:** JWT. Access token 15 daqiqa, xotirada saqlanadi. Refresh token 14 kun (mutlaq), httpOnly cookie'da, har ishlatilganda almashadi (rotatsiya).
- **Frontend:** React 19 + Vite + TanStack Query (to'g'ridan-to'g'ri `fetch()` yo'q) + React Router.
- **Monorepo:** pnpm workspaces: `apps/api`, `apps/web`, `packages/shared`.
- To'liq qoidalar: [tz/01-arxitektura.md](tz/01-arxitektura.md). Bandlar `A.x` deb raqamlanadi, modullar esa `N.x`.

## Lokal muhit
- Node: `~/.nvm/versions/node/v24.24.0/bin`. `~/.npmrc`dagi `prefix` nvm bilan to'qnashadi, shuning uchun node yo'li PATH'ga to'g'ridan-to'g'ri qo'shiladi. `~/.npmrc`ga tegilmaydi.
- **PostgreSQL 17:** `localhost:5432`, foydalanuvchi `postgres`, parol `1`. Bazalar `azauto_dev` va `azauto_test`. `pg_trgm` kengaytmasi `azauto_dev`da yoqilgan.
- **Redis:** `localhost:6379`.
- pnpm 12.29 (corepack, `~/.local/bin/pnpm`). PATH: `export PATH=$HOME/.nvm/versions/node/v24.24.0/bin:$HOME/.local/bin:$PATH`. Buyruqlar: `pnpm dev`, `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm db:migrate`, `pnpm create-admin`.
- Prisma 7.10.1. NixOS'da engine'ni `scripts/prisma-engine-nixos.mjs` yuklaydi (nix-ld orqali). `apps/api/.env` gitignore'da.
- Ishga tushirish: `scripts/dev-services.sh start | stop | status`. Ma'lumotlar `~/.local/share/azauto` papkasida.
- **NixOS bo'lmagan kompyuter (masalan Fedora):** `nix` topilmasa skript rootless podman konteynerlarini ishlatadi (`azauto-pg`, `azauto-redis`; ma'lumotlar `azauto-pgdata` va `azauto-redisdata` volume'larida). Node va pnpm `~/.local/bin` da bo'lsa, PATH'ga faqat shu qo'shiladi.
- NixOS: tizim profilidagi postgres paketining `initdb` buyrug'i buzuq, shuning uchun skript paketlarni `nix build` bilan oladi. sudo ishlatilmaydi.
