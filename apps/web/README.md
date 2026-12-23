# @azauto/web — CRM frontend

React 19 + Vite + TypeScript (strict, ESM) + TanStack Query + React Router + i18next. Spetsifikatsiya: [`tz/12-frontend.md`](../../tz/12-frontend.md), ish qoidalari: [`FRONTEND.md`](../../FRONTEND.md), modullararo imzolar: [`src/SHARTNOMA.md`](src/SHARTNOMA.md).

## Ishga tushirish

```
export PATH=$HOME/.nvm/versions/node/v24.24.0/bin:$HOME/.local/bin:$PATH
pnpm install                      # repo ildizidan
pnpm dev                          # API: http://localhost:3000 (backend)
pnpm --filter @azauto/web dev     # Web: http://localhost:5173 (/api va /socket.io proxy, F.4.9)
```

`.env.example` → `.env` (ixtiyoriy): `VITE_APP_NAME`, `VITE_APP_LOGO` (logotip, `public/brand/logo.png`; sozlama `company.logoUrl` ustun), `VITE_REQUEST_TIMEOUT_MS`, `VITE_PUSH_ENABLED`.

## Buyruqlar (`pnpm --filter @azauto/web <buyruq>`)

| Buyruq                      | Nima qiladi                                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------------- |
| `dev` / `build` / `preview` | Vite                                                                                              |
| `typecheck`                 | `tsc` (strict)                                                                                    |
| `lint`                      | ESLint: F.2.2 taqiqlari (`fetch`, xotira, rol, `any`), F.5.2 (qo'lda queryKey), F.3.1 (qatlamlar) |
| `test`                      | Vitest + Testing Library + MSW (`exec vitest run src/<papka>` — faqat bir qism)                   |
| `i18n:check`                | uz va ru kalitlari tengligi                                                                       |
| `size`                      | `build` dan keyin: boshlang'ich JS (gzip): ilova ≤ 200 KB, ochiq forma ≤ 100 KB (F.16.9); CSS byudjetlari ham shu yerda |

## Papkalar

| Papka                   | Mazmuni                                                                           |
| ----------------------- | --------------------------------------------------------------------------------- |
| `src/ui/`               | Dizayn qatlami: headless o'ramlar, `tokens.css` (rang/o'lcham faqat shu yerda)    |
| `src/lib/`              | `storage` (yagona brauzer xotirasi), `format`, `hotkeys`, `debounce`, `autosave`… |
| `src/i18n/`             | `uz/`, `ru/` — namespace fayllari avtomatik topiladi                              |
| `src/api/`, `src/auth/` | `apiClient` (yagona `fetch`), xatolar, query key'lar, token va refresh            |
| `src/realtime/`         | Socket.IO va hodisa → kesh qoidalari                                              |
| `src/app/`              | Providerlar, router, guard'lar, layout, banner'lar                                |
| `src/features/`         | Modul sahifalari (F1+)                                                            |
| `src/test/`             | MSW handlerlari, fabrikalar, soxta socket, `renderWithProviders`                  |
| `eslint/`               | Mahalliy ESLint qoidasi `azauto/boundaries` (F.3.1)                               |

## Ochiq forma (`/f/:slug`) va deploy (F.8.4, F.14.1)

Ochiq forma alohida yengil kirish: `form.html` + `src/publicFormMain.tsx` (Shell, auth, socket, router,
TanStack Query va `zod` yo'q). `pnpm build` ikkala kirishni (`index.html`, `form.html`) yig'adi.

- **Dev:** `/f/<slug>` ni Vite o'zi `form.html` ga yo'naltiradi (`vite.config.ts`, `azauto-public-form-entry`).
- **Production:** veb-server `/f/*` ni `form.html` ga berishi shart, aks holda SPA zaxirasi (`index.html`)
  ochiladi va yengil bundle ishlatilmaydi. nginx:

  ```nginx
  location ^~ /f/ { try_files /form.html =404; }
  location / { try_files $uri /index.html; }
  ```

  `^~` shart: u `/f/...` ni boshqa `location` qoidalaridan (masalan statik fayl kengaytmalari) ustun qiladi.

- **Service worker:** navigatsiya precache'dan emas, tarmoqdan olinadi (`src/pwa/swLogic.ts`), shuning
  uchun yuqoridagi qoida PWA o'rnatilgan brauzerda ham ishlaydi.

## Xavfsizlik sarlavhalari (deploy)

**Build o'zi qo'yadi:** `index.html` va `form.html` ga CSP `<meta>` (`src/pwa/csp.ts`, faqat production
yig'ilmada; dev'da Vite HMR inline skript ishlatadi). Inline tema skripti SHA-256 xesh bilan ruxsat
etilgan — `index.html` dagi skriptni o'zgartirsangiz xesh build'da o'zi qayta hisoblanadi. Source map
`hidden`: `dist/assets/*.map` yig'iladi, lekin JS ularga havola bermaydi.

**Veb-server qo'yishi shart** (meta'da `frame-ancestors` ishlamaydi; `X-Frame-Options`, HSTS faqat
sarlavhada). nginx'da `add_header` ichki `location` da qayta yozilsa yuqoridagilari meros qolmaydi,
shuning uchun umumiy qism alohida faylda va har `location` da `include` qilinadi:

