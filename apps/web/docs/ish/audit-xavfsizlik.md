# Frontend xavfsizlik auditi (Audit-X) — 2026-12-16

Faqat o'qildi va sinaldi (loyiha fayllari o'zgartirilmadi). Muhit: dev (`localhost:5173`, API `:3000`),
production yig'ilma uchun `apps/web/dist` (2026-12-16 15:50) tekshirildi.
Brauzer sinovi skripti: `/tmp/claude-1000/s/707625923962/scratchpad/audit/sec1.mjs`.

Daraja bo'yicha: **Kritik 0 · Yuqori 0 · O'rta 3 · Past 5 · Ma'lumot 4**

---

## O'RTA

### X-1. nginx namunasi: «Kesh» bo'limidagi `location` lar clickjacking himoyasini o'chiradi
- **Qayerda:** `apps/web/README.md:128-138` (va `:99-101`).
- **Holat:** hujjat va nginx qoidasi bo'yicha tahlil bilan tasdiqlandi; haqiqiy nginx'da ishga tushirilmadi.
- **Tafsilot:** `X-Frame-Options: DENY` va `frame-ancestors 'none'` faqat `server` darajasida qo'yilgan.
  nginx'da ichki `location` o'zida `add_header` bo'lsa, server darajasidagi sarlavhalar meros qolmaydi.
  «Kesh» bo'limi `location /` va `location = /index.html` ga `include snippets/azauto-security.conf` +
  `Cache-Control` qo'shishni aytadi. Snippet'da X-Frame-Options/frame-ancestors **yo'q**. SPA yo'llari
  (`/clients`, `/deals`…) `try_files $uri /index.html` orqali `location = /index.html` ga ichki
  yo'naltiriladi. Natijada asosiy ilova boshqa saytda iframe'ga qo'yilishi mumkin bo'ladi.
- **Ta'siri:** clickjacking (masalan, «Savatga o'tkazish»/«Bloklash» tugmalarini aldab bostirish).
  CSP meta'da `frame-ancestors` ishlamaydi, shuning uchun ikkinchi himoya qavati ham yo'q.
- **Tuzatish:** `X-Frame-Options DENY` va `Content-Security-Policy "frame-ancestors 'none'; …"` ni
  alohida `snippets/azauto-app-frame.conf` ga olib, `/f/` dan boshqa har bir `location` da include qilish.
  Yoki README'da ikki blokni bitta to'g'ri namunaga birlashtirish.
- **Kimniki:** frontend (README/deploy hujjati).

### X-2. Namuna ma'lumot (demo.ts) production bundle'ga tushadi va autentifikatsiyasiz yuklanadi
- **Qayerda:** `features/{orders,payroll,payments,staff,control,dashboard,delivery,analytics,catalog,products}/demo.ts`.
  Masalan: `orders/demo.ts:33-92` (ism + `+998 9x xxx xx xx`), `payroll/demo.ts:89+` (xodim ismi + maosh),
  `payments/demo.ts:19-124` (karta: `8600 •• 4417`).
- **Holat:** tasdiqlandi. `dist/assets/` dagi 8 ta chunk'da topildi (`OrdersPage-*.js`,
  `PayrollLayout-*.js`, `PaymentsPage-*.js`, `DashLayout-*.js`, `ControlLayout-*.js`, `Card-*.js`,
  `catalog-*.js`, `parts-*.js`). `/assets/*` login talab qilmaydi.
- **Ta'siri:** telefon raqamlari haqiqiy formatda (`+998 93 410 77 32` va h.k.). Ular tasodifan haqiqiy
  odamniki bo'lishi mumkin. Har mijoz serveriga bir xil «ismlar va maoshlar» ochiq holda tarqaladi.
  Xodim namuna raqamni haqiqiy deb qo'ng'iroq qilishi ham mumkin. Repo'dagi maketda bu raqamlar
  topilmadi, demak to'qilgan.
- **Tuzatish:** raqamlarni aniq soxta diapazonga almashtirish (`+998 90 000 00 01…`), ismlarni
  neytral qilish («Mijoz 1»). Haqiqiy API kelgach demo fayllarni o'chirish (fayl izohlarida shu yozilgan).
  Production'da demo'ni `import.meta.env.DEV` yoki bayroq bilan chiqarib tashlash ham mumkin.
