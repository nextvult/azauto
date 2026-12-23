# Backendga so'rovlar (frontend → Miraziz)

Frontendga backenddan nima kerakligi shu yerda yoziladi (FRONTEND.md 2.3). Javob kelguncha frontend MSW handler bilan ishlaydi.

| № | Nima kerak | Qayer uchun | TZ bandi | Holat |
|---|---|---|---|---|
| 1 | `packages/shared` ga **javob** Zod sxemalari: `meResponse` (`/auth/me`), `loginResponse`, `tokenResponse` (`/auth/refresh`, `/auth/change-password`), `sessionsResponse` (`/auth/sessions`), `pipelineStagesResponse`, `customFieldsResponse`, `publicSettingsResponse` va ulardan turlar (`AuthUser`, `PipelineStage`, `CustomField`). Hozir shared'da faqat so'rov sxemalari bor; frontend vaqtincha `apps/web/src/test/contracts.ts` va har feature'da (`features/{auth/api.ts,users/schemas.ts,settings/schemas.ts,pipeline/types.ts,leadSources/schemas.ts,customFields/api.ts,deals/types.ts,clients/types.ts,conversations/types.ts,tasks/types.ts,notifications/types.ts,audit/types.ts}`) backend kodidan ko'chirib yozgan — bu F.3.2 ga zid (sxema ikki joyda). | `@/api/client` `schema` parse (F.4.6), MSW handlerlari (F.15.0.2), `@/auth/authStore` `AuthUser` turi | F.3.2, F.4.6, F.15.0.2 | ochiq (kengaytirildi: barcha modullar) |
| 2 | `POST /auth/login` javobidagi `user` `/auth/me` bilan bir xil shaklda bo'lsin: hozir `login`, `extension`, `phone` yo'q. Frontend hozircha login'dan keyin `GET /auth/me` chaqirib to'ldiradi (ortiqcha so'rov). | Login → `authStore.user` | F.4.2 («Login javobidagi `user` ham shu shaklga keltiriladi») | ochiq (shoshilinch emas) |
| 3 | `X-Min-Client-Version` faqat `.env MIN_CLIENT_VERSION` berilganda yuboriladi (`middleware/appVersion.ts`). S.2.13 «har javobda» deydi. Frontend sarlavha yo'qligini «cheklov yo'q» deb tushunadi — shu kelishuvni tasdiqlash yoki standart qiymat berish. | `@/api/version` (F.13.4) | S.2.13, F.16.7 | tasdiqlash kerak |
| 4 | Ma'lumot uchun (o'zgartirish shart emas): `POST /auth/refresh` cookie **yo'q** bo'lsa ham `401 AUTH_SESSION_REVOKED` qaytaradi (`AUTH_TOKEN_INVALID` emas). Frontend boot paytida buni jim `anonymous` deb qabul qiladi (F.4.4.5), ish paytida esa `forceLogout('AUTH_SESSION_REVOKED')`. Agar cookie yo'qligi uchun alohida kod (masalan `AUTH_TOKEN_INVALID`) qulayroq bo'lsa — kelishamiz. | `@/auth/session` boot | F.4.3.6, F.4.4.5 | ma'lumot |
| 5 | Eskirgan klientga `POST /auth/refresh` va `POST /auth/logout` ham `426 CLIENT_OUTDATED` qaytaradi. Shu ataylabmi? Agar ataylab bo'lsa, `logout` ni istisno qilish kerak: aks holda eskirgan klient chiqa olmaydi. | `@/api/client` + `@/api/version` (F.13.4): frontend 426 ni `versionStore` ga `required` qilib yozadi; `logout` 426 olsa ham sessiyani mahalliy tugatadi. | S.2.13, F.13.4 | savol. Tasdiqlandi: `apps/api/src/app.ts` `exempt: ['/health']`, `/auth/refresh` va `/auth/logout` ham bloklanadi. So'rov: ikkalasini ham ozod qilish; frontend endi ularni bloklamaydi. |
| 6 | TZ ichida socket hodisa nomlari ikki xil: S.4.1 `integration.status_changed`, `data.job_finished`, `print.job_finished`; S.4.2 `integration.status`, `data.job.progress` / `data.job.updated`, `print.job.updated`. Qaysi biri to'g'ri (backend nima yuboradi)? | `@/realtime/events.ts` (`SERVER_EVENT_NAMES`): frontend S.4.2 nomlarini oldi. | S.4.1, S.4.2 | savol |
| 7 | `segment.set` ack `{ ok: true, segment } \| { ok: false, error: { code } }` va handshake `auth: { token, segment }` TZ'da yozilmagan (faqat backend kodida bor). Hujjatlashtirish so'rovi: S.4 ga qo'shing. | `@/realtime/socket.ts` (`SegmentSetAck`, `SocketAuthPayload`), `emitSegment`. | S.4, F.9.5 | hujjat |
| 8 | Socket payloadlarida TZ'da yo'q maydonlar: `segment` (hodisalarda), deal hodisalarida `version`, `client.assigned.via`, `deal.stage_changed.at`, `conversation.removed.mergedInto`. TZ S.4.2 ga qo'shing (yoki olib tashlang). | `@/realtime/events.ts` turlari shu maydonlarni o'z ichiga oladi (ixtiyoriy deb). | S.4.2 | hujjat |
| 9 | Ma'lumot uchun: `GET /settings/public` javobi `actor.segment` ga bog'liq. Admin segmentni almashtirganda frontend uni qayta oladi (kalit segmentga bog'langan emas, `settings.updated` ham shuni bekor qiladi). Backend o'zgarishi shart emas. | `@/app/bootQueries` `usePublicSettingsQuery`, `@/app/segmentStore`. | F.9.5 | ma'lumot |

## Ustuvorlik

| Daraja | Bandlar |
| --- | --- |
| Foydalanuvchiga ko'rinadi | 5, 15, 16, 21, 23, 26, 29, 30, 31, 33 |
| TZ bilan farq | 1, 12, 13, 24, 27, 28, 36 |
| Qulaylik | 2, 3, 10, 11, 14, 17, 18, 19, 20, 22, 25, 32, 34, 35, 37, 38 |

## Yangi bandlar (F1–F6 agentlari). «Tekshirildi» = backend kodida ko'rildi

### Auth / sessiyalar
**№10.** O'z sessiyalarini ommaviy yopish yo'q. Taklif: `DELETE /auth/sessions?except=current`. Ko'rilgan: `modules/auth/auth.routes.ts` da faqat `GET /sessions` va `DELETE /sessions/:id` (tekshirildi). Frontend: har sessiyani alohida DELETE qiladi.

### Sozlamalar
**№11.** Logotip yuklash endpoint'i yo'q; `company.logoUrl` faqat URL. Frontend: URL maydoni. Tekshirilmadi (`modules/files` da logo uchun yo'l ko'rinmadi).

**№12.** `audit.retentionDays`: TZ 0.7.3 da 30–3650, shared sxemada `min(1).max(3650)` (`packages/shared/src/settings.ts`, tekshirildi). Frontend: shared bo'yicha tekshiradi.

**№13.** `GET /settings` faqat `settings.read` ni tekshiradi (`modules/settings/settings.routes.ts`, tekshirildi); TZ «`settings.read` yoki `settings.manage`» deydi. Frontend TZ bo'yicha ishlaydi.

**№14.** Server Zod xatolari kodsiz inglizcha matn; maydon xatosida faqat umumiy matn chiqadi. Taklif: maydon yo'li + kod (`details: [{ path, code }]`). Tekshirilmadi (xato middleware to'liq o'qilmadi).

**№15.** `leads.unsortedEnabled` public emas (`packages/shared/src/settings.ts`, tekshirildi), shuning uchun «Yangi kelganlar» menyusini yashirib bo'lmaydi. Taklif: `public: true`.

### Xodimlar / audit
**№16.** `GET /users` `users.read` siz qisqa javob (`login`, `version` yo'q): `users.controller.ts` (tekshirildi). `/settings/users` faqat `users.manage` talab qiladi, rollar o'zgarsa yiqiladi. `users.read` ni `users.manage` ga qo'shilishini tasdiqlash so'raladi.

**№17.** «Mas'ul bo'la oladigan xodimlar» endpoint'i yo'q: `GET /users?isActive=true` segment/rol bo'yicha filtrlamaydi. Taklif: `?assignable=true&segment=`. Frontend shared jadvallari bilan o'zi filtrlaydi. Tekshirilmadi (users.schemas to'liq o'qilmadi).

**№18.** `GET /audit` da xodim ismi yo'q, faqat `actorId` (`audit.service.ts`, tekshirildi); o'chirilgan xodim «Noma'lum». Taklif: `actor: { id, name }`.

**№19.** Audit `action` va `entityType` ro'yxati uchun endpoint yo'q (filtr qo'lda). Taklif: `GET /audit/meta`.

**№20.** Manba 4.8 «Aralashuvlar jurnali» (`interventions.read`, sabab, oxirgi 300) texnik auditdan boshqa narsa. Backendda `modules/conversations/interventions.service.ts` bor, lekin route'i tekshirilmadi. Qaysi endpoint? Frontendda hali yo'q.

### Voronka / formalar / manbalar
**№21.** `GET /pipeline/stages` (`pipeline.routes.ts`) bosqichdagi ochiq murojaatlar sonini bermaydi. Taklif: `openDealsCount` (manba 4.1). Bosqichni o'chirish dialogi uchun kerak.

**№22.** `GET /distribution` (`distribution.routes.ts`) smena/ish vaqti ma'lumotini bermaydi (5-modul). Frontend ko'rsatmaydi.

**№23.** `PATCH /lead-sources/:id` `version` qabul qilmaydi (`leads.routes.ts`, tekshirildi): jim ustidan yozish. Taklif: `version` + `STATE_CHANGED`.

**№24.** `leadFormSchema` da `successText` yo'q (F.8.4); mijoz maydonlarida `required` yo'q. Tekshirilmadi (`packages/shared` da grep topmadi).

**№25.** Ishlatilayotgan custom maydonni o'chirish va unga bog'langan forma (`mapTo: custom:{id}`) tekshirilmaydi. Tekshirilmadi. Taklif: `409` + bog'langan formalar ro'yxati.

### Savdo / mijozlar
**№26.** Doska kartochkasi (`deals/board.service.ts` `card()`) telefon va mas'ulni bermaydi (`ownerId` faqat filtrda; tekshirildi). Taklif: `client.phone`, `owner: { id, name }`.

**№27.** TZ 1.7.1 `expectedFromStageId`: servisda bor (`deals.test.ts`), shared `dealStageBody` da bor-yo'qligi tekshirilmadi; frontend yubormaydi.

**№28.** `deal.primary_task_changed.primaryTask` shakli aniqlanmagan; doska DTO'sida `primaryTask.id` yo'q (`board.service.ts` `primaryTask` ichida `dueAt`; dealView'da bor). Hodisa shaklini TZ S.4.2 ga yozing.

**№29.** `GET /clients/:id/vehicles` yo'q (`clients.routes.ts`: faqat `POST /:id/vehicles`; tekshirildi). TZ F.8.1 da bor. `PATCH /vehicles/:id` da `version` yo'q (tekshirilmadi, schema o'qilmadi).

**№30.** Boshqa bo'limdagi karta uchun `GET /clients/:id` oddiy 404: «boshqa bo'limda» ni ajratib bo'lmaydi. Taklif: `403 FORBIDDEN_SEGMENT` + `segment`. `client.merged` hodisasida `segment` yo'q. Tekshirilmadi.

### Suhbatlar
**№31.** `presence.ping` TTL'ni uzaytiradi, lekin `presence.changed` yubormaydi (`conversations/presence.ts`): ro'yxatdagi «kim ochgan» 45 s da yo'qoladi. `presence.changed` o'zini ro'yxatdan chiqarmaydi. Tekshirildi qisman.

**№32.** `conversation.updated` `admins` xonasiga hamma segment uchun ketadi, unda `starred`/`presence` yo'q. Tekshirilmadi.

**№33.** `message.created` da `file.url = null` (`conversations/dto.ts`, tekshirildi) va faqat `conv:{clientId}` xonasiga boradi. Taklif: `GET /messages/:id` yoki url'ni hodisaga qo'shish. `clientMessageId` MessageDto va socket'ga qo'shilsin (hozir faqat `send.service.ts` idempotentlikda; frontend optimistik xabarni moslay olmaydi).

**№34.** EVENT `params` da faqat id'lar (ism, sabab nomi yo'q): frontend qayta so'raydi. «O'qilmagan» filtri yo'q. Tekshirilmadi. Ma'lumot uchun: fayl yuklashda progress frontend cheklovi.

### Vazifalar / bildirishnomalar
**№35.** Vazifalar `board/done/counts` faqat `ownerId`, `q`, `only` (`tasks.schemas.ts`); tur va mijoz filtri yo'q. Tekshirilmadi (qisman).

**№36.** Push payloadi `{ title, body, url, tag, ts }` (`push.service.ts`), TZ F.13.5 `data: { clientId, url }`. `clientId` qo'shilsin yoki TZ tuzatilsin.

**№37.** `notification.updated` da `type` yo'q; bildirishnoma `data` da xodim ismi yo'q (taklif `actorName`); S.4.3 dagi 6–9-modul turlari shared'da yo'q (frontend qo'lda yozgan). Tekshirilmadi.

**№38.** Push obunasi chiqishda frontend tomonidan DELETE qilinmaydi (token allaqachon tozalangan). Backend `session.revoked` da obunani o'chirishi tasdiqlansin. Tekshirilmadi.

## Tekshirilgan va mos (so'rov kerak emas)
- `X-App-Version`, `X-Min-Client-Version`, `X-Request-Id`, `Retry-After` — CORS `exposedHeaders` da bor (`app.ts`); `426 CLIENT_OUTDATED` faqat yozuvchi so'rovlarga (`appVersion.ts`).
- Socket: handshake `auth: { token, segment }` qabul qilinadi; `segment.set { segment }` → ack `{ ok: true, segment }` yoki `{ ok: false, error: { code: 'FORBIDDEN' } }` (`lib/socket.ts`).
- `session.revoked` payload `{ reason }` (`RevokeReason`), `settings.updated { keys }` — S.4.2 bilan mos.
- `GET /pipeline/stages` → `{ items }` (joriy segment, `X-Segment` bo'yicha); `GET /custom-fields` → `{ items }`; `GET /settings/public` → `{ [kalit]: qiymat }` (faqat `public` kalitlar).

## Jonli sinovda topilganlar (2026-12-16)
Haqiqiy brauzer sinovida topildi; «tekshirildi» = backend kodida ko'rildi.

**№39.** `DELETE /auth/sessions/:id` (o'z sessiyasini boshqa qurilmadan yopish) `revokeSession(s.id, 'LOGOUT', …)` yozadi (`apps/api/src/modules/auth/auth.service.ts:316-322`, tekshirildi), socket `session.revoked { reason: 'LOGOUT' }` ham oddiy chiqishdan (`auth.service.ts:234`) farqsiz. Yopilgan qurilmada sabab ko'rsatib bo'lmaydi. So'rov: alohida `RevokeReason` (masalan `CLOSED_REMOTELY`) va `shared`'ga qo'shish.

**№40.** Suhbat o'qilganda va yangi kirish xabarida `badges.changed` yuborilmaydi: butun `apps/api/src` da faqat `notifications.service.ts:171,195,303`, `jobs/tasks.ts:74`, `tasks.events.ts:121` yuboradi (tekshirildi). TZ 3.19.2: «sanoq o'zgaradigan joyda». Provayder `conversationsUnread` bor (`tasks.listeners.ts:67`), lekin hodisasi yo'q. Frontend vaqtincha `conversation.updated/removed` dan 2 s keyin `/badges` ni qayta so'raydi. Qo'shimcha: hodisa kalitlari (`tasks`, `notifications`) provayder kalitlaridan (`tasksOverdue`, `notificationsUnread`) farq qiladi, moslik tasdiqlansin.

**№41.** `POST /clients/assign` dan keyin shu chatni ochib turgan operatorga `conversation.updated` bormaydi (sarlavha «Mas'ul yo'q» bo'lib qoladi). Kodda: `client.assigned` → `publishConversation(id, p.from)` (`conversations.listeners.ts:198-205`), xonalar `conversationRooms` (`conv.events.ts:115-124`): faqat yangi mas'ul, `admins` va oldingi mas'ul `user:` xonasi; `conv:{clientId}` xonasi yo'q. Chatni ochib turgan, lekin shu xonalarga kirmagan kuzatuvchi hodisa olmaydi. Aniq sabab brauzerda qayta tekshirilmadi (tasdiqlanmadi). Taklif: hodisani `rooms.conv(clientId)` ga ham yuborish.

**№42.** Forma arizasining suhbat ro'yxatidagi matni serverdan tayyor o'zbekcha: `📝 Yangi ariza: ${leadSourceName}` + qatorlar (`conversations.listeners.ts:37`, tekshirildi). Ruscha interfeysda ham o'zbekcha chiqadi. So'rov: matn o'rniga kalit va struktura (`kind: 'FORM_SUBMITTED'`, `leadSourceName`, `fields: [{ label, value }]`), matnni frontend tilga qarab yasaydi.

**№43.** TEST kanali `from.avatarUrl` ga istalgan satrni qabul qiladi, `javascript:` ham (`packages/shared/src/messages.ts:438` faqat `z.string().max(2000)`; keyin `inbound.ts:159` va `ingest.service.ts:165` da mijozga yoziladi). Haqiqiy adapterlarda faqat `http(s)` (tasdiqlanmadi, adapterlar o'qilmadi). Past ustuvorlik. Taklif: `z.string().url()` + `http(s)` tekshiruvi; frontend `<img src>` da baribir faqat `http(s)` ni o'tkazadi.

**№44.** `GET /badges` da «Yangi kelganlar» (unsorted) sanog'i yo'q: provayderlar faqat `conversationsUnread`, `tasksOverdue`, `notificationsUnread` (`tasks.listeners.ts:67-69`, tekshirildi). Yuqoridagi №15 faqat menyuni yashirish haqida, sanoq alohida. Taklif: `unsortedCount` provayderi (+ o'zgarganda `badges.changed`).

**№45.** `POST /tasks/bulk`: mavjud ochiq aloqa vazifasi bor mijozda vazifa yangilanadi va mas'ul qayta yoziladi. `bulkOne` `ownerId: c.ownerId ?? actor.userId` beradi (`apps/api/src/modules/tasks/tasks.service.ts:361`), `setContactTask` yangilash tarmog'i `ownerId: input.ownerId` ni yozadi (`tasks/core.ts:459`). Natija: mijozning mas'uli yo'q bo'lsa, eski vazifa egasi o'rniga ommaviy amalni bajargan xodim mas'ul bo'ladi (mijozda mas'ul bor bo'lsa shu mas'ul). Brauzerda qayta tekshirilmadi, kod bo'yicha. So'rov: yangilashda mavjud `ownerId` saqlansin yoki xatti-harakat TZ'da yozilsin.

**№46.** `GET /interventions` segment bo'yicha filtrlamaydi: `listInterventions` `where` da segment yo'q (`conversations/interventions.service.ts:201-215`); mijozlar esa `segment: actor.segment` bilan olinadi (`:223`), shuning uchun boshqa bo'lim yozuvlari ro'yxatda qoladi va `client: { name: null, number: null }` bilan keladi (`:235`). So'rov: yozuvlarni ham segment bo'yicha filtrlash (yoki mijoz segmenti orqali).

**№47.** `company.logoUrl` sxemasi `z.url().max(2000).nullable()` (`packages/shared/src/settings.ts:52-57`): `javascript:` kabi sxemalarni ham qabul qiladi (`z.url()` har qanday sxemani o'tkazadi, shu kodda `http(s)` cheklovi yo'q). So'rov: faqat `http(s)` bilan cheklash. Frontend `<img src>` da baribir `safeImageUrl` dan o'tkazadi.

**№48.** Kirishdan oldin brend (nom, logotip) beradigan ochiq endpoint yo'q: `GET /settings/public` token talab qiladi (`apps/api/src/modules/settings/settings.routes.ts:12`, `requirePermission('settings.readPublic')`). Login sahifasi logotip va kompaniya nomini ko'rsata olmaydi, hozir `VITE_APP_NAME` ishlatiladi. So'rov: tokensiz `GET /public/brand` (nom, logotip) yoki shunga o'xshash.

**№49.** Tizim matnlarida emoji va tayyor matn. (1) Suhbatdagi forma arizasi xabari tayyor o'zbekcha va emoji bilan (`conversations/conversations.listeners.ts:37`, bu №42 ning davomi: ruscha interfeysda ham o'zbekcha). (2) Push matnlari `uz` va `ru` lug'atida bor, lekin sarlavhalarda emoji (`packages/shared/src/i18n/push.ts:11,13,17,20` va `:24,26,30,33`); ruscha lug'at borligi tasdiqlandi, qaysi til tanlanishi (foydalanuvchi `locale` mi) tekshirilmadi. Frontend qoidasi: interfeys matnida emoji yo'q. So'rov: emoji'ni olib tashlash yoki kalit + struktura.

**№50.** Faolsizlantirilgan xodim kirishi `401 AUTH_INVALID_CREDENTIALS` qaytaradi, alohida kod yo'q (`apps/api/src/modules/auth/auth.service.ts:60-69`, `!user.isActive` shu shartda). Ma'lumot uchun (hisob mavjudligini sezdirmaslik uchun to'g'ri bo'lishi mumkin): frontend «login yoki parol noto'g'ri» ko'rsatadi.

**№51.** Bitta kirish xabariga xodim ikki bildirishnoma oladi: `deal.created` (UNSORTED) uchun `NEW_DEAL` (`tasks/tasks.listeners.ts:136`) va `message.received` uchun `NEW_MESSAGE` (`:189`; faqat `kind === 'FORM'` o'tkazib yuboriladi, `:187`). Ma'lumot uchun: sinovda ikki bildirishnoma ko'rindi; niyat shumi, tasdiqlanmadi.

**№52.** TZ yangilash so'rovi (TZ egasi backend sessiyasi): (1) `tz/12-frontend.md:451` «Aralashuvlar / audit jurnali» bitta sahifa deydi, kodda ikkita: `/settings/interventions` (`GET /interventions`) va `/settings/audit` (`GET /audit`); (2) F.12.6 (`tz/12-frontend.md:627`): telefonda menyu ikonka ustuni emas, ochiladigan panel (drawer), sabab: chatga joy. Qarorlar `apps/web/HOLAT.md` da.

**Sinovda tasdiqlangan ijobiy narsalar (Miraziz uchun).** Operator tokeni bilan admin endpoint'lari 403 qaytaradi; boshqa segment ma'lumotlari 404; refresh cookie `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`; skriptli fayllar `attachment` + `Content-Security-Policy: sandbox` + `nosniff` bilan beriladi; CORS begona `Origin` ga ruxsat bermaydi. Hammasi to'g'ri ishlaydi, o'zgartirish kerak emas.

**№49 ga qo'shimcha (yakuniy sinov, 2026-12-16):** `conversations.listeners.ts:56`, `:85`, `:~105` — bo'lim almashishi («🏬 Optom bo'limiga o'tkazildi») va vazifa bajarilishi («✓ Vazifa: TALKED — …») `type: 'NOTE'` sifatida emoji bilan, faqat o'zbekcha matnda saqlanadi; ruscha interfeysda ham o'zbekcha chiqadi. Taklif: shared'dagi `SEGMENT_MOVED` / `TASK_COMPLETED` kodlari bilan `type: 'EVENT'` — frontend ularni tarjima va ikonka bilan ko'rsatishga tayyor. Ro'yxatdagi `lastMessage.preview` ham tayyor matn («📝 Yangi ariza: …»), `code` yo'q.

## 2026-12-16 (kechqurun): yangi sahifalar namuna ma'lumotda — kerakli backend

Yangi sahifalar `features/<nom>/demo.ts` dagi namuna bilan ishlaydi («Namuna ma'lumot» belgisi). API kelganda faqat
`queries.ts` dagi `queryFn` almashadi; javob shakli — o'sha feature'ning `types.ts` (yo'q bo'lsa `demo.ts`) dagi turlar.
Ruxsat kalitlari hammasi `packages/shared/src/permissions.ts` da BOR (frontendda ishlatilgan har kalit tekshirildi, TS ham
tekshiradi). Marshrut → kalit jadvali: `src/app/router.tsx` boshidagi izoh; sinov: `src/app/navAccess.test.ts`.

**Sahifa → kerakli endpoint / DTO → ruxsat**
1. `/orders`, `/orders/new` — `GET /orders` (ro'yxat, filtr, sahifalash), `POST /orders`, `GET /orders/:id`; DTO
   `orders/types.ts`: `Order`, `OrderItem`, `OrderPayment`, `OrderDelivery`, `OrderClient`; tovar tanlash `Product`,
   `Stock`, `CarModel`. Kalit `orders.create` (yaratish), «Berildi»/bekor — `orders.deliver`.
2. `/payments` — `GET /payments/receipts` (chatdagi cheklar, AI o'qigan), chekni buyurtmaga bog'lash; DTO
   `payments/types.ts`: `PaymentReceipt`, `PaymentStatus`, `PaymentSource`, `OrderOption`. Kalit `orders.create`.
3. **[Foydalanuvchi qarori bilan frontenddan olib tashlandi (2026-12-16) — so'rov dolzarb emas.]** ~~`/catalog`, `/catalog/item/:id` — `GET /catalog/search?q&mode&make&model&year&axle`, `GET /catalog/items/:id`,
   OE bog'lash; DTO `catalog/types.ts`: `CatalogItem`, `CrossRef`, `OeLink`, `Vehicle`, `CodeRef`. O'qish — hamma CRM
   roli; o'chirish faqat admin (manba 04) — **yangi kalit kerak: `catalog.delete`**.~~
4. `/products` — `GET /products` (+ guruhlar, sotuvlar), import; DTO `products/types.ts`: `Product`, `ProductGroup`,
   `ProductSale`, `ImportField`. Tannarx — `products.costPrice`; yozish faqat admin — **yangi kalit: `products.manage`**.
5. **[Foydalanuvchi qarori bilan frontenddan olib tashlandi (2026-12-16) — so'rov dolzarb emas.]** ~~`/post` — `GET /settings/post-tariffs` (yoki shu ma'nodagi), DTO `postCalc/types.ts`: `PostTariff`. Faqat Dona
   segmenti (frontend `segments: ['RETAIL']`).~~
6. **[Foydalanuvchi qarori bilan frontenddan olib tashlandi (2026-12-16) — so'rov dolzarb emas.]** ~~`/delivery`, `/delivery/works` — `GET /deliveries`, `GET /master-works`, holat o'zgartirish; DTO `delivery/types.ts`:
   `Delivery`, `Courier`, `DeliveryZone` (narx faqat admin), `MasterWork`, `Master`, `ServiceOption`. Yetkazishlar —
   `orders.create` (hamma CRM roli); «Usta ishlari» faqat admin — hozir `orders.deliver`, **alohida kalit kerak:
   `masterWorks.read`**; zona narxi — **`delivery.zonePrices`** (yoki javobda admin bo'lmaganga narx berilmasin).~~
7. `/staff`, `/staff/schedule` — jamoa haqiqiy (`GET /users`); kerak: bugungi davomat sanoqlari, ish jadvali (oklad
   bilan), dam olish kunlari; DTO `staff/types.ts`: `StaffMember`. Kalit `users.read`.
8. `/payroll` (+ `?xodim=` hisob oynasi), `/payroll/attendance|my|closed` — oylik hisobi, davomat jadvali, oy yopish,
   jarima; DTO `payroll/types.ts`: `PayEmployee`, `SalaryCalc`, `MasterCalc`, `CourierCalc`, `AttendanceRow`,
   `DayMark`, `TodayRow`, `ClosedMonth`, `PayrollData`. Kalitlar `payroll.readAll` / `payroll.manage` /
   `attendance.manage` / `attendance.self` (o'ziniki — `GET /payroll/me`).
9. Yuqori panel davomati «Keldim/Ketdim» — `POST /attendance/arrive|leave`, `GET /attendance/me/today` (Wi‑Fi/GPS
   tekshiruvi serverda). Kalit `attendance.self` (admin'da yo'q — blok ko'rinmaydi).
10. `/analytics`, `/analytics/sales|funnel|staff` — bitta `GET /analytics/report?from&to&staffId&segment`; DTO
    `analytics/demo.ts`: `AnalyticsReport` (`KpiMetric`, `FunnelStage`, `SourceRow`, `ReasonRow`, `StaffRow`,
    `PaymentRow`, `Insight`). Kalit `analytics.read`.
11. `/control`, `/control/staff|alerts|coach|system` — `GET /control/report?…` (DTO `control/demo.ts`:
    `ControlReport`), tizim holati `GET /system/status`; aralashuvlar jurnali haqiqiy (`interventions.read`). Kalit
    `analytics.read`; tizim holati uchun **alohida kalit tavsiya: `system.status`**.
12. `/dashboard` (+ `/team`, `/stats`) — vazifalar, voronka, shikoyatlar haqiqiy; namunada: jamoa holati (davomat),
    haftalik savdo, kanallar, oxirgi buyurtmalar — 4, 9, 10-bandlardagi endpoint'lardan. Jamoa holati faqat admin
    (manba 3.1) — `users.read` yoki `tasks.readAll` bilan berilsin.

**Boshqa so'rovlar**
13. `GET /clients/export.csv`: `owner` ustunida xodim **login** i chiqadi (`clients.list.ts:324`; import login bo'yicha
    moslagani uchun to'g'ri). Excel'da o'qish uchun qo'shimcha `ownerName` (ism) ustuni so'raladi; `owner` (login) qoladi.
14. `/tasks/counts`: «Xodimlar bo'yicha» (`/tasks/team`, `OverdueByOwner`) har xodimga alohida so'rov yuboradi —
    bitta `GET /tasks/counts?groupBy=owner` → `[{ ownerId, overdue, today, upcoming }]` kerak.
15. Usta/kuryer CRM'ga kirsa `POST /auth/login` → `AUTH_INVALID_CREDENTIALS` («Login yoki parol noto'g'ri») — parol
    to'g'ri bo'lsa ham. Tavsiya: parol to'g'ri bo'lganda alohida kod (`AUTH_NO_CRM_ACCESS`, «Siz Telegram bot orqali
    ishlaysiz») — frontend tarjimasi bilan ko'rsatadi.
16. `tz/12` va `CLAUDE.md`: standart tema endi yorug', telefonda menyu ikonka ustuni, sahifalar ro'yxati kengaydi.

## 2026-12-16 (kech): to'liq sinovda topilgan backend bandlari

Manba: 7 sinovchi (96 topilma) va 8 tuzatuvchi hisobotlari. Frontend tomoni tuzatilgan; quyidagilar backendda qoladi.

### Tuzat-D: BACKEND UCHUN

**D-03 — Yuqori. Yangi aloqa vazifasi mavjud ochiq vazifaning matnini o'chiradi va mas'ulini almashtiradi**
- Joy: `apps/api/src/modules/tasks/tasks.service.ts:69,85-97` (`createTask` → `setContactTask`) va `bulkOne` (~:355).
- Takrorlash: 1) Mijozda ochiq `FOLLOW_UP` vazifa bor: mas'uli operator, matni «X». 2) Admin `POST /api/v1/tasks {clientId, type:"FOLLOW_UP", dueAt}` yuboradi, `text` va `ownerId` siz.
- Javob: `200 {action:"UPDATED"}`, o'sha vazifa, lekin `text: null` va `owner: Admin`. Ommaviy `POST /tasks/bulk` da mas'ul doim `c.ownerId ?? actor.userId` ga almashadi.
- Kutilgan: `text`/`ownerId` berilmagan bo'lsa mavjud vazifaniki saqlansin (`input.text !== undefined ? input.text : existing.text`, `input.ownerId ?? existing.ownerId`); standart ega faqat YANGI vazifada hisoblansin. PATCH (`tasks.service.ts:194,212`) allaqachon shunday ishlaydi. TZ 3.7.3 ga «berilmagan maydon saqlanadi» qarorini qo'shish taklif qilinadi.
- Frontend: oyna mavjud matn va mas'ulni o'zi yuboradi (UI orqali zarar yo'q), lekin API/ommaviy amalda xato qoladi.

**D-04 — Vazifa tayinlanganda bildirishnoma: manbada talab yo'q** (`TASK_ASSIGNED` turi yo'q; mahsulot qarori kerak bo'lsa alohida).
- Bog'liq: manba 01:396 Android fon xizmati «vazifa vaqti kelgani» bildirishnomasini kutadi; backend vazifa muddati uchun ilova ichida qator yaratmaydi (`jobs/tasks.ts`) — tekshirilsin.

**D-05 — Usta va kuryer «Login yoki parol noto'g'ri» ko'radi** (`auth.service.ts:60-69`)
- Taklif: parol TO'G'RI, roli CRMga kira olmasa `403 AUTH_NO_CRM_ACCESS`, `registerFailure` chaqirilmasin; kod `errors` registriga. Frontend matni tayyor (`auth:login.noCrmAccess`).

**D-06 — Kirish bloki IP bo'yicha** (`loginLimiter.ts`, `auth:fail:${ip}`, 8 urinish / 15 daqiqa)
- Muammo: ofis NAT ortida bo'lsa bitta xodim butun ofisni, adminni ham, 15 daqiqaga bloklaydi.
- Taklif: asosiy hisoblagich `login + ip`; IP bo'yicha ancha yuqori chegara (masalan 50/15 daq); D-05 rad etilishi hisobga qo'shilmasin.

### Tuzat-A: BACKEND UCHUN
**deals: summa va «Javob kerak» o'zgarishi uchun socket hodisasi (sinov A-02).** `PATCH /deals/:id` (`patchDeal`: `amount`, `vehicleId`) va `POST /deals/:id/mark-unread` (`markUnread`) socket hodisasi yubormaydi — boshqa xodimning doskasida summa va «Javob kerak» nuqtasi jonli yangilanmaydi. So'rov: ikkala amaldan keyin `deal.stage_changed` bilan bir xil auditoriyaga (segment xonasi + mas'ul) `deal.updated` hodisasi. Payload: `{ dealId: uuid, clientId: uuid, segment: 'RETAIL'|'WHOLESALE', version: number, fields: Array<'amount'|'needsReply'|'vehicleId'>, amount: string|null, needsReply: boolean }`. `needsReply` boshqa joyda o'zgarsa ham (xodim javob yozganda) shu hodisa. TZ F.6.2 hodisalar jadvaliga qo'shilsin. Frontend hozircha doskani oynaga qaytganda va 60 s da bir fonda qayta so'raydi; hodisa kelgach `deal.updated` handler qo'shiladi.
- `deals.lostReasons` va `vehicles.types` standart qiymatlarida `nameRu` yo'q (ru tilida o'zbekcha chiqadi).

### Tuzat-B: BACKEND UCHUN
1. **GET /clients/:id — birlashtirilgan karta.** `mergedIntoId != null` bo'lsa 404 `CLIENT_NOT_FOUND` javobiga `details: { mergedIntoId }` qo'shilsin (frontend allaqachon o'qiydi). Hozircha vaqtinchalik yechim savat so'rovi orqali — faqat `clients.trash` ruxsati borlarda ishlaydi.
2. **GET /clients?q= — telefon bo'lagi qidiruvi (B-01).** `clientData.ts:112-118`, `clients.list.ts:53-55`, `deals/board.service.ts:44-46`: raqam faqat `endsWith` bilan qidiriladi. Boshi/o'rtasidagi bo'lak ham topilsin (`contains`), so'rovdagi bo'shliq va belgilar serverda ham olib tashlansin.
3. **GET /clients?q= — faqat belgilardan iborat matn (B-13).** `toSearchText` dan keyin 2 belgidan qisqa qolsa hozir filtrsiz HAMMA mijoz qaytadi → bo'sh natija yoki `400 VALIDATION_ERROR`.
4. **GET /clients — saralash.** `clientListQuery` ga `sort=lastMessageAt|name|number|createdAt|purchases`, `order=asc|desc` (kursor sahifalash bilan mos; standart hozirgidek).
5. **CSV eksport — telefon formati:** E.164 qolishi tavsiya qilinadi (qaror backendniki); `owner` ustuniga qo'shimcha `ownerName`.
6. Telefon validatsiyasi: `normalizePhone` 9–15 raqamni qabul qiladi — `+998` bilan boshlangan 11 raqamli (bitta belgisi o'chgan) qiymat ham saqlanadi. `998…` uchun aniq 12 raqam qoidasi kerakmi — manbada yo'q, qaror kerak.

### Tuzat-E: BACKEND UCHUN
- `deals.lostReasons` standart qiymatida `nameRu` yo'q (`packages/shared/src/settings.ts`) — ru tilida yo'qotish sabablari o'zbekcha chiqadi. Standart ruscha nomlar qo'shilsin.
- Audit jurnali: `GET /audit` javobiga `entityLabel` (obyekt nomi) qo'shilsin — lid manbai va sessiya uchun frontend nomni bila olmaydi (ayniqsa o'chirilganlarida), ID ko'rinadi.

### Tuzat-G / Tuzat-UI: BACKEND UCHUN
- **Davomat API** (hozir namuna, faqat brauzer xotirasida): `POST /attendance/arrive`, `POST /attendance/leave`, `GET /attendance/today` (joriy xodim, kompaniya vaqt zonasida; javob `{status: 'out'|'in'|'left', since}`), ruxsat `attendance.self`.
- **Mahsulot importi uchun alohida ruxsat kaliti** (masalan `products.import`); hozir `settings.manage` ishlatildi.
- **tz/12 yangilanishi:** F.5.1 `gcTime` 30 daqiqa; F.10 sarlavha yonidagi spinner olib tashlangan; CSP `style-src 'self'` (`'unsafe-inline'` olib tashlandi); chap menyu ≤1100px da ikonka ustuniga yig'iladi; tema uch variantli (yorug'/qorong'i/tizim).

### Moslovchi (2026-12-18, `origin/miraziz` merge'idan keyin): BACKEND / LOYIHA EGASI UCHUN
- **Qaror kerak — buyurtmadagi yetkazish maydonlari.** Frontendning «Buyurtmalar» qismida «Kuryerga berish» oynasi (`orders/components/CourierDialog.tsx`), buyurtmada `delivery {state: onRoad|delivered|returned|pickup, courier, zone, collect}` va namunada `couriers`/`zones` ro'yxatlari bor (tarjimalar `orders.json`: `courier.*`, `drawer.toCourier`, `new.noteRetail`). tz/06 (4.25, 48-qaror) bo'yicha kuryer va yetkazish yozuvlari loyihaga kirmaydi; `Order` sxemasida faqat `deliveredAt`, `deliveredById` va `DELIVERED` holati qolgan. Tasdiqlansa, frontenddan ham olib tashlanadi.
- Ma'lumot uchun: `AUTH_NO_CRM_ACCESS` (usta/kuryer uchun oldindan tayyorlangan, backendda bo'lmagan) frontenddan olib tashlandi; `canAccessCrm` o'rniga eksport kerak emas (vazifa egasi `ROLES`, `ROLE_SEGMENT` va `tasks.readAll` bilan tekshiriladi).

### TZ o'zgarishi taklifi (2026-12-18): saytni soddalashtirish — LOYIHA EGASI UCHUN
Sabab: Abdulloh «saytdan foydalanish juda murakkab» dedi va yangi dizayn so'radi. TZ F.1.1 bo'yicha dizaynni frontend o'zi tanlamaydi, shuning uchun hech narsa o'zgartirilmadi: uch agent (Ko'ruvchi-1…3) saytni brauzerda (1440 va 390, admin va operator) ko'rib chiqdi. Quyida faqat loyiha egasi qarori kerak bo'lgan bandlar.

**1. Frontendda bor-u TZ'da yo'q (16.12 da Abdulloh talabi bilan qo'shilgan; TZ'ga qaytarish taklif qilinadi):**
- `/control` («Xodim nazorati») sahifasi F.8.2 yo'llar jadvalida yo'q. Tablari: Tizim holati (TZ'da `/settings/system`), Aralashuvlar jurnali (TZ'da sozlamalarda; hozir ikki joyda), Suhbat murabbiyi (9-modul), Ogohlantirishlar (6-modul qoidasi), «Xodimlar bugun».
- Analitikaning alohida ichki sahifalari (`/analytics/sales|funnel|staff`): manba va TZ'da bitta sahifa.
- Xodimlar va oylik 6 tab, yo'llari `/staff/*` va `/payroll/*`: F.8.2 da `/staff` va `/staff/payroll`. Admin uchun «Mening oyligim» (TZ 5.12.1: oylik faqat operator va optom menejerga).
- «Yangi buyurtma» 5 bosqichli: manbada (04, 2.2) bitta oyna.
- Ish stolining `/dashboard/{team,stats}` ichki sahifalari; operatorga «Tizim holati» bloki ko'rinadi (F.12.6: faqat admin).

**2. Xatti-harakat yoki nom o'zgarishi (TZ'da aniqlash kerak):**
- Menyu: «SAVDO» guruhi ichida «Savdo» bandi, brendda «Dona savdo» — bitta so'z uch ma'noda. Bandni «Voronka» yoki «Bitimlar» deb atash (manba 3.1 nomiga bog'liq).
- «Yangi kelganlar» uch joyda (menyu sanog'i, doska tabi, Suhbatlar banneri va chipi): bitta navbatga birlashtirish.
- Yuqori paneldagi «+ Buyurtma» tugmasi operator rolida ko'rinishi kerakmi.
- Operator ish stolida «Jamoa» va «Statistika» ni ko'radimi (7-modul).

**3. Frontend o'zi TZ ichida qila oladigan soddalashtirishlar (ruxsat so'raladi, chunki hajmi katta va ko'rinishni o'zgartiradi):** sahifa nomi bitta joyda (hozir yuqori panel + `PageHeader` + kartochka); doimiy izoh matnlarini olib tashlash; bitta tab qatori va takror «Ochish» kartalarini olib tashlash; `ui/` da yagona `Tabs`, `Segmented`, `FilterBar` (hozir tablarning 4 xil ko'rinishi); qizil rang faqat shoshilinch sanoqqa; «Sotildi/Sotilmadi» bir nom bilan va ochiq tugma sifatida; «Vazifa yo'q» belgisi o'rniga «+ Vazifa»; «Qabul qilish» dan keyin chat ochilishi (F.8.6 yo'l qo'yadi); sozlamalar «Ro'yxatlar» da yig'iladigan bo'limlar va bitta «Saqlash»; telefonda jadval o'rniga qator-kartochka.


### TZ o'zgarishi taklifi (2026-12-18, F7): tovar bazasi sahifasi — LOYIHA EGASI UCHUN

`tz/06` 4.5.3–4.5.4 va `tz/09` 7.9.4 da admin uchun tovar CRUD, qoldiq (`PUT /products/:id/stock`), brend, tovar turi, ombor, kurs va CSV import/eksport (`/data/*`, entity `PRODUCTS`) API'si bor; ruxsat `products.manage` (`tz/06`: «Tovar bazasi, CSV import va eksport, qoldiq, omborlar, kurs»). Lekin `tz/12` F.8.2 da bularning frontend yo'li yo'q, manba 3.1 menyusida ham alohida band yo'q.

- Frontendda 16.12 dagi maketdan qolgan `/products` sahifasi namuna ma'lumotda turibdi (marshrutda ruxsat tekshiruvi yo'q). F7 da u API'ga **ulanmadi** va o'zgartirilmadi.
- Taklif: F.8.2 ga yo'l qo'shilsin — `/products` («Savdo» guruhida, `products.read`; yozish `products.manage`) yoki `/settings/products` (`products.manage`); ustunlar, filtrlar va import qaysi sahifada ekani belgilansin. Rad etilsa, sahifa va menyu bandi olib tashlanadi.
- Qo'shimcha: `tz/12` F.8.3 da manbadagi mijoz kartasi «Tovarlar» paneli (`04-sotuv-katalog-yetkazish.md`, mos tovarlar, qoldiq, narx, «Chatga», «+ Buyurtma») yo'q. Qo'shiladimi?

### F7 (2026-12-18): BACKEND UCHUN

- **№1 davomi — 4-modul javob sxemalari.** `packages/shared/src/responses.ts` ga: buyurtma oynasi (`orderView`), ro'yxat qatori, `preview`, tovar qidiruvi, optom doskasi kartochkasi, `invoices` yaratish javobi, chek (`receipts`). Hozir `features/orders/types.ts` va `features/payments/types.ts` da qo'lda yozilgan.
- **Chek rasmi (4.11).** `GET /receipts` va `GET /receipts/:id` da faqat `fileId` bor, imzolangan URL yo'q; `/files/:id/content` `?t=` tokensiz ochilmaydi — chek rasmini/PDF'ini ko'rsatib bo'lmaydi. So'rov: javobga `file: { url, previewUrl, mime } | null` (2-modul chatdagidek `signFileUrl`).
- **Cheklar jonli yangilanishi.** `PATCH /receipts/:id` (bog'lash), `/unconfirm` va `rematchClientReceipts` socket hodisasi chiqarmaydi (faqat `receipt.created`, `receipt.confirmed`). So'rov: `receipt.updated { receiptId, clientId }` (tz/12 F.6.2 «`receipt.*`»).
- **Optom doskasi (4.9.3).** Kartochkada `version` yo'q — frontend bosqich o'zgartirishdan oldin qo'shimcha `GET /orders/:id` qiladi. Kartochkaga `version` qo'shilsin.
- **`POST /orders/preview` (4.8.2).** `PRODUCT_NOT_FOUND`, `PRODUCT_HIDDEN`, `PRODUCT_NO_PRICE`, `CLIENT_NOT_FOUND`, `WAREHOUSE_INVALID` 4xx bilan otiladi, `errors[]` ro'yxatiga qo'shilmaydi; TZ «tekshiruv xatolari ro'yxati» deydi. Ko'rib chiqilsin.
- Ma'lumot: buyurtmadagi kuryer/yetkazish maydonlari 18.12 qaroringiz bo'yicha frontenddan olib tashlandi.

