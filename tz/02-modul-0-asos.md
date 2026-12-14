# 0-modul. Asos: kirish, sessiyalar, xodimlar, rollar, segment, sozlamalar, audit

Modullararo nomlar va imzolar: [13-shartnomalar.md](13-shartnomalar.md). Zid kelsa, shartnoma ustun.

Manba: `../01-umumiy-rollar-sozlamalar.md` 1, 2 va 4-bo'limlar. Umumiy qoidalar: [01-arxitektura.md](01-arxitektura.md).

---

## 0.1. Maqsad va chegara

**Kiradi:** login va logout, JWT access va refresh token, sessiyalar va «bir login — bitta joy» qoidasi, parol almashtirish, xodim CRUD, rollar va ruxsatlar, Dona/Optom segmenti, sozlamalar tizimi (registr), audit jurnali, birinchi admin yaratish.

**Kirmaydi (boshqa modullarda):**
- Davomat, ish jadvali, oklad → 5-modul
- Bildirishnomalar → 3-modul
- Telegram botga ulash → integratsiyalar
- Telefon ichki raqami → integratsiyalar. Hozircha `User`da maydon bor, mantiq yo'q.

## 0.2. Rollar

Rollar tizimda **qotirilgan** (enum), lekin har rolning ruxsatlari bitta joyda (`packages/shared/permissions.ts`) yoziladi. Kodda hech qayerda `if (role === 'ADMIN')` yozilmaydi, faqat ruxsat kaliti tekshiriladi.

| Enum | Nomi (UI) | CRM'ga kirish | Segment |
|---|---|---|---|
| `ADMIN` | Admin | ✓, cheklanmagan qurilma | Ikkalasi; almashtirgich bilan |
| `OPERATOR` | Operator | ✓ | Faqat `RETAIL` |
| `WHOLESALE_MANAGER` | Optom menejer | ✓ | Faqat `WHOLESALE` |
| `MASTER` | Usta | ✗ (faqat bot, keyin) | — |
| `COURIER` | Kuryer | ✗ (faqat bot, keyin) | — |

0.2.1. Xodimning segmenti rolidan kelib chiqadi: `OPERATOR` → `RETAIL`, `WHOLESALE_MANAGER` → `WHOLESALE`. `ADMIN` uchun segment so'rovda `X-Segment` sarlavhasi bilan beriladi (standart `RETAIL`). Admin bo'lmagan xodim `X-Segment` yuborsa, u e'tiborga olinmaydi.

0.2.2. Agar `Setting company.segments` ichida `WHOLESALE` o'chiq bo'lsa (optom ishlatmaydigan mijoz uchun), `WHOLESALE_MANAGER` rolini berib bo'lmaydi (`400 USER_ROLE_NOT_ALLOWED`) va segment almashtirgich ishlamaydi.

## 0.3. Ruxsatlar

0.3.1. Ruxsat kaliti `resurs.amal` ko'rinishida. Quyida faqat **0-modul** kalitlari. Hamma modullar kalitlarining yagona jadvali — [13-shartnomalar.md](13-shartnomalar.md) S.5.2 (to'liq ro'yxat: 13-shartnomalar.md S.5).

| Kalit | ADMIN | OPERATOR | WHOLESALE_MANAGER | Izoh |
|---|---|---|---|---|
| `auth.multiDevice` | ✓ | — | — | Cheklanmagan sessiyalar (0.6.5) |
| `users.read` | ✓ | — | — | Hamma xodimlar to'liq ma'lumoti |
| `users.readBasic` | ✓ | ✓ | ✓ | Xodimlar ro'yxati: faqat id, ism, rol, faol |
| `users.manage` | ✓ | — | — | Qo'shish, tahrirlash, o'chirish, parol berish |
| `sessions.manage` | ✓ | — | — | Boshqa xodim sessiyalarini ko'rish va yopish |
| `settings.read` | ✓ | — | — | Hamma sozlamalar |
| `settings.readPublic` | ✓ | ✓ | ✓ | Faqat `public: true` sozlamalar |
| `settings.manage` | ✓ | — | — | Sozlamani o'zgartirish |
| `audit.read` | ✓ | — | — | Audit jurnali |
| `segment.switch` | ✓ | — | — | `X-Segment` bilan segment almashtirish |

0.3.2. Ruxsatlar to'plami: `type Permission = typeof PERMISSIONS[number]`, `ROLE_PERMISSIONS: Record<Role, ReadonlySet<Permission>>`. `MASTER` va `COURIER`ning CRM ruxsati bo'sh to'plam. Bot orqali kelgan xodim actor'ining ruxsatlari: `ROLE_PERMISSIONS[role] ∪ BOT_PERMISSIONS[role]`. `BOT_PERMISSIONS` CRM yo'llarida ishlatilmaydi, servis ichida `assertPermission(actor, key)` bilan tekshiriladi (13-shartnomalar.md S.5.3):

