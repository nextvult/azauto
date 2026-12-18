# Backend javoblari (BACKENDGA-SOROVLAR.md uchun)

Holatlar: BAJARILDI / TZ BO'YICHA RAD / QAROR KERAK (loyiha egasi) / OLIB TASHLANDI / KEYINROQ / MA'LUMOT.

## Asosiy jadval

| № | Holat | Izoh |
|---|---|---|
| 1 | BAJARILDI (qisman) | `packages/shared/src/responses.ts`: `authUserSchema/meResponse`, `loginResponse`, `tokenResponse`, `sessionsResponse`, `pipelineStagesResponse`, `customFieldsResponse`, `publicSettingsResponse` (record), `usersResponse` (to'liq yoki qisqa), `auditResponse` + turlar (`AuthUser`, `PipelineStage`, `CustomField`...). Backend testi (`apps/api/test/frontend-requests.test.ts`) haqiqiy javobni shu sxemalar bilan parse qiladi. KEYINROQ: deals/clients/conversations/tasks/notifications va 3+ modullar javob sxemalari shared'ga chiqarilmadi; frontend ularni hozirgidek saqlaydi. |
| 2 | BAJARILDI | `POST /auth/login` `user` endi `/auth/me` bilan bir xil (`login`, `extension`, `phone` bor). Qo'shimcha `GET /auth/me` kerak emas. |
| 3 | BAJARILDI | `X-Min-Client-Version` har javobda; `MIN_CLIENT_VERSION` berilmasa `APP_VERSION` (S.2.13). Eslatma: shu sabab `VITE_APP_VERSION` < `APP_VERSION` bo'lsa yozuvchi so'rovlar 426 oladi. |
| 4 | MA'LUMOT | O'zgartirilmadi. Cookie yo'q bo'lsa `401 AUTH_SESSION_REVOKED` qoladi. |
| 5 | BAJARILDI | `/auth/refresh` va `/auth/logout` 426 dan ozod. Qo'shimcha: kod 426 ni faqat `POST/PUT/PATCH/DELETE` ga qo'llamagan edi, endi TZ bo'yicha GET o'tadi. |
| 6 | MA'LUMOT | Socket uchun S.4.2 nomlari to'g'ri: `data.job.progress`, `data.job.updated`, `print.job.updated`, `integration.status`. S.4.1 dagi `*_finished` / `integration.status_changed` domen hodisalari (ichki), socketga chiqmaydi. Kodda ham shunday. |
| 7 | QAROR KERAK | `segment.set` ack va handshake `auth.segment` kodda bor va to'g'ri; S.4 ga yozish TZ egasi ishi. |
| 8 | QAROR KERAK | Qo'shimcha payload maydonlari (`segment`, `version`, `via`, `at`, `mergedInto`) kodda bor; TZ S.4.2 ga yozish loyiha egasida. Frontend ularni ixtiyoriy deb qoldirsin. |
| 9 | MA'LUMOT | O'zgarish yo'q. |
| 10 | QAROR KERAK | O'z sessiyalarini ommaviy yopish TZ'da yo'q (faqat admin `DELETE /users/:id/sessions`). Tavsiya: `DELETE /auth/sessions?except=current` qo'shish. Hozircha frontend alohida DELETE qiladi. |
| 11 | QAROR KERAK | Logotip yuklash TZ'da yo'q; `company.logoUrl` faqat URL. |
| 12 | BAJARILDI | `audit.retentionDays` endi 30–3650 (TZ 0.7.3). |
| 13 | TZ BO'YICHA RAD | TZ: `GET /settings` — `settings.read`. Admin'da ikkalasi ham bor; frontend `settings.read` tekshirsin. |
| 14 | KEYINROQ | Xato tafsilotlari (`details.fields`) allaqachon maydon yo'li bilan keladi (`{fields:{"body.x":["..."]}}`); kod qo'shish TZ'ni o'zgartiradi. |
| 15 | BAJARILDI | `leads.unsortedEnabled` endi `public: true` (`GET /settings/public` da keladi). |
| 16 | TZ BO'YICHA RAD | TZ 0.5: `users.read` — faqat admin, `users.manage` ham faqat admin; ikkalasi bir rolda. Frontend `users.read` ni tekshirsin. |
| 17 | QAROR KERAK | `?assignable=` TZ'da yo'q; frontend o'zi filtrlasin. |
| 18 | QAROR KERAK | Audit javobiga `actor.name` TZ'da yo'q. Frontend `GET /users` bilan moslaydi. |
| 19 | QAROR KERAK | `GET /audit/meta` TZ'da yo'q. |
| 20 | MA'LUMOT | Endpoint: `GET /api/v1/interventions` (`interventions.read`). |
| 21 | QAROR KERAK | `openDealsCount` stage javobiga TZ'da yo'q. |
| 22 | KEYINROQ | Smena ma'lumoti 5-modul; backend ulanganda. |
| 23 | BAJARILDI | `PATCH /lead-sources/:id` ixtiyoriy `version` qabul qiladi; eskirgan bo'lsa `409 CONFLICT { details: { version } }`. |
| 24 | QAROR KERAK | `successText` va mijoz maydonida `required` TZ'da yo'q. |
| 25 | QAROR KERAK | Maydonni o'chirishda forma tekshiruvi TZ'da yo'q. |
| 26 | QAROR KERAK | TZ 1.6.4 kartochka maydonlarida telefon va mas'ul yo'q. Tavsiya: `owner {id,name}` qo'shish (frontend ismni `GET /users` dan oladi). |
| 27 | BAJARILDI | `PATCH /deals/:id/stage` body `expectedFromStageId` (uuid, ixtiyoriy) qabul qiladi (TZ 1.7.1). Javobga `result: 'CHANGED' \| 'STATE_CHANGED'` qo'shildi. `STATE_CHANGED` bo'lsa hech narsa o'zgarmagan: doskani qayta yuklang. |
| 28 | MA'LUMOT | `primaryTask` shakli TZ 1.6.4: `{ dueAt, isOverdue } \| null` (doskada `id` yo'q). Hodisa shaklini TZ egasi yozadi. |
| 29 | BAJARILDI | `GET /clients/:id/vehicles` → `{ items }`. `PATCH /vehicles/:id` TZ'da `version` yo'q. |
| 30 | QAROR KERAK | `403 FORBIDDEN_SEGMENT` TZ'da yo'q (0.2.1: boshqa bo'lim 404). Birlashtirilgan karta uchun 404 `details.mergedIntoId` qo'shildi (Tuzat-B №1). |
| 31 | KEYINROQ | `presence.ping` bo'yicha `presence.changed` TZ'da yo'q; frontend 45 s da o'zi yangilasin. |
| 32 | KEYINROQ | Tekshirilmadi. |
| 33 | KEYINROQ | `clientMessageId` DTO'ga va `file.url` hodisaga qo'shish TZ'ni o'zgartiradi; frontend optimistik xabarni `GET messages` bilan moslasin. |
| 34 | KEYINROQ | TZ'da yo'q. |
| 35 | QAROR KERAK | Vazifa filtrlari (tur, mijoz) TZ'da yo'q. |
| 36 | QAROR KERAK | Push payload `{title, body, url, tag}`; `url` ichida `/clients/{id}` bor, frontend `clientId` ni undan oladi yoki TZ F.13.5 tuzatiladi. |
| 37 | KEYINROQ | Tekshirilmadi. |
| 38 | MA'LUMOT | Tasdiqlandi: `session.revoked` da sessiya obunalari o'chiriladi (`deleteSessionSubscriptions`). |
| 39 | QAROR KERAK | Yangi `RevokeReason` (`CLOSED_REMOTELY`) TZ'da yo'q. |
| 40 | BAJARILDI | Suhbat o'zgarganda (`conversation.updated` bilan birga) `badges.changed { keys: ['conversationsUnread'] }` yuboriladi. Kalitlar: `conversationsUnread`, `tasksOverdue`, `notificationsUnread` (GET /badges kalitlari). Eski hodisalardagi `tasks`/`notifications` shularga mos; ishonchli yo'l: har `badges.changed` da `GET /badges` ni qayta so'rang. |
| 41 | BAJARILDI | `conversation.updated` endi `conv:{clientId}` xonasiga ham boradi (chatni ochib turgan kuzatuvchi ham oladi). |
| 42 | QAROR KERAK | Forma arizasi matnini struktura/kalitga o'tkazish TZ'ni o'zgartiradi. |
| 43 | BAJARILDI | TEST kanali `from.avatarUrl` faqat `http(s)://`. |
| 44 | QAROR KERAK | `unsortedCount` badge TZ 3.19.1 da yo'q. |
| 45 | BAJARILDI | `POST /tasks/bulk` va `POST /tasks` mavjud aloqa vazifasini yangilaganda mas'ul va (berilmasa) matn saqlanadi. |
| 46 | BAJARILDI | `GET /interventions` endi joriy bo'lim mijozlari bilan cheklangan (`Client.segment` orqali). |
| 47 | BAJARILDI | `company.logoUrl` faqat `http(s)`. |
| 48 | QAROR KERAK | Tokensiz `/public/brand` TZ'da yo'q. |
| 49 | QAROR KERAK | Tizim matnlaridagi emoji/o'zbekcha matn: TZ qarori kerak (kodlar `SEGMENT_MOVED`/`TASK_COMPLETED` ga o'tish tavsiya). |
| 50 | MA'LUMOT | Faolsiz xodim uchun alohida kod yo'q, ataylab (hisob mavjudligini sezdirmaslik). |
| 51 | QAROR KERAK | Ikki bildirishnoma (`NEW_DEAL` + `NEW_MESSAGE`): niyat loyiha egasi bilan. |
| 52 | QAROR KERAK | TZ yangilash: loyiha egasi qiladi. |

