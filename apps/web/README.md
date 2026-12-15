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
| Buyruq | Nima qiladi |
|---|---|
| `dev` / `build` / `preview` | Vite |
| `typecheck` | `tsc` (strict) |
| `lint` | ESLint: F.2.2 taqiqlari (`fetch`, xotira, rol, `any`), F.5.2 (qo'lda queryKey), F.3.1 (qatlamlar) |
| `test` | Vitest + Testing Library + MSW (`exec vitest run src/<papka>` — faqat bir qism) |
| `i18n:check` | uz va ru kalitlari tengligi |

## Papkalar
| Papka | Mazmuni |
|---|---|
| `src/ui/` | Dizayn qatlami: headless o'ramlar, `tokens.css` (rang/o'lcham faqat shu yerda) |
| `src/lib/` | `storage` (yagona brauzer xotirasi), `format`, `hotkeys`, `debounce`, `autosave`… |
| `src/i18n/` | `uz/`, `ru/` — namespace fayllari avtomatik topiladi |
| `src/api/`, `src/auth/` | `apiClient` (yagona `fetch`), xatolar, query key'lar, token va refresh |
| `src/realtime/` | Socket.IO va hodisa → kesh qoidalari |
| `src/app/` | Providerlar, router, guard'lar, layout, banner'lar |
| `src/features/` | Modul sahifalari (F1+) |
| `src/test/` | MSW handlerlari, fabrikalar, soxta socket, `renderWithProviders` |
| `eslint/` | Mahalliy ESLint qoidasi `azauto/boundaries` (F.3.1) |