| Rol | Kalitlar |
|---|---|
| `COURIER` | `courier.self`, `attendance.self` |
| `MASTER` | `master.self`, `attendance.self` |
| `OPERATOR`, `WHOLESALE_MANAGER`, `ADMIN` | — (CRM ruxsatlari yetarli) |

0.3.3. Middleware: `requirePermission(...keys)`. Hammasi bo'lishi shart (AND). Bo'lmasa `403 FORBIDDEN`.

0.3.4. Ruxsat ma'lumotni filtrlashga ham ta'sir qiladi (masalan operator faqat o'z mijozlarini oladi). Bu filtrni servis `actor.permissions` asosida qo'yadi. Qoidasi har modul TZ'sida yoziladi.

0.3.5. `GET /api/v1/auth/me` javobida xodimning ruxsatlari ro'yxati qaytadi. Frontend tugma va menyularni shu ro'yxat bo'yicha ko'rsatadi.

## 0.4. Segment (Dona / Optom)

0.4.1. `enum Segment { RETAIL WHOLESALE }`. Segmentga bog'liq jadvallar (mijoz, voronka, taqsimlash, avtoxabar…) `segment` maydoniga ega va hamma so'rovlar shu bo'yicha filtrlanadi.

0.4.2. `req.ctx.segment` `auth` middleware'da aniqlanadi (0.2.1). Servislar segmentni faqat shu yerdan oladi, so'rov tanasidan emas.

0.4.3. Segmentlararo amallar (mijozni Optomga o'tkazish) faqat alohida yo'l orqali bajariladi (1-modul).

## 0.5. Xodimlar (`User`)

### 0.5.1. Maydonlar
| Maydon | Tur | Qoida |
|---|---|---|
| `id` | uuid v7 | |
| `login` | string, noyob | 0.5.2 bo'yicha normallashtiriladi |
| `passwordHash` | string | Argon2id. API javobida **hech qachon** qaytmaydi |
| `name` | string 1–100 | Majburiy, chekka bo'shliqlar olinadi |
| `role` | `Role` | |
| `isActive` | bool | Standart `true` |
| `phone` | string? | E.164 formatida (`+998901234567`) |
| `extension` | string? | Telefon ichki raqami (integratsiya keyin), noyob |
| `locale` | `uz` / `ru` | Standart `uz`. Mijozga emas, xodimga xabar tili (bot, push) |
| `tokenVersion` | int | Standart 0. Hamma sessiyani bir zumda bekor qilish uchun (0.6.7) |
| `lastLoginAt` | timestamptz? | |
| `createdAt`, `updatedAt`, `deletedAt?` | | Yumshoq o'chirish |
| `version` | int | Optimistic lock (A.5.4) |

### 0.5.2. Login qoidasi
- Normallashtirish (saqlashda ham, kirishda ham): `trim` → kichik harf → ichidagi ketma-ket bo'shliqlar bittaga.
- Normallashtirilgandan keyin regex: `^[a-z0-9._\- ]{3,32}$`.
- Noyoblik yumshoq o'chirilmagan xodimlar orasida tekshiriladi: `@@unique` + qisman indeks `WHERE deletedAt IS NULL` (migratsiyada SQL bilan). Takror bo'lsa `409 USER_LOGIN_TAKEN`.

### 0.5.3. Parol qoidasi
- Uzunligi 8–128 belgi. Boshqa murakkablik talabi yo'q (manbadagidek).
- Argon2id parametrlari: `memoryCost 19456 KiB, timeCost 2, parallelism 1` (OWASP tavsiyasi).

### 0.5.4. Admin amallari (`users.manage`)
| Amal | Qoida |
|---|---|
| Yaratish | `login`, `password`, `name`, `role` majburiy |
| Tahrirlash | `name`, `role`, `phone`, `extension`, `isActive`, `locale`. `login` ham o'zgarishi mumkin (noyoblik tekshiriladi) |
| Parol berish | Yangi parol, 0.5.3 bo'yicha |
| O'chirish | Yumshoq (`deletedAt = now`, `isActive = false`) |

Har amaldan keyin, o'sha tranzaksiya ichida domen hodisasi chiqariladi (13-shartnomalar.md S.4.1): `user.created { userId, role, isActive }`, `user.updated { userId, changes }` (faolsizlantirish ham shu), `user.deleted { userId }`.

### 0.5.5. Himoya qoidalari
Tekshirish tartibi: avval 2-qoida (`USER_LAST_ADMIN`), keyin 1-qoida (`USER_SELF_PROTECTION`). Yagona faol admin o'zini faolsizlantirsa yoki rolini tushirsa → `USER_LAST_ADMIN`; ikki va undan ko'p faol admin bo'lsa → `USER_SELF_PROTECTION`.

1. Admin **o'zini** o'chira olmaydi, faolsizlantira olmaydi va o'z rolini o'zgartira olmaydi → `409 USER_SELF_PROTECTION`.
2. Tizimda kamida **bitta faol admin** qolishi shart. Oxirgi faol adminni o'chirish, faolsizlantirish yoki rolini o'zgartirish → `409 USER_LAST_ADMIN`.
3. Quyidagi o'zgarishlarda xodimning **hamma sessiyalari darhol yopiladi** (0.6.7): rol o'zgarishi, faolsizlantirish, o'chirish, admin tomonidan parol berish, login o'zgarishi.
4. Faolsizlantirilgan xodim qayta yoqilsa, eski sessiyalari tiklanmaydi.

### 0.5.6. Birinchi admin
- `pnpm create-admin --login admin --name "Admin"` buyrug'i parolni terminalda yashirin so'raydi.
- Faqat bazada hech qanday admin bo'lmasa ishlaydi. Bo'lsa, xato bilan to'xtaydi.
- API orqali birinchi adminni yaratish **yo'q**.

## 0.6. Autentifikatsiya va sessiyalar

### 0.6.1. Tokenlar
| | Access token | Refresh token |
|---|---|---|
| Format | JWT, HS256 (`JWT_ACCESS_SECRET`, kamida 32 bayt) | Tasodifiy 32 bayt, base64url (JWT emas) |
| Muddati | **15 daqiqa** | **14 kun**. Har yangilashda muddat qayta 14 kunga uzaymaydi: sessiyaning `expiresAt` muddati o'zgarmaydi (manbadagi «14 kun» qoidasi) |
| Qayerda | Javob tanasida. Frontend faqat xotirada saqlaydi | `httpOnly; Secure; SameSite=Strict; Path=/api/v1/auth` cookie, nomi `rt` |
| Bazada | Saqlanmaydi | Faqat SHA-256 xeshi (`Session.refreshTokenHash`) |
| Ichida | `sub` (userId), `sid` (sessionId), `role`, `tv` (tokenVersion), `iat`, `exp` | — |

> Savol: sessiya 14 kun mutlaq bo'lsinmi (14 kundan keyin har holda qayta kirish), yoki oxirgi faollikdan 14 kun («sliding»)? Manbada mutlaq ko'rinadi, TZ shu bo'yicha yozilgan. 0.13-bandga qarang.

### 0.6.2. `Session` jadvali
`id`, `userId`, `deviceType` (`WEB` | `MOBILE`; keyin `WAREHOUSE_WEB`, `WAREHOUSE_MOBILE`), `refreshTokenHash` (noyob), `userAgent`, `ip`, `createdAt`, `lastUsedAt`, `expiresAt`, `revokedAt?`, `revokeReason?` (`LOGOUT` | `REPLACED` | `PASSWORD_CHANGED` | `ADMIN_ACTION` | `USER_CHANGED` | `REUSE_DETECTED` | `EXPIRED`).
Indekslar: `(userId, revokedAt)`, `expiresAt`.

### 0.6.3. Kirish — `POST /api/v1/auth/login`
Tana: `{ login: string, password: string, deviceType: "WEB" | "MOBILE" }`.

Ketma-ketlik:
1. IP bo'yicha blok tekshiriladi (0.6.4). Bloklangan bo'lsa → `429 AUTH_TOO_MANY_ATTEMPTS`, `Retry-After` bilan.
2. Login normallashtiriladi va xodim topiladi.
3. Xodim topilmasa ham **soxta argon2 tekshiruvi** bajariladi. Javob vaqti bir xil bo'ladi, login borligini vaqtdan bilib bo'lmaydi.
4. Quyidagi hollarda xato bir xil: `401 AUTH_INVALID_CREDENTIALS` va urinish hisobi oshadi:
   - xodim yo'q, parol noto'g'ri;
   - xodim o'chirilgan yoki faol emas;
   - rol `MASTER` yoki `COURIER`.
5. Muvaffaqiyatda: IP hisobi tozalanadi; `auth.multiDevice` ruxsati bo'lmasa, shu xodimning **shu `deviceType`dagi** ochiq sessiyalari `REPLACED` sababi bilan yopiladi va ularga `session.revoked` socket hodisasi yuboriladi (0.6.8); yangi sessiya yaratiladi; `lastLoginAt` yangilanadi; audit yoziladi.
6. Javob `200`: `{ accessToken, expiresIn: 900, user: { id, name, role, segment, permissions, locale } }` + `rt` cookie.

### 0.6.4. Urinishlar limiti
- Redis kaliti `auth:fail:{ip}`: muvaffaqiyatsiz urinishda `INCR`, birinchisida TTL 15 daqiqa.
- Qiymat ≥ 8 bo'lsa, `auth:block:{ip}` 15 daqiqaga qo'yiladi.
- Muvaffaqiyatli kirish `auth:fail:{ip}`ni o'chiradi.
- Raqamlar (8 urinish, 15 daqiqa) `Setting security.loginRateLimit`dan olinadi.
- IP `X-Forwarded-For`dan faqat `TRUST_PROXY` yoqilgan bo'lsa olinadi.

### 0.6.5. «Bir login — bitta joy»
- `auth.multiDevice` ruxsati bo'lmagan xodim har `deviceType` bo'yicha ko'pi bilan **1 ta** ochiq sessiyaga ega bo'ladi: 1 kompyuter + 1 telefon.
- Yangi kirish eski sessiyani yopadi (0.6.3, 5-qadam). Eski qurilma keyingi so'rovda `401 AUTH_SESSION_REPLACED` oladi. Frontend shu kod bo'yicha «Bu login bilan boshqa qurilmadan kirildi…» ogohlantirishini ko'rsatadi.
- Admin uchun cheklov yo'q.

### 0.6.6. Har so'rovda tekshirish (`auth` middleware)
1. `Authorization: Bearer <accessToken>` imzosi va muddati tekshiriladi. Xato bo'lsa → `401 AUTH_TOKEN_INVALID` yoki `AUTH_TOKEN_EXPIRED`.
2. Redis'dan `sess:{sid}` olinadi (qiymati `{ userId, tokenVersion, role, isActive, deviceType }`, TTL = access token muddati + 1 daqiqa).
   - Keshda yo'q bo'lsa, bazadan sessiya va xodim o'qiladi va keshga yoziladi.
   - Sessiya yopilgan bo'lsa → `401`, kodi `revokeReason`ga qarab: `AUTH_SESSION_REPLACED` yoki `AUTH_SESSION_REVOKED`.
3. Tokendagi `tv` xodimning hozirgi `tokenVersion`iga teng bo'lmasa yoki `role` o'zgargan bo'lsa → `401 AUTH_SESSION_REVOKED`.
4. `req.ctx = { userId, sessionId, role, permissions, segment, ip, requestId }`.

Natija: oddiy so'rovda bazaga murojaat **yo'q**, faqat bitta Redis o'qish. Sessiya yopilsa, ta'siri darhol bo'ladi, 15 daqiqa kutilmaydi.

### 0.6.7. Sessiyalarni yopish
- `revokeSession(sid, reason)`: bazada `revokedAt` yoziladi, Redis'dagi `sess:{sid}` o'chiriladi, `session:{sid}` xonasiga `session.revoked { reason }` yuboriladi va shu socket uziladi. Socket bilan birga domen hodisasi `session.revoked { sessionId, userId, reason }` ham chiqariladi (13-shartnomalar.md S.4.1); logout ham shu yo'ldan o'tadi.
- `revokeAllUserSessions(userId, reason, exceptSid?)`: xodimning `tokenVersion`i +1 qilinadi va hamma ochiq sessiyasi (`exceptSid`dan tashqari) yuqoridagidek yopiladi. Bitta tranzaksiyada.

### 0.6.8. Tokenni yangilash — `POST /api/v1/auth/refresh`
- `rt` cookie bo'yicha sessiya topiladi (SHA-256 xesh orqali).
- Sessiya yo'q, yopilgan yoki muddati o'tgan bo'lsa → `401 AUTH_SESSION_REVOKED`, cookie o'chiriladi. Sessiya `REPLACED` sababi bilan yopilgan bo'lsa → `401 AUTH_SESSION_REPLACED` (cookie xuddi shunday o'chiriladi).
- **Rotatsiya:** har yangilashda yangi refresh token beriladi, eskisining xeshi almashtiriladi. Oldingi tokenni saqlash uchun `Session.previousTokenHash` va `rotatedAt` maydonlari bor.
- **Qayta ishlatishni aniqlash:** kelgan token `previousTokenHash`ga teng bo'lsa:
  - rotatsiyadan **10 soniyadan kam** vaqt o'tgan bo'lsa, bu bir vaqtda ketgan ikki so'rov (masalan ikki tab). Yangi access token beriladi, rotatsiya qilinmaydi;
  - 10 soniyadan ko'p o'tgan bo'lsa, token o'g'irlangan deb hisoblanadi. Sessiya `REUSE_DETECTED` sababi bilan yopiladi → `401`.
- Javob: `{ accessToken, expiresIn }` + yangi cookie. `lastUsedAt` yangilanadi.

### 0.6.9. Chiqish — `POST /api/v1/auth/logout`
Joriy sessiya `LOGOUT` sababi bilan yopiladi va cookie o'chiriladi. Boshqa qurilmalarga ta'sir qilmaydi. Har doim `204` qaytaradi, sessiya allaqachon yopilgan bo'lsa ham.

### 0.6.10. Parol almashtirish — `POST /api/v1/auth/change-password`
Tana: `{ currentPassword, newPassword, newPasswordConfirm }`.
- `newPassword !== newPasswordConfirm` → `400 AUTH_PASSWORDS_MISMATCH`
- Uzunlik 8 dan kam → `400 VALIDATION_ERROR`
- Hozirgi parol noto'g'ri → `400 AUTH_CURRENT_PASSWORD_WRONG`. Bu ham 0.6.4 dagi limitga qo'shiladi.
- Muvaffaqiyatda: `revokeAllUserSessions(userId, PASSWORD_CHANGED, exceptSid = joriy)`. Joriy sessiyaga yangi access token beriladi (yangi `tokenVersion` bilan) → `200 { accessToken, expiresIn }`.

### 0.6.11. Mening akkauntim — `GET /api/v1/auth/me`
`{ id, login, name, role, segment, permissions, locale, extension, phone }`.

### 0.6.12. Muddati o'tgan sessiyalarni tozalash
Worker ishi kuniga 1 marta: `expiresAt < now - 30 kun` yoki `revokedAt < now - 30 kun` bo'lgan sessiyalar o'chiriladi. Ish `registerCleanupJob({ key: '0.sessions', module: 0, everyHours: 24, … })` bilan ro'yxatdan o'tadi va natijasi `cleanupReport('0.sessions', { deleted })` bilan yoziladi (S.2.9).

## 0.7. Sozlamalar

### 0.7.1. Tuzilish
- Jadval `Setting`: `key` (string), `scope` (`GLOBAL` | `RETAIL` | `WHOLESALE`), `value` (Json), `updatedById`, `updatedAt`, `version`. Birlamchi kalit `(key, scope)`.
- Kodda **registr**: har kalit uchun Zod sxema, standart qiymat, `scope` turi (global yoki segmentga bog'liq), `public` belgisi va qaysi bo'limga tegishliligi.
- Bazada faqat admin o'zgartirgan qiymat saqlanadi. O'qishda `standart ⊕ bazadagi` birlashtiriladi.
- Registrda yo'q kalitni yozish → `400 SETTING_UNKNOWN`. Sxemaga mos kelmasa → `400 VALIDATION_ERROR`.
- Har modul o'z sozlamalarini registrga qo'shadi. Bitta katta `settings` obyekti emas, kalit bo'yicha.

### 0.7.2. Keshlash
Sozlamalar Redis'da (`settings:v{n}`) keshlanadi. O'zgarganda kesh bekor qilinadi va `settings.updated { keys }` socket hodisasi yuboriladi. Shu bilan birga domen hodisasi `settings.updated { keys, scope }` ham chiqariladi (13-shartnomalar.md S.4.1). Servislar `getSetting(key, segment?)` orqali o'qiydi. Ichki xotira keshi 30 soniya, Redis pub/sub bilan bekor qilinadi.

### 0.7.3. 0-modul sozlamalari
| Kalit | Scope | Public | Standart | Sxema |
|---|---|---|---|---|
| `company.name` | GLOBAL | ✓ | `"CRM"` | string 1–100 |
| `company.logoUrl` | GLOBAL | ✓ | `null` | url \| null |
| `company.timezone` | GLOBAL | ✓ | `"Asia/Tashkent"` | IANA zona |
| `company.workHours` | GLOBAL | ✓ | `{ start: "09:00", end: "20:00" }` | `HH:mm`, `start < end` |
| `company.segments` | GLOBAL | ✓ | `["RETAIL","WHOLESALE"]` | kamida 1 ta |
| `company.defaultLocale` | GLOBAL | ✓ | `"uz"` | `uz` \| `ru` |
| `company.currency` | GLOBAL | ✓ | `{ base: "UZS", secondary: "USD", fallbackRate: "12100" }` | Kurs Decimal satr |
| `security.loginRateLimit` | GLOBAL | — | `{ maxAttempts: 8, windowMinutes: 15 }` | 1–100, 1–1440 |
| `security.sessionDays` | GLOBAL | — | `14` | 1–90 |
| `audit.retentionDays` | GLOBAL | — | `365` | butun son 30–3650 |

Boshqa modullar sozlamalarining to'liq ro'yxati — 13-shartnomalar.md S.6.

### 0.7.4. API
| Yo'l | Ruxsat | Vazifasi |
|---|---|---|
| `GET /api/v1/settings` | `settings.read` | Hamma kalitlar (joriy segment uchun birlashtirilgan) + registr metama'lumoti (bo'lim, scope) |
| `GET /api/v1/settings/public` | `settings.readPublic` | Faqat `public` kalitlar |
| `PATCH /api/v1/settings` | `settings.manage` | `{ items: [{ key, scope, value, version? }] }`. Bitta tranzaksiyada; bittasi xato bo'lsa hech biri saqlanmaydi |
| `DELETE /api/v1/settings/:key?scope=` | `settings.manage` | Standart qiymatga qaytarish |

## 0.8. Audit jurnali

### 0.8.1. Jadval `AuditLog`
`id`, `actorId?` (tizim bajargan bo'lsa `null`), `action` (string, masalan `user.create`), `entityType`, `entityId`, `before` (Json?), `after` (Json?), `ip?`, `requestId?`, `createdAt`.
Indekslar: `(entityType, entityId, createdAt desc)`, `(actorId, createdAt desc)`, `createdAt`.

### 0.8.2. Qoida
- Faqat **o'zgargan maydonlar** yoziladi (`before`/`after` farqi). Maxfiy maydonlar (`passwordHash`, tokenlar) hech qachon yozilmaydi, o'rniga `"[o'zgardi]"` yoziladi.
- 0-modulda yoziladigan amallar: `auth.login`, `auth.login_failed` (faqat login matni, parolsiz), `auth.logout`, `auth.password_changed`, `session.revoked`, `user.create`, `user.update`, `user.password_reset`, `user.delete`, `setting.update`, `setting.reset`.
- Audit yozish asosiy amal bilan **bitta tranzaksiyada** bo'ladi, ya'ni audit yozilmasa amal ham bekor bo'ladi. Faqat `auth.login_failed` tranzaksiyasiz yoziladi.
- Saqlash muddati: `Setting audit.retentionDays` (standart 365). Worker eskisini o'chiradi: `registerCleanupJob({ key: '0.audit', module: 0, everyHours: 24, … })`, natijasi `cleanupReport('0.audit', { deleted })` bilan yoziladi (S.2.9).

### 0.8.3. API
`GET /api/v1/audit?entityType=&entityId=&actorId=&action=&from=&to=&cursor=&limit=` — ruxsat `audit.read`.

## 0.9. API yo'llari (jamlanma)

| Metod va yo'l | Ruxsat | Javob |
|---|---|---|
| `POST /api/v1/auth/login` | ochiq | 200 / 401 / 429 |
| `POST /api/v1/auth/refresh` | cookie | 200 / 401 |
| `POST /api/v1/auth/logout` | kirgan | 204 |
| `GET /api/v1/auth/me` | kirgan | 200 |
| `POST /api/v1/auth/change-password` | kirgan | 200 / 400 |
| `GET /api/v1/auth/sessions` | kirgan | O'z ochiq sessiyalari |
| `DELETE /api/v1/auth/sessions/:id` | kirgan (o'ziniki) | 204 |
| `GET /api/v1/users?role=&isActive=&q=&cursor=&limit=` | `users.read` yoki `users.readBasic` | `readBasic`da kesilgan maydonlar |
| `GET /api/v1/users/:id` | `users.read` | 200 / 404 |
| `POST /api/v1/users` | `users.manage` | 201 / 400 / 409 |
| `PATCH /api/v1/users/:id` | `users.manage` | 200 / 400 / 409 |
| `POST /api/v1/users/:id/password` | `users.manage` | 204 |
| `DELETE /api/v1/users/:id` | `users.manage` | 204 / 409 |
| `GET /api/v1/users/:id/sessions` | `sessions.manage` | 200 |
| `DELETE /api/v1/users/:id/sessions` | `sessions.manage` | 204, hammasini yopish |
| `GET /api/v1/settings` | `settings.read` | 200 |
| `GET /api/v1/settings/public` | `settings.readPublic` | 200 |
| `PATCH /api/v1/settings` | `settings.manage` | 200 / 400 / 409 |
| `DELETE /api/v1/settings/:key` | `settings.manage` | 204 |
| `GET /api/v1/audit` | `audit.read` | 200 |
| `GET /api/v1/health` | ochiq | `{ status, db, redis }`. Load balancer uchun |

HTTP sarlavhalari (middleware, 13-shartnomalar.md S.2.13): har javobda `X-App-Version` (`.env APP_VERSION`) va `X-Min-Client-Version` (`.env MIN_CLIENT_VERSION`) qaytadi. Mutatsiya so'rovida (`POST/PUT/PATCH/DELETE`) `X-Client-Version` (frontend versiyasi) `MIN_CLIENT_VERSION`dan kichik bo'lsa → `426 CLIENT_OUTDATED`. `GET` o'tadi.

## 0.10. Prisma sxema (0-modul)

```prisma
enum Role { ADMIN OPERATOR WHOLESALE_MANAGER MASTER COURIER }
enum Segment { RETAIL WHOLESALE }
enum DeviceType { WEB MOBILE }
enum SettingScope { GLOBAL RETAIL WHOLESALE }
enum RevokeReason { LOGOUT REPLACED PASSWORD_CHANGED ADMIN_ACTION USER_CHANGED REUSE_DETECTED EXPIRED }
enum Locale { uz ru }

model User {
  id            String    @id @default(uuid(7)) @db.Uuid
  login         String
  passwordHash  String
  name          String
  role          Role
  isActive      Boolean   @default(true)
  phone         String?
  extension     String?
  locale        Locale    @default(uz)
  tokenVersion  Int       @default(0)
  lastLoginAt   DateTime? @db.Timestamptz
  createdAt     DateTime  @default(now()) @db.Timestamptz
  updatedAt     DateTime  @updatedAt @db.Timestamptz
  deletedAt     DateTime? @db.Timestamptz
  version       Int       @default(0)
  sessions      Session[]
  // login va extension noyobligi: qisman indeks (WHERE "deletedAt" IS NULL), migratsiyada SQL bilan
  @@index([role, isActive])
}

model Session {
  id                String        @id @default(uuid(7)) @db.Uuid
  userId            String        @db.Uuid
  user              User          @relation(fields: [userId], references: [id], onDelete: Cascade)
  deviceType        DeviceType
  refreshTokenHash  String        @unique
  previousTokenHash String?       @unique
  rotatedAt         DateTime?     @db.Timestamptz
  userAgent         String?
  ip                String?
  createdAt         DateTime      @default(now()) @db.Timestamptz
  lastUsedAt        DateTime      @default(now()) @db.Timestamptz
  expiresAt         DateTime      @db.Timestamptz
  revokedAt         DateTime?     @db.Timestamptz
  revokeReason      RevokeReason?
  @@index([userId, revokedAt])
  @@index([expiresAt])
}

model Setting {
  key         String
  scope       SettingScope @default(GLOBAL)
  value       Json
  updatedById String?      @db.Uuid
  updatedAt   DateTime     @updatedAt @db.Timestamptz
  version     Int          @default(0)
  @@id([key, scope])
}

model AuditLog {
  id         String   @id @default(uuid(7)) @db.Uuid
  actorId    String?  @db.Uuid
  action     String
  entityType String
  entityId   String?
  before     Json?
  after      Json?
  ip         String?
  requestId  String?
  createdAt  DateTime @default(now()) @db.Timestamptz
  @@index([entityType, entityId, createdAt(sort: Desc)])
  @@index([actorId, createdAt(sort: Desc)])
  @@index([createdAt])
}
```

## 0.11. Xato kodlari (0-modul)
`AUTH_INVALID_CREDENTIALS`, `AUTH_TOO_MANY_ATTEMPTS`, `AUTH_TOKEN_INVALID`, `AUTH_TOKEN_EXPIRED`, `AUTH_SESSION_REVOKED`, `AUTH_SESSION_REPLACED`, `AUTH_PASSWORDS_MISMATCH`, `AUTH_CURRENT_PASSWORD_WRONG`, `USER_LOGIN_TAKEN`, `USER_EXTENSION_TAKEN`, `USER_SELF_PROTECTION`, `USER_LAST_ADMIN`, `USER_ROLE_NOT_ALLOWED` (HTTP 400; o'chiq segment roli, 0.2.2), `CLIENT_OUTDATED` (HTTP 426; `X-Client-Version` eskirgan, 0.9), `SETTING_UNKNOWN`, `VALIDATION_ERROR`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, `INTERNAL`.

## 0.12. Qabul qilish mezonlari (testlar)

**Kirish**
- [ ] `" Ali  Valiyev "` bilan yaratilgan xodim `"ali valiyev"` bilan kira oladi
- [ ] Noto'g'ri parol, yo'q login, faol emas, `MASTER` va `COURIER` — hammasi bir xil `401 AUTH_INVALID_CREDENTIALS`
- [ ] Bir IP'dan 8 xato urinishdan keyin 9-urinish (to'g'ri parol bilan ham) `429` qaytaradi; muvaffaqiyatli kirish hisobni tozalaydi
- [ ] Operator `WEB`dan ikkinchi marta kirsa, birinchi sessiya keyingi so'rovda `401 AUTH_SESSION_REPLACED` oladi; `MOBILE` sessiyasi tirik qoladi
- [ ] Admin 3 ta `WEB`dan kirsa, hammasi ishlaydi

**Token**
- [ ] Access token 15 daqiqadan keyin `401 AUTH_TOKEN_EXPIRED`; refresh yangisini beradi
- [ ] Refresh rotatsiyasi: eski token 10 soniya ichida qayta kelsa, ishlaydi; 10 soniyadan keyin kelsa, sessiya yopiladi
- [ ] Sessiya 14 kundan keyin yangilanmaydi
- [ ] Logout'dan keyin o'sha refresh token ishlamaydi

**Xodimlar**
- [ ] Admin xodimning rolini o'zgartirsa, xodimning keyingi so'rovi (access token hali amalda bo'lsa ham) `401` oladi
- [ ] Ikki faol admin bo'lganda o'zini o'chirish yoki rolini tushirish `409 USER_SELF_PROTECTION`
- [ ] Oxirgi faol adminni faolsizlantirish (yagona admin o'zini ham) `409 USER_LAST_ADMIN`
- [ ] O'chirilgan xodimning logini bilan yangi xodim yaratish mumkin
- [ ] `passwordHash` hech bir javobda yo'q

**Parol**
- [ ] Parol almashgach, boshqa qurilmalar `401`, joriy qurilma ishlashda davom etadi

**Ruxsat va segment**
- [ ] Operator `GET /users` qilsa, faqat `id, name, role, isActive` oladi
- [ ] Operator `PATCH /settings` qilsa, `403`
- [ ] Operator `X-Segment: WHOLESALE` yuborsa, segmenti baribir `RETAIL`

**Sozlama va audit**
- [ ] Noto'g'ri sxemali sozlama `400`; bir paketda bittasi xato bo'lsa, hech biri saqlanmaydi
- [ ] Sozlama o'zgargach, boshqa API nusxasi 30 soniya ichida yangi qiymatni o'qiydi
- [ ] Xodim yaratish, tahrirlash va o'chirish auditga yoziladi, ichida parol yo'q

**Tezlik**
- [ ] Oddiy autentifikatsiyalangan `GET` so'rovda sessiya tekshiruvi uchun bazaga murojaat yo'q (Redis keshi bor bo'lsa)

## 0.13. Qarorlar (14.12.2026)
Umumiy qoida: **manbada qanday yozilgan bo'lsa, shunday qilinadi; o'zimizdan qo'shimcha cheklov qo'yilmaydi.**
1. Sessiya kirgan paytdan **14 kun** amal qiladi, 0.6.1 dagidek.
2. Admin qurilmalari soni **cheklanmaydi**.
3. Rollar manbadagi **5 ta** rol (0.2). Dinamik rol yo'q.
4. Ombor bu loyihaga **kirmaydi**. `WAREHOUSE_*` qurilma turlari qo'shilmaydi.

## 0.14. Umumiy infratuzilma
0-modul boshqa modullar kutadigan umumiy qatlamni beradi (13-shartnomalar.md S.2, S.3.1):
- `lib/events` — `domainEvents`, `afterCommit`, `socketOut` (S.2.2). Sinxron tinglovchi emit qiluvchining `tx`ida, asinxron tinglovchi commit'dan keyin BullMQ `events` navbatida (S.1.5).
- `lib/storage` — `FileStorage` drayveri (`local` | `s3`) va `workDir()` (S.2.4). `File` jadvali va `files` servisi 2-modulda.
- `lib/time` — `localDate`, `localTime`, `toUtc`, `dayRange`, `monthRange`, `isWithin`, `nextOpenAt`, `nextLocalTime`, `tomorrowAt`, `isWorkHours` (S.2.5). Vaqt zonasi `company.timezone`dan, `settings.updated`da kesh tozalanadi.
- `lib/shift` — `ShiftProvider` interfeysi va standart provayder: `company.workHours` bo'yicha, dam olish kunisiz, `getUpcomingDaysOff → {}`. 5-modul `registerShiftProvider` bilan almashtiradi (S.2.6).
- `lib/registries` — `registerHealthCheck`, `registerCleanupJob`, `cleanupReport`, `registerDataEntity`, `registerPrintable` skeleti (S.2.9). `lib/ai`, `lib/sms` — `registerAiProvider`/`getAiProvider`, `registerSmsService`/`sms` skeleti: ulanmagan bo'lsa `null` / `NOT_CONNECTED` (S.2.10).
- Servislar: `users.getBasic(ids)`, `users.listActiveWithPermission(permission, { segment? })`, `users.listSegmentStaff(segment)`, `audit.write({ actor, action, entityType, entityId, before?, after? }, opts)` (S.3.1). Hammasi `opts?: { tx? }` oladi.

## 0.15. Socket
Mijozdan serverga `segment.set { segment }` ishlovchisi: `segment.switch` ruxsatini tekshiradi (S.2.13), so'ng socketni `segment:{eski}` xonasidan chiqarib `segment:{yangi}` xonasiga kiritadi.