## Qo'shimcha bandlar (raqamsiz)

| Band | Holat | Izoh |
|---|---|---|
| Sahifalar 1, 2, 4, 7–12 (buyurtma, to'lov, mahsulot, davomat, oylik, analitika, nazorat) | KEYINROQ | Backend modullari bor (4, 5, 7), lekin javob sxemalari shared'ga chiqarilmagan; keyingi bosqich. |
| Sahifalar 3, 5, 6 (katalog, pochta, kuryer/usta) | OLIB TASHLANDI | Loyihadan olingan. |
| 13 (CSV `ownerName`) | QAROR KERAK | Eksport formati TZ'da. |
| 14 (`tasks/counts?groupBy=owner`) | QAROR KERAK | TZ'da yo'q. |
| 15 / D-05 (`AUTH_NO_CRM_ACCESS`) | QAROR KERAK | Frontend o'zi olib tashlagan; TZ yo'q. |
| D-03 | BAJARILDI | №45 ga qarang. |
| D-04 | MA'LUMOT | `TASK_ASSIGNED` TZ'da yo'q. |
| D-06 (kirish bloki login+IP) | QAROR KERAK | TZ 0.6.4 IP bo'yicha. |
| A-02 (`deal.updated` hodisasi) | QAROR KERAK | Yangi socket hodisasi TZ'da yo'q. |
| `nameRu` standart yo'qotish sabablarida | BAJARILDI | `deals.lostReasons` standartiga ruscha nomlar qo'shildi (`vehicles.types` hozircha yo'q). |
| B-1 birlashtirilgan karta | BAJARILDI | 404 `CLIENT_NOT_FOUND` `details.mergedIntoId`. |
| B-2 telefon bo'lagi qidiruvi | BAJARILDI | 4+ raqamli so'rov bo'shliq/belgilarsiz `searchText` bo'yicha `contains` (hamma ro'yxatlarda). |
| B-3, B-4 (qisqa q, sort), B-5, B-6 | QAROR KERAK | TZ'da "kamida 2 belgi — filtrsiz"; sort yo'q. |
| Audit `entityLabel`, davomat API, `products.import` kaliti | QAROR KERAK / KEYINROQ | TZ'da yo'q. |
| Buyurtmada yetkazish maydonlari | QAROR KERAK | tz/06 48-qaror bo'yicha olib tashlanadi (kuryer/yetkazish loyihada yo'q). |
