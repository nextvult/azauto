# 8-modul. Mijozlar uchun mobil do'kon

Modullararo nomlar va imzolar: [13-shartnomalar.md](13-shartnomalar.md). Zid kelsa, shartnoma ustun.

Manba: `../04-sotuv-katalog-yetkazish.md` 10-bo'lim va «Aniq bo'lmay qolgan»; `../01-umumiy-rollar-sozlamalar.md` 2.2, 2.4. Umumiy qoidalar: [01-arxitektura.md](01-arxitektura.md). Rollar, ruxsatlar, segment, sozlamalar: [02-modul-0-asos.md](02-modul-0-asos.md). Mijoz, `ingestLead`, hodisalar: [03-modul-1-mijozlar-lidlar.md](03-modul-1-mijozlar-lidlar.md). Tovarlar, buyurtma: [06-modul-4-sotuv.md](06-modul-4-sotuv.md).

---

## 8.1. Maqsad va chegara

**Kiradi:**
- **Mijozlar uchun mobil do'kon** (`shop.enabled` standart o'chiq, test holatida): mijoz kirishi, katalog (4-modul tovarlari), savatcha, buyurtma, optom mijozga qarz va akt sverka.

**Kirmaydi (boshqa modullarda):**
| Narsa | Qaysi modulda |
|---|---|
| Buyurtma (`Order`), tovar bazasi (`Product`), narx, qoldiq, «Mijozga berildi», qarz hisobi | 4-modul. Bu modul faqat uning interfeysini ishlatadi (8.5) |
| SMS yuborish | 9-modul. 8-modul 9-modulni **chaqirmaydi** (S.1.3): SMS'ni `lib/sms` registri orqali chaqiradi |
| Bildirishnoma yetkazish | 3-modul (`notify`) |
| Ombor dasturi, keshbek | Loyihaga kirmaydi (0.13, 4-band) |
| Kuryer va usta (yetkazish, zonalar, naqd nazorati, usta ishlari, ularning botlari va oyligi), kross-katalog (FMSI, OE, zavod katalogi, kartochkalar) | Loyihaga kirmaydi (8.11, 9-qaror) |

---

## 8.2. Umumiy qoidalar

8.2.1. **Fayllar.** Do'kon bannerlari 2-modul `files` servisi orqali saqlanadi (S.2.4); drayver `lib/storage` (0-modul, `STORAGE_DRIVER = local | s3`), bu modul o'z `lib/storage` interfeysini belgilamaydi. Bannerlar `createFileFromStream({ purpose: 'SHOP_BANNER', visibility: 'PUBLIC', … })` bilan yaratiladi; o'chirish `deleteFile`, havola `publicFileUrl(fileId, 'original' | 'preview')` (`/api/public/files/:id`, tokensiz). Lokal drayver ildizi `.env FILES_DIR`. Rasm yuklash 8.3.3 da.

8.2.2. **Segment.** Mobil do'kon buyurtmalari segmentga bog'liq (0.4.1): ro'yxatlar `ctx.segment` bo'yicha filtrlanadi. Narx va qoldiq 4-modul qoidasi bilan segmentga qarab chiqadi.

---

## 8.3. Mijozlar uchun mobil do'kon (test holatida)

Telefonda brauzerda ochiladigan, ilova kabi o'rnatsa bo'ladigan sayt (PWA; frontend 12-faylda). Manbada to'xtatilgan va sinov rejimida. Shuning uchun:
- `Setting shop.enabled` **standart `false`**. O'chiq bo'lsa `/api/v1/shop/*` hamma yo'li `404 SHOP_DISABLED` qaytaradi (mijoz yo'llaridan faqat `GET /api/v1/shop/config` `{ enabled: false }` bilan ishlaydi).
- `Setting shop.testMode` standart `true`: shu paytda yaratilgan buyurtmalar `isTest = true` bilan belgilanadi («sinov») va 4-modul ularni analitika, ulush va oylik hisobiga kiritmasligi kerak (8.5).
- Mijoz yo'llari `/api/v1/shop/...` ostida, **xodim `auth` middleware'idan alohida** `shopAuth` ishlatadi (alohida JWT `aud: "shop"`, alohida cookie va jadval). Xodim tokeni bu yo'llarda ishlamaydi, mijoz tokeni xodim yo'llarida ishlamaydi. CORS — `.env SHOP_ORIGIN` (A.6).
- Mijoz javoblarida faqat shu mijozga tegishli ma'lumot qaytadi; tannarx, mas'ul xodim, ichki izoh, boshqa mijozlar hech qachon chiqmaydi.

### 8.3.1. Hisob — `ShopAccount`
`id`, `clientId` (noyob, 1-modul `Client`), `kind` (`RETAIL`/`WHOLESALE`), `login?` (noyob, faqat optom), `passwordHash?`, `isBlocked`, `tokenVersion`, `address?` (≤ 300), `lastLoginAt`, `createdAt`.
- **Dona** hisob telefon bo'yicha o'zi yaratiladi (8.3.2).
- **Optom** hisobni **admin** mijoz kartasida beradi (`shop.manage`):
  - `PUT /api/v1/clients/:id/shop-account` tana `{ login, password?, isBlocked? }` — faqat `WHOLESALE` segmentdagi mijoz uchun (aks holda `400 SHOP_ACCOUNT_SEGMENT_INVALID`). Login 0.5.2 qoidasi bilan normallashtiriladi, noyob (`409 SHOP_LOGIN_TAKEN`). Parol 0.5.3 bo'yicha (8–128). Parol o'zgarsa yoki `isBlocked = true` bo'lsa, hisobning hamma sessiyasi yopiladi.
  - `GET /api/v1/clients/:id/shop-account` → `{ login, isBlocked, lastLoginAt }`; `DELETE` — hisobni o'chirish. Audit: `shop_account.upsert|delete`.

