# @azauto/web — CRM frontend

React 19 + Vite + TypeScript (strict, ESM) + TanStack Query + React Router + i18next. Spetsifikatsiya: [`tz/12-frontend.md`](../../tz/12-frontend.md), ish qoidalari: [`FRONTEND.md`](../../FRONTEND.md), modullararo imzolar: [`src/SHARTNOMA.md`](src/SHARTNOMA.md).

## Ishga tushirish

```
export PATH=$HOME/.nvm/versions/node/v24.24.0/bin:$HOME/.local/bin:$PATH
pnpm install                      # repo ildizidan
pnpm dev                          # API: http://localhost:3000 (backend)
pnpm --filter @azauto/web dev     # Web: http://localhost:5173 (/api va /socket.io proxy, F.4.9)
```

`.env.example` → `.env` (ixtiyoriy): `VITE_APP_NAME`, `VITE_REQUEST_TIMEOUT_MS`, `VITE_PUSH_ENABLED`.

## Buyruqlar (`pnpm --filter @azauto/web <buyruq>`)

| Buyruq                      | Nima qiladi                                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------------- |
| `dev` / `build` / `preview` | Vite                                                                                              |
| `typecheck`                 | `tsc` (strict)                                                                                    |
| `lint`                      | ESLint: F.2.2 taqiqlari (`fetch`, xotira, rol, `any`), F.5.2 (qo'lda queryKey), F.3.1 (qatlamlar) |
| `test`                      | Vitest + Testing Library + MSW (`exec vitest run src/<papka>` — faqat bir qism)                   |
| `i18n:check`                | uz va ru kalitlari tengligi                                                                       |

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