- **Kimniki:** frontend.

### X-3. Brauzerda yasaladigan CSV eksportida formula in'eksiyasidan himoya yo'q
- **Qayerda:** `features/payroll/csv.ts:2-5` (`toCsv`), `features/products/filter.ts:39-43` (`toCsv`).
- **Holat:** kod bo'yicha tasdiqlandi. Hozir faqat demo ma'lumot eksport qilinadi, shuning uchun amalda
  ishlatib bo'lmaydi.
- **Tafsilot:** `=`, `+`, `-`, `@`, TAB, CR bilan boshlangan katak zararsizlantirilmaydi. Backend'dagi
  `clients/export.csv` buni qiladi (`apps/api/src/modules/clients/clients.list.ts:334` `csvCell`).
  Mahsulot nomi (1C dan) yoki xodim ismi `=HYPERLINK(...)`/`=cmd|…` bo'lsa, Excel'da formula bo'lib ochiladi.
- **Tuzatish:** backend'dagi `csvCell` mantiqini umumiy yordamchiga olish (masalan `lib/csv.ts`).
  Telefon `+998…` va manfiy sonni buzmaydigan qoida bilan. Ikkala eksport shu yordamchidan foydalanadi.
- **Kimniki:** frontend.

---

## PAST

### X-4. Davomat holati (`useAttendanceStore`) chiqishda tozalanmaydi
- **Qayerda:** `app/layout/TopBarActions.tsx:44-45`.
- **Holat:** kod bo'yicha tasdiqlandi.
- **Tafsilot:** zustand store `onSessionEnd` ga ulanmagan. Shu tabda boshqa xodim kirsa, oldingi xodimning
  «Ishdaman · 09:12» holati ko'rinadi. Hozir faqat xotirada va backend API yo'q, shuning uchun ta'siri kichik.
  Lekin API ulanganda xato holat yuborilishi mumkin.
- **Tuzatish:** `onSessionEnd(() => useAttendanceStore.setState({ status: 'out', since: null }))`.
- **Kimniki:** frontend.

### X-5. CSP: `style-src 'unsafe-inline'`, `img-src https:`
- **Qayerda:** `src/pwa/csp.ts:31-44`; `dist/index.html` dagi meta'da tasdiqlandi.
- **Tafsilot:** skriptlar qattiq cheklangan (`'self'` + xesh, inline/eval yo'q), bu yaxshi.
  `'unsafe-inline'` uslublar CSS orqali ma'lumot sizdirish (attribute selector exfil) eshigini ochiq qoldiradi.
  `img-src https:` esa har qanday tashqi serverga so'rov (piksel kuzatuv) yuborishga imkon beradi.
  Ikkalasi XSS bo'lgandagina ahamiyatli. XSS topilmadi.
- **Tuzatish:** imkon bo'lsa `img-src` ni avatar/logotip domenlari ro'yxati bilan cheklash (sozlamadan
  build vaqtida). `unsafe-inline` ni hozircha qabul qilinadigan xavf sifatida qoldirish.
- **Kimniki:** frontend.

### X-6. Fayl havolasi (`file.url`) `href`/`src` ga sxema tekshiruvisiz beriladi
- **Qayerda:** `features/conversations/chat/components/MessageBubble.tsx:41,50,53,56`.
- **Holat:** kod bo'yicha tasdiqlandi. Amalda xavfsiz: `url` ni backend yasaydi (`fileContentUrl`,
  `files.routes.ts:129`). Rasm uchun `safeImageUrl` ishlatiladi, havolaning o'zi uchun esa yo'q.
  `<a href>` (rasm havolasi va yuklab olish) va `<video>/<audio src>` tekshirilmaydi.
- **Ta'siri:** backend yoki integratsiya (Telegram media URL) kelajakda tashqi `url` qaytarsa,
  `javascript:` havolasi paydo bo'lish xavfi bor.
