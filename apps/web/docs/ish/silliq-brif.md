# Silliqlik va yakunlash brifi (2026-12-16 →)

Loyiha `/home/abdulloh/developer/Projects/azauto`, branch `abdulloh`. Yoziladi FAQAT `apps/web/` ichiga va FAQAT o'z zonangga.
`apps/api`, `packages/shared`, ildiz fayllariga TEGILMAYDI. COMMIT / `git add` YO'Q (faqat asosiy sessiya).
PATH: `export PATH=$HOME/.nvm/versions/node/v24.24.0/bin:$HOME/.local/bin:$PATH`.
Avval o'qi: `apps/web/HOLAT.md` (boshidagi «TO'XTATILGAN ISH»), `apps/web/src/SHARTNOMA.md`, `FRONTEND.md`.

Sayt ishlab turibdi: web `http://localhost:5173` (Vite dev), API `localhost:3000`. Serverlarni to'xtatma/qayta ishga tushirma.
Kirish: `admin` / `Sinov-Admin-2026`. Sinov xodimlari paroli `Sinov-Parol-2026`.
Puppeteer: `/tmp/claude-1000/s/707625923962/scratchpad/e2e/lib.mjs` (`open`, `login`) — `BASE=http://localhost:5173` env bilan.
O'z skript/suratlaring: `/tmp/claude-1000/s/707625923962/scratchpad/silliq/<agent>/`.
Standart tema YORUG'. Maket (yakuniy dizayn): `/tmp/claude-1000/s/707625923962/scratchpad/dizayn/maket/crm-maket.html`.

## Foydalanuvchi shikoyati (aynan)
«saxifalar ochilganda ma'lumotlar qotib ochilmoqda, saytga elementlar ochilishiga silliqlik yetishmayabdi, ishlashlarni silliq qil».

Ya'ni: sahifaga o'tganda ekran qotib turadi yoki bo'sh/spinner ko'rinadi, keyin mazmun BIRDAN «sakrab» chiqadi; oynalar,
menyular, tablar, ro'yxat qatorlari keskin paydo bo'ladi. Maqsad — hamma o'tish silliq va tez seziladi:
- sahifa almashganda eski mazmun darhol yo'qolib bo'sh ekran qolmaydi; yangi sahifa SKELET (tuzilishi haqiqiy mazmunga mos)
  bilan darhol chiziladi, ma'lumot kelganda siljishsiz (CLS ≈ 0) yumshoq almashadi;
- ma'lumot qayta so'ralganda (filtr, tab, sahifalash) eski ma'lumot ko'rinib turadi (placeholderData/keepPrevious), ustida
  yengil «yangilanmoqda» belgisi — to'liq spinner emas;
- paydo bo'lish/yo'qolish: qisqa (120–220 ms) opacity + kichik translate/scale; faqat `opacity`/`transform` animatsiya qilinadi
  (layout'ni qo'zg'atadigan xususiyatlar emas); `prefers-reduced-motion` da animatsiya yo'q;
- uzun vazifa (long task > 50 ms) bo'lmasin: og'ir render bo'laklarga bo'linadi (`startTransition`, `useDeferredValue`, memo,
  virtual ro'yxat), lazy chunk'lar oldindan (hover/idle) yuklanadi.

## Qoidalar
- O'LCHAB ish qil: har o'zgarishdan OLDIN va KEYIN o'lcha (sahifaga o'tishdan mazmun chizilguncha vaqt, long task soni/uzunligi,
  CLS, kadr vaqti p95). O'lchov skripti va raqamlar hisobotda. Vite dev sekinroq — yakuniy raqamni production yig'ilmasida ham
  ol (`pnpm --filter @azauto/web build` → `pnpm --filter @azauto/web exec vite preview --port <o'z porting> --strictPort`;
  portni 4190–4199 dan tanla; tugatgach to'xtat. `dist/` umumiy — build'ni kam ishlat va boshqa agent build qilayotgan
  bo'lsa `--outDir` bilan o'z papkangga yig').
- CSS'da hex/rgb yo'q — faqat `ui/tokens.css` tokenlari (harakat tokenlari: davomiylik va easing ham token bo'lsin).
- Maket ko'rinishi O'ZGARMAYDI (ranglar, o'lchamlar, joylashuv) — faqat harakat va yuklanish holatlari qo'shiladi.
- Funksiya buzilmaydi: avtosaqlash, jonli yangilanish, virtual ro'yxatlar, fokus boshqaruvi, a11y (rol/nom, fokus halqasi).
- Byudjetlar: `pnpm --filter @azauto/web size` — boshlang'ich JS 200 KB, boshlang'ich CSS 12 KB (hozir 11,5 — CHEGARADA!),
  ochiq forma JS 100 / CSS 8 (hozir 7,9!), har lazy CSS 4 KB. Animatsiya kutubxonasi QO'SHILMAYDI (toza CSS + React).
- Zona qat'iy. Boshqa zonada kerak narsa — asosiy sessiyaga yoz (SendMessage to "main").
- Tugatish: `pnpm --filter @azauto/web typecheck`, o'z papkalaringda eslint va vitest (`--maxWorkers=2`), `i18n:check`,
  prettier — toza.
- Hisobot (o'zbekcha, qisqa): nima qilindi; o'lchovlar oldin/keyin jadvali; o'zgargan fayllar; qolgan muammolar; boshqa
  zonada ko'rganlaring.