```nginx
# /etc/nginx/snippets/azauto-security.conf
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "no-referrer" always;
add_header Permissions-Policy "camera=(), microphone=(self), geolocation=(), payment=(), usb=()" always;
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
add_header Cross-Origin-Opener-Policy "same-origin" always;
```

```nginx
# /etc/nginx/snippets/azauto-app-frame.conf — asosiy ilova boshqa saytga iframe qilinmaydi (clickjacking).
# Alohida fayl: nginx'da `location` ichida bitta `add_header` bo'lsa ham server darajasidagilar meros
# QOLMAYDI, shuning uchun /f/ dan boshqa HAR `location` shu faylni ham `include` qiladi (audit X-1).
add_header X-Frame-Options "DENY" always;
add_header Content-Security-Policy "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" always;
```

```nginx
server {
  include snippets/azauto-security.conf;
  include snippets/azauto-app-frame.conf;

  # Ochiq forma (F.8.4, 1.11.3): mijoz saytiga iframe bilan qo'yilishi mumkin — har qanday sayt.
  # Forma tokensiz va holatsiz, shuning uchun clickjacking xavfi yo'q. Bu yerda app-frame YO'Q.
  location ^~ /f/ {
    include snippets/azauto-security.conf;
    add_header Content-Security-Policy "frame-ancestors *; object-src 'none'; base-uri 'self'" always;
    add_header Cache-Control "no-cache" always;
    try_files /form.html =404;
  }

  # Source map'lar ochiq tarqatilmaydi (kod tuzilmasi sizmasin). Kerak bo'lsa xato kuzatish xizmatiga yuklanadi.
  location ~* \.map$ { return 404; }

  # Service worker va HTML har doim yangisi (yangi versiya F.13.4); xeshli fayllar uzoq keshlanadi.
  # Har birida IKKALA snippet: o'z `add_header` i bor `location` server darajasidagini meros olmaydi.
  location = /sw.js {
    include snippets/azauto-security.conf;
    include snippets/azauto-app-frame.conf;
    add_header Cache-Control "no-cache" always;
  }
  location /assets/ {
    include snippets/azauto-security.conf;
    include snippets/azauto-app-frame.conf;
    add_header Cache-Control "public, max-age=31536000, immutable" always;
  }
  # SPA yo'llari (`/clients`, `/deals`…) `try_files` orqali shu yerga ichki yo'naltiriladi.
  location = /index.html {
    include snippets/azauto-security.conf;
    include snippets/azauto-app-frame.conf;
    add_header Cache-Control "no-cache" always;
  }
  location / {
    include snippets/azauto-security.conf;
    include snippets/azauto-app-frame.conf;
    add_header Cache-Control "no-cache" always;
    try_files $uri /index.html;
  }
}
```

Tekshirish: `curl -sI https://<domen>/clients | grep -i -E 'x-frame|frame-ancestors'` — ikkalasi
bo'lishi shart; `/f/<slug>` da esa `frame-ancestors *`.

- CSP sarlavhasi meta bilan birga ishlaydi (ikkalasi ham bajariladi — eng qattig'i amal qiladi),
  shuning uchun sarlavhada faqat meta'da yo'q direktivalar.
- `/api` va `/socket.io` proksisi backend sarlavhalarini (helmet) o'zgartirmasin. Fayllar
  (`/api/v1/files/:id/content`) backend tomonidan `nosniff`, `CSP: sandbox` va HTML/SVG uchun
  `attachment` bilan beriladi.
- Brauzer konsolida `script-src: eval` CSP ogohlantirishi bo'lishi mumkin: bu `zod` ning `Function('')`
  sinovi (ushlanadi, zod tezkor rejimsiz ishlaydi) — xato emas.

## Qidiruv tizimlari va kesh (deploy)

CRM login ortida — qidiruv tizimlarida chiqmasligi kerak (ochiq forma ham: havola faqat mijozga
beriladi). Build o'zi beradi: `robots.txt` (`Disallow: /`), `index.html`/`form.html` da
`<meta name="robots" content="noindex, nofollow">`. Veb-server qo'shimcha qiladi:

```nginx
# snippets/azauto-security.conf ga qo'shiladi — HTML bo'lmagan javoblar (PDF, rasm) ham indekslanmasin.
add_header X-Robots-Tag "noindex, nofollow" always;
```

Kesh: xeshli fayllar (`/assets/*`) — `public, max-age=31536000, immutable`; HTML va service worker
har doim tekshiriladi (yangi versiya darhol, F.13.4):

Bu qoidalar yuqoridagi `server` namunasida bor (`/sw.js`, `/assets/`, `/index.html`, `/`, `/f/`). Kesh uchun
`location` qo'shsangiz, unga ham ikkala snippet `include` qilinadi — aks holda clickjacking himoyasi
shu yo'lda o'chadi.

`no-cache` — «saqlash mumkin, lekin har safar serverdan tekshir» (ETag/304), `no-store` emas.
`favicon.ico`, `apple-touch-icon.png`, `robots.txt`, `manifest.webmanifest` xeshsiz — qisqa kesh yoki
`no-cache`. Ikonkalar neytral (A.1.2: kompaniya belgisi kodda yo'q; mijozga o'z ikonkasi `public/` ga
almashtiriladi).