- **Tuzatish:** `safeLinkUrl()` (http/https/nisbiy yo'l) qo'shib, `href` larda ishlatish.
  Tashqi havolalarga `rel="noopener noreferrer"` qo'shish (hozir `rel="noreferrer"`, u noopener'ni ham
  bildiradi, shuning uchun to'g'ri).
- **Kimniki:** frontend.

### X-7. Boshqa tabda boshqa xodim kirsa, mavjud tab xodim almashganini sezmaydi
- **Qayerda:** `auth/broadcast.ts` (faqat `logout` uzatiladi), `auth/refresh.ts:274-282`.
- **Holat:** kod bo'yicha xulosa; tekshirilmadi (ikkinchi sinov xodimi yaratilmadi).
- **Tafsilot:** refresh cookie hamma tab uchun umumiy. Tab A xodim X sifatida ochiq turibdi.
  Agar tab B logout broadcast'ini ko'rmagan holatda Y sifatida kirsa (masalan, kanal ishlamagan yoki
  A `booting`/oflayn edi), A navbatdagi refresh'da Y ning tokenini oladi. Store'dagi `user` va query keshi
  esa X niki bo'lib qoladi. `doRefresh` token egasini (`sub`) joriy `user.id` bilan solishtirmaydi.
- **Tuzatish:** refresh'dan keyin JWT `sub` ≠ `user.id` bo'lsa `forceLogout()` (yoki `queryClient.clear()` + `me`).
  Login'da ham broadcast (`{type:'login'}`) yuborish mumkin.
- **Kimniki:** frontend.

### X-8. `console.error` da sxema xatolari (ochiq forma)
- **Qayerda:** `api/publicClient.ts:242`, `realtime/registry.ts:44`.
- **Tafsilot:** zod `issues` (yo'l va xabar) va URL konsolga chiqadi. Token yoki shaxsiy qiymat chiqmaydi
  (zod 4 sukut bo'yicha `input` ni qo'shmaydi). Ta'siri minimal.
- **Tuzatish:** production'da faqat qisqa xabar yoki telemetriya.
- **Kimniki:** frontend.

---

## MA'LUMOT

- **M-1.** `/f/` uchun README namunasidagi `try_files /form.html =404` to'g'ri: fayl joriy `location`
  ichida beriladi va `frame-ancestors *` amal qiladi. Ochiq formani iframe'ga qo'yishga ataylab ruxsat
  berilgan. Forma tokensiz va holatsiz, shuning uchun bu qabul qilinadigan qaror.
- **M-2.** `<Trans values={{ name: courier.name }}>` (`delivery/components/CashDialog.tsx:29`):
  `escapeValue:false`. Shu sabab ismdagi `<b>…</b>` qalin bo'lib chiziladi (faqat ruxsat etilgan `b`
  komponenti). Bu XSS emas, kosmetik holat.
- **M-3.** Dev'da SW ro'yxatdan o'tmaydi. SW mantig'i kod bo'yicha tekshirildi: `/api` va `/socket.io`
  `bypass`, faqat precache statik fayllar keshlanadi, push `url` `safePath` bilan faqat o'z originiga.
  Production SW brauzerda sinalmadi (tekshirilmadi).
- **M-4.** Backend ruxsatlari tanlab ko'rildi. `clients` (export/trash/assign/merge/history
  `requirePermission`), `leadSources`/`distribution`/`pipeline PUT` (`settings.manage`), socket
  `segment.set` (`resolveSegment`), `conversation.join` (`canOpen`) — hammasi serverda tekshiriladi.
  Har bir endpoint to'liq ko'rib chiqilmadi.

---

## Tekshirilgan va toza chiqqan joylar

1. **Token xotirada (tasdiqlandi, brauzerda):** login va chiqishdan keyin `localStorage`, `sessionStorage`,
   `document.cookie`, IndexedDB, Cache Storage bo'sh. Token hech qayerda yo'q, `window` da token/store global yo'q.
2. **Refresh cookie (tasdiqlandi, CDP):** `rt` — `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/api/v1/auth`, 14 kun.
3. **Bir vaqtda ko'p 401 (tasdiqlandi):** 6 ta soxta `AUTH_TOKEN_EXPIRED` (2 ta to'liq yuklanish bilan)
   jami 3 ta refresh berdi: 2 tasi boot, 1 tasi single-flight. Refresh bo'roni yo'q, sahifa ishlashda davom etdi.
   `NO_REFRESH_PATHS` bilan cheksiz sikl yo'q (kod).