### 8.3.2. Kirish
**Dona mijoz: telefon + SMS kod.**
1. `POST /api/v1/shop/auth/otp/request` `{ phone, deviceId? }` → `204`. Telefon 1.4.2 bo'yicha normallashtiriladi. 4 xonali kod `crypto.randomInt` bilan, Redis'da **xesh** (HMAC-SHA256; kalit `ENCRYPTION_KEY` dan HKDF bilan olinadi, `info = "shop-otp"`, S.7; + telefon) sifatida 5 daqiqa saqlanadi; SMS `lib/sms` orqali ketadi: `sms.sendAutomated('SHOP_OTP', { refId: <otp id>, phone, text })` (S.2.10; matn `shop.otpText`; `SHOP_OTP` chatga yozilmaydi, pul himoyasi limitlari `sms.limits` 9-modulda). Natija `SKIPPED` va `reason = 'NOT_CONNECTED'` (SMS xizmati ulanmagan) bo'lsa va `NODE_ENV ≠ production` bo'lsa kod logga yoziladi; productionda va boshqa `SKIPPED` sabablarida `503 SHOP_SMS_UNAVAILABLE`.
2. Limitlar (manba, `shop.otp`): bir raqamga **1 daqiqada 1**, **soatda 5** SMS; bir qurilmadan (IP va `deviceId` bo'yicha alohida hisoblagichlar) **soatda 20**. Oshsa `429 RATE_LIMITED` (`Retry-After`).
3. `POST /api/v1/shop/auth/otp/verify` `{ phone, code, name? }`. Kod 5 martadan ko'p noto'g'ri kiritilsa (`maxWrong`), kod bekor bo'ladi va qayta yuborish kerak → `400 SHOP_OTP_INVALID` / `429 SHOP_OTP_LOCKED`. Kod to'g'ri, lekin bu telefonli hisob hali yo'q bo'lsa va `name` berilmagan bo'lsa → `409 SHOP_NAME_REQUIRED`: **kod sarflanmaydi**, mijoz ismini yozib o'sha kod bilan qayta yuboradi (SMS qayta yubormaslik uchun). Kod to'g'ri bo'lsa sarflanadi (bir marta ishlaydi).
4. Birinchi kirishda mijoz **avtomatik yaratiladi**: `ingestLead({ segment: 'RETAIL', leadSourceId: <«Ilovada yangi mijoz»>, channel: 'FORM', phones: [phone], name })` — natijada Mijozlar ro'yxatiga va «Yangi kelganlar»ga lid tushadi (1.8.1). Shu telefon bilan `RETAIL` segmentda mijoz bor bo'lsa, o'sha mijozga ulanadi (yangisi yaratilmaydi, 1.4.2).
5. Javob: `{ accessToken, expiresIn, account: { id, kind, name, phone } }` + `srt` cookie (8.3.8).

**Optom mijoz: login + parol.** `POST /api/v1/shop/auth/login` `{ login, password }`. Limit — `shop.wholesaleLoginLimit` (standart 15 daqiqada 10 urinish), kalit IP + login. Xato — doim `401 SHOP_INVALID_CREDENTIALS` (login yo'q yoki parol noto'g'ri). Parol to'g'ri, lekin `isBlocked` bo'lsa → `403 SHOP_ACCOUNT_BLOCKED` (kirish yo'q).

Qolgan: `POST /api/v1/shop/auth/refresh` (cookie, rotatsiya 0.6.8 qoidasi bilan), `POST /api/v1/shop/auth/logout`. Sessiya `ShopSession` jadvalida (`refreshTokenHash` xesh, `expiresAt = now + shop.sessionDays`, standart 30 kun). Access token 15 daqiqa.

**Lid manbalari.** Do'kon lidlari uchun `LeadSource` (`type = MOBILE_APP`, segmentga bittadan, nomi `shop.leadNames.signup` va `shop.leadNames.order`) topiladi yoki birinchi kerak bo'lganda yaratiladi (`ensureShopLeadSource(segment, purpose)` — 8-modul ichida, yaratish 1-modul `createLeadSource(input, actor, opts)` bilan; nom va segment bo'yicha noyob). Manba nomlari xodimlarga ko'rinadi, shuning uchun sozlamadan.

### 8.3.3. Katalog (mehmon ham ko'ra oladi)
Manba — 4-modul `Product` (Ombor dasturi loyihaga kirmaydi). Hamma ma'lumot `productLookup` shop metodlaridan keladi (8.5); yashirin tovarlar chiqmaydi.
| Yo'l | Vazifasi |
|---|---|
| `GET /api/v1/shop/config` | Ochiq: `{ enabled, testMode, companyName, logoUrl, contacts, deliveryMethods, stockLabels, currency }` |
| `GET /api/v1/shop/home` | `{ banners, featured (rasmli tovarlardan ≤ 8, `shop.featuredCount`), types, contacts }` |
| `GET /api/v1/shop/vehicles` | «Mashinangizni tanlang»: marka → model daraxti |
| `GET /api/v1/shop/products?q=&vehicle=&type=&brand=&quality=&cursor=&limit=` | Qidiruv va filtr. `q` dagi **hamma so'z** tovar kodi, nomi yoki mashina nomlarida bo'lishi shart. Kursor bilan «Yana ko'rsatish» (≤ 40) |
| `GET /api/v1/shop/products/:id` | Rasm, katalog raqami, mos mashinalar, brend, partiya, ishlab chiqarilgan joyi, tavsif, narx, qoldiq |
| `GET /api/v1/shop/banners` | Faol reklama bannerlari |
Mehmon va dona mijozga: narx **so'mda**, `shop.priceRoundTo` (100) so'mga yaxlitlanadi; chegirma bo'lsa eski narx chizilgan; qoldiq **so'z bilan**: `IN_STOCK` (`shop.stockLabels.lowMax`dan ko'p, standart 3 dan ko'p), `LOW` (1–3), `ON_ORDER` (0) — son chiqmaydi. **Optom mijozga:** narx **dollarda** (so'mdagi taxminiy qiymati joriy kurs bo'yicha, `fx.getCurrentRate()`), qoldiq aniq soni; narx turi 4-modul qoidasi bilan (mijozning narx turi → optom narx → chakana). Kesh: ro'yxat javoblariga `Cache-Control: public, max-age=60` (manba: katalog har 60 soniyada yangilanadi) va `ETag`; avtorizatsiyalangan (optom) javoblar `private`.

**Bannerlar** — `ShopBanner { id, imageFileId, title?, query?, position, isActive }` (javobda `imageUrl = publicFileUrl(imageFileId)`); bosilsa `query` bilan qidiruv ochiladi. Admin: `GET/POST /api/v1/shop/admin/banners`, `PATCH/DELETE /api/v1/shop/admin/banners/:id` (`shop.manage`); rasm yuklash `POST /api/v1/shop/admin/banners/image` (≤ **3 MB**, JPG/PNG/WEBP, 8.2.1: `purpose: 'SHOP_BANNER'`, `visibility: 'PUBLIC'`).

### 8.3.4. Savatcha
Mehmon savatchasi qurilmada (frontend) turadi. Kirgan mijozniki serverda: `ShopCart { accountId, items: [{ productId, qty }], updatedAt }`.
- `GET /api/v1/shop/cart` — savatcha, har qator uchun **joriy** narx, qoldiq belgisi va jami (ko'rsatish uchun; narx buyurtmada qayta qotiriladi).
- `PUT /api/v1/shop/cart` — butun ro'yxatni almashtiradi (kirgandan keyin mehmon savatchasini shu bilan qo'shish). `qty` 1–999, takror `productId` yig'iladi, ≤ 100 qator. Yo'q yoki yashirin tovar tashlab yuboriladi.
- Qoldiq tekshiruvi **yo'q**: qoldiq 0 bo'lsa «Buyurtmaga» deb buyurtma beriladi (manba).

### 8.3.5. Buyurtma — `POST /api/v1/shop/orders`
Sarlavha `Idempotency-Key` majburiy (takror bosish ikkinchi buyurtma ochmasin; `UNIQUE (accountId, idempotencyKey)`, takror bo'lsa birinchi javob qaytadi). Tana: `{ delivery: { method, address? }, comment? (≤ 500) }`. Buyurtma tarkibi serverdagi savatchadan olinadi.
- `delivery.method` — `shop.deliveryMethods` kodi. Manbada: `PICKUP` (do'kondan olib ketish), `CITY` (shahar bo'ylab yetkazish), `REGION` (viloyatga pochta). Usul `requiresAddress` bo'lsa `address` majburiy (`400 SHOP_ADDRESS_REQUIRED`).
- Limit: soatiga **10** buyurtma (`shop.orderLimitPerHour`) → `429`.
- Savatcha bo'sh bo'lsa `400 SHOP_CART_EMPTY`.

Bitta tranzaksiyada:
1. Har qator uchun **shu paytdagi** narx (dona — so'm, optom — dollar va so'm, kurs nusxasi: `fx.getCurrentRate()`) hisoblanadi va `ShopOrder.items`ga **nusxa** qilib yoziladi.
2. 4-modul buyurtmasi yaratiladi: `orders.createExternal({ source: 'SHOP', externalKey: <ShopOrder.id>, clientId, segment, items, rate, isTest: shop.testMode, comment }, { type: 'SYSTEM' }, { tx })` (8.5).
3. `ShopOrder` yoziladi (`number` ketma-ket, ko'rinishi `shop.orderPrefix` + raqam), holati `NEW`.
4. Savatcha tozalanadi.
5. Tranzaksiyadan keyin: `ingestLead({ segment, leadSourceId: <«Ilovadan buyurtma»>, channel: 'FORM', phones: [phone], name, note: <buyurtma tarkibi va raqami> })` chaqiriladi. Mijozda faol murojaat bo'lsa shunga qo'shiladi (1.2.3); mas'ul bo'lsa taqsimot qoidalari 1.8 bo'yicha. 4-modul bitim summasini buyurtmaga tenglaydi.
6. Hodisa `shop.order_created` (8.4): tinglovchi xodimlarga `notify({ type: 'SHOP_ORDER_CREATED', userIds, data })` yuboradi (3-modul; `data`: buyurtma raqami, mijoz, tovarlar, summa, yetkazish usuli, «sinov» belgisi). Qabul qiluvchilar — dona buyurtmada admin va operatorlar (`shop.orders` + segment `RETAIL`), optomda admin va optom menejerlar.

Javob `201`: `{ id, number, status: "NEW", messageCode: "SHOP_ORDER_ACCEPTED" }` (matn: «Xodimimiz tez orada siz bilan bog'lanadi», frontend). Agar 5-qadam (lid) xato bersa, buyurtma bekor bo'lmaydi: xato logga yoziladi va qayta urinish `shop.order_created` ishida bajariladi (BullMQ, 5 marta).

**Holatlar** (mijozga ko'rinadigan kodlar): `NEW` Yangi → `CONFIRMED` Tasdiqlandi → `READY` Tayyor → `SHIPPED` Yuborildi → `COMPLETED` Yakunlandi; `CANCELLED` Bekor qilindi. Ombor dasturi yo'qligi uchun holatni xodim CRM'da o'zgartiradi (8.3.7); manba aniq o'tishlarni keltirmagan, shuning uchun:
| Joriy | Mumkin keyingi |
|---|---|
| `NEW` | `CONFIRMED`, `CANCELLED` |
| `CONFIRMED` | `READY`, `CANCELLED` |
| `READY` | `SHIPPED`, `COMPLETED`, `CANCELLED` |
| `SHIPPED` | `COMPLETED` |
Bundan tashqari 4-modulning «Mijozga berildi» hodisasi (`order.delivered`) shu buyurtmani avtomatik `COMPLETED` qiladi, 4-modulda bekor qilinsa (`order.cancelled`) — `CANCELLED`.

### 8.3.6. Mijoz kabineti
| Yo'l | Vazifasi |
|---|---|
| `GET /api/v1/shop/me` | `{ id, kind, name, phone, address, contactPhone }` (`contactPhone` = `shop.contacts.phone`) |
| `PATCH /api/v1/shop/me` | `{ name?, address? }` — ism 1-modul `updateClient` orqali `Client.name`ga yoziladi |
| `POST /api/v1/shop/me/phone/otp`, `POST /api/v1/shop/me/phone/verify` | Telefon almashtirish: yangi raqamga kod (8.3.2 limitlari), tasdiqlansa 1-modul `replaceClientPhones(clientId, phones[], actor, opts)` (1.14.2 qoidasi) bilan o'zgaradi; raqam boshqa kartada bo'lsa `409 CLIENT_PHONE_TAKEN` |
| `GET /api/v1/shop/orders` | Oxirgi **50** buyurtma: `{ id, number, createdAt, status, totalUzs, totalUsd?, items, delivery }` |
| `GET /api/v1/shop/orders/:id` | Bitta buyurtma (faqat o'ziniki, aks holda `404`) |
| `POST /api/v1/shop/orders/:id/cancel` | Faqat `NEW` holatida mijoz o'zi bekor qila oladi → `CANCELLED`, 4-modul buyurtmasi ham bekor qilinadi (`orders.cancel(orderId, { reason }, actor, opts)`). Boshqa holatda `409 SHOP_ORDER_CANNOT_CANCEL`, `details: { contactPhone }` (frontend «bekor qilish uchun qo'ng'iroq qiling» deydi) |
| `GET /api/v1/shop/balance` | **Faqat optom.** `{ balanceUzs, balanceUsd? }`: manfiy — qarz, musbat — ortiqcha to'lov (frontend «Qarz» yoki ortiqcha deb ko'rsatadi). Manba 4-modul `getClientBalance` |
| `GET /api/v1/shop/reconciliation?from=&to=` | **Faqat optom.** Akt sverka. Standart davr — shu oyning boshidan bugungacha. `{ from, to, openingBalanceUzs, rows: [{ date, docType: "OPENING" \| "PURCHASE" \| "RETURN" \| "PAYMENT", docNumber, amountUzs (plyus/minus), balanceUzs }], closingBalanceUzs }`. Davrda harakat bo'lmasa `rows: []` («Bu davrda harakat yo'q»). Davr ≤ 366 kun. Manba 4-modul `getReconciliation` |
Dona mijoz `balance` va `reconciliation` so'rasa `403 FORBIDDEN`. Keshbek — Ombor funksiyasi, bu loyihaga kirmaydi (8.11).
Mijoz kirmagan bo'lsa shop yo'llari `401 SHOP_AUTH_REQUIRED` qaytaradi (frontend «Buyurtmalaringizni ko'rish uchun kiring»).

### 8.3.7. Xodim tomoni (CRM)
| Yo'l | Ruxsat | Vazifasi |
|---|---|---|
| `GET /api/v1/shop/admin/orders?status=&q=&cursor=` | `shop.orders` | Do'kon buyurtmalari, `ctx.segment` bo'yicha. Qator: raqam, mijoz, summa, usul, holat, `isTest`, 4-modul buyurtmasi havolasi |
| `GET /api/v1/shop/admin/orders/:id` | `shop.orders` | Bitta buyurtma |
| `PATCH /api/v1/shop/admin/orders/:id/status` | `shop.orders` | `{ status, version }`, 8.3.5 jadvali bo'yicha, aks holda `409 SHOP_ORDER_INVALID_TRANSITION`. `CANCELLED` bo'lsa 4-modul buyurtmasi ham bekor qilinadi (`orders.cancel`). Audit `shop_order.status` |
| `/api/v1/shop/admin/banners…`, `/api/v1/clients/:id/shop-account` | `shop.manage` | 8.3.1, 8.3.3 |

### 8.3.8. Tokenlar va xavfsizlik
- Access token: JWT HS256, `aud: "shop"`, `sub` = `accountId`, `tv` = `tokenVersion`, 15 daqiqa; imzo kaliti `.env JWT_SHOP_SECRET` (xodim kalitidan boshqa).
- Refresh: tasodifiy 32 bayt, xeshi `ShopSession.refreshTokenHash`; cookie `srt`, `httpOnly; Secure; SameSite=Strict; Path=/api/v1/shop/auth`.
- Bloklangan hisobning sessiyalari yopiladi, `tokenVersion + 1`.
- `shopAuth` har so'rovda `tokenVersion` va `isBlocked`ni Redis keshidan tekshiradi (0.6.6 uslubida).
- Mijoz yozuvlari audit'ga `actorId = null`, `after.shopAccountId` bilan yoziladi.

---

## 8.4. Hodisalar

Hamma hodisa tranzaksiya commit'idan keyin yuboriladi (1.16.1). Socket xonasi — segment xonasi (A.9).
| Hodisa | Payload | Kim tinglaydi |
|---|---|---|
| `shop.order_created` | `{ shopOrderId, orderId, clientId, segment, isTest }` | 8 o'zi (async): lid (qayta urinish) va `notify(SHOP_ORDER_CREATED)`; socket |
| `shop.order_status_changed` | `{ shopOrderId, from, to }` | socket |
| `shop.order_cancelled` | `{ shopOrderId, by: 'CUSTOMER' \| 'STAFF' }` | `notify(SHOP_ORDER_CANCELLED)`; socket |

Bu modul **tinglaydi**: `order.delivered`, `order.cancelled` (4-modul, 8.3.5).

## 8.5. Boshqa modullar bilan interfeyslar

Servis nomlari va imzolar shartnomadagi (S.3) bo'yicha. Bog'liqlik yo'nalishi S.1.3: 8-modul faqat oldin quriladigan modullar va `lib/` servislarini chaqiradi, 9-modulni **chaqirmaydi**.

**Bu modul beradi:**
| Kimga | Nima |
|---|---|
| 3-modul | `registerNotificationType` bilan turlar: `SHOP_ORDER_CREATED`, `SHOP_ORDER_CANCELLED` (S.4.3) |
| 1-modul | `registerClientMergeHook('8.shop', fn)` (S.2.3): mijozlar birlashtirilganda `ShopOrder.clientId` ikkinchi mijozdan asosiyga ko'chiriladi; `ShopAccount` (`clientId` noyob): ikkalasida bo'lsa asosiy mijoznikini qoldirib, ikkinchisini o'chiradi (sessiyalari yopiladi, buyurtmalari asosiy hisobga o'tadi), faqat ikkinchisida bo'lsa asosiyga ko'chiradi |

**Bu modul kutadi:**
| Kimdan | Nima |
|---|---|
| 0-modul | Sozlamalar registri, `requirePermission`, `AuditLog` yozish, `Actor` turi (S.2.1), `lib/storage` drayveri |
| 1-modul | `ingestLead`; `updateClient` (ism); `replaceClientPhones(clientId, phones[], actor, opts)` (1.14.2 qoidasi); `findClientByPhone(segment, phone)`; `createLeadSource(input, actor, opts)` (`MOBILE_APP`); `normalizePhone` (`packages/shared`); `registerClientMergeHook` |
| 2-modul | `files` servisi: `createFileFromStream`, `attachFile`, `deleteFile`, `publicFileUrl` (S.2.4) |
| 3-modul | `notify({ type, userIds, data })`, `registerNotificationType` (S.2.8) |
| 4-modul | **`orders.createExternal({ source: 'SHOP', externalKey, clientId, segment, items: { productId, qty, unitPriceUzs, unitPriceUsd? }[], rate?, isTest, comment? }, actor, opts) → { orderId, label }`** (to'lovsiz, «Jarayonda» holatida; `isTest` buyurtmalar analitika, sotuvchi ulushi, oylik va xaridlar sonidan chiqariladi; bitim summasi buyurtmaga tenglanadi). **`orders.cancel(orderId, { reason }, actor, opts)`**. Hodisalar `order.delivered`, `order.cancelled`. **`getClientBalance(clientId) → { balanceUzs, balanceUsd?, source: 'ORDERS' \| 'ONE_C' }`**, **`getReconciliation(clientId, from, to) → { openingBalanceUzs, rows, closingBalanceUzs }`**. **`fx.getCurrentRate()`** (S.2.7). **`productLookup.*`:** `shopSearch`, `shopGet`, `shopFacets` (marka→model daraxti, turlar, brendlar, sifatlar), `shopPrice(productIds, { clientId?, segment })`. Yashirin tovar hech qayerda qaytmaydi |
| `lib/` | `sms.sendAutomated('SHOP_OTP', …)` (`lib/sms`, S.2.10). Amalga oshirishni 9-modul `registerSmsService` bilan qo'yadi; yo'q bo'lsa `SKIPPED` `NOT_CONNECTED` |
| 9-modul | Hech narsa (S.1.3) |

## 8.6. Yangi ruxsatlar (0.3 jadvaliga qo'shiladi)
| Kalit | ADMIN | OPERATOR | WHOLESALE_MANAGER | Izoh |
|---|---|---|---|---|
| `shop.orders` | ✓ | ✓ | ✓ | Do'kon buyurtmalari (joriy segment bo'yicha) |
| `shop.manage` | ✓ | — | — | Optom hisob berish, bannerlar |

## 8.7. Sozlamalar registriga qo'shiladi
| Kalit | Scope | Public | Standart | Sxema |
|---|---|---|---|---|
| `shop.enabled` | GLOBAL | ✓ | **`false`** | bool |
| `shop.testMode` | GLOBAL | — | `true` | bool |
| `shop.contacts` | GLOBAL | — | `{ phone: null, telegram: null }` | telefon E.164 \| null, Telegram username \| null |
| `shop.deliveryMethods` | GLOBAL | — | `[{code:"PICKUP",nameUz:"Do'kondan olib ketaman",nameRu:"Самовывоз",requiresAddress:false},{code:"CITY",nameUz:"Shahar bo'ylab yetkazish",nameRu:"Доставка по городу",requiresAddress:true},{code:"REGION",nameUz:"Viloyatga pochta",nameRu:"Почта по области",requiresAddress:true}]` | 1–10 ta |
| `shop.stockLabels` | GLOBAL | — | `{ lowMax: 3 }` | butun ≥ 1 |
| `shop.priceRoundTo` | GLOBAL | — | `100` | butun ≥ 1 |
| `shop.featuredCount` | GLOBAL | — | `8` | 1–24 |
| `shop.orderPrefix` | GLOBAL | — | `"S"` | 0–3 belgi |
| `shop.orderLimitPerHour` | GLOBAL | — | `10` | 1–1000 |
| `shop.sessionDays` | GLOBAL | — | `30` | 1–90 |
| `shop.otp` | GLOBAL | — | `{ ttlMinutes: 5, maxWrong: 5, perPhonePerMinute: 1, perPhonePerHour: 5, perDevicePerHour: 20 }` | butun sonlar |
| `shop.otpText` | GLOBAL | — | `{ uz: "Tasdiqlash kodi: {code}", ru: "Код подтверждения: {code}" }` | `{code}` bor |
| `shop.wholesaleLoginLimit` | GLOBAL | — | `{ maxAttempts: 10, windowMinutes: 15 }` | 1–100, 1–1440 |
| `shop.leadNames` | GLOBAL | — | `{ signup: "Ilovada yangi mijoz", order: "Ilovadan buyurtma" }` | 1–60 |

## 8.8. Prisma sxema (8-modul)

```prisma
enum ShopAccountKind  { RETAIL WHOLESALE }
enum ShopOrderStatus  { NEW CONFIRMED READY SHIPPED COMPLETED CANCELLED }

model ShopAccount {
  id           String          @id @default(uuid(7)) @db.Uuid
  clientId     String          @unique @db.Uuid   // 1-modul Client
  kind         ShopAccountKind
  login        String?
  passwordHash String?
  isBlocked    Boolean         @default(false)
  tokenVersion Int             @default(0)
  address      String?
  lastLoginAt  DateTime?       @db.Timestamptz
  createdAt    DateTime        @default(now()) @db.Timestamptz
  sessions     ShopSession[]
  cart         ShopCart?
  orders       ShopOrder[]
  // UNIQUE (login) WHERE login IS NOT NULL — migratsiyada SQL
}

model ShopSession {
  id               String      @id @default(uuid(7)) @db.Uuid
  accountId        String      @db.Uuid
  account          ShopAccount @relation(fields: [accountId], references: [id], onDelete: Cascade)
  refreshTokenHash String      @unique
  previousTokenHash String?    @unique
  rotatedAt        DateTime?   @db.Timestamptz
  userAgent        String?
  ip               String?
  createdAt        DateTime    @default(now()) @db.Timestamptz
  expiresAt        DateTime    @db.Timestamptz
  revokedAt        DateTime?   @db.Timestamptz
  @@index([accountId, revokedAt])
  @@index([expiresAt])
}

model ShopCart {
  accountId String      @id @db.Uuid
  account   ShopAccount @relation(fields: [accountId], references: [id], onDelete: Cascade)
  items     Json        @default("[]")
  updatedAt DateTime    @updatedAt @db.Timestamptz
}

model ShopBanner {
  id        String   @id @default(uuid(7)) @db.Uuid
  imageFileId String   @db.Uuid   // 2-modul File (PUBLIC, SHOP_BANNER)
  title     String?
  query     String?
  position  Int      @default(0)
  isActive  Boolean  @default(true)
  createdAt DateTime @default(now()) @db.Timestamptz
}

model ShopOrder {
  id             String          @id @default(uuid(7)) @db.Uuid
  number         Int             @unique @default(autoincrement())
  accountId      String          @db.Uuid
  account        ShopAccount     @relation(fields: [accountId], references: [id])
  clientId       String          @db.Uuid
  segment        Segment
  orderId        String          @unique @db.Uuid   // 4-modul Order
  status         ShopOrderStatus @default(NEW)
  isTest         Boolean
  items          Json            // [{ productId, name, catalogNumber, qty, unitPriceUzs, unitPriceUsd? }]
  totalUzs       Decimal         @db.Decimal(14, 2)
  totalUsd       Decimal?        @db.Decimal(14, 2)
  rate           Decimal?        @db.Decimal(14, 4)
  deliveryMethod String
  address        String?
  comment        String?
  idempotencyKey String
  createdAt      DateTime        @default(now()) @db.Timestamptz
  updatedAt      DateTime        @updatedAt @db.Timestamptz
  version        Int             @default(0)
  @@unique([accountId, idempotencyKey])
  @@index([segment, status, createdAt(sort: Desc)])
  @@index([accountId, createdAt(sort: Desc)])
}
```

## 8.9. Xato kodlari (8-modul)
**Do'kon:** `SHOP_DISABLED`, `SHOP_AUTH_REQUIRED`, `SHOP_INVALID_CREDENTIALS`, `SHOP_ACCOUNT_BLOCKED`, `SHOP_ACCOUNT_SEGMENT_INVALID`, `SHOP_LOGIN_TAKEN`, `SHOP_OTP_INVALID`, `SHOP_OTP_LOCKED`, `SHOP_NAME_REQUIRED`, `SHOP_SMS_UNAVAILABLE`, `SHOP_CART_EMPTY`, `SHOP_ADDRESS_REQUIRED`, `SHOP_ORDER_CANNOT_CANCEL`, `SHOP_ORDER_INVALID_TRANSITION`.
Umumiy (0-modul): `VALIDATION_ERROR`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`.

## 8.10. Qabul qilish mezonlari (testlar)

**Mobil do'kon**
- [ ] `shop.enabled = false` bo'lsa hamma `/shop/*` (config'dan tashqari) `404 SHOP_DISABLED`
- [ ] SMS xizmati ulanmagan (`NOT_CONNECTED`): dev'da OTP logga yoziladi, productionda `503 SHOP_SMS_UNAVAILABLE`; OTP `sms.sendAutomated('SHOP_OTP', …)` orqali ketadi
- [ ] OTP: 4 xonali, 5 daqiqa; 2-so'rov 1 daqiqa ichida `429`; 6-SMS soatda `429`; 5 xato urinishdan keyin kod yaroqsiz; to'g'ri kod bir marta ishlaydi
- [ ] Yangi telefon + to'g'ri kod + ism yo'q → `409 SHOP_NAME_REQUIRED` va kod sarflanmaydi; ism bilan qayta yuborilsa mijoz yaratiladi va «Yangi kelganlar»da lid paydo bo'ladi
- [ ] Optom: noto'g'ri parol `401`; 11-urinish 15 daqiqada `429`; bloklangan hisob to'g'ri parol bilan `403 SHOP_ACCOUNT_BLOCKED`; admin parolni almashtirsa eski sessiya yopiladi
- [ ] Mehmon dona narxni 100 so'mgacha yaxlitlangan holda va qoldiqni `IN_STOCK`/`LOW`/`ON_ORDER` so'zi bilan ko'radi (son yo'q); optom mijoz dollar narx va aniq sonni ko'radi
- [ ] Buyurtma: bir xil `Idempotency-Key` bilan ikki so'rov → bitta buyurtma; narx buyurtma paytida qotadi (keyin narx o'zgarsa buyurtma o'zgarmaydi); `isTest` `shop.testMode`dan; 11-buyurtma soatda `429`
- [ ] Buyurtma natijasi: `ShopOrder`, 4-modul buyurtmasi, `ingestLead` (faol murojaat bo'lsa qo'shiladi), staff'ga `notify`; 4-modul `order.delivered` → `COMPLETED`
- [ ] Mijoz `NEW` buyurtmani bekor qila oladi; `CONFIRMED` dan keyin `409 SHOP_ORDER_CANNOT_CANCEL` va `contactPhone` bilan; boshqa mijozning buyurtmasi `404`
- [ ] Dona mijoz `/shop/balance` va `/shop/reconciliation` ga `403`; optomda akt sverka davri bo'sh bo'lsa `rows: []`, joriy oy boshidan bugungacha standart
- [ ] Xodim tokeni `/shop/*` da, mijoz tokeni `/api/v1/users` da `401`

**Tezlik**
- [ ] `GET /shop/products` 50 000 tovarda p95 < 200 ms

## 8.11. Qarorlar (14.12.2026)
Umumiy qoida: manbada qanday bo'lsa shunday; quyidagilar manba aniq aytmagan joylar yoki mo'rt joyni to'g'rilash.

1. **Fayl saqlash** shartnomasi S.2.4 da (drayver `lib/storage` — 0-modul, `File` jadvali va `files` servisi — 2-modul); banner fayllari `PUBLIC`.
2. **Alohida autentifikatsiya** (`shopAuth`, `ShopAccount`, `ShopSession`, `JWT_SHOP_SECRET`): xodim `Session`i `User`ga bog'langan. 4 xonali SMS kod xesh bilan saqlanadi va 5 urinish/5 daqiqa/soatiga 5 SMS limitlari bilan himoyalangan; ism so'ralganda kod sarflanmaydi.
3. **Ombor dasturi loyihaga kirmaydi**, shuning uchun do'kon katalogi 4-modul `Product`idan; buyurtma holatlarini xodim CRM'da yuritadi (`ShopOrder` ustidagi yengil holat mashinasi, o'tishlar manba aniq aytmagani uchun shu TZ'da belgilandi), 4-modulda «Mijozga berildi» bo'lsa `COMPLETED`. Keshbek kiritilmadi (Ombor funksiyasi).
4. **Lid manbasi:** yangi `kind` o'ylab topilmadi; `LeadSource (MOBILE_APP)` nom va segment bo'yicha topiladi yoki yaratiladi, nomlari Setting'da. `ingestLead` chaqiruvi tranzaksiyadan keyin, xato bo'lsa qayta urinadi, buyurtma bekor bo'lmaydi.
5. **Test rejimi:** `isTest` buyurtmalar 4-modulda analitika va ulushdan chiqarilishi talab qilinadi (8.5).
6. **Optom hisobini faqat admin beradi** (manba: «admin Omborda mijoz kartasida beradi»).
7. **«Aniq bo'lmay qolgan» bandlari:** 1C bilan almashinuv, «Buyurtmani 1C'ga yuborish», qoldiqni kamaytirish mockup mantig'i, qo'lda tovar qo'shish/o'chirish — 4/9-modul masalalari, bu yerda yo'q.
8. **Shartnomaga moslashtirish (13-shartnomalar.md, S.9.11, S.10):** 8-modul 9-modulni chaqirmaydi (SMS — `lib/sms`); `Order.isTest` 4-modulda (45-qaror).
9. **16.12.2026, loyiha egasi qarori:** Katalog (FMSI) va kuryer va usta (rollar, oylik, davomat, botlar) loyihadan olib tashlandi; manbada bor, lekin bu mijozga kerak emas. 8-modulda faqat mobil do'kon qoldi; fayl `10-modul-8-mobil-dokon.md` deb qayta nomlandi, bandlar qayta raqamlandi (eski 8.10 → 8.3, 8.11–8.18 → 8.4–8.11). Do'kon katalogi kross-katalogga emas, 4-modul `Product`iga tayanadi (`productLookup.shop*`). Do'kon yetkazish usullari (`shop.deliveryMethods`: olib ketish, shahar bo'ylab, viloyatga pochta) — buyurtmaning o'z ma'lumoti, kuryer moduliga bog'liq emas: holatni xodim CRM'da yuritadi (8.3.7). Merge hook kaliti `8.delivery_shop` → `8.shop`.

10. **Ochiq do'konga IP limiti** (manbada yo'q; loyiha egasi 18.12.2026 da tasdiqladi): katalog 300/daq, kirish (OTP va optom login) 30/daq, `req.ip` (`TRUST_PROXY`). Asos: ochiq yuza — katalogni ko'chirib olish va kirishni buzishdan himoya; oddiy foydalanuvchi bu chegaraga yetmaydi.
11. **OTP** Redis hash'da, tekshiruv bitta Lua skriptida atomar: 4 xato, 5-chisida kod o'chadi (`SHOP_OTP_LOCKED`). So'rov har doim `204` — telefon bor-yo'qligini bilib bo'lmaydi; ism faqat yangi hisob uchun va faqat to'g'ri koddan keyin so'raladi. Optom login yo'q bo'lsa ham soxta parol tekshiruvi bajariladi (javob vaqtidan loginni aniqlab bo'lmaydi); parolsiz optom hisob yaratilmaydi.
12. **`JWT_SHOP_SECRET`** berilmagan (yoki bo'sh) bo'lsa do'kon o'chiq: yo'llar `404 SHOP_DISABLED`, `/config` → `{ enabled: false }`. Xodim kaliti bilan bir xil bo'lsa server ishga tushmaydi. Do'kon tokeni `aud: shop`, CRM yo'llarida ishlamaydi va aksincha. `SHOP_ORIGIN` — vergul bilan ro'yxat; `/shop/admin` faqat `WEB_ORIGIN`.
13. **Buyurtma yaratish:** savatcha tranzaksiya ichida `FOR UPDATE` bilan qayta o'qiladi (qulf tartibi Client → Deal → Order → ShopCart) — bitta savatchadan ikki buyurtma bo'lmaydi. Narxsiz tovar buyurtma qilinmaydi: `400 PRODUCT_NO_PRICE` (4.6.1). Narx doim serverda.
14. **Lid aynan bir marta:** `ShopOrder.leadIngestedAt` (8.8 sxemasiga qo'shimcha) `ingestLead({ tx })` bilan bitta tranzaksiyada yoziladi. Navbatga commit'dan keyin qo'yiladi — jarayon aynan shu oraliqda o'lsa lid kechikadi (umumiy outbox yo'q; ochiq).
15. **Bekor qilish** faqat 4-modul `orders.cancel` orqali (S.1.2); 4-modul buyurtmasi bekor qilib bo'lmaydigan holatda bo'lsa — xodimga `409 SHOP_ORDER_INVALID_TRANSITION`, mijozga `409 SHOP_ORDER_CANNOT_CANCEL`. `shop.order_cancelled` hodisasi va `SHOP_ORDER_CANCELLED` bildirishnomasi mijoz, xodim va 4-modul `order.cancelled` (`by: 'STAFF'`) holatlarida chiqadi.
16. **Buyurtmasi bor optom hisobni «o'chirish» = bloklash** (login va parol tozalanadi, sessiyalar yopiladi, buyurtma tarixi saqlanadi); buyurtmasizi to'liq o'chiriladi. «Ishlab chiqarilgan joyi» uchun 4-modul `shopGet` `manufacturer` qaytaradi, «partiya» = `quality`.
17. **Ochiq (mayda):** `/api/v1/shop` umumiy `api` routeridan tashqarida — `X-App-Version`/426 tekshiruvi tegmaydi (S.2.13); `PATCH /me` auditida `after.shopAccountId` yo'q (audit 1-modul `updateClient` ichida).

### Kod yozishda qabul qilingan qarorlar (23.12.2026)
18. **Xodim tomoni buyurtmalari `/shop-orders`**: Vite dev'da `/shop` `shop.html` ga ketadi, shuning uchun nom ajratildi.
19. **Mijozlar do'koni alohida kirish `shop.html`**, yo'llari `/shop-app/*` (nginx: `location ^~ /shop-app`); bundle byudjeti 140 KB gzip.
20. **Do'kon menyusi** `shop.enabled` yoqilganda ko'rinadi (`requiresSetting`). `/settings/shop` uchun `settings.manage`, bannerlar uchun qo'shimcha `shop.manage`.
21. **Tuzatishlar:** `home` brend va sifatlarni qaytaradi; qoldiq ishorasi (qarz manfiy, 8.3.6); akt sverka 8.3.6 shaklida.
22. **Javob Zod sxemalari** `packages/shared/src/responses-shop.ts` da (F.3.2).
