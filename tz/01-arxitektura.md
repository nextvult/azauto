# A. Arxitektura va umumiy qoidalar

Modullararo nomlar va imzolar: [13-shartnomalar.md](13-shartnomalar.md). Zid kelsa, shartnoma ustun.

Bu fayldagi qoidalar **hamma modulga** tegishli. Modul TZ'lari bu yerdagini takrorlamaydi, faqat havola qiladi.

---

## A.1. Asosiy qarorlar

| № | Qaror | Sabab |
|---|---|---|
| A.1.1 | **Bitta mijoz = alohida server + alohida baza** (single-tenant). Kod bitta, har mijozga o'z `.env` va o'z bazasi. | Ma'lumotlar aralashib ketmaydi, xavfsizroq. Har mijozni alohida yangilash va zaxiralash oson. Multi-tenant murakkabligi kerak emas. |
| A.1.2 | Kompaniyaga xos narsa **kodga yozilmaydi**: nom, logotip, voronka bosqichlari, brendlar, stavkalar, ish vaqti, segmentlar. Hammasi `Setting` jadvalidan yoki tegishli jadvaldan olinadi. | Shablon talabi: yangi mijozga faqat sozlama o'zgaradi. |
| A.1.3 | **Modulli monolit**: bitta backend ilova, ichida mustaqil modullar. Modul boshqa modulning jadvaliga to'g'ridan-to'g'ri yozmaydi, faqat uning `service` funksiyasini chaqiradi. | 2 kishilik jamoa uchun microservice ortiqcha. Chegaralar aniq bo'lsa, keyin ajratish mumkin. Faqat o'qish istisnolari S.1.2 da. Bog'liqlik yo'nalishi (modullar 0 → 9 tartibida quriladi, servis faqat oldingi modulni chaqiradi) S.1.3 da. |
| A.1.4 | API serveri **holatsiz** (stateless): sessiya, kesh, navbatlar Redis'da. Bir nechta API nusxasini yonma-yon ishga tushirsa bo'ladi. | Yuklama oshganda gorizontal kengayish. |
| A.1.5 | Fon ishlari (har 2 daqiqalik qoidalar va h.k.) **alohida `worker` jarayonida** BullMQ orqali bajariladi, API ichida emas. | API nusxasi ko'paysa, ish ikki marta bajarilmaydi; og'ir ish API'ni sekinlashtirmaydi. |
| A.1.6 | Jonli yangilanish **WebSocket (Socket.IO)** orqali. Eski CRM'dagi «har 4 soniyada so'rash» qilinmaydi. | Server yuklamasi yuzlab marta kam, yangilanish darhol keladi. |
| A.1.7 | Kanallar (Telegram, Instagram…) **adapter interfeysi** orqali ulanadi. Yadro faqat interfeysni biladi. Hozircha bitta `test` adapter. | Integratsiyalarni oxirida yadroni buzmasdan qo'shish. |
| A.1.8 | Modullar bir-biriga **ichki hodisa shinasi** orqali xabar beradi (`domainEvents.emit`, S.2.2). **Sinxron** tinglovchi emit qiluvchining `tx`i bilan shu tranzaksiya ichida bajariladi, xato tashlasa butun amal bekor bo'ladi. **Asinxron** tinglovchi commit'dan keyin BullMQ `events` navbati orqali ishga tushadi va idempotent bo'lishi shart (`event.id` bo'yicha). Standart rejim — asinxron. Socket hodisalari `afterCommit` bilan commit'dan keyin yuboriladi (S.1.5). Bir modul boshqa modul yozuvlarini ko'chirishi kerak bo'lsa (masalan mijozlarni birlashtirishda), **hook** ro'yxatdan o'tkazadi. | Modullar bir-biriga bog'lanib qolmaydi. Yangi modul eski modulni o'zgartirmasdan ulanadi. |

## A.2. Stack

Versiyalar loyiha boshlanganda eng so'nggi **barqaror** (stable/LTS) versiyaga qotiriladi va `package.json`da aniq yoziladi.