4. **Chiqish (tasdiqlandi):** UI «Chiqish» bosilgach ikkinchi tab ham `/login` ga o'tdi (BroadcastChannel).
   Eski access token serverda 401 qaytaradi. Kod bo'yicha `queryClient.clear()`, socket uzilishi,
   avtosaqlash navbati, buyurtma qoralamasi va push obunasi `onSessionEnd` da tozalanadi.
   Avtosaqlash yozuvlari va buyurtma qoralamasi xodimga bog'langan (`pendingOwner`, `orderDraft.owner`).
5. **XSS (tasdiqlandi, brauzerda):** mijoz nomiga `<img src=x onerror=…>` va `{{7*7}}` kiritildi.
   Ro'yxat va kartada oddiy matn sifatida ko'rindi, skript ishlamadi, `javascript:` havolasi yo'q.
   `region` (`<svg onload>`) qiymati yozilmadi: PATCH `telegramUsername` FORMAT validatsiyasida rad etildi
   (backend `javascript:` ni qabul qilmadi). Sinov mijozi savatga o'tkazildi (`POST /clients/trash` → 200).
   Kodda `dangerouslySetInnerHTML`/`innerHTML`/`eval` yo'q. `<img src>` lar `safeImageUrl` orqali.
   `tel:`/xarita havolalari faqat raqamdan yasaladi.
6. **Ochiq yo'naltirish:** `?next=`/`returnTo` yo'q, kirgach doim bosh sahifa (`RequireAuth.tsx`).
   SW `notificationclick` `safePath` bilan faqat o'z originiga yo'naltiradi.
7. **`window.open`/`target=_blank`:** hammasida `rel="noreferrer"` yoki `noopener`. `postMessage` faqat
   SW↔ilova va `BroadcastChannel` orqali, token uzatilmaydi.
8. **Fayl xizmati (backend):** `nosniff`, `CSP: sandbox`, HTML/SVG `attachment`; xavfli kengaytma/MIME rad
   etiladi (`files.service.ts:178-189`, `files.routes.ts:36,72-84`). Yuklab olish `Authorization` bilan
   `Blob` orqali, tokenni URL'ga qo'ymaydi.
9. **Socket.IO:** token `auth` callback'da (har qayta ulanishda yangisi), URL'da emas. Token xatosida bitta
   refresh, sikl cheklangan. Xonalar server tomonida tekshiriladi.
10. **Ochiq forma:** honeypot, `rateLimit('public-form')`, tana chegarasi 100 KB, CSP `script-src 'self'`
    (inline skript yo'q), redirect yo'q.
11. **Sirlar va yig'ilma:** `apps/web/.env` gitignore'da, faqat `.env.example` kuzatiladi. `VITE_*` da sir yo'q
    (nom, logo, ikonka, timeout, push bayrog'i). Bundle'da JWT, kalit yoki parol yo'q.
    Source map `hidden`: `dist/assets` da 243 `.map` bor, lekin hech bir JS'da `sourceMappingURL` yo'q.
    README `*.map` → 404 ni talab qiladi. `pnpm audit --prod`: zaifliklar topilmadi.
12. **Production CSP meta (`dist/index.html`):** `script-src 'self' 'sha256-…'`, `object-src 'none'`,
    `base-uri 'self'`, `form-action 'self'`, `connect-src 'self'`.

## Tekshirilmaganlar
- Production yig'ilmani brauzerda ishga tushirib SW va chiqishdan keyingi SW keshi (faqat kod tahlili).
- Ikki xil xodim bilan bir brauzerda ketma-ket kirish (X-7): ikkinchi sinov xodimi yaratilmadi.
- Chat/izoh, shablon va forma konstruktori maydonlariga XSS payload (xabar tashqi kanalga ketishi mumkin,
  shuning uchun yuborilmadi). Kod bo'yicha bu joylar React matn sifatida chiziladi, `innerHTML` yo'q.
- Backend endpointlarining to'liq ruxsat xaritasi.