| Qatlam | Texnologiya |
|---|---|
| Runtime | Node.js LTS (24.x) |
| Til | TypeScript, `strict: true`, **ESM** (`"type": "module"`; faqat `import`/`export`, `require` taqiqlangan) |
| HTTP | Express 5 |
| Validatsiya | Zod (so'rov, javob, sozlama, env) |
| ORM | Prisma + PostgreSQL 17 |
| Kesh / navbat / rate limit | Redis (yoki Valkey) + BullMQ |
| Realtime | Socket.IO + Redis adapter |
| Parol | Argon2id (`argon2`) |
| Token | JWT (`jose`) |
| Log | Pino (JSON log), har so'rovga `requestId` |
| Test | Vitest + Supertest, alohida test bazasi |
| Lint / format | ESLint (flat config) + Prettier |
| Paket menejer | pnpm workspaces |
| Frontend (keyin) | React 19 + Vite + TanStack Query + React Router; ma'lumot faqat TanStack Query orqali olinadi, komponentlarda to'g'ridan-to'g'ri `fetch()` yozilmaydi |

## A.3. Papka tuzilishi

```
azauto/
├─ apps/
│  ├─ api/                 # Express backend
│  │  ├─ prisma/           # schema.prisma, migrations/, seed.ts
│  │  └─ src/
│  │     ├─ main.ts        # HTTP + Socket.IO ishga tushirish
│  │     ├─ worker.ts      # BullMQ worker (alohida jarayon)
│  │     ├─ config/        # env.ts (Zod bilan tekshiriladi)
│  │     ├─ lib/           # prisma, redis, logger, errors, jwt, queue, socket,
│  │     │                    # events, storage, time, shift, registries, pdf, ai, sms (S.2)
│  │     ├─ middleware/    # auth, requirePermission, validate, errorHandler, rateLimit
│  │     └─ modules/
│  │        ├─ auth/       # har modul shu tuzilishda:
│  │        │  ├─ auth.routes.ts     # faqat yo'llar va middleware
│  │        │  ├─ auth.controller.ts # req → service → res
│  │        │  ├─ auth.service.ts    # biznes mantiq (Express'ni bilmaydi)
│  │        │  ├─ auth.schemas.ts    # Zod sxemalar
│  │        │  └─ auth.test.ts
│  │        ├─ users/
│  │        ├─ settings/
│  │        ├─ audit/
│  │        └─ files/      # File jadvali va files servisi (egasi 2-modul, S.2.4)
│  └─ web/                 # React (keyin)
├─ packages/
│  └─ shared/              # Zod sxemalar, enumlar, ruxsat kalitlari, xato kodlari (api va web uchun umumiy)
└─ tz/                     # shu hujjatlar
```

## A.4. Kod qoidalari

A.4.1. `service` qatlami Express obyektlarini (`req`, `res`) olmaydi. U oddiy argumentlar va `actor` (kim bajaryapti) oladi. Shunda servisni worker'dan ham, testdan ham chaqirsa bo'ladi. Yozuvchi servis oxirgi argument sifatida `opts?: { tx?: Tx }` oladi: `tx` berilsa servis shu tranzaksiyada ishlaydi va o'zi `$transaction` ochmaydi, berilmasa kerak bo'lsa o'zi ochadi (S.1.4). `actor` turi S.2.1 da.

A.4.2. Har bir so'rov tanasi, `query` va `params` Zod bilan tekshiriladi (`validate` middleware). Tekshirilmagan ma'lumot servisga kirmaydi.

A.4.3. Ruxsat **faqat serverda** tekshiriladi (`requirePermission('users.manage')`). Frontend tugmani yashirishi faqat qulaylik uchun.

A.4.4. Bir nechta jadvalni o'zgartiradigan amal `prisma.$transaction` ichida bajariladi.

A.4.5. Pul `Decimal` (`@db.Decimal(14,2)`) bilan saqlanadi, `float` ishlatilmaydi. Kurs `Decimal(14,4)`. Agregat (rollup) jadvallarida `Decimal(16,2)` ruxsat (7.20, 25-qaror).

A.4.6. Vaqt bazada `timestamptz` (UTC) saqlanadi. Biznes qoidalardagi «bugun», «ish vaqti», «soat 19:30» kabi hisoblar kompaniya vaqt zonasida qilinadi (`Setting company.timezone`, standart `Asia/Tashkent`).

A.4.7. ID: `uuid` v7 (vaqt bo'yicha tartiblanadi, indeks uchun yaxshi). Odamga ko'rinadigan raqamlar (buyurtma №, mijoz ID) alohida ketma-ket `Int` maydonda.

A.4.8. O'chirish: biznes yozuvlari (mijoz, buyurtma, xodim) **yumshoq o'chiriladi** (`deletedAt`). Texnik yozuvlar (sessiya, token) qattiq o'chiriladi.

A.4.9. Har bir muhim o'zgarish `AuditLog`ga yoziladi (0.8-band).

A.4.10. Matnlar (xato xabarlari, bildirishnomalar) backendda **kod** sifatida qaytadi. Uz/ru tarjimasini frontend qiladi.

A.4.11. Har modul uchun test majburiy: har API yo'li uchun kamida muvaffaqiyatli holat, ruxsat yo'q holati va noto'g'ri ma'lumot holati.

A.4.12. Nomlash qoidalari S.1.6 da: hodisa nomi `modul.hodisa` (`snake_case`), bekor qilingan holat hamma joyda `CANCELLED` (ikki «l»), takrorlanmaslik kaliti parametri `dedupeKey`, xato kodi `MODUL_SABAB`, ruxsat `resurs.amal`.

## A.5. API standarti

A.5.1. Hamma yo'llar `/api/v1/...` ostida. Format JSON, nomlar `camelCase`.

A.5.2. **Muvaffaqiyatli javob:** ma'lumotning o'zi qaytadi, qo'shimcha o'ram yo'q.
```json
{ "id": "…", "name": "Ali" }
```
Ro'yxatlar **kursor** bilan sahifalanadi:
```json
{ "items": [ … ], "nextCursor": "…" | null }
```
So'rov parametrlari: `?limit=50&cursor=…` (`limit` 1–100, standart 50).

A.5.3. **Xato javob** (hamma joyda bir xil):
```json
{ "error": { "code": "AUTH_INVALID_CREDENTIALS", "message": "Login yoki parol noto'g'ri", "details": { } } }
```
| HTTP | Qachon |
|---|---|
| 400 | `VALIDATION_ERROR`: Zod xatosi. `details.fields` ichida maydon bo'yicha xatolar |
| 401 | Token yo'q, eskirgan yoki sessiya yopilgan |
| 403 | Ruxsat yo'q (`FORBIDDEN`) |
| 404 | Topilmadi (`NOT_FOUND`) |
| 409 | Ziddiyat: takroriy login, eskirgan versiya (`CONFLICT`) |
| 429 | Ko'p urinish (`RATE_LIMITED`), `Retry-After` sarlavhasi bilan |
| 500 | Kutilmagan xato. Ichki tafsilot foydalanuvchiga ko'rsatilmaydi, faqat `requestId` |

A.5.4. Bir vaqtda ikki xodim bitta yozuvni o'zgartirishidan himoya: o'zgaradigan asosiy jadvallarda `version Int` bor. `PATCH` so'rovida `version` yuboriladi. Mos kelmasa `409 CONFLICT` qaytadi (optimistic locking).

A.5.5. Har javobda `X-Request-Id` sarlavhasi bo'ladi. U logda ham yoziladi.

A.5.6. Qo'shimcha sarlavhalar (to'liq jadval S.2.13):
| Sarlavha | Yo'nalish | Qoida |
|---|---|---|
| `X-App-Version` | javob | Har javobda `.env APP_VERSION` |
| `X-Min-Client-Version` | javob | Har javobda `.env MIN_CLIENT_VERSION` |
| `X-Client-Version` | so'rov | Frontend versiyasi. `POST/PUT/PATCH/DELETE` da `MIN_CLIENT_VERSION`dan kichik bo'lsa → `426 CLIENT_OUTDATED` |
| `X-User-Action` | so'rov | `1`/`0`, faollik hisobi (5.7.2) |
| `Idempotency-Key` | so'rov | Buyurtma va do'kon buyurtmasi uchun |

## A.6. Xavfsizlik (umumiy)

- `helmet`, aniq `CORS` ro'yxati (`.env`dagi `WEB_ORIGIN`), so'rov tanasi limiti 1 MB (fayllar alohida yo'ldan).
- Refresh token faqat `httpOnly; Secure; SameSite=Strict` cookie'da. Access token faqat xotirada (frontend), `localStorage`ga yozilmaydi.
- Hamma maxfiy kalitlar `.env`da, Zod bilan ishga tushishda tekshiriladi. Kalit yetishmasa server ishga tushmaydi.
- Kanal tokenlari (keyin) bazada **shifrlangan** saqlanadi (AES-256-GCM, kalit `.env`dagi `ENCRYPTION_KEY`: base64, 32 bayt). Kalit almashtirish uchun `ENCRYPTION_KEY_ID` va `ENCRYPTION_KEYS_OLD` (`id:base64`, vergul bilan). Maxfiy kalitlar faqat `Integration.secretsEnc` da saqlanadi, `Setting` ga yozilmaydi.
- Loglarga parol, token, cookie yozilmaydi (Pino `redact`).

## A.7. Masshtablash va tezlik

- Ko'p ishlatiladigan filtrlar uchun indekslar har modul TZ'sida ko'rsatiladi.
- N+1 so'rov taqiqlanadi: ro'yxatlarda `include`/`select` faqat kerakli maydonlar bilan.
- Og'ir hisoblar (oylik, analitika) keshlanadi yoki worker'da hisoblanadi.
- Ruxsat va sessiya tekshiruvi har so'rovda Redis orqali, bazaga bormasdan (0.6.6).
- Fon ishlari bir vaqtda ikki marta bajarilmasligi uchun BullMQ'ning `repeat` va `jobId` noyobligidan foydalaniladi.

## A.8. Muhitlar va ishga tushirish

| Muhit | Baza | Izoh |
|---|---|---|
| `development` | `azauto_dev` | Lokal, parol `1` |
| `test` | `azauto_test` | Testlar har ishga tushishda tozalanadi |
| `production` | Har mijozga alohida | Docker image, `.env` mijozga xos. Yo'riqnoma va fayllar: `deploy/` (Dockerfile, docker-compose, nginx, `deploy.sh`) |

Env kalitlarining to'liq ro'yxati S.7 da. Ishga tushirishga tegishlilari: `INTEGRATIONS_MODE` (`live` | `sandbox` | `off`, tashqi xizmatlar rejimi) va `WORKER_QUEUES` (worker jarayoni qaysi navbatlarni oladi, standart `all`).

Buyruqlar (keyin `package.json`da):
- `pnpm dev` — api + worker'ni kuzatish rejimida ishga tushirish
- `pnpm db:migrate` — migratsiya
- `pnpm db:seed` — boshlang'ich sozlamalar
- `pnpm create-admin` — birinchi admin (0.5.6)
- `pnpm test`, `pnpm lint`, `pnpm typecheck`

## A.9. Realtime (Socket.IO) qoidalari

- Ulanishda access token tekshiriladi. Sessiya yopilsa, socket uziladi.
- Xonalar: `user:{userId}`, `session:{sessionId}`, `segment:{RETAIL|WHOLESALE}`, `admins`, `conv:{clientId}`, `convadm:{clientId}`.
- Mijozdan serverga hodisalar: `segment.set`, `conversation.join`, `conversation.leave`, `presence.ping`, `presence.typing`. Jadval (ruxsat va vazifasi) S.2.13 da.
- Hodisa nomlari `modul.hodisa` ko'rinishida (`session.revoked`, `client.updated`). Hodisada faqat ID va o'zgargan qism yuboriladi. Frontend TanStack Query keshini shu bo'yicha yangilaydi yoki bekor qiladi.
- Hodisa yuborishda ruxsat hisobga olinadi: operatorga faqat o'zi ko'ra oladigan yozuvlar hodisasi boradi.
