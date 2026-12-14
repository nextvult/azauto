# 8-modul. Kuryer, usta, kross-katalog va mijozlar uchun mobil do'kon

Modullararo nomlar va imzolar: [13-shartnomalar.md](13-shartnomalar.md). Zid kelsa, shartnoma ustun.

Manba: `../04-sotuv-katalog-yetkazish.md` 5, 6, 7, 10-bo'limlar va «Aniq bo'lmay qolgan»; `../05-xodimlar-oylik-vazifalar.md` 5.7, 5.8; `../01-umumiy-rollar-sozlamalar.md` 2.2, 2.4, 4.25, 4.26. Umumiy qoidalar: [01-arxitektura.md](01-arxitektura.md). Rollar, ruxsatlar, segment, sozlamalar: [02-modul-0-asos.md](02-modul-0-asos.md). Mijoz, `ingestLead`, hodisalar: [03-modul-1-mijozlar-lidlar.md](03-modul-1-mijozlar-lidlar.md).

---

## 8.1. Maqsad va chegara

**Kiradi:**
- **Kuryer:** zonalar va narxlar, qaytish foizi, yetkazish yozuvi (`Delivery`) va holatlar mashinasi, naqd nazorati («pul qabul qildim»), ish haqi formulasi, `getCourierEarnings(userId, month)`; kuryer **botining hamma amallari uchun yadro servis funksiyalari** va ularning qoidalari.
- **Usta:** xizmatlar va narxlari, ish yozuvi (`MasterWork`: ro'yxatdan darhol, erkin yozilgani admin tasdig'idan keyin), `getMasterEarnings(userId, month)`, usta boti uchun yadro funksiyalari.
- **«Kuryer va usta» sahifasi** API'lari va kunlik jamlanma uchun ma'lumot funksiyalari.
- **Kross-katalog:** sozlanadigan kod turlari (FMSI va h.k.), zavod katalogi, bizning kartochkalar, OE bog'lanishlari, chizma rasmlari, mashina va kod bo'yicha qidiruv, 4-modul tovar bazasi bilan solishtirish, mijoz uchun tayyor matn.
- **Mijozlar uchun mobil do'kon** (`shop.enabled` standart o'chiq, test holatida): mijoz kirishi, katalog, savatcha, buyurtma, optom mijozga qarz va akt sverka.

**Kirmaydi (boshqa modullarda):**
| Narsa | Qaysi modulda |
|---|---|
| Buyurtma (`Order`), tovar bazasi (`Product`), narx, qoldiq, «Mijozga berildi», qarz hisobi | 4-modul. Bu modul faqat uning interfeysini ishlatadi (8.12) |
| Davomat («Keldim/Ketdim», dam olish kuni, eslatmalar), oklad, jarima, oyni yopish | 5-modul. Bu modul 5-modulga oylik ma'lumotini beradi |
| Telegram bot (tugmalar, holat mashinasi, xabar yuborish, «Botga ulash»), SMS yuborish, AI (rasm/matn o'qish, xitoycha nomni o'girish), 1C | 9-modul. Bot faqat shu modulning servis funksiyalarini chaqiradi. 8-modul 9-modulni **chaqirmaydi** (S.1.3): Telegram'ga faqat 3-modul `notifyUserExternal` orqali yozadi, SMS va AI'ni `lib/sms`, `lib/ai` registrlari orqali chaqiradi |
| Mijozga xabar yuborish (kanal tanlash) | 2-modul |
| Bildirishnoma yetkazish | 3-modul (`notify`), Telegram'ga chiqarish 9-modul |
| Ombor dasturi, keshbek | Loyihaga kirmaydi (0.13, 4-band) |

---

## 8.2. Umumiy qoidalar

8.2.1. **Pul.** Hamma summa so'mda, `Decimal(14,2)` (A.4.5). Foizdan chiqqan summa **butun so'mgacha** yaxlitlanadi (`ROUND_HALF_UP`), shuning uchun ish haqida tiyin bo'lmaydi.

8.2.2. **Oy va kun.** `month` parametri `YYYY-MM`. «Bugun» va oy chegarasi kompaniya vaqt zonasida (`company.timezone`, A.4.6) hisoblanadi: `[oy boshi 00:00, keyingi oy boshi 00:00)`. Kuryer oyi — yetkazish **yakunlangan** sanasi (`closedAt`), usta oyi — ish sanasi (`workedAt`).

8.2.3. **Bot bilan ishlash tartibi.** Kuryer va usta CRM'ga kirmaydi (0.6.3), shuning uchun ularda `Session` va `req.ctx` yo'q. Bot ularning nomidan servisni chaqiradi:
- Servis funksiyasi birinchi argument sifatida `actor` oladi: `Actor` turi (`type: 'USER'`, `userId`, `role`, `via: 'CRM' | 'BOT'`, `permissions`; S.2.1). Bot `actor`ni o'zi tuzmaydi: 9-modul Telegram chatni `User`ga bog'laydi (`resolveBotActor(chatId)` — 9-modulning ichki funksiyasi, bu modul uni chaqirmaydi), faol bo'lmagan yoki o'chirilgan xodimga `actor` berilmaydi.
- Bot ruxsatlari CRM ruxsatlaridan **alohida** to'plam: `BOT_PERMISSIONS = { COURIER: ['courier.self', 'attendance.self'], MASTER: ['master.self', 'attendance.self'] }` (`packages/shared/permissions.ts`, S.5.3). Bot actor'ining ruxsatlari `ROLE_PERMISSIONS[role] ∪ BOT_PERMISSIONS[role]`. 0.3.2 dagi «CRM ruxsati bo'sh» qoidasi o'zgarmaydi: bu kalitlarni HTTP yo'llari talab qilmaydi, faqat servis ichida `assertPermission(actor, 'courier.self')` tekshiradi. `attendance.self` 5-modulning Keldim/Ketdim va dam olish kuni amallari uchun; bu modul uni tekshirmaydi.
- Kuryer faqat **o'z** yetkazishlari bilan ishlaydi. Boshqa kuryerning yozuvi so'ralsa `404 DELIVERY_NOT_FOUND` (yozuv borligi bildirilmaydi).

8.2.4. **Bot funksiyalari kontrakti.** Funksiya matn qaytarmaydi: ma'lumot va xato **kodi** qaytadi (A.4.10), matn va tugmalarni bot (uz/ru) yasaydi. Funksiyalar takror chaqirilganda (Telegram qayta yuborishi) zarar bermaydi: holat o'tishi shartli `UPDATE ... WHERE status = 'ON_ROUTE'` bilan bajariladi (8.4.4), usta ishi `sourceKey` bilan (8.7.4).

8.2.5. **Maydonlarni yashirish.** `deliveries.seeFee` ruxsati bo'lmagan xodimga zona **narxi** va kuryer **ish haqi** (`zonePriceUzs`, `feeUzs`, zona `priceUzs`) javobdan olib tashlanadi, zona nomi qoladi (manba 2.2). Kuryerning o'ziga o'z zona narxi va ish haqi ko'rinadi (bot).

8.2.6. **Fayllar.** Rasmlar 2-modul `files` servisi orqali saqlanadi (S.2.4); drayver `lib/storage` (0-modul, `STORAGE_DRIVER = local | s3`), bu modul o'z `lib/storage` interfeysini belgilamaydi. Katalog rasmlari `createFileFromStream({ purpose: 'CATALOG_IMAGE', visibility: 'PUBLIC', … })`, do'kon bannerlari `purpose: 'SHOP_BANNER', visibility: 'PUBLIC'` bilan yaratiladi; o'chirish `deleteFile`, havola `publicFileUrl(fileId, 'original' | 'preview')` (`/api/public/files/:id`, tokensiz). Lokal drayver ildizi `.env FILES_DIR`. Rasm yuklash 8.9.12 va 8.10.3 da.

8.2.7. **Segment.** `Delivery` va mobil do'kon buyurtmalari segmentga bog'liq (0.4.1): ro'yxatlar `ctx.segment` bo'yicha filtrlanadi. Kuryer, usta, xizmat va zona segmentga bog'liq emas. Kross-katalog ham segmentsiz (hamma CRM xodimiga bir xil), faqat narx va qoldiq 4-modul qoidasi bilan segmentga qarab chiqadi.

---

# I. KURYER

## 8.3. Zonalar va yetkazish sozlamalari

### 8.3.1. `DeliveryZone`
`id`, `name` (1–60, majburiy), `priceUzs` (≥ 0), `position`, `isDeleted`. Boshlang'ich namunalar seed'da: «🟢 Yaqin (5 km gacha)», «🟡 O'rta (Toshkent ichi)», «🔴 Uzoq (chekka / viloyat)». Narxlarni admin kiritadi (seed `0`).
- Nomsiz zona saqlanmaydi (tashlab yuboriladi).
- O'chirish yumshoq (`isDeleted`): eski yetkazishlarda zona nomi va narxi nusxasi (`zoneName`, `zonePriceUzs`) bor, shuning uchun o'chirish tarixni buzmaydi.

### 8.3.2. API
| Yo'l | Ruxsat | Vazifasi |
|---|---|---|
| `GET /api/v1/delivery/zones` | `deliveries.read` | Faol zonalar. `deliveries.seeFee` bo'lmasa `priceUzs` yo'q |
| `PUT /api/v1/delivery/zones` | `settings.manage` | `{ zones: [{ id?, name, priceUzs }] }` — butun ro'yxat bitta tranzaksiyada (1.3.5 uslubida). Tartib — massivdagi joylashuv. Ro'yxatda yo'q zona o'chirilgan hisoblanadi. Audit: `delivery_zones.update` |

### 8.3.3. Sozlamalar (8.14 jadvali): `delivery.returnPercent` (standart 50, 0–100), `delivery.returnReasons`, `delivery.messages`, `delivery.mapUrlTemplate`.

## 8.4. Yetkazish yozuvi — `Delivery`

### 8.4.1. Maydonlar
| Maydon | Tur | Qoida |
|---|---|---|
| `id` | uuid v7 | |
| `code` | string(5) | Odamga ko'rinadigan qisqa kod (`D4F2A`), bot tugmalarida ishlatiladi. Tasodifiy, alifbo `A-H J-N P-Z 2-9` (0/O/1/I/L yo'q), noyob; to'qnashsa qayta generatsiya. Qidirishda katta-kichik harf farqsiz |
| `orderId` | uuid | 4-modul `Order` |
| `orderLabel` | string | Buyurtma raqami nusxasi (masalan `Z1234`) |
| `clientId`, `segment` | | Buyurtmadan |
| `courierId` | uuid | Roli `COURIER`, faol xodim |
| `zoneId`, `zoneName`, `zonePriceUzs` | | Zona va **yaratilgan paytdagi** nomi va narxi nusxasi |
| `phone` | E.164 | Standart — mijozning birinchi raqami; xodim o'zgartira oladi (1.4.2 qoidasi bilan normallashtiriladi) |
| `addressText` | string? (≤ 300) | |
| `lat`, `lng` | decimal? | Standart — mijoz kartasidagi birinchi manzil (`ClientAddress`, 1.4.5). Mijoz chatdan lokatsiya yuborgan bo'lsa shu manzil |
| `note` | string? (≤ 300) | Masalan «14:00 dan keyin» |
| `itemsSnapshot` | Json | `[{ name, qty }]`: buyurtma tarkibining nusxasi (keyin buyurtma o'zgarsa ham kuryer kartasi o'zgarmaydi) |
| `cashToCollectUzs` | Decimal ≥ 0 | Olinadigan pul. Standart — `orders.getDeliveryContext` dagi `cashToCollectUzs` (8.12); to'langan bo'lsa `0` |
| `status` | `DeliveryStatus` | 8.4.2 |
| `cashCollectedUzs` | Decimal? | Faqat `DELIVERED` da to'ldiriladi; `RETURNED` da `0` |
| `returnReasonCode`, `returnReasonText` | | `RETURNED` uchun |
| `feeUzs` | Decimal? | Kuryer ish haqi, **yopilganda** hisoblab qotiriladi (8.4.7) |
| `returnPercentUsed` | int? | Qaytganda ishlatilgan foiz nusxasi |
| `notifyClient` | bool | «Buyurtmangiz yo'lda» xabari yuborilsinmi (standart `true`) |
| `createdById`, `createdAt` | | Kim bergan |
| `closedAt`, `closedById`, `closedVia` (`BOT`/`CRM`) | | |
| `cancelledAt`, `cancelledById`, `cancelReason?` | | |
| `version` | int | A.5.4 |

Bitta buyurtmaga bir necha yozuv bo'lishi mumkin (qaytgandan keyin qayta berilsa), lekin **bir vaqtda faqat bitta `ON_ROUTE`**: `UNIQUE (orderId) WHERE status = 'ON_ROUTE'` (migratsiyada SQL). Sabab: ikki marta bosilganda ikkita yozuv ochilib, naqd pul ikki marta hisobga tushib ketmasligi uchun.

### 8.4.2. Holatlar mashinasi
| Joriy | Keyingi | Kim va qanday |
|---|---|---|
| — | `ON_ROUTE` | Yaratish (8.4.3): `deliveries.create` |
| `ON_ROUTE` | `DELIVERED` | Kuryer (bot) yoki `deliveries.manage` (8.4.4) |
| `ON_ROUTE` | `RETURNED` | Xuddi shunday, sabab bilan |
| `ON_ROUTE` | `CANCELLED` | Admin yoki shu yozuvni yaratgan xodim (8.4.5) |
| `DELIVERED` ↔ `RETURNED` | | Faqat `deliveries.manage`, tuzatish sifatida (8.4.6) |
| `CANCELLED` | — | Yakuniy holat |

Boshqa o'tishlar: yopilgan yozuvni yopishga urinish → `409 DELIVERY_ALREADY_CLOSED`; bekor qilingan yozuvni kuryer yopmoqchi bo'lsa → `409 DELIVERY_CANCELLED` (bot «bekor qilingan, olib bormang» deydi); `ON_ROUTE` bo'lmagan yozuvni bekor qilish → `409 DELIVERY_INVALID_STATE`.

### 8.4.3. Yaratish — `POST /api/v1/deliveries` (`deliveries.create`)
Tana: `{ orderId, courierId, zoneId, phone?, cashToCollectUzs?, addressText?, lat?, lng?, note?, notifyClient? }`. Bo'sh qoldirilgan maydonlar `GET /api/v1/deliveries/draft?orderId=` dagi standartlar bilan to'ldiriladi.

Tekshiruvlar (tartib bilan):
1. Buyurtma topilsin, `ctx.segment`ga tegishli bo'lsin va `orders.getDeliveryContext(orderId, actor)` (8.12) javobida `deliverable = true` bo'lsin (bekor qilinmagan) → aks holda `404 NOT_FOUND` / `409 DELIVERY_ORDER_NOT_DELIVERABLE`.
2. Faol kuryer va faol zona bo'lishi shart: yo'q bo'lsa `409 DELIVERY_NO_COURIERS` / `409 DELIVERY_NO_ZONES` (frontend «Avval Sozlamalar → Yetkazib berish'da zonalarni kiriting» deydi).
3. `courierId` faol `COURIER` bo'lsin (`400 DELIVERY_COURIER_INVALID`), `zoneId` faol bo'lsin (`400 DELIVERY_ZONE_INVALID`).
4. Telefon 1.4.2 bo'yicha to'g'ri (`400 CLIENT_PHONE_INVALID`).
5. `addressText` yoki (`lat` va `lng`) dan kamida bittasi bo'lsin (`400 DELIVERY_ADDRESS_REQUIRED`): manzilsiz yozuv kuryerga foydasiz.
6. Shu buyurtmada `ON_ROUTE` bor bo'lsa → `409 DELIVERY_ACTIVE_EXISTS`, `details: { deliveryId, code }`.

Bitta tranzaksiyada: yozuv yaratiladi, `AuditLog` (`delivery.create`), keyin hodisa `delivery.created` (8.11). Javob `201`: yozuv + `courierBotLinked` (3-modul `isUserExternalConnected(courierId)`). Bot ulanmagan bo'lsa frontend «Saqlandi, lekin kuryer botga ulanmagan!» ogohlantirishini ko'rsatadi; yozuv baribir yaratiladi.

`GET /api/v1/deliveries/draft?orderId=` (`deliveries.create`): `{ phone, addressText, lat, lng, cashToCollectUzs, couriers: [{ id, name, botLinked, onRouteCount }], zones, notifyClientDefault: true }`. Zona narxi `deliveries.seeFee` bo'lmasa yashiriladi.

**Mijozga xabar** (`notifyClient = true`): `delivery.created` hodisasini **8-modulning o'z tinglovchisi** (async) qabul qilib, 2-modulning `sendSystemMessage({ clientId, authorType: 'AUTO', purpose: 'DELIVERY_STATUS', target: 'DEFAULT', allowedChannels: <SMS'siz kanallar>, text, idempotencyKey: 'delivery:{id}:ON_ROUTE' })` ini chaqiradi (matn `delivery.messages.onRoute` mijoz tilida, o'zgaruvchilar `{courier}`, `{order}`, `{code}`). Xabar mijozning oxirgi yozishgan kanali bo'yicha ketadi (`target: 'DEFAULT'`); SMS `allowedChannels`ga kirmagani uchun faqat telefon raqami bo'lsa **yuborilmaydi** (`SKIPPED`, xato emas). `delivery.delivered` hodisasida xuddi shunday, matn `delivery.messages.delivered`, `idempotencyKey: 'delivery:{id}:DELIVERED'`.

### 8.4.4. Yopish: yetkazildi / qaytdi
Yadro funksiyalari (bot ham, admin ham shularni chaqiradi):
```ts
completeDelivery(actor, deliveryRef, { cashCollectedUzs? }) → { delivery, report }
returnDelivery(actor, deliveryRef, { reasonCode?, reasonText? }) → { delivery, report }
```
`deliveryRef` — `code` (bot) yoki `id` (CRM). Umumiy qoidalar:
- Yopish **bitta shartli UPDATE** bilan: `UPDATE "Delivery" SET status = $new, closedAt = now(), … WHERE id = $id AND status = 'ON_ROUTE' AND ("courierId" = $actor OR $isManager) RETURNING *`. 0 qator qaytsa, joriy holatga qarab 8.4.2 dagi xato qaytadi. Shu bilan kuryer ikki marta bossa yoki xodim bekor qilish bilan bir vaqtda bossa, faqat bittasi o'tadi.
- `actor` kuryer bo'lsa `closedVia = BOT`, `deliveries.manage` bilan CRM'dan bo'lsa `CRM`.
- Har yopishdan (ikkala natija) so'ng 5-modul `recordActivity({ userId: courierId, at: closedAt, kind: 'EXTERNAL', source: 'courier', inZone: true })` chaqiriladi (kuryer ish vaqti hisobi uchun; `staff.activity` hodisasi yo'q, S.3.6) va hodisa `payroll.work_changed { userId: courierId, month }` chiqadi (5-modul oylik keshi). Admin tuzatishida (8.4.6) faqat `payroll.work_changed` chiqadi.

**Yetkazildi (`completeDelivery`):**
- `cashToCollectUzs = 0` bo'lsa, `cashCollectedUzs = 0` bilan darhol yopiladi, summa so'ralmaydi.
- `cashToCollectUzs > 0` bo'lsa, `cashCollectedUzs` **majburiy** (`≥ 0`), berilmasa `400 DELIVERY_CASH_REQUIRED`. Bot uchta variant beradi: «to'liq oldim» (`= cashToCollectUzs`), «naqd olmadim (o'tkazma)» (`0`), «boshqa summa» (son). `prepareClose(actor, code) → { code, cashToCollectUzs, needsCash }` botga qaysi oqim kerakligini aytadi.
- `cashCollectedUzs` kam bo'lsa `shortfallUzs = cashToCollectUzs − cashCollectedUzs > 0` hodisaga yoziladi. Ko'p bo'lsa ham saqlanadi (cheklov yo'q, manbadagidek).
- `feeUzs = zonePriceUzs` (8.4.7).

**Qaytdi (`returnDelivery`):**
- Sabab: `reasonCode` — `delivery.returnReasons` ro'yxatidan (standart 4 ta: «Mijoz javob bermadi», «Mijoz rad etdi», «Manzil topilmadi», «Tovar mos kelmadi») yoki `OTHER` + `reasonText` (1–200). Kod ham, matn ham bo'lmasa `400 DELIVERY_REASON_REQUIRED`. Kuryer o'zi yozgan matn faqat `reasonText` bilan keladi (kod `OTHER`).
- `cashCollectedUzs = 0`, `feeUzs = round(zonePriceUzs × returnPercent / 100)`, `returnPercentUsed = returnPercent` (yopilgan paytdagi sozlama).

`report` (bot yopilgach ko'rsatadi): `{ todayDeliveredCount, todayReturnedCount, todayFeeUzs, cashOnHandUzs }`. Bu yerda `todayFeeUzs` faqat kuryerning o'ziga qaytadi.

### 8.4.5. Bekor qilish — `POST /api/v1/deliveries/:id/cancel`
Ruxsat `deliveries.cancel`; servis qo'shimcha tekshiradi: `deliveries.manage` bor **yoki** `createdById = actor.userId`, aks holda `403 FORBIDDEN`. Tana: `{ reason? (≤ 200), version }`. Faqat `ON_ROUTE`. Frontend tasdiq so'raydi (bu server qoidasi emas). Natija `CANCELLED`, `feeUzs = null` (ish haqi 0). Hodisa `delivery.cancelled`: bot kuryerga «🚫 #kod bekor qilindi, olib bormang» yuboradi.

### 8.4.6. Admin tuzatishi (`deliveries.manage`)
Manbada server buni ruxsat etgan, lekin interfeysda tugma yo'q edi («Aniq bo'lmay qolgan»). Kuryer telefoni o'chib qolsa yoki noto'g'ri tugma bosilsa admin tuzata olishi kerak, shuning uchun to'g'ri yo'llar bilan beriladi:
- `POST /api/v1/deliveries/:id/close` — `ON_ROUTE` yozuvni kuryer nomidan yopish. Tana: `{ result: "DELIVERED" | "RETURNED", cashCollectedUzs?, reasonCode?, reasonText?, version }`. 8.4.4 funksiyalarini chaqiradi.
- `PATCH /api/v1/deliveries/:id` — yopilgan yozuvni tuzatish: `{ result?, cashCollectedUzs?, reasonCode?, reasonText?, version }`. `DELIVERED` ↔ `RETURNED` almashsa, `feeUzs` joriy sozlama bilan qayta hisoblanadi; faqat naqd o'zgarsa `feeUzs` o'zgarmaydi. Audit: `delivery.update` (eski va yangi qiymat). Yopilgan (qotirilgan) oylik hisobiga ta'sir qilmaydi: 5-modul oyni yopganda nusxa saqlagan (5.9).

### 8.4.7. Kuryer ish haqi formulasi
Oklad yo'q (5-modul oklad kiritilsa, qo'shadi).
| Holat | Haq |
|---|---|
| `DELIVERED` | `zonePriceUzs` — to'liq |
| `RETURNED` | `round(zonePriceUzs × returnPercentUsed / 100)` |
| `CANCELLED`, `ON_ROUTE` | hisoblanmaydi (0) |

Haq **yopilgan paytda** `feeUzs`ga yoziladi va keyin zona narxi yoki foiz o'zgarsa ham eski yetkazish o'zgarmaydi (manbada narx «zonadan» o'qiladi, ya'ni zona narxi o'zgarsa o'tgan oylar ham o'zgarib ketardi; nusxa bunday xatoni yo'q qiladi). Oy `closedAt` bo'yicha (8.2.2).

`getCourierEarnings(userId, month)` — 5-modul uchun (8.8.3):
```ts
{ userId, month: '2026-12',
  deliveredCount, deliveredFeeUzs, returnedCount, returnedFeeUzs, onRouteCount, cancelledCount,
  feeTotalUzs,                       // deliveredFeeUzs + returnedFeeUzs
  items: [{ deliveryId, code, closedAt, orderId, orderLabel, clientName, zoneName, status,
            returnReason?, cashCollectedUzs, feeUzs }],
  handovers: [{ id, amountUzs, receivedAt, receivedBy: { id, name } }],   // shu oyda topshirilgan pullar
  cashOnHandUzs }                    // hozirgi qoldiq (oyga bog'liq emas)
```
Oklad, qo'lda jarima, «Oyni yopish» va jami oylik 5-modulda.

### 8.4.8. Xodimlarga xabarnomalar
Hodisalarni shu modulning tinglovchisi qabul qilib, 3-modul `notify({ type, userIds, data })` ini chaqiradi; turlar `registerNotificationType` bilan ro'yxatdan o'tadi (S.4.3). Kuryerga Telegram xabarini 8-modul 3-modul `notifyUserExternal(courierId, { code, params, buttons? }, { dedupeKey })` bilan yuboradi; matn va tugma yozuvini 9-modul adapteri kuryer tilida yasaydi (S.2.8). Qabul qiluvchilar:
| Hodisa | Kimga | Qoida |
|---|---|---|
| `delivery.delivered` | Yaratgan xodim; kam bo'lsa hamma faol adminlar ham | `notify` turi `DELIVERY_DELIVERED`; `shortfallUzs > 0` bo'lsa `DELIVERY_DELIVERED_SHORT` («⚠️ kam»). Yaratgan xodim admin bo'lsa va naqd to'liq bo'lsa unga alohida xabar bormaydi |
| `delivery.returned` | Hamma faol adminlar va yaratgan xodim | `notify` turi `DELIVERY_RETURNED`, sabab bilan |
| `delivery.created`, `delivery.cancelled` | Kuryerning o'zi | Karta va bekor xabari: `notifyUserExternal(courierId, { code: 'delivery.card' \| 'delivery.cancelled', params, buttons? })` (8.6) |
| `courier.cash_received`, `courier.cash_handover_deleted` | Kuryerning o'zi | `notifyUserExternal(courierId, { code: 'courier.cash_received' \| 'courier.cash_handover_deleted', params: { amountUzs?, cashOnHandUzs } })`; matn masalan «💵 … so'm topshirildi. Qo'lingizda qoldi: …» |
| `user.updated/deleted` (faolsizlantirish) | Adminlar | Kuryerda `ON_ROUTE` yozuv qolgan bo'lsa `notify` turi `COURIER_INACTIVE`. Yozuvlar o'zgarmaydi: admin bekor qiladi yoki qo'lda yopadi |

«Adminlar» — `deliveries.manage` ruxsati bor faol xodimlar (rol nomi tekshirilmaydi, 0.2).

### 8.4.9. Ro'yxat va yagona yozuv
`GET /api/v1/deliveries?status=&courierId=&orderId=&period=&from=&to=&q=&cursor=&limit=` (`deliveries.read`).
- `status`: `ON_ROUTE`, `DELIVERED`, `RETURNED`, `CANCELLED` yoki vergul bilan bir nechta; `CLOSED` = `DELIVERED,RETURNED`.
- `period`: `TODAY` | `7D` | `MONTH` | `CUSTOM` (`from`, `to`). Yopilganlar `closedAt` bo'yicha, `ON_ROUTE` `createdAt` bo'yicha.
- `q` — mijoz ismi, telefon, kod, buyurtma raqami (kamida 2 belgi).
- Tartib: `ON_ROUTE` — `createdAt desc`; qolganlari `closedAt desc, id`. Segment: `ctx.segment` (8.2.7).
- Javob qatori: yozuv + `courier { id, name }`, `client { id, name }`, `mapUrl`, `shortfallUzs`. `feeUzs`, `zonePriceUzs` faqat `deliveries.seeFee` bilan.
`GET /api/v1/deliveries/:id` — bitta yozuv (xuddi shu maydonlar + `itemsSnapshot`).
Buyurtma oynasidagi «Kuryer bloki» shu ro'yxatning `?orderId=` varianti bilan olinadi.

`mapUrl` = `delivery.mapUrlTemplate` dagi `{lat}`, `{lng}` o'rniga qiymat qo'yilgani (lat/lng bo'lmasa `null`).

## 8.5. Naqd nazorati

### 8.5.1. Qo'ldagi naqd
`cashOnHandUzs(courierId) = Σ cashCollectedUzs (DELIVERED yozuvlar) − Σ amountUzs (o'chirilmagan CourierCashHandover)`.
- Oyga bog'liq emas (butun davr).
- Har so'rovda SQL agregat bilan hisoblanadi, `Delivery (courierId, status)` va `CourierCashHandover (courierId, deletedAt)` indekslari bilan. Alohida «balans» ustuni yuritilmaydi: u hisobdan chiqib ketishi mumkin, agregat esa hech qachon chiqmaydi. Ko'p kuryer uchun bitta `GROUP BY courierId` so'rovi (8.8.1).
- Balans manfiy bo'lishi mumkin (kuryer oldindan topshirgan). Bu xato emas, frontend uni «oldindan topshirilgan» deb ko'rsatadi. Cheklov manbada yo'q.

### 8.5.2. `CourierCashHandover` — «Topshirilgan pul»
`id`, `courierId`, `amountUzs` (> 0), `receivedById` (admin), `receivedAt` (now), `note?` (≤ 200), `deletedAt?`, `deletedById?`.
- **Pul qabul qildim:** `POST /api/v1/couriers/:id/cash-handovers` (`couriers.cash`), tana: `{ amountUzs?, note? }`. `amountUzs` berilmasa, joriy `cashOnHandUzs` olinadi (qoldiq ≤ 0 bo'lsa `400 CASH_AMOUNT_REQUIRED`). Hodisa `courier.cash_received { courierId, handoverId, amountUzs, cashOnHandUzs }` — kuryerga xabar (8.4.8).
- **O'chirish:** `DELETE /api/v1/cash-handovers/:id` (`couriers.cash`). Yumshoq o'chirish (A.4.8), audit `courier.cash_handover_delete`, hodisa `courier.cash_handover_deleted`.
- `GET /api/v1/couriers/:id/cash` (`deliveries.read`) → `{ cashOnHandUzs, collectedTotalUzs, handedTotalUzs, handovers: [{ id, amountUzs, receivedAt, receivedBy, note }] (cursor) }`.
- Audit: `courier.cash_receive`.

### 8.5.3. Bir vaqtdagi ikki «qabul qildim»
Qoldiq o'qish va yozish bitta tranzaksiyada, kuryer qatori `SELECT … FOR UPDATE` (kuryerning `User` qatori) bilan qulflanadi: ikki admin bir vaqtda «qoldiq 500 000» ni ko'rib, ikkalasi 500 000 yozib yubormasligi uchun. `amountUzs` berilmagan holda (qoldiq olinadigan) qoldiq qulfdan keyin o'qiladi.

## 8.6. Kuryer boti uchun yadro funksiyalari

Bot (9-modul) faqat quyidagilarni chaqiradi. Hammasi `actor` oladi (`courier.self`, 8.2.3) va faqat o'z yozuvlari bilan ishlaydi. Funksiyalar `modules/delivery/delivery.bot.service.ts` da.
| Bot tugmasi / amali | Funksiya | Qoida |
|---|---|---|
| Yangi yetkazish kartochkasi (`delivery.created` hodisasida) | `getCourierCard(actor, code) → CourierCard` | Kartochka: `{ code, orderLabel, clientName, phone, addressText, mapUrl, items[], cashToCollectUzs, zoneName, zonePriceUzs, note }`. `cashToCollectUzs = 0` bo'lsa bot «Pul olinmaydi (to'langan)» yozadi. Kartochkani kuryerga 8-modulning `delivery.created` tinglovchisi yuboradi: `notifyUserExternal(courierId, { code: 'delivery.card', params: CourierCard, buttons }, { dedupeKey: 'delivery:{id}:card' })`; `buttons` — «✅ Yetkazildi», «❌ Qaytdi» (`payload: { code }`). Natija `NOT_CONNECTED` bo'lsa yozuv baribir qoladi (8.4.3) |
| 📦 Buyurtmalarim | `listMyDeliveries(actor, { limit = 8 }) → { items: CourierCard[], totalOnRoute }` | Faqat `ON_ROUTE`, eskisi birinchi (`createdAt asc`), `limit` ≤ 20. Bo'sh bo'lsa bot «Hozir sizda yetkaziladigan buyurtma yo'q» deydi |
| ✅ Yetkazildi #kod | `prepareClose(actor, code)`, so'ng `completeDelivery(actor, code, { cashCollectedUzs? })` | 8.4.4. «Allaqachon yopilgan» → `DELIVERY_ALREADY_CLOSED` |
| «Boshqa summa yozaman» | `parseMoneyInput(text) → Decimal \| null` (`packages/shared`) | Faqat raqam: bo'shliq, vergul yoki nuqta bilan ajratilgan minglar (`150 000`, `150,000`, `150.000`) qabul qilinadi; harf bo'lsa `null` (bot qayta so'raydi). `0 ≤ summa ≤ 999 999 999` |
| ❌ Qaytdi #kod | `getReturnReasons() → [{ code, nameUz, nameRu }]`, `returnDelivery(actor, code, { reasonCode?, reasonText? })` | 8.4.4 |
| 💵 Qo'limdagi pul | `getMyCash(actor) → { cashOnHandUzs, lastHandovers (5 ta) }` | 8.5.1 |
| 📊 Bugun | `getMyToday(actor) → { deliveredCount, returnedCount, feeUzs, onRouteCount, cashOnHandUzs }` | «Bugun» — 8.2.2. «Keldim» vaqti 5-modul `getTodayAttendance([userId])` dan olinadi, bot ikkalasini birlashtiradi |
| 🟢 Keldim / 🔴 Ketdim, 🌙 Dam olish kuni | **5-modul** | Bu modulda yo'q. «Ketdim» javobiga bugungi ish soni va summasi 5-modul orqali `getCourierDaySummary` dan olinadi (8.8.3) |
| ❓ Yordam | Bot | Funksiya yo'q |
| Kelmaganlik eslatmasi (15 daqiqa, 1 soat) | **5/6-modul** | Bu modulda yo'q |

Admin bot tugmalari «🚚 Kuryerlar» va «🔧 Usta» (03-manba 3.5) 8.8.1 dagi `getCouriersOverview` va `getMastersOverview` ni `deliveries.read` / `masterWorks.read` ruxsati bilan chaqiradi.

---

# II. USTA

## 8.7. Xizmatlar va ish yozuvi

### 8.7.1. `MasterService` — «Xizmatlar va narxlari»
`id`, `name` (1–100, majburiy), `priceUzs` (> 0), `position`, `isDeleted`. Nomsiz qator saqlanmaydi. O'chirish yumshoq: eski ishlarda nom va narx nusxasi bor.
| Yo'l | Ruxsat | Vazifasi |
|---|---|---|
| `GET /api/v1/master-services` | `services.read` | Faol xizmatlar (chatdagi «🔧» tugmasi va usta boti ishlatadi) |
| `PUT /api/v1/master-services` | `settings.manage` | `{ services: [{ id?, name, priceUzs }] }`, butun ro'yxat, bitta tranzaksiya. Audit `master_services.update` |

Chatdagi «🔧» tugmasi (2-modul) faqat shu ro'yxatni o'qiydi va «🔧 xizmat — narx» matnini yozish maydoniga qo'shadi. Ro'yxat bo'sh bo'lsa tugma ko'rinmaydi (frontend).

### 8.7.2. `MasterWork` — ish yozuvi
| Maydon | Qoida |
|---|---|
| `masterId` | Roli `MASTER`, faol xodim |
| `kind` | `LISTED` (ro'yxatdagi xizmat) yoki `FREE` (erkin) |
| `serviceId?` | `LISTED` uchun |
| `title` | 1–200. `LISTED` da xizmat nomi nusxasi |
| `amountUzs` | > 0 |
| `workedAt` | Ish sanasi/vaqti. Bot — hozirgi vaqt; admin — tanlaydi (kelajak sana mumkin emas: `400 MASTER_WORK_DATE_INVALID`) |
| `status` | `APPROVED` yoki `PENDING` |
| `createdById`, `createdVia` (`BOT`/`CRM`) | Kim qo'shgan |
| `approvedById?`, `approvedAt?` | |
| `sourceKey?` | Bot so'rovining kaliti (8.7.4) |
| `deletedAt?`, `deletedById?` | Yumshoq o'chirish |

### 8.7.3. Qoidalar
1. **Ro'yxatdan** (`LISTED`): summa xizmat narxiga teng, `status = APPROVED` — oylikka darhol kiradi. Admin CRM'dan qo'shganda summani o'zgartirishi mumkin (narx avtomatik to'ldiriladi).
2. **Erkin** (`FREE`): usta o'zi botda yozsa `status = PENDING`: **admin tasdiqlamaguncha oylikka kirmaydi**. Admin CRM'dan erkin ish qo'shsa, admin o'zi tasdiqlovchi bo'lgani uchun `APPROVED`. `PENDING` ish yaratilganda `masterWorks.manage` egalariga `notify({ type: 'MASTER_WORK_PENDING', userIds, data })` yuboriladi (8.11).
3. Tasdiqlash — `POST /api/v1/master-works/:id/approve` (`masterWorks.manage`): faqat `PENDING`; `APPROVED`, `approvedById`, `approvedAt`. Tasdiqlangan ish ham oylikka `workedAt` oyi bo'yicha kiradi (tasdiq sanasi emas).
4. O'chirish — `DELETE /api/v1/master-works/:id` (`masterWorks.manage`), yumshoq, audit `master_work.delete`. Usta o'z ishini o'chira olmaydi (manbada yo'q).
5. Usta oyligi = tasdiqlangan ishlar summasi (100 %), jarimalar 5-modulda ayriladi. Kutayotgan ishlar alohida ko'rsatiladi, jamga kirmaydi.
6. Usta uchun javob va vazifa jarimalari hisoblanmaydi (5-modul).

### 8.7.4. Usta boti uchun yadro funksiyalari
`modules/master/master.bot.service.ts`, hammasi `actor` oladi (`master.self`):
| Bot amali | Funksiya | Qoida |
|---|---|---|
| 🔧 Ish qo'shish → xizmat tugmalari | `listServices() → [{ id, name, priceUzs }]` | Bo'sh bo'lsa bot faqat «✏️ Boshqa ish» ni ko'rsatadi |
| Xizmat tanlandi | `addListedWork(actor, serviceId, { sourceKey? }) → { work, today }` | 8.7.3 (1) |
| ✏️ Boshqa ish | `parseFreeWorkText(text) → { title, amountUzs } \| null`, `addFreeWork(actor, { title, amountUzs }, { sourceKey? }) → { work, today }` | 8.7.3 (2). Matn qoidasi pastda |
| Har ishdan keyingi javob | `today = { count, approvedSumUzs, pendingCount, pendingSumUzs }` | Bot «Bugun: N ta ish · summa» yozadi; kutayotgan bo'lsa «⏳ Admin tasdiqlagach oylikka qo'shiladi» |
| 📊 Bugun | `getMyWorkToday(actor) → { works: [{ workedAt, title, amountUzs, status }], today }` | «Keldim/Ketdim» vaqti 5-modul `getTodayAttendance` dan |
| 🟢 Keldim / 🔴 Ketdim, 🌙 Dam olish kuni, eslatmalar | **5/6-modul** | Bu modulda yo'q |

**`sourceKey`.** Telegram webhook ba'zan bir xil so'rovni qayta yuboradi yoki usta tugmani ikki marta bosadi. Bot har bosish uchun `callback_query.id` ni `sourceKey` qilib beradi; `UNIQUE (masterId, sourceKey)`, takror kelsa mavjud yozuv qaytadi (ikkinchi ish ochilmaydi).

**Erkin matn** («Old kolodka almashtirish 50000»). Matndan summani «oxirgi so'z» qilib ajratishning o'zi mo'rt, shuning uchun qoida aniq: matn **oxiridagi** raqam guruhi summa (`^(.+?)\s+(\d{1,3}(?:[ ,.]\d{3})+|\d+)\s*$`), qolgani nom. Minglik ajratgich (bo'shliq, vergul, nuqta) faqat keyin aynan 3 raqam kelsa ajratgich hisoblanadi (`50.5` → xato). Summa ≤ 0, nom 200 dan uzun yoki nom bo'sh bo'lsa `null` → bot formatni qayta tushuntiradi (`MASTER_WORK_TEXT_INVALID`). Funksiya `packages/shared` da, testlanadi.

### 8.7.5. `getMasterEarnings(userId, month)` — 5-modul uchun
```ts
{ userId, month,
  approvedCount, approvedSumUzs,        // oylikka kiradigan «Bajarilgan xizmatlar»
  pendingCount, pendingSumUzs,          // «⏳ Tasdiq kutayotgan», oylikka kirmaydi
  totalUzs,                             // = approvedSumUzs (jarima va oklad 5-modulda)
  items: [{ id, workedAt, title, amountUzs, status, createdBy: { id, name }, createdVia }] }
```
5-modul bu funksiyani to'g'ridan-to'g'ri chaqirmaydi (S.1.3): 8-modul `registerPayrollSource('WORKS', { getMonthWorks })` ni ro'yxatdan o'tkazadi (8.8.3). Usta ishi yaratilganda, tasdiqlanganda va o'chirilganda (kutayotgan summa o'zgargani uchun `PENDING` ishda ham) hodisa `payroll.work_changed { userId: masterId, month }` chiqadi (`month` — `workedAt` oyi); usta botdagi har ish yozuvida 5-modul `recordActivity({ userId: masterId, at, kind: 'EXTERNAL', source: 'masterBot', inZone: true })` chaqiriladi (S.3.6).

---

## 8.8. «Kuryer va usta» sahifasi

### 8.8.1. Yetkazishlar yorlig'i
Sahifa va «↻ Yangilash» (frontend). Ruxsat — sahifa `deliveries.read` bilan ochiladi (admin, operator, optom menejer).
| Yo'l | Ruxsat | Vazifasi |
|---|---|---|
| `GET /api/v1/couriers/overview` | `deliveries.read` | Quyida |
| `GET /api/v1/deliveries?status=ON_ROUTE` | `deliveries.read` | «Yo'lda» jadvali: vaqt, kuryer, mijoz va manzil, zona, pul, buyurtma (8.4.9) |
| `GET /api/v1/deliveries?status=CLOSED&period=&courierId=` | `deliveries.read` | «Yakunlangan» jadvali: davr (Bugun / 7 kun / Shu oy), kuryer filtri |

`GET /api/v1/couriers/overview` javobi:
```json
{ "metrics": { "onRoute": 4, "deliveredToday": 12, "returnedToday": 1, "cashOnHandTotalUzs": "3200000.00" },
  "couriers": [ { "id": "…", "name": "Aziz", "isActive": true, "botLinked": true,
                  "attendance": { "state": "AT_WORK", "firstAt": "2026-12-14T04:05:00Z" },
                  "onRouteCount": 2, "deliveredToday": 5, "returnedToday": 0, "cashOnHandUzs": "850000.00" } ] }
```
- Ro'yxatda faol kuryerlar; faol bo'lmagan kuryer faqat `onRouteCount > 0` yoki `cashOnHandUzs ≠ 0` bo'lsa chiqadi.
- `onRoute`, `deliveredToday`, `returnedToday` — `ctx.segment` bo'yicha (8.2.7). **`cashOnHand` esa segmentga qaramaydi**: kuryerning qo'lidagi haqiqiy pul dona va optom yetkazishlaridan birga yig'iladi. Kuryer kartasidagi pul shu sababli «bugungi yetkazgani»dan farq qilishi mumkin.
- `attendance` — 5-modul `getTodayAttendance(userIds, date?)` (`state`: `AT_WORK` | `LEFT` | `DAY_OFF` | `NOT_ARRIVED`; `firstAt`, `leftAt`, `lateMinutes` 5-modul javobidan). `botLinked` — 3-modul `isUserExternalConnected(userId)`.
- Hamma ko'rsatkich uchun **bitta** agregat so'rov: `Delivery GROUP BY courierId` + handover agregati. Kuryer yo'q bo'lsa `couriers: []` (frontend «qanday kuryer qo'shish» tushuntirishini ko'rsatadi).
- Kuryer kartasi bosilganda ochiladigan oylik sahifa — 5-modul («Xodimlar» kartasi) va u kuryer yetkazishlarini shu modulning WORKS manbasi (`registerPayrollSource`, ichida `getCourierEarnings`; 8.8.3) orqali oladi. Naqd va topshirilgan pullar ro'yxati: 8.5.2.

Servis funksiyasi: `getCouriersOverview(actor)`. Admin bo'lmagan xodimga 8.2.5 bo'yicha narx va ish haqi yashiriladi.

### 8.8.2. «🔧 Usta ishlari» yorlig'i (`masterWorks.read`, faqat admin)
| Yo'l | Ruxsat | Vazifasi |
|---|---|---|
| `GET /api/v1/masters/overview?month=` | `masterWorks.read` | Har usta: `{ id, name, todayCount, todaySumUzs, monthApprovedCount, monthApprovedSumUzs, pendingCount, pendingSumUzs }`. Faol usta bo'lmasa `masters: []` — yorliq ko'rsatilmaydi |
| `GET /api/v1/master-works?masterId=&date=&month=&status=&cursor=` | `masterWorks.read` | Ishlar jadvali (bugungi ishlar: vaqt, ish, summa) |
| `POST /api/v1/master-works` | `masterWorks.manage` | `{ masterId, serviceId?, title?, amountUzs?, workedAt }`: `serviceId` bo'lsa nom va narx avtomatik (summa o'zgartirilishi mumkin), bo'lmasa `title` + `amountUzs` majburiy |
| `POST /api/v1/master-works/:id/approve` | `masterWorks.manage` | 8.7.3 (3) |
| `DELETE /api/v1/master-works/:id` | `masterWorks.manage` | 8.7.3 (4) |
«💰 Oyligi» tugmasi 5-modul kartasiga olib boradi (`getMasterEarnings`).

### 8.8.3. 5-modul va jamlanmalar uchun servis interfeysi
```ts
getCourierEarnings(userId, month)        // 8.4.7
getMasterEarnings(userId, month)         // 8.7.5
getCourierDaySummary(userId, date)       // { deliveredCount, returnedCount, feeUzs, onRouteCount, cashOnHandUzs }  («Ketdim» javobi uchun)
getMasterDaySummary(userId, date)        // { worksCount, approvedSumUzs, pendingCount, pendingSumUzs }
getDailyDigest(date)                     // 19:30 jamlanma (5.8, 6.3)
countOnRoute()                           // 10:30 «Jamoa» jamlanmasi uchun: yo'ldagi yetkazishlar soni
```
`getDailyDigest(date) → { couriers: [{ userId, name, deliveredCount, returnedCount, feeUzs, cashOnHandUzs }], onRouteCount, masters: [{ userId, name, worksCount, approvedSumUzs, pendingCount }] }`. Bu modulda cron yo'q: jamlanma bo'limlarini 6-modul hisobot generatori oladi. Bo'limlarni 8-modul `registerReportSection` (S.2.11) bilan ro'yxatdan o'tkazadi: `daily_summary.couriers` (`getDailyDigest(date).couriers` va `onRouteCount`), `daily_summary.masters` (`getDailyDigest(date).masters`), `team_digest.couriersOnRoad` (`countOnRoute()`). Provayder `({ date, segment?, userId? }) → unknown | null`, ma'lumot bo'lmasa `null`.

Oylik manbasi: `registerPayrollSource('WORKS', { getMonthWorks })` (S.2.12):
```ts
getMonthWorks({ userIds, month }) → Record<userId, { totalUzs, pendingUzs, pendingCount,
  items: [{ id, at, title, amountUzs, status, addedBy? }] }>
```
Kuryer uchun `totalUzs = feeTotalUzs` (`getCourierEarnings`), `pendingUzs = 0`, `items` — yopilgan yetkazishlar (`id = deliveryId`, `at = closedAt`, `title` — «#kod · mijoz», `status` — `DELIVERED` / `RETURNED`). Usta uchun `totalUzs = approvedSumUzs`, `pendingUzs` va `pendingCount` (`getMasterEarnings`), `addedBy` — ishni qo'shgan. O'zgarishda `payroll.work_changed { userId, month }` chiqadi (8.11).

---

# III. KROSS-KATALOG

## 8.9. Kross-katalog

Maqsad — mijoz aytgan raqam yoki mashina bo'yicha qaysi mahsulot (manbada tormoz kolodkasi) mos kelishini topish va 4-modul tovar bazasidagi tovar, narx va qoldiqni ko'rsatish.

### 8.9.1. Ma'lumot manbalari
| Manba | Jadval | Kim o'zgartiradi |
|---|---|---|
| **Zavod katalogi** (bir marta yuklangan jadval) | `CatalogFactoryRow` | Faqat import (`catalog.import`), qo'lda tahrirlanmaydi |
| **Bizning kartochkalar** | `CatalogCard` | `catalog.write`; o'chirish `catalog.delete` |
| **OE bog'lanishlari** («original raqam → kod») | `CatalogOeLink` | `catalog.write`; o'chirish `catalog.delete` |
| **Tovar bazasi** | 4-modul `Product` | Bu modul faqat o'qiydi |

Zavod qatorini «tahrirlash» — uning asosida **bizning kartochka** yaratish (8.9.5). Shu bilan zavod ma'lumoti o'zgarmaydi, import qayta ishlasa yo'qolmaydi.

### 8.9.2. Kod turlari — `CatalogCodeType` (sozlanadigan)
Manbadagi FMSI, MONAER, SP, XL kompaniyaga xos nomlar, shuning uchun kodga yozilmaydi. Har kod turi jadval qatori:
| Maydon | Ma'nosi |
|---|---|
| `key` | O'zgarmas kalit, `^[A-Z][A-Z0-9_]{1,15}$` (`FMSI`, `MONAER`). Yaratilgach o'zgarmaydi |
| `name` | Ko'rinadigan nom |
| `pattern?` | Normallashtirilgan qiymat uchun regex (`^D[0-9]{2,5}[A-Z]?$`). Bo'sh bo'lsa istalgan qiymat |
| `optionalPrefix?` | Qidirishda tushib qolishi mumkin bo'lgan bosh harf (FMSI uchun `D`: «1660» ham `D1660`ni topadi) |
| `isPrimary` | **Asosiy kod** turi (FMSI): kartochkaning kaliti, OE bog'lanishining nishoni. Faol turlar orasida **aynan bitta** |
| `position`, `isActive` | |

Doimiy (sozlanmaydigan) ikki guruh ham bor: **brend kodlari** (`brand` nomi + kod: Bendix, Kashiyama, NiBK, Brembo, TRW, Textar…) va **OE** (original raqamlar). Seed: umumiy `FMSI` (asosiy, `D` old qo'shimcha, pattern manbadagi: «D va 2–5 raqam, oxirida harf bo'lishi mumkin»). Birinchi mijoz seed'i qo'shimcha `MONAER`, `SP`, `XL` turlarini yaratadi (kodda emas, seed ma'lumotida).

API: `GET /api/v1/catalog/code-types` (`catalog.read`); `PUT /api/v1/catalog/code-types` (`settings.manage`) — butun ro'yxat, bitta tranzaksiya. Qoidalar: ro'yxatdan olib tashlangan tur (yoki `pattern`i o'zgargan tur) ma'lumotda ishlatilgan bo'lsa, o'chirib bo'lmaydi → `409 CATALOG_CODE_TYPE_IN_USE` (`isActive = false` qilish mumkin); `isPrimary` aynan bittaga → aks holda `400 CATALOG_PRIMARY_TYPE_INVALID`.

### 8.9.3. Kodni normallashtirish — `normalizeCode(s)`
`packages/shared/catalog.ts`da, 4-modul ham `Product.catalogNormalized` uchun **xuddi shu** funksiyani ishlatadi (aks holda qidiruv mos kelmaydi). Qadamlar: `NFKC` → katta harf → kirill o'xshash harflarni lotinga (`А В Е К М Н О Р С Т Х` → `A B E K M H O P C T X`) → `[A-Z0-9]` dan boshqa hamma belgi (bo'shliq, tire, nuqta, `/`) olib tashlanadi. Masalan `d-1660`, `D 1660`, `Д1660` → `D1660`; `58101-1MA00` → `581011MA00`. `digits(s)` — normallashtirilgan qiymatdagi faqat raqamlar.

### 8.9.4. Zavod katalogi
`CatalogFactoryRow`: `vehicleOriginal` (marka va model, xitoycha bo'lishi mumkin), `vehicleLatin` (lotincha), `positionCode` (`Old` / `Orqa` / `Ruchnoy`, 8.14 `catalog.positions`), chizma rasmi, kodlar (`CatalogCode`, har kod turi uchun), `rowHash`.

**Import** — `POST /api/v1/catalog/factory/import` (`catalog.import`, multipart: CSV UTF-8 yoki XLSX, ≤ 35 MB, manba 03: «hujjat/kataloglar 35 MB»). Tana: `mode = UPSERT | REPLACE`.
- Ustunlar: `vehicle`, `position`, va har faol kod turi `key` bilan (`FMSI`, `MONAER`…). Bosh qatordagi noma'lum ustun hisobotga ogohlantirish bo'lib tushadi.
- Fayl **navbat ishi** (`catalog.import`, BullMQ) bilan qayta ishlanadi, so'rov darhol `202 { jobId }` qaytaradi. `GET /api/v1/catalog/factory/import/:jobId` → `{ status, total, created, updated, skipped, errors: [{ row, message }] (50 tagacha) }`.
- **Takror yuklash dublikat yaratmasligi** uchun qator kaliti `rowHash = sha1(vehicleOriginal | positionCode | hamma kod normalari)`; `UNIQUE (rowHash)`. `UPSERT` mavjudni yangilaydi (rasm va tarjima saqlanadi), `REPLACE` faylda bo'lmagan qatorlarni yumshoq o'chiradi (`isDeleted`). Kartochka asoslangan qator o'chsa, kartochka qoladi (`basedOnFactoryRowId` `null` bo'ladi).
- Kod qiymati `pattern`ga mos kelmasa qator xatoga tushadi (qolganlari yuklanadi).
- Mashina nomida xitoycha belgi (`[㐀-鿿]`) bo'lmasa `vehicleLatin` kirill→lotin o'girish bilan darhol to'ldiriladi. Bo'lsa — 8.9.11 dagi tarjima.

**Chizma rasmlari.** `POST /api/v1/catalog/factory/drawings` (`catalog.import`, multipart, bir so'rovda ≤ 50 fayl, har biri ≤ 6 MB). Fayl nomining kengaytmasiz qismi `normalizeCode` dan o'tkazilib, **asosiy kod** shu bo'lgan hamma zavod qatoriga biriktiriladi (`D1660.png` → FMSI `D1660` li qatorlar). Natija: `{ attached, unmatched: [fayl nomlari] }`. Fayllar 8.9.12 qoidasi bilan saqlanadi (`CATALOG_IMAGE`, `PUBLIC`).

`GET /api/v1/catalog/stats` (`catalog.read`): `{ factoryRows, cards, oeLinks, translation: { done, total }, importedAt }`. `factoryRows = 0` bo'lsa qidiruv `meta.factoryLoaded = false` qaytaradi (frontend «Katalog hali serverga yuklanmagan»). Natija Redis'da 60 soniya keshlanadi, yozuvda bekor qilinadi.

### 8.9.5. Bizning kartochka — `CatalogCard`
| Maydon | Qoida |
|---|---|
| `codes` | Standart tur kodlari `[{ type, value }]`, jami ≤ 10. Har qiymat tur `pattern`iga mos (`400 CATALOG_CODE_INVALID`, `details.type`) |
| `brandCodes` | `[{ brand, code }]`, ≤ 30 (brend 1–50, kod 1–60). Brend nomi `trim`, katta-kichik harf saqlanadi |
| `oeNumbers` | ≤ 50, har biri `normalizeCode` dan keyin kamida 4 belgi |
| `vehicles` | Mos mashinalar, teg-satrlar (1–100), ≤ 200, takrorsiz (normallashtirilgan holda) |
| `positionCode?` | `catalog.positions` ichidan |
| `note?` | ≤ 300 |
| `imageIds` | ≤ 12, tartib bilan, birinchisi asosiy |
| `basedOnFactoryRowId?` | Qaysi zavod qatoriga asoslangan |
| `createdById`, `createdAt`, `updatedById`, `updatedAt`, `version` | |

**Saqlash sharti:** kamida bitta **asosiy tur kodi** (FMSI) **yoki** kamida bitta brend kodi. Aks holda `400 CATALOG_CARD_NEEDS_CODE`.

**Zavod qatorini almashtirish.** `basedOnFactoryRowId` berilgan kartochka shu zavod qatorining **o'rnini egallaydi**: qidiruvda zavod qatori alohida chiqmaydi, o'rniga kartochka chiqadi. Bir zavod qatoriga o'chirilmagan kartochkalardan faqat bittasi asoslanishi mumkin (`UNIQUE (basedOnFactoryRowId) WHERE deletedAt IS NULL`) → boshqasi `409 CATALOG_ROW_ALREADY_BASED` (`details.cardId`). Kartochka o'chirilsa, zavod qatori qaytadi. Zavod chizma rasmi kartochkada qoladi (kartochkada rasm yo'q bo'lsa asoslangan qatorning rasmi ko'rsatiladi).

**Dublikat ogohlantirishi.** Boshqa o'chirilmagan kartochkada shu asosiy kod bo'lsa, saqlash to'xtatilmaydi, lekin javobda `warnings: [{ code: "CATALOG_CARD_DUPLICATE_CODE", cardId }]` keladi (manbada bu cheklov yo'q).

**Qidiruv matni.** `searchText` = mashinalar + brend kodlari + kod qiymatlari + izoh, kichik harf va kirill→lotin (1.13.2 funksiyasi), xizmat tomonidan yozuv o'zgarganda qayta hisoblanadi.

API:
| Yo'l | Ruxsat | Vazifasi |
|---|---|---|
| `POST /api/v1/catalog/cards` | `catalog.write` | `201` |
| `GET /api/v1/catalog/cards/:id` | `catalog.read` | Kartochka + rasmlar + 1C tovarlari (8.9.8) |
| `PATCH /api/v1/catalog/cards/:id` | `catalog.write` | `version` bilan (A.5.4), `409 CONFLICT` |
| `DELETE /api/v1/catalog/cards/:id` | `catalog.delete` | Yumshoq; faqat admin |
| `GET /api/v1/catalog/factory/:id` | `catalog.read` | Zavod qatori + 1C tovarlari |
| `GET /api/v1/catalog/brands?q=` | `catalog.read` | Brend nomi takliflari (kartochkalar va 4-modul brendlaridan), 5 daqiqa kesh |
| `GET /api/v1/catalog/vehicle-suggestions?q=` | `catalog.read` | Mashina nomi takliflari: zavod `vehicleLatin`, kartochka mashinalari, 4-modul tovarlaridagi mashinalar (`productLookup.vehicleNames`), kamida 2 belgi, ≤ 20 |
| `GET /api/v1/catalog/positions` | `catalog.read` | `catalog.positions` |
Hodisalar: `catalog.card_created`, `catalog.card_updated`, `catalog.card_deleted`. Audit: `catalog.card.create|update|delete`.

### 8.9.6. OE bog'lanishlari — `CatalogOeLink`
Katalogda yo'q OE raqam uchun xodim «bu raqam = qaysi kod» deb bog'laydi.
| Maydon | Qoida |
|---|---|
| `oeValue`, `oeNorm` | OE raqam; `oeNorm` kamida 4 belgi (`400 CATALOG_OE_TOO_SHORT`) |
| `targetKind` | `STANDARD` (kod turi bo'yicha) yoki `BRAND` |
| `targetTypeKey?` | `STANDARD` uchun faol kod turi (`FMSI`, `MONAER`…) |
| `targetBrand?` | `BRAND` uchun brend nomi (majburiy) |
| `targetValue`, `targetNorm` | Nishon kod |
| `vehicleNote?` | ≤ 80 |
| `createdById`, `createdAt` | «Kim kiritgan» |

Bitta OE raqamga bir necha xil nishon bog'lash mumkin; aynan bir xil juftlik takror bo'lsa `409 CATALOG_OE_LINK_EXISTS`. Noyoblik: `UNIQUE (oeNorm, targetKind, coalesce(targetTypeKey,''), lower(coalesce(targetBrand,'')), targetNorm)` (migratsiyada SQL).
- `POST /api/v1/catalog/oe-links` (`catalog.write`) — yaratish.
- `DELETE /api/v1/catalog/oe-links/:id` (`catalog.delete`, faqat admin). Manbada «kod bo'sh yuborilsa bog'lanish o'chadi» edi: bu tasodifan bo'sh maydon yuborib o'chirib yuborishga olib keladi, shuning uchun o'chirish alohida `DELETE` yo'li.
- Shu paytdan boshlab shu OE qidirilsa, u darhol eng yuqori darajada chiqadi (8.9.7).

`GET /api/v1/catalog/oe?q=&source=CARD|LINK|PRODUCT&cursor=&limit=` (`catalog.read`) — «OE raqamlar» ro'yxati. `source` majburiy (uch manba bitta kursorda aralashtirilmaydi):
- `CARD` — kartochkalardagi OE raqamlar (qatorda kartochkaning kodlari va mashinalari);
- `LINK` — qo'lda bog'langanlar (nishon kodlar, mashina izohi, kim kiritgani);
- `PRODUCT` — 4-modul tovarlari orasida katalog kodi tizimda (hech bir kod yoki OE bilan) uchramaydigan va ≥ 5 belgili raqamlar (`productLookup.listUnlinked`); qatorda «omborda N / qolmagan».
`q` — OE, kod yoki mashina bo'yicha. Har qatorda 🔎 uchun `oeNorm` qaytadi.

### 8.9.7. Qidiruv — `GET /api/v1/catalog/search?q=` (`catalog.read`)
Bitta qidiruv qatori. Frontend yozish to'xtagach ~300 ms da yuboradi. `q` kamida 2 belgi. Katta-kichik harf, bo'shliq, tire, nuqta e'tiborga olinmaydi (8.9.3).

**Muvofiqlik darajalari** (kichik raqam — yuqori). Har nomzod (kartochka, zavod qatori) uchun eng yaxshi daraja olinadi. `q` → `nq = normalizeCode(q)`, `dq = digits(nq)`, `tokens` = `q` ni bo'shliq bo'yicha so'zlarga bo'lish.
| № | Daraja | Shart |
|---|---|---|
| 1 | **OE** | `nq` qandaydir OE raqamga teng: kartochkaning `oeNumbers`ida yoki `CatalogOeLink.oeNorm`da. Bog'lanishda: nishon kodi (`targetTypeKey`/`targetBrand` + `targetNorm`) bo'lgan hamma kartochka va zavod qatori |
| 2 | **Aynan kod** | Standart tur yoki brend kodining `norm = nq`; yoki `nq` faqat raqamdan iborat va tur `optionalPrefix` ga ega bo'lsa, `norm = prefix + nq` |
| 3 | **Raqamli qism** | `dq` kamida 3 raqam va standart tur kodining `digits = dq` |
| 4 | **Kod boshi** | `nq` kamida 3 belgi va kodning `norm LIKE nq || '%'` |
| 5 | **So'zlar** | Hamma `tokens` (har biri kamida 2 belgi) nomzod `searchText`ida bor; yoki (zavod qatori/kartochka kodlariga bog'langan) 4-modul tovarlarining mos mashinalar ro'yxatida bor (`productLookup.searchByVehicleWords`) |

**Guruhlar va limitlar** (doimiy, `CATALOG_LIMITS`): zavod katalogi ≤ **80**, bizning kartochkalar ≤ **40**, 1C tovarlari ≤ **40**. Guruh ichida: daraja, so'ng yangilanish vaqti, so'ng `id`.

**Almashtirish qoidasi.** Zavod qatoriga asoslangan kartochka bor bo'lsa (8.9.5), natijada zavod qatori o'rniga kartochka chiqadi (kartochka o'zi mos kelmagan bo'lsa ham). Natijadagi kartochkaning asosiy kodi bo'yicha qolgan (almashtirilmagan) zavod qatorlari ham zavod guruhiga qo'shiladi.

**1C tovarlari guruhi.** Natijadagi kartochka va zavod qatorlari kodlari bo'yicha topilganlar o'sha qatorning `products` ichida (8.9.8). Alohida «🗂 1C tovarlari» guruhi — so'rovga to'g'ridan-to'g'ri mos keladigan (katalog raqami `nq` ga teng yoki boshlanadigan, yoki so'zlar mos), lekin **katalogdagi hech bir kod/OE bilan bog'lanmagan** tovarlar (masalan C-kodlar, OE kodli tovarlar): `productLookup.searchUnlinked(...)`.

**VIN.** `nq` 17 belgi va `^[A-HJ-NPR-Z0-9]{17}$` bo'lsa, bu VIN deb tushuniladi: javobda `vin: { value, hint: "CATALOG_VIN_HINT", clients: [{ id, name }] }` (`ClientVehicle.vin` bo'yicha shu segmentdagi mijozlar, 1-modul servisi `findClientsByVin`). Frontend VIN'ni nusxalaydi va «tashqi katalogda OE raqamni oling» yo'l-yo'rig'ini ko'rsatadi. Daraja 1–5 qidiruvi baribir bajariladi.

**«Bu raqam katalogda yo'q».** Hech narsa topilmasa va so'rov bitta so'zdan iborat, `nq` kamida 5 belgi va kamida 3 raqamli bo'lsa (OE raqamga o'xshaydi), javobda `notFound: { suggestAddOe: true, externalLookups: [{ key, name, url }] }` bo'ladi. `url` — `catalog.externalLookups` dagi shablonning `{code}` o'rniga `nq` qo'yilgani (manbadagi tashqi katalog sayti — kompaniyaga xos, seed `[]`). Frontend «Katalogga qo'shish» (8.9.5 yoki 8.9.6) va «🔎» tugmasini ko'rsatadi.

**Javob:**
```json
{ "meta": { "query": "d1660", "normalized": "D1660", "factoryLoaded": true,
            "counts": { "cards": 2, "factory": 5, "products": 1 },
            "totals": { "factoryRows": 18432, "cards": 640 },
            "translation": { "done": 17900, "total": 18432 } },
  "oeHits": [ { "oe": "58101-1MA00", "target": { "typeKey": "FMSI", "value": "D1660" }, "createdBy": { "id": "…", "name": "Ali" } } ],
  "cards":   [ { "id": "…", "level": 2, "codes": [], "brandCodes": [], "oeNumbers": [], "vehicles": [], "positionCode": "FRONT",
                 "note": null, "images": [ { "url": "…", "thumbUrl": "…" } ], "basedOn": null,
                 "createdBy": { "id": "…", "name": "…" }, "createdAt": "…", "products": [ /* ProductBrief */ ] } ],
  "factory": [ { "id": "…", "level": 2, "vehicleOriginal": "…", "vehicleLatin": "…", "positionCode": "FRONT",
                 "codes": [ { "type": "FMSI", "value": "D1660" } ], "drawing": { "url": "…", "thumbUrl": "…" }, "products": [] } ],
  "products": [ /* ProductBrief: katalogga bog'lanmagan 1C tovarlari */ ],
  "vin": null, "notFound": null }
```
`meta.translation` — hali o'girilmagan mashina nomlari jarayoni (manba: «N/M»).

**Kod (xodim qidirayotgan paytdagi tezlik).** Nomzodlar bitta SQL bilan olinadi (`CatalogCode` bo'yicha daraja 1–4 `UNION ALL`, daraja 5 `searchText` trigram), keyin natijadagi barcha nishon kodlari bilan **bitta** `productLookup.findByNorms` chaqiruvi (N+1 yo'q).

### 8.9.8. Tovar bazasi bilan solishtirish
Kartochka va zavod qatorining har kodi (standart, brend, OE va OE-bog'lanish nishonlari) `normalizeCode` dan o'tadi; 4-modul `Product.catalogNormalized` shu kodlardan biriga teng bo'lsa, tovar «mos» hisoblanadi. Natijadagi hamma qatorlarning kodlari yig'ilib, bitta so'rov bilan tovarlar olinadi, keyin qatorlarga taqsimlanadi.

`ProductBrief` (4-modul qaytaradi, bu modul o'zgartirmaydi): `{ id, catalogNumber, brand, name, batch, vehicles (4 tagacha), imageUrl, priceUzs, oldPriceUzs?, discountPercent?, priceUsd? (optom), stock: { available, total, byWarehouse[] }, inStock }`. Narx va qoldiq ko'rinishi 4-modul 8.3 qoidasi bilan: `ctx.segment` va `products.costPrice` ruxsatiga qarab (tannarx bu modul orqali hech qachon chiqmaydi). Yashirin (`hidden`) tovar hech qachon qaytmaydi. Tovar topilmasa frontend «1C da bu kod bo'yicha tovar yo'q» ko'rsatadi (`products: []`).

### 8.9.9. Mijoz uchun tayyor matn
`POST /api/v1/catalog/client-text` (`catalog.read`) tana: `{ clientId, kind: "CARD" | "FACTORY", id, code: { type?, brand?, value } }` → `{ text, locale }`. Matn `catalog.clientTextTemplates[locale]` shablonidan olinadi (`locale` = mijozning tili, 1.4.1), o'zgaruvchilar: `{codeType}`, `{code}`, `{position}`, `{vehicle}`, `{price}`, `{stockLine}` (`stockLineYes` yoki `stockLineNo`, tovar bor-yo'qligiga qarab). Server hech narsa yubormaydi: matn chat yozish maydoniga tushadi, xodim ko'rib yuboradi (manbadagidek). Ishlatilgan tovar narxi shu xodim ko'ra oladigan narx.

### 8.9.10. «📚 Barcha ma'lumotlar»
`GET /api/v1/catalog/rows?kind=FACTORY|CARD|PRODUCT|OE_LINK&q=&positionCode=&cursor=&limit=` (`catalog.read`). Bitta turdagi qatorlar kursor bilan; `q` 8.9.7 dagi 1–5 darajalar bilan mos qatorlarni topadi (guruh limitlarisiz, daraja bo'yicha tartib). Turlarni bitta kursorda aralashtirish o'rniga xodim turni tanlaydi («turini tanlab ko'rish mumkin»). `PRODUCT` — `productLookup.search`.

### 8.9.11. AI va xitoycha nomlar (`lib/ai` orqali; amalga oshirish — 9-modul)
**AI bilan to'ldirish** (matn yoki skrinshot):
- `POST /api/v1/catalog/ai-extract` (`catalog.ai`), tana `{ text }` yoki rasm (multipart, ≤ 6 MB, webp/jpg/png). Natija **qoralama**: `{ primaryCodes[], otherCodes[], oeNumbers[], manufacturers[], brandCodes: [{ brand, code }] }`; bazaga yozilmaydi, xodim maydonlarda tekshirib, 8.9.5 bilan saqlaydi.
- `getAiProvider()?.run('CATALOG_IMPORT', { text?, image? }, { actor, priority: 'INTERACTIVE' })` (`lib/ai`, S.2.10; amalga oshirish — 9-modul, Claude). `getAiProvider()` `null` bo'lsa yoki `isEnabled('CATALOG_IMPORT')` `false` bo'lsa → `503 CATALOG_AI_UNAVAILABLE`.
- **Soatlik limit** (manba 2.4: matn 60, rasm 150, har xodimga 1 soatda): Redis sorted set bilan **sirpanuvchi** oyna (`lim:catalogAi:{text|image}:{userId}`), qiymatlar `Setting ai.limits.catalog`dan (`{ textPerHour: 60, imagePerHour: 150 }`; kalit egasi 9-modul, S.6). Oshsa `429 AI_LIMIT_EXCEEDED`, `details: { kind, limit, retryAfterSec }`. Limit hamma xodimga (adminga ham) qo'llanadi; admin sozlamani o'zgartirib oshira oladi. Muvaffaqiyatsiz (AI xatosi) chaqiruv limitga sanalmaydi. Yordamchi `consumeHourlyLimit(key, userId, max)` umumiy `lib/` da (9-modul AI va ovoz limitlari uchun ham ishlatadi).

**Xitoycha mashina nomlarini o'girish:**
- `CatalogVehicleName { original (noyob), latin?, attempts, translatedAt? }`: **noyob** nomlar bir marta o'giriladi (zavod katalogida bir mashina yuzlab qatorda takrorlanadi).
- Worker ishi `catalog.translate`: import tugagach 20 soniyadan keyin va har 15 daqiqada. `latin IS NULL AND attempts < 5` bo'lgan nomlardan 50 tadan olib, `getAiProvider()?.run('CAR_NAME_TRANSLATE', { names }, { actor: { type: 'SYSTEM' }, priority: 'BACKGROUND' })` ga beradi; natija `{ original, latin }[]`. Natija `CatalogVehicleName.latin` ga va shu nomli hamma qatorning `vehicleLatin`i va `searchText`iga yoziladi. `getAiProvider()` `null` bo'lsa ish hech narsa qilmaydi (xato emas). Xato bo'lsa `attempts++`.
- Jarayon: `GET /api/v1/catalog/stats` → `translation { done, total }` (noyob nomlar bo'yicha emas, qatorlar bo'yicha hisoblanadi).

### 8.9.12. Rasmlar
- `POST /api/v1/catalog/images` (`catalog.write`, multipart, 1 fayl): faqat webp/jpg/png (kengaytma emas, fayl boshidagi belgilar bo'yicha tekshiriladi), ≤ **6 MB** (brauzer siqib yuboradi, server baribir tekshiradi). Server rasmni qayta kodlaydi (`sharp`: EXIF olib tashlanadi, katta versiya eni ≤ 1600 px va 320 px miniatyura, webp). Ikkala versiya 2-modul `files` servisi bilan saqlanadi: `createFileFromStream({ purpose: 'CATALOG_IMAGE', visibility: 'PUBLIC', maxBytes: 6 MB, allowedMimes: ['image/webp', 'image/jpeg', 'image/png'], actor })` (katta versiya — `CatalogImage.fileId`, miniatyura — `thumbFileId`; S.2.4) va darhol `attachFile(fileId, { ownerType: 'CatalogImage', ownerId })` bilan biriktiriladi (aks holda 2-modul biriktirilmagan faylni 24 soatda o'chiradi). Javob `{ id, url, thumbUrl }`: `id` — `CatalogImage.id`, `url = publicFileUrl(fileId)`, `thumbUrl = publicFileUrl(thumbFileId)`.
- Rasm avval kartochkasiz yuklanadi; kartochkaga `imageIds` bilan biriktiriladi (≤ 12). Biriktirilmagan `CatalogImage` (`cardId` ham, `factoryRowId` ham yo'q, `createdAt` 24 soatdan eski) va uning ikkala fayli (`deleteFile`) 7-modul tozalash registri orqali o'chiriladi: `registerCleanupJob({ key: '8.catalog.images', module: 8, everyHours: 24, description })`, natija `cleanupReport` (S.2.9).
- Kartochkadan olib tashlangan rasm ham shu tartibda tozalanadi.
- Ro'yxatlarda faqat `thumbUrl` ishlatiladi (A.7).

### 8.9.13. Indekslar va tezlik
- `CatalogCode`: `(norm text_pattern_ops)` (kod boshi), `(norm)`, `(digits)`, `(cardId)`, `(factoryRowId)`, `(typeKey, norm)`.
- `CatalogFactoryRow.searchText`, `CatalogCard.searchText`: `pg_trgm` GIN (1.13.2 dagi kengaytma).
- `CatalogOeLink (oeNorm)`, `(targetNorm)`.
- `CatalogFactoryRow (rowHash)` noyob; `(isDeleted)`.
- `Product.catalogNormalized` indeksi — 4-modul zimmasida.

### 8.9.14. Yangi sozlamalar va ruxsatlar — 8.13, 8.14.

---

# IV. MOBIL DO'KON

## 8.10. Mijozlar uchun mobil do'kon (test holatida)

Telefonda brauzerda ochiladigan, ilova kabi o'rnatsa bo'ladigan sayt (PWA; frontend 12-faylda). Manbada to'xtatilgan va sinov rejimida. Shuning uchun:
- `Setting shop.enabled` **standart `false`**. O'chiq bo'lsa `/api/v1/shop/*` hamma yo'li `404 SHOP_DISABLED` qaytaradi (mijoz yo'llaridan faqat `GET /api/v1/shop/config` `{ enabled: false }` bilan ishlaydi).
- `Setting shop.testMode` standart `true`: shu paytda yaratilgan buyurtmalar `isTest = true` bilan belgilanadi («sinov») va 4-modul ularni analitika, ulush va oylik hisobiga kiritmasligi kerak (8.12).
- Mijoz yo'llari `/api/v1/shop/...` ostida, **xodim `auth` middleware'idan alohida** `shopAuth` ishlatadi (alohida JWT `aud: "shop"`, alohida cookie va jadval). Xodim tokeni bu yo'llarda ishlamaydi, mijoz tokeni xodim yo'llarida ishlamaydi. CORS — `.env SHOP_ORIGIN` (A.6).
- Mijoz javoblarida faqat shu mijozga tegishli ma'lumot qaytadi; tannarx, mas'ul xodim, ichki izoh, boshqa mijozlar hech qachon chiqmaydi.

### 8.10.1. Hisob — `ShopAccount`
`id`, `clientId` (noyob, 1-modul `Client`), `kind` (`RETAIL`/`WHOLESALE`), `login?` (noyob, faqat optom), `passwordHash?`, `isBlocked`, `tokenVersion`, `address?` (≤ 300), `lastLoginAt`, `createdAt`.
- **Dona** hisob telefon bo'yicha o'zi yaratiladi (8.10.2).
- **Optom** hisobni **admin** mijoz kartasida beradi (`shop.manage`):
  - `PUT /api/v1/clients/:id/shop-account` tana `{ login, password?, isBlocked? }` — faqat `WHOLESALE` segmentdagi mijoz uchun (aks holda `400 SHOP_ACCOUNT_SEGMENT_INVALID`). Login 0.5.2 qoidasi bilan normallashtiriladi, noyob (`409 SHOP_LOGIN_TAKEN`). Parol 0.5.3 bo'yicha (8–128). Parol o'zgarsa yoki `isBlocked = true` bo'lsa, hisobning hamma sessiyasi yopiladi.
  - `GET /api/v1/clients/:id/shop-account` → `{ login, isBlocked, lastLoginAt }`; `DELETE` — hisobni o'chirish. Audit: `shop_account.upsert|delete`.

### 8.10.2. Kirish
**Dona mijoz: telefon + SMS kod.**
1. `POST /api/v1/shop/auth/otp/request` `{ phone, deviceId? }` → `204`. Telefon 1.4.2 bo'yicha normallashtiriladi. 4 xonali kod `crypto.randomInt` bilan, Redis'da **xesh** (HMAC-SHA256; kalit `ENCRYPTION_KEY` dan HKDF bilan olinadi, `info = "shop-otp"`, S.7; + telefon) sifatida 5 daqiqa saqlanadi; SMS `lib/sms` orqali ketadi: `sms.sendAutomated('SHOP_OTP', { refId: <otp id>, phone, text })` (S.2.10; matn `shop.otpText`; `SHOP_OTP` chatga yozilmaydi, pul himoyasi limitlari `sms.limits` 9-modulda). Natija `SKIPPED` va `reason = 'NOT_CONNECTED'` (SMS xizmati ulanmagan) bo'lsa va `NODE_ENV ≠ production` bo'lsa kod logga yoziladi; productionda va boshqa `SKIPPED` sabablarida `503 SHOP_SMS_UNAVAILABLE`.
2. Limitlar (manba, `shop.otp`): bir raqamga **1 daqiqada 1**, **soatda 5** SMS; bir qurilmadan (IP va `deviceId` bo'yicha alohida hisoblagichlar) **soatda 20**. Oshsa `429 RATE_LIMITED` (`Retry-After`).
3. `POST /api/v1/shop/auth/otp/verify` `{ phone, code, name? }`. Kod 5 martadan ko'p noto'g'ri kiritilsa (`maxWrong`), kod bekor bo'ladi va qayta yuborish kerak → `400 SHOP_OTP_INVALID` / `429 SHOP_OTP_LOCKED`. Kod to'g'ri, lekin bu telefonli hisob hali yo'q bo'lsa va `name` berilmagan bo'lsa → `409 SHOP_NAME_REQUIRED`: **kod sarflanmaydi**, mijoz ismini yozib o'sha kod bilan qayta yuboradi (SMS qayta yubormaslik uchun). Kod to'g'ri bo'lsa sarflanadi (bir marta ishlaydi).
4. Birinchi kirishda mijoz **avtomatik yaratiladi**: `ingestLead({ segment: 'RETAIL', leadSourceId: <«Ilovada yangi mijoz»>, channel: 'FORM', phones: [phone], name })` — natijada Mijozlar ro'yxatiga va «Yangi kelganlar»ga lid tushadi (1.8.1). Shu telefon bilan `RETAIL` segmentda mijoz bor bo'lsa, o'sha mijozga ulanadi (yangisi yaratilmaydi, 1.4.2).
5. Javob: `{ accessToken, expiresIn, account: { id, kind, name, phone } }` + `srt` cookie (8.10.8).

**Optom mijoz: login + parol.** `POST /api/v1/shop/auth/login` `{ login, password }`. Limit — `shop.wholesaleLoginLimit` (standart 15 daqiqada 10 urinish), kalit IP + login. Xato — doim `401 SHOP_INVALID_CREDENTIALS` (login yo'q yoki parol noto'g'ri). Parol to'g'ri, lekin `isBlocked` bo'lsa → `403 SHOP_ACCOUNT_BLOCKED` (kirish yo'q).

Qolgan: `POST /api/v1/shop/auth/refresh` (cookie, rotatsiya 0.6.8 qoidasi bilan), `POST /api/v1/shop/auth/logout`. Sessiya `ShopSession` jadvalida (`refreshTokenHash` xesh, `expiresAt = now + shop.sessionDays`, standart 30 kun). Access token 15 daqiqa.

**Lid manbalari.** Do'kon lidlari uchun `LeadSource` (`type = MOBILE_APP`, segmentga bittadan, nomi `shop.leadNames.signup` va `shop.leadNames.order`) topiladi yoki birinchi kerak bo'lganda yaratiladi (`ensureShopLeadSource(segment, purpose)` — 8-modul ichida, yaratish 1-modul `createLeadSource(input, actor, opts)` bilan; nom va segment bo'yicha noyob). Manba nomlari xodimlarga ko'rinadi, shuning uchun sozlamadan.

### 8.10.3. Katalog (mehmon ham ko'ra oladi)
Manba — 4-modul `Product` (Ombor dasturi loyihaga kirmaydi). Hamma ma'lumot `productLookup` shop metodlaridan keladi (8.12); yashirin tovarlar chiqmaydi.
| Yo'l | Vazifasi |
|---|---|
| `GET /api/v1/shop/config` | Ochiq: `{ enabled, testMode, companyName, logoUrl, contacts, deliveryMethods, stockLabels, currency }` |
| `GET /api/v1/shop/home` | `{ banners, featured (rasmli tovarlardan ≤ 8, `shop.featuredCount`), types, contacts }` |
| `GET /api/v1/shop/vehicles` | «Mashinangizni tanlang»: marka → model daraxti |
| `GET /api/v1/shop/products?q=&vehicle=&type=&brand=&quality=&cursor=&limit=` | Qidiruv va filtr. `q` dagi **hamma so'z** tovar kodi, nomi yoki mashina nomlarida bo'lishi shart. Kursor bilan «Yana ko'rsatish» (≤ 40) |
| `GET /api/v1/shop/products/:id` | Rasm, katalog raqami, mos mashinalar, brend, partiya, ishlab chiqarilgan joyi, tavsif, narx, qoldiq |
| `GET /api/v1/shop/banners` | Faol reklama bannerlari |
Mehmon va dona mijozga: narx **so'mda**, `shop.priceRoundTo` (100) so'mga yaxlitlanadi; chegirma bo'lsa eski narx chizilgan; qoldiq **so'z bilan**: `IN_STOCK` (`shop.stockLabels.lowMax`dan ko'p, standart 3 dan ko'p), `LOW` (1–3), `ON_ORDER` (0) — son chiqmaydi. **Optom mijozga:** narx **dollarda** (so'mdagi taxminiy qiymati joriy kurs bo'yicha, `fx.getCurrentRate()`), qoldiq aniq soni; narx turi 4-modul qoidasi bilan (mijozning narx turi → optom narx → chakana). Kesh: ro'yxat javoblariga `Cache-Control: public, max-age=60` (manba: katalog har 60 soniyada yangilanadi) va `ETag`; avtorizatsiyalangan (optom) javoblar `private`.

**Bannerlar** — `ShopBanner { id, imageFileId, title?, query?, position, isActive }` (javobda `imageUrl = publicFileUrl(imageFileId)`); bosilsa `query` bilan qidiruv ochiladi. Admin: `GET/POST /api/v1/shop/admin/banners`, `PATCH/DELETE /api/v1/shop/admin/banners/:id` (`shop.manage`); rasm yuklash `POST /api/v1/shop/admin/banners/image` (≤ **3 MB**, JPG/PNG/WEBP, 8.2.6: `purpose: 'SHOP_BANNER'`, `visibility: 'PUBLIC'`).

### 8.10.4. Savatcha
Mehmon savatchasi qurilmada (frontend) turadi. Kirgan mijozniki serverda: `ShopCart { accountId, items: [{ productId, qty }], updatedAt }`.
- `GET /api/v1/shop/cart` — savatcha, har qator uchun **joriy** narx, qoldiq belgisi va jami (ko'rsatish uchun; narx buyurtmada qayta qotiriladi).
- `PUT /api/v1/shop/cart` — butun ro'yxatni almashtiradi (kirgandan keyin mehmon savatchasini shu bilan qo'shish). `qty` 1–999, takror `productId` yig'iladi, ≤ 100 qator. Yo'q yoki yashirin tovar tashlab yuboriladi.
- Qoldiq tekshiruvi **yo'q**: qoldiq 0 bo'lsa «Buyurtmaga» deb buyurtma beriladi (manba).

### 8.10.5. Buyurtma — `POST /api/v1/shop/orders`
Sarlavha `Idempotency-Key` majburiy (takror bosish ikkinchi buyurtma ochmasin; `UNIQUE (accountId, idempotencyKey)`, takror bo'lsa birinchi javob qaytadi). Tana: `{ delivery: { method, address? }, comment? (≤ 500) }`. Buyurtma tarkibi serverdagi savatchadan olinadi.
- `delivery.method` — `shop.deliveryMethods` kodi. Manbada: `PICKUP` (do'kondan olib ketish), `CITY` (shahar bo'ylab yetkazish), `REGION` (viloyatga pochta). Usul `requiresAddress` bo'lsa `address` majburiy (`400 SHOP_ADDRESS_REQUIRED`).
- Limit: soatiga **10** buyurtma (`shop.orderLimitPerHour`) → `429`.
- Savatcha bo'sh bo'lsa `400 SHOP_CART_EMPTY`.

Bitta tranzaksiyada:
1. Har qator uchun **shu paytdagi** narx (dona — so'm, optom — dollar va so'm, kurs nusxasi: `fx.getCurrentRate()`) hisoblanadi va `ShopOrder.items`ga **nusxa** qilib yoziladi.
2. 4-modul buyurtmasi yaratiladi: `orders.createExternal({ source: 'SHOP', externalKey: <ShopOrder.id>, clientId, segment, items, rate, isTest: shop.testMode, comment }, { type: 'SYSTEM' }, { tx })` (8.12).
3. `ShopOrder` yoziladi (`number` ketma-ket, ko'rinishi `shop.orderPrefix` + raqam), holati `NEW`.
4. Savatcha tozalanadi.
5. Tranzaksiyadan keyin: `ingestLead({ segment, leadSourceId: <«Ilovadan buyurtma»>, channel: 'FORM', phones: [phone], name, note: <buyurtma tarkibi va raqami> })` chaqiriladi. Mijozda faol murojaat bo'lsa shunga qo'shiladi (1.2.3); mas'ul bo'lsa taqsimot qoidalari 1.8 bo'yicha. 4-modul bitim summasini buyurtmaga tenglaydi.
6. Hodisa `shop.order_created` (8.11): tinglovchi xodimlarga `notify({ type: 'SHOP_ORDER_CREATED', userIds, data })` yuboradi (3-modul; `data`: buyurtma raqami, mijoz, tovarlar, summa, yetkazish usuli, «sinov» belgisi). Qabul qiluvchilar — dona buyurtmada admin va operatorlar (`shop.orders` + segment `RETAIL`), optomda admin va optom menejerlar.

Javob `201`: `{ id, number, status: "NEW", messageCode: "SHOP_ORDER_ACCEPTED" }` (matn: «Xodimimiz tez orada siz bilan bog'lanadi», frontend). Agar 5-qadam (lid) xato bersa, buyurtma bekor bo'lmaydi: xato logga yoziladi va qayta urinish `shop.order_created` ishida bajariladi (BullMQ, 5 marta).

**Holatlar** (mijozga ko'rinadigan kodlar): `NEW` Yangi → `CONFIRMED` Tasdiqlandi → `READY` Tayyor → `SHIPPED` Yuborildi → `COMPLETED` Yakunlandi; `CANCELLED` Bekor qilindi. Ombor dasturi yo'qligi uchun holatni xodim CRM'da o'zgartiradi (8.10.7); manba aniq o'tishlarni keltirmagan, shuning uchun:
| Joriy | Mumkin keyingi |
|---|---|
| `NEW` | `CONFIRMED`, `CANCELLED` |
| `CONFIRMED` | `READY`, `CANCELLED` |
| `READY` | `SHIPPED`, `COMPLETED`, `CANCELLED` |
| `SHIPPED` | `COMPLETED` |
Bundan tashqari 4-modulning «Mijozga berildi» hodisasi (`order.delivered`) shu buyurtmani avtomatik `COMPLETED` qiladi, 4-modulda bekor qilinsa (`order.cancelled`) — `CANCELLED`.

### 8.10.6. Mijoz kabineti
| Yo'l | Vazifasi |
|---|---|
| `GET /api/v1/shop/me` | `{ id, kind, name, phone, address, contactPhone }` (`contactPhone` = `shop.contacts.phone`) |
| `PATCH /api/v1/shop/me` | `{ name?, address? }` — ism 1-modul `updateClient` orqali `Client.name`ga yoziladi |
| `POST /api/v1/shop/me/phone/otp`, `POST /api/v1/shop/me/phone/verify` | Telefon almashtirish: yangi raqamga kod (8.10.2 limitlari), tasdiqlansa 1-modul `replaceClientPhones(clientId, phones[], actor, opts)` (1.14.2 qoidasi) bilan o'zgaradi; raqam boshqa kartada bo'lsa `409 CLIENT_PHONE_TAKEN` |
| `GET /api/v1/shop/orders` | Oxirgi **50** buyurtma: `{ id, number, createdAt, status, totalUzs, totalUsd?, items, delivery }` |
| `GET /api/v1/shop/orders/:id` | Bitta buyurtma (faqat o'ziniki, aks holda `404`) |
| `POST /api/v1/shop/orders/:id/cancel` | Faqat `NEW` holatida mijoz o'zi bekor qila oladi → `CANCELLED`, 4-modul buyurtmasi ham bekor qilinadi (`orders.cancel(orderId, { reason }, actor, opts)`). Boshqa holatda `409 SHOP_ORDER_CANNOT_CANCEL`, `details: { contactPhone }` (frontend «bekor qilish uchun qo'ng'iroq qiling» deydi) |
| `GET /api/v1/shop/balance` | **Faqat optom.** `{ balanceUzs, balanceUsd? }`: manfiy — qarz, musbat — ortiqcha to'lov (frontend «Qarz» yoki ortiqcha deb ko'rsatadi). Manba 4-modul `getClientBalance` |
| `GET /api/v1/shop/reconciliation?from=&to=` | **Faqat optom.** Akt sverka. Standart davr — shu oyning boshidan bugungacha. `{ from, to, openingBalanceUzs, rows: [{ date, docType: "OPENING" \| "PURCHASE" \| "RETURN" \| "PAYMENT", docNumber, amountUzs (plyus/minus), balanceUzs }], closingBalanceUzs }`. Davrda harakat bo'lmasa `rows: []` («Bu davrda harakat yo'q»). Davr ≤ 366 kun. Manba 4-modul `getReconciliation` |
Dona mijoz `balance` va `reconciliation` so'rasa `403 FORBIDDEN`. Keshbek — Ombor funksiyasi, bu loyihaga kirmaydi (8.18).
Mijoz kirmagan bo'lsa shop yo'llari `401 SHOP_AUTH_REQUIRED` qaytaradi (frontend «Buyurtmalaringizni ko'rish uchun kiring»).

### 8.10.7. Xodim tomoni (CRM)
| Yo'l | Ruxsat | Vazifasi |
|---|---|---|
| `GET /api/v1/shop/admin/orders?status=&q=&cursor=` | `shop.orders` | Do'kon buyurtmalari, `ctx.segment` bo'yicha. Qator: raqam, mijoz, summa, usul, holat, `isTest`, 4-modul buyurtmasi havolasi |
| `GET /api/v1/shop/admin/orders/:id` | `shop.orders` | Bitta buyurtma |
| `PATCH /api/v1/shop/admin/orders/:id/status` | `shop.orders` | `{ status, version }`, 8.10.5 jadvali bo'yicha, aks holda `409 SHOP_ORDER_INVALID_TRANSITION`. `CANCELLED` bo'lsa 4-modul buyurtmasi ham bekor qilinadi (`orders.cancel`). Audit `shop_order.status` |
| `/api/v1/shop/admin/banners…`, `/api/v1/clients/:id/shop-account` | `shop.manage` | 8.10.1, 8.10.3 |

### 8.10.8. Tokenlar va xavfsizlik
- Access token: JWT HS256, `aud: "shop"`, `sub` = `accountId`, `tv` = `tokenVersion`, 15 daqiqa; imzo kaliti `.env JWT_SHOP_SECRET` (xodim kalitidan boshqa).
- Refresh: tasodifiy 32 bayt, xeshi `ShopSession.refreshTokenHash`; cookie `srt`, `httpOnly; Secure; SameSite=Strict; Path=/api/v1/shop/auth`.
- Bloklangan hisobning sessiyalari yopiladi, `tokenVersion + 1`.
- `shopAuth` har so'rovda `tokenVersion` va `isBlocked`ni Redis keshidan tekshiradi (0.6.6 uslubida).
- Mijoz yozuvlari audit'ga `actorId = null`, `after.shopAccountId` bilan yoziladi.

---

## 8.11. Hodisalar

Hamma hodisa tranzaksiya commit'idan keyin yuboriladi (1.16.1). Socket xonasi — segment xonasi, kuryer hodisalari `admins` xonasiga ham (A.9).
| Hodisa | Payload | Kim tinglaydi |
|---|---|---|
| `delivery.created` | `{ deliveryId, orderId, clientId, courierId, createdById, notifyClient }` | 8 o'zi (async): mijozga «yo'lda» (`sendSystemMessage`) va kuryerga kartochka (`notifyUserExternal`); socket (4-modul buyurtma oynasi) |
| `delivery.delivered` | `{ deliveryId, orderId, clientId, courierId, createdById, cashToCollectUzs, cashCollectedUzs, shortfallUzs, feeUzs, notifyClient }` | 8 o'zi (async): mijozga «yetkazildi» (`sendSystemMessage`) va `notify(DELIVERY_DELIVERED` / `DELIVERY_DELIVERED_SHORT)`; socket |
| `delivery.returned` | `{ deliveryId, orderId, clientId, courierId, createdById, reasonCode, reasonText, feeUzs }` | 8 o'zi (async): `notify(DELIVERY_RETURNED)`; socket |
| `delivery.cancelled` | `{ deliveryId, orderId, courierId, cancelledById }` | 8 o'zi (async): kuryerga `notifyUserExternal`; socket |
| `delivery.updated` | `{ deliveryId, fields }` | socket (admin tuzatishi) |
| `courier.cash_received`, `courier.cash_handover_deleted` | `{ courierId, handoverId, amountUzs?, cashOnHandUzs }` | 8 o'zi (async): kuryerga `notifyUserExternal`; socket |
| `payroll.work_changed` | `{ userId, month }` | 5 (oylik keshi, async) |
| `master_work.created`, `master_work.approved`, `master_work.deleted` | `{ workId, masterId, status, amountUzs }` | 8 o'zi (async): `notify(MASTER_WORK_PENDING)` (`PENDING` bo'lsa); socket |
| `catalog.card_created`, `catalog.card_updated`, `catalog.card_deleted` | `{ cardId }` | socket (katalog keshi bekor) |
| `catalog.oe_link_created`, `catalog.oe_link_deleted` | `{ linkId, oeNorm }` | socket |
| `catalog.import_finished` | `{ jobId, status, created, updated }` | socket (`admins`), translate ishini ishga tushiradi |
| `shop.order_created` | `{ shopOrderId, orderId, clientId, segment, isTest }` | 8 o'zi (async): lid (qayta urinish) va `notify(SHOP_ORDER_CREATED)`; socket |
| `shop.order_status_changed` | `{ shopOrderId, from, to }` | socket |
| `shop.order_cancelled` | `{ shopOrderId, by: 'CUSTOMER' \| 'STAFF' }` | `notify(SHOP_ORDER_CANCELLED)`; socket |

Bu modul **tinglaydi**: `user.updated` / `user.deleted` (8.4.8), `order.delivered`, `order.cancelled` (4-modul, 8.10.5). `staff.activity` hodisasi yo'q: 5-modul `recordActivity` to'g'ridan-to'g'ri chaqiriladi (8.4.4, 8.7.5; S.10, 41-qaror).

## 8.12. Boshqa modullar bilan interfeyslar

Servis nomlari va imzolar shartnomadagi (S.3) bo'yicha. Bog'liqlik yo'nalishi S.1.3: 8-modul faqat oldin quriladigan modullar va `lib/` servislarini chaqiradi, 9-modulni **chaqirmaydi**; 9-modul bilan aloqa registr (`register*`) va hodisalar orqali.

**Bu modul beradi:**
| Kimga | Nima |
|---|---|
| 5-modul | `registerPayrollSource('WORKS', { getMonthWorks })` (S.2.12; ichida `getCourierEarnings`, `getMasterEarnings`, 8.8.3); hodisa `payroll.work_changed { userId, month }`. `staff.activity` hodisasi yo'q (8-modul 5-modul `recordActivity` ni o'zi chaqiradi) |
| 6-modul | `registerReportSection`: `daily_summary.couriers`, `daily_summary.masters`, `team_digest.couriersOnRoad` (`getDailyDigest`, `countOnRoute`; 8.8.3) |
| 7-modul | `registerCleanupJob({ key: '8.catalog.images', … })` (S.2.9) |
| 2-modul | `GET /master-services` (chatdagi «🔧»); `POST /catalog/client-text`; mijoz yozuvlari uchun `GET /deliveries?orderId=` |
| 4-modul | `normalizeCode(s)` (`packages/shared`); hodisalar `delivery.*`; buyurtma oynasidagi kuryer bloki 8.4.9 |
| 9-modul | Bot yadro funksiyalari: 8.6, 8.7.4, `getCouriersOverview`, `getMastersOverview` (8.8.1, 8.8.2); bot ularni chaqiradi. 8-modul 9-modulga hook ro'yxatdan o'tkazmaydi; `resolveBotActor` 9-modulning ichki funksiyasi |
| 3-modul | `registerNotificationType` bilan turlar: `DELIVERY_DELIVERED`, `DELIVERY_DELIVERED_SHORT`, `DELIVERY_RETURNED`, `COURIER_INACTIVE`, `MASTER_WORK_PENDING`, `SHOP_ORDER_CREATED`, `SHOP_ORDER_CANCELLED` (S.4.3) |
| 1-modul | `registerClientMergeHook('8.delivery_shop', fn)` (S.2.3): mijozlar birlashtirilganda `Delivery.clientId` va `ShopOrder.clientId` ikkinchi mijozdan asosiyga ko'chiriladi; `ShopAccount` (`clientId` noyob): ikkalasida bo'lsa asosiy mijoznikini qoldirib, ikkinchisini o'chiradi (sessiyalari yopiladi, buyurtmalari asosiy hisobga o'tadi), faqat ikkinchisida bo'lsa asosiyga ko'chiradi |

**Bu modul kutadi:**
| Kimdan | Nima |
|---|---|
| 0-modul | Sozlamalar registri, `requirePermission`, `AuditLog` yozish, `Actor` turi va `BOT_PERMISSIONS` (S.2.1, S.5.3), `lib/storage` drayveri, `user.updated` / `user.deleted` hodisalari |
| 1-modul | `ingestLead`; `updateClient` (ism); `replaceClientPhones(clientId, phones[], actor, opts)` (1.14.2 qoidasi); `findClientByPhone(segment, phone)`; `findClientsByVin(vin, segment)`; `getClientDefaultAddress(clientId) → { lat, lng, label } \| null`; `createLeadSource(input, actor, opts)` (`MOBILE_APP`); `normalizePhone`, `toSearchText` (`packages/shared`); `registerClientMergeHook` |
| 2-modul | `sendSystemMessage({ clientId, authorType: 'AUTO', purpose: 'DELIVERY_STATUS', target: 'DEFAULT', allowedChannels, text, idempotencyKey }, opts) → { status: 'QUEUED', message } \| { status: 'SKIPPED', reason }` (kanal tanlash va «faqat telefon bo'lsa yuborilmaydi» qoidasi 2-modulda); `files` servisi: `createFileFromStream`, `attachFile`, `deleteFile`, `publicFileUrl` (S.2.4) |
| 3-modul | `notify({ type, userIds, data })`, `registerNotificationType`, `notifyUserExternal`, `isUserExternalConnected` (S.2.8) |
| 4-modul | **`orders.getDeliveryContext(orderId, actor) → { orderId, number, label, segment, deliverable, clientId, clientName, phone, address: { lat, lng, label } \| null, items: { name, qty }[], totalUzs, cashToCollectUzs }`** (`cashToCollectUzs` = kiritilgan to'lov summasi − qabul qilingan summa, kamida 0). **`orders.createExternal({ source: 'SHOP', externalKey, clientId, segment, items: { productId, qty, unitPriceUzs, unitPriceUsd? }[], rate?, isTest, comment? }, actor, opts) → { orderId, label }`** (to'lovsiz, «Jarayonda» holatida; `isTest` buyurtmalar analitika, sotuvchi ulushi, oylik va xaridlar sonidan chiqariladi; bitim summasi buyurtmaga tenglanadi). **`orders.cancel(orderId, { reason }, actor, opts)`**. Hodisalar `order.delivered`, `order.cancelled`. **`getClientBalance(clientId) → { balanceUzs, balanceUsd?, source: 'ORDERS' \| 'ONE_C' }`**, **`getReconciliation(clientId, from, to) → { openingBalanceUzs, rows, closingBalanceUzs }`**. **`fx.getCurrentRate()`** (S.2.7). **`productLookup.*`:** `findByNorms(norms, ctx) → ProductBrief[]`, `searchUnlinked(q, limit, ctx)`, `listUnlinked(q, cursor, limit)`, `search(q, cursor, limit, ctx)`, `searchByVehicleWords(tokens, limit) → { catalogNorm }[]`, `vehicleNames(q, limit)`, shop metodlari `shopSearch`, `shopGet`, `shopFacets` (marka→model daraxti, turlar, brendlar, sifatlar), `shopPrice(productIds, { clientId?, segment })`, `Product.catalogNormalized` indekslangan ustun. Yashirin tovar hech qayerda qaytmaydi |
| 5-modul | `getTodayAttendance(userIds, date?) → Map<userId, { state: 'DAY_OFF' \| 'AT_WORK' \| 'LEFT' \| 'NOT_ARRIVED', firstAt?, leftAt?, lateMinutes? }>`; `recordActivity({ userId, at, kind: 'EXTERNAL', source: 'courier' \| 'masterBot', inZone })`; `registerPayrollSource` registri (S.2.12) |
| 6, 7-modul | `registerReportSection` (S.2.11); `registerCleanupJob`, `cleanupReport` (S.2.9) |
| `lib/` | `getAiProvider()` (`CATALOG_IMPORT`, `CAR_NAME_TRANSLATE`; S.2.10), `sms.sendAutomated('SHOP_OTP', …)` (`lib/sms`). Amalga oshirishni 9-modul `registerAiProvider` / `registerSmsService` bilan qo'yadi; yo'q bo'lsa `getAiProvider() = null`, `sms` — `SKIPPED` `NOT_CONNECTED` |
| 9-modul | Hech narsa (S.1.3) |

## 8.13. Yangi ruxsatlar (0.3 jadvaliga qo'shiladi)
| Kalit | ADMIN | OPERATOR | WHOLESALE_MANAGER | Izoh |
|---|---|---|---|---|
| `deliveries.read` | ✓ | ✓ | ✓ | «Kuryer va usta» sahifasi, yetkazishlar, naqd ko'rinishi |
| `deliveries.create` | ✓ | ✓ | ✓ | «🚚 Kuryerga berish» |
| `deliveries.cancel` | ✓ | ✓ | ✓ | Faqat o'zi yaratganini; admin — hammasini (8.4.5) |
| `deliveries.manage` | ✓ | — | — | Qo'lda yopish va tuzatish, adminlarga xabar, bekor qilish (hammasini) |
| `deliveries.seeFee` | ✓ | — | — | Zona narxi va kuryer ish haqi |
| `couriers.cash` | ✓ | — | — | «Pul qabul qildim», topshirilgan pulni o'chirish |
| `masterWorks.read` | ✓ | — | — | «🔧 Usta ishlari» yorlig'i |
| `masterWorks.manage` | ✓ | — | — | Usta ishi qo'shish, tasdiqlash, o'chirish |
| `services.read` | ✓ | ✓ | ✓ | Xizmatlar va narxlari (chatdagi «🔧») |
| `catalog.read` | ✓ | ✓ | ✓ | Qidirish, kartochkalarni ko'rish |
| `catalog.write` | ✓ | ✓ | ✓ | Kartochka qo'shish/tahrirlash, OE bog'lash, rasm yuklash |
| `catalog.delete` | ✓ | — | — | Kartochka va OE bog'lanishini o'chirish |
| `catalog.import` | ✓ | — | — | Zavod katalogi va chizma rasmlari importi |
| `catalog.ai` | ✓ | ✓ | ✓ | AI bilan to'ldirish (soatlik limit bilan) |
| `shop.orders` | ✓ | ✓ | ✓ | Do'kon buyurtmalari (joriy segment bo'yicha) |
| `shop.manage` | ✓ | — | — | Optom hisob berish, bannerlar |

Bot ruxsatlari (`BOT_PERMISSIONS`, 8.2.3): `courier.self` — `COURIER`; `master.self` — `MASTER`; `attendance.self` — ikkalasiga (5-modul Keldim/Ketdim, dam olish kuni; S.5.3). CRM yo'llarida ishlatilmaydi.
Mavjud: `settings.manage` zona, xizmat va kod turlari ro'yxatini saqlash uchun; `orders.create` va `products.costPrice` 4-modulniki.

## 8.14. Sozlamalar registriga qo'shiladi
| Kalit | Scope | Public | Standart | Sxema |
|---|---|---|---|---|
| `delivery.returnPercent` | GLOBAL | — | `50` | son 0–100 |
| `delivery.returnReasons` | GLOBAL | ✓ | 4 ta: `NO_ANSWER` «Mijoz javob bermadi», `REFUSED` «Mijoz rad etdi», `ADDRESS_NOT_FOUND` «Manzil topilmadi», `WRONG_ITEM` «Tovar mos kelmadi» (uz/ru) | `[{ code, nameUz, nameRu }]`, `OTHER` doim mavjud (ro'yxatga yozilmaydi) |
| `delivery.messages` | GLOBAL | — | `{ onRoute: {uz,ru}, delivered: {uz,ru} }`. Standart: «Buyurtmangiz yo'lga chiqdi! Kuryer: {courier}.» / «✅ Buyurtmangiz yetkazildi. Xaridingiz uchun rahmat!» | matn 1–500, o'zgaruvchilar `{courier}`, `{order}`, `{code}` |
| `delivery.mapUrlTemplate` | GLOBAL | — | `https://www.google.com/maps?q={lat},{lng}` | `{lat}` va `{lng}` bor https url |
| `catalog.positions` | GLOBAL | ✓ | `[{code:"FRONT",nameUz:"Old",nameRu:"Передняя"},{code:"REAR",nameUz:"Orqa",nameRu:"Задняя"},{code:"PARKING",nameUz:"Ruchnoy",nameRu:"Ручник"}]` | 1–10 ta, `code` `^[A-Z_]{2,20}$` |
| `catalog.externalLookups` | GLOBAL | ✓ | `[]` | `[{ key, name, url }]`, `url` ichida `{code}` |
| `catalog.clientTextTemplates` | GLOBAL | — | `{ uz: { body, stockLineYes, stockLineNo }, ru: {…} }`. Standart `body`: «{codeType} {code} — {position} ({vehicle}). Narxi: {price}. {stockLine}», `stockLineYes`: «Omborda bor ✅», `stockLineNo`: «Hozircha qolmagan, buyurtma bilan olib beramiz» | har matn 1–500 |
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

AI limiti (`ai.limits.catalog = { textPerHour: 60, imagePerHour: 150 }`, 1–10000) 9-modul sozlamasi (S.6), bu jadvalda emas; `limits.catalogAi` olib tashlangan.

Doimiy konstantalar (sozlama emas, `packages/shared/catalog.ts` da): qidiruv guruh limitlari 80/40/40, kartochka limitlari (brend kodi 30, mashina 200, OE 50, rasm 12, izoh 300, rasm hajmi 6 MB), tarjima paketi 50, tarjima urinishi 5.

## 8.15. Prisma sxema (8-modul)

```prisma
enum DeliveryStatus   { ON_ROUTE DELIVERED RETURNED CANCELLED }
enum CloseVia         { BOT CRM }
enum MasterWorkKind   { LISTED FREE }
enum MasterWorkStatus { APPROVED PENDING }
enum CatalogCodeKind  { STANDARD BRAND OE }
enum OeTargetKind     { STANDARD BRAND }
enum ImportStatus     { QUEUED RUNNING DONE FAILED }
enum ShopAccountKind  { RETAIL WHOLESALE }
enum ShopOrderStatus  { NEW CONFIRMED READY SHIPPED COMPLETED CANCELLED }

model DeliveryZone {
  id         String   @id @default(uuid(7)) @db.Uuid
  name       String
  priceUzs   Decimal  @db.Decimal(14, 2)
  position   Int
  isDeleted  Boolean  @default(false)
  createdAt  DateTime @default(now()) @db.Timestamptz
  updatedAt  DateTime @updatedAt @db.Timestamptz
  deliveries Delivery[]
  @@index([isDeleted, position])
}

model Delivery {
  id                String         @id @default(uuid(7)) @db.Uuid
  code              String         @unique
  orderId           String         @db.Uuid     // 4-modul Order (relation 4-modul sxemasida qo'shiladi)
  orderLabel        String
  clientId          String         @db.Uuid
  segment           Segment
  courierId         String         @db.Uuid
  courier           User           @relation("DeliveryCourier", fields: [courierId], references: [id])
  zoneId            String         @db.Uuid
  zone              DeliveryZone   @relation(fields: [zoneId], references: [id])
  zoneName          String
  zonePriceUzs      Decimal        @db.Decimal(14, 2)
  phone             String
  addressText       String?
  lat               Decimal?       @db.Decimal(9, 6)
  lng               Decimal?       @db.Decimal(9, 6)
  note              String?
  itemsSnapshot     Json
  cashToCollectUzs  Decimal        @db.Decimal(14, 2)
  status            DeliveryStatus @default(ON_ROUTE)
  cashCollectedUzs  Decimal?       @db.Decimal(14, 2)
  returnReasonCode  String?
  returnReasonText  String?
  feeUzs            Decimal?       @db.Decimal(14, 2)
  returnPercentUsed Int?
  notifyClient      Boolean        @default(true)
  createdById       String         @db.Uuid
  createdBy         User           @relation("DeliveryCreator", fields: [createdById], references: [id])
  createdAt         DateTime       @default(now()) @db.Timestamptz
  closedAt          DateTime?      @db.Timestamptz
  closedById        String?        @db.Uuid
  closedVia         CloseVia?
  cancelledAt       DateTime?      @db.Timestamptz
  cancelledById     String?        @db.Uuid
  cancelReason      String?
  version           Int            @default(0)
  @@index([courierId, status, closedAt])
  @@index([segment, status, createdAt(sort: Desc)])
  @@index([segment, status, closedAt(sort: Desc)])
  @@index([orderId])
  @@index([clientId])
  // UNIQUE (orderId) WHERE status = 'ON_ROUTE' — migratsiyada SQL
  // CHECK (status <> 'DELIVERED' OR cashCollectedUzs IS NOT NULL) — migratsiyada SQL
}

model CourierCashHandover {
  id           String    @id @default(uuid(7)) @db.Uuid
  courierId    String    @db.Uuid
  courier      User      @relation("HandoverCourier", fields: [courierId], references: [id])
  amountUzs    Decimal   @db.Decimal(14, 2)
  receivedById String    @db.Uuid
  receivedAt   DateTime  @default(now()) @db.Timestamptz
  note         String?
  deletedAt    DateTime? @db.Timestamptz
  deletedById  String?   @db.Uuid
  @@index([courierId, deletedAt, receivedAt(sort: Desc)])
}

model MasterService {
  id        String   @id @default(uuid(7)) @db.Uuid
  name      String
  priceUzs  Decimal  @db.Decimal(14, 2)
  position  Int
  isDeleted Boolean  @default(false)
  works     MasterWork[]
  @@index([isDeleted, position])
}

model MasterWork {
  id           String           @id @default(uuid(7)) @db.Uuid
  masterId     String           @db.Uuid
  master       User             @relation("MasterWorkMaster", fields: [masterId], references: [id])
  kind         MasterWorkKind
  serviceId    String?          @db.Uuid
  service      MasterService?   @relation(fields: [serviceId], references: [id])
  title        String
  amountUzs    Decimal          @db.Decimal(14, 2)
  workedAt     DateTime         @db.Timestamptz
  status       MasterWorkStatus
  createdById  String           @db.Uuid
  createdVia   CloseVia         // BOT yoki CRM
  approvedById String?          @db.Uuid
  approvedAt   DateTime?        @db.Timestamptz
  sourceKey    String?
  createdAt    DateTime         @default(now()) @db.Timestamptz
  deletedAt    DateTime?        @db.Timestamptz
  deletedById  String?          @db.Uuid
  @@unique([masterId, sourceKey])
  @@index([masterId, workedAt(sort: Desc)])
  @@index([status, workedAt])
}

// ---------- Kross-katalog ----------
model CatalogCodeType {
  id             String  @id @default(uuid(7)) @db.Uuid
  key            String  @unique
  name           String
  pattern        String?
  optionalPrefix String?
  isPrimary      Boolean @default(false)
  position       Int     @default(0)
  isActive       Boolean @default(true)
  // UNIQUE (isPrimary) WHERE isPrimary AND isActive — migratsiyada SQL
}

model CatalogVehicleName {
  original     String    @id
  latin        String?
  attempts     Int       @default(0)
  translatedAt DateTime? @db.Timestamptz
}

model CatalogFactoryRow {
  id              String   @id @default(uuid(7)) @db.Uuid
  rowHash         String   @unique
  vehicleOriginal String
  vehicleLatin    String?
  positionCode    String?
  searchText      String   @default("")
  isDeleted       Boolean  @default(false)
  importJobId     String?  @db.Uuid
  createdAt       DateTime @default(now()) @db.Timestamptz
  updatedAt       DateTime @updatedAt @db.Timestamptz
  codes           CatalogCode[]
  images          CatalogImage[]
  basedCards      CatalogCard[]
  @@index([isDeleted])
  // searchText: GIN gin_trgm_ops — migratsiyada SQL
}

model CatalogCard {
  id                   String    @id @default(uuid(7)) @db.Uuid
  positionCode         String?
  note                 String?
  vehicles             String[]
  basedOnFactoryRowId  String?   @db.Uuid
  basedOnFactoryRow    CatalogFactoryRow? @relation(fields: [basedOnFactoryRowId], references: [id])
  searchText           String    @default("")
  createdById          String    @db.Uuid
  updatedById          String?   @db.Uuid
  createdAt            DateTime  @default(now()) @db.Timestamptz
  updatedAt            DateTime  @updatedAt @db.Timestamptz
  deletedAt            DateTime? @db.Timestamptz
  deletedById          String?   @db.Uuid
  version              Int       @default(0)
  codes                CatalogCode[]
  images               CatalogImage[]
  @@index([deletedAt, updatedAt(sort: Desc)])
  // UNIQUE (basedOnFactoryRowId) WHERE deletedAt IS NULL; searchText: GIN gin_trgm_ops — migratsiyada SQL
}

model CatalogCode {
  id           String          @id @default(uuid(7)) @db.Uuid
  factoryRowId String?         @db.Uuid
  factoryRow   CatalogFactoryRow? @relation(fields: [factoryRowId], references: [id], onDelete: Cascade)
  cardId       String?         @db.Uuid
  card         CatalogCard?    @relation(fields: [cardId], references: [id], onDelete: Cascade)
  kind         CatalogCodeKind
  typeKey      String?         // STANDARD uchun CatalogCodeType.key
  brand        String?         // BRAND uchun
  value        String
  norm         String
  digits       String
  position     Int             @default(0)
  @@index([typeKey, norm])
  @@index([digits])
  @@index([cardId])
  @@index([factoryRowId])
  // (norm text_pattern_ops) — kod boshi qidiruvi; CHECK ((factoryRowId IS NULL) <> (cardId IS NULL)) — migratsiyada SQL
}

model CatalogImage {
  id           String   @id @default(uuid(7)) @db.Uuid
  cardId       String?  @db.Uuid
  card         CatalogCard? @relation(fields: [cardId], references: [id], onDelete: SetNull)
  factoryRowId String?  @db.Uuid
  factoryRow   CatalogFactoryRow? @relation(fields: [factoryRowId], references: [id], onDelete: SetNull)
  fileId       String   @db.Uuid   // 2-modul File (PUBLIC, CATALOG_IMAGE)
  thumbFileId  String   @db.Uuid   // 2-modul File (PUBLIC, miniatyura)
  width        Int
  height       Int
  bytes        Int
  position     Int      @default(0)
  uploadedById String   @db.Uuid
  createdAt    DateTime @default(now()) @db.Timestamptz
  @@index([cardId, position])
  @@index([factoryRowId])
  @@index([createdAt]) // biriktirilmaganlarni tozalash
}

model CatalogOeLink {
  id           String       @id @default(uuid(7)) @db.Uuid
  oeValue      String
  oeNorm       String
  targetKind   OeTargetKind
  targetTypeKey String?
  targetBrand  String?
  targetValue  String
  targetNorm   String
  vehicleNote  String?
  createdById  String       @db.Uuid
  createdAt    DateTime     @default(now()) @db.Timestamptz
  @@index([oeNorm])
  @@index([targetNorm])
  // UNIQUE (oeNorm, targetKind, coalesce(targetTypeKey,''), lower(coalesce(targetBrand,'')), targetNorm) — migratsiyada SQL
}

model CatalogImportJob {
  id          String       @id @default(uuid(7)) @db.Uuid
  status      ImportStatus @default(QUEUED)
  mode        String
  fileKey     String
  total       Int          @default(0)
  created     Int          @default(0)
  updated     Int          @default(0)
  skipped     Int          @default(0)
  errors      Json         @default("[]")
  createdById String       @db.Uuid
  createdAt   DateTime     @default(now()) @db.Timestamptz
  finishedAt  DateTime?    @db.Timestamptz
}

// ---------- Mobil do'kon ----------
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

// User modeliga teskari relation maydonlari qo'shiladi: deliveriesAsCourier, deliveriesCreated,
// cashHandovers, masterWorks (0-modul sxemasiga bu relationlardan boshqa o'zgarish kerak emas).
```

## 8.16. Xato kodlari (8-modul)
**Kuryer:** `DELIVERY_NOT_FOUND`, `DELIVERY_ORDER_NOT_DELIVERABLE`, `DELIVERY_NO_COURIERS`, `DELIVERY_NO_ZONES`, `DELIVERY_COURIER_INVALID`, `DELIVERY_ZONE_INVALID`, `DELIVERY_ADDRESS_REQUIRED`, `DELIVERY_ACTIVE_EXISTS`, `DELIVERY_ALREADY_CLOSED`, `DELIVERY_CANCELLED`, `DELIVERY_INVALID_STATE`, `DELIVERY_CASH_REQUIRED`, `DELIVERY_REASON_REQUIRED`, `CASH_AMOUNT_REQUIRED`, `CLIENT_PHONE_INVALID` (1-modul).
**Usta:** `MASTER_WORK_NOT_FOUND`, `MASTER_WORK_TEXT_INVALID`, `MASTER_WORK_DATE_INVALID`, `MASTER_WORK_INVALID_STATE`, `MASTER_SERVICE_NOT_FOUND`, `MASTER_INVALID` (faol `MASTER` emas).
**Katalog:** `CATALOG_CODE_INVALID`, `CATALOG_CARD_NEEDS_CODE`, `CATALOG_CARD_NOT_FOUND`, `CATALOG_ROW_ALREADY_BASED`, `CATALOG_OE_TOO_SHORT`, `CATALOG_OE_LINK_EXISTS`, `CATALOG_CODE_TYPE_IN_USE`, `CATALOG_PRIMARY_TYPE_INVALID`, `CATALOG_IMAGE_INVALID`, `CATALOG_IMPORT_INVALID`, `CATALOG_AI_UNAVAILABLE`, `AI_LIMIT_EXCEEDED`.
**Do'kon:** `SHOP_DISABLED`, `SHOP_AUTH_REQUIRED`, `SHOP_INVALID_CREDENTIALS`, `SHOP_ACCOUNT_BLOCKED`, `SHOP_ACCOUNT_SEGMENT_INVALID`, `SHOP_LOGIN_TAKEN`, `SHOP_OTP_INVALID`, `SHOP_OTP_LOCKED`, `SHOP_NAME_REQUIRED`, `SHOP_SMS_UNAVAILABLE`, `SHOP_CART_EMPTY`, `SHOP_ADDRESS_REQUIRED`, `SHOP_ORDER_CANNOT_CANCEL`, `SHOP_ORDER_INVALID_TRANSITION`.
Umumiy (0-modul): `VALIDATION_ERROR`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`.

## 8.17. Qabul qilish mezonlari (testlar)

**Kuryer — yaratish va yopish**
- [ ] Zona yoki kuryer yo'q bo'lsa yetkazish yaratish `409 DELIVERY_NO_ZONES` / `DELIVERY_NO_COURIERS`; manzilsiz (`addressText` ham, `lat/lng` ham yo'q) `400 DELIVERY_ADDRESS_REQUIRED`
- [ ] Yetkazish kodi 5 belgi, noyob; yaratilganda `zoneName` va `zonePriceUzs` nusxa saqlanadi; keyin zona narxi o'zgarsa eski yozuvning haqi o'zgarmaydi
- [ ] Bir buyurtmaga parallel 5 ta `POST /deliveries` → 1 ta `201`, qolgani `409 DELIVERY_ACTIVE_EXISTS`; qaytgandan keyin shu buyurtmaga yangi yozuv ochiladi
- [ ] Kuryer ikki marta «Yetkazildi» bossa (parallel ham) → bittasi `200`, ikkinchisi `409 DELIVERY_ALREADY_CLOSED`; naqd bir marta hisoblanadi
- [ ] Olinadigan pul 0 bo'lsa `completeDelivery` summasiz yopiladi; > 0 bo'lsa summasiz `400 DELIVERY_CASH_REQUIRED`
- [ ] Kam naqd (`150 000` o'rniga `100 000`) → hodisada `shortfallUzs = 50 000`, adminlarga `DELIVERY_DELIVERED_SHORT` bildirishnomasi; yaratgan xodim admin va naqd to'liq bo'lsa unga xabar yo'q
- [ ] Qaytdi: sabab ham, matn ham yo'q → `400 DELIVERY_REASON_REQUIRED`; zona 40 000, foiz 50 → `feeUzs = 20 000`, `cashCollectedUzs = 0`
- [ ] Bekor qilingan yozuvni kuryer yopmoqchi bo'lsa `409 DELIVERY_CANCELLED`; yaratmagan operator bekor qilsa `403`, yaratgan operator va admin qila oladi
- [ ] Kuryer boshqa kuryerning kodi bilan `completeDelivery` qilsa `404 DELIVERY_NOT_FOUND`
- [ ] `deliveries.seeFee`siz xodim ro'yxat va zonalarda `zonePriceUzs`, `feeUzs`, `priceUzs`ni ko'rmaydi
- [ ] Admin `PATCH` bilan `DELIVERED` → `RETURNED` o'zgartirsa `feeUzs` qayta hisoblanadi, audit yoziladi

**Naqd va oylik**
- [ ] `cashOnHandUzs` = yetkazilganlardagi olingan naqd − o'chirilmagan topshirilgan pul; handover o'chirilsa qoldiq qaytadi
- [ ] Ikki admin bir vaqtda `amountUzs`siz «pul qabul qildim» → ikkinchisi qoldiqni ko'rib `400 CASH_AMOUNT_REQUIRED` (jami qoldiqdan ortiq yozilmaydi)
- [ ] Qoldiq manfiy bo'la oladi (oldindan topshirilgan) va xatosiz ko'rsatiladi
- [ ] `getCourierEarnings(userId, '2026-12')`: 10 yetkazildi (zona 20 000) + 2 qaytdi (foiz 50) → `feeTotalUzs = 220 000`; bekor qilingan va yo'ldagilar hisobga kirmaydi; oy chegarasi `Asia/Tashkent` bo'yicha (31-dekabr 23:30 yopilgan yetkazish dekabrga tushadi)
- [ ] `getDailyDigest` va `getCourierDaySummary` bugungi sonlarni qaytaradi
- [ ] Yetkazish yopilganda 5-modul `recordActivity` chaqiriladi va `payroll.work_changed { userId, month }` chiqadi; usta ishi yaratilganda, tasdiqlanganda va o'chirilganda ham; `getMonthWorks` kuryer va usta uchun to'g'ri yig'indi qaytaradi

**Usta**
- [ ] Ro'yxatdan ish darhol `APPROVED`, summa xizmat narxiga teng; botdagi erkin ish `PENDING` va `getMasterEarnings.totalUzs`ga kirmaydi; admin tasdiqlagach kiradi (ish sanasi oyi bo'yicha)
- [ ] Admin qo'shgan erkin ish `APPROVED`
- [ ] Bir xil `sourceKey` bilan ikki marta `addListedWork` → bitta ish
- [ ] `parseFreeWorkText`: «Old kolodka almashtirish 50000» → nom + 50000; «… 50 000», «… 50,000» → 50000; «… 50.5», «summasiz matn», «0» → `null`
- [ ] Xizmatlar ro'yxati bo'sh bo'lsa `listServices()` bo'sh; `PUT /master-services` nomsiz qatorni tashlaydi
- [ ] Usta admin bo'lmagan xodimlar ko'ra olmaydigan `masterWorks.read` yo'llariga `403`

**Sahifa**
- [ ] `GET /couriers/overview` 100 kuryer va 100 000 yetkazishda 200 ms dan tez, bitta agregat so'rov (N+1 yo'q)
- [ ] Optom menejer faqat optom yetkazishlarini ko'radi, lekin `cashOnHandUzs` kuryerning umumiy qoldig'i

**Katalog**
- [ ] `normalizeCode`: `d-1660`, `D 1660`, `Д1660` → `D1660`; `58101-1MA00` → `581011MA00`
- [ ] «1660» → `D1660`li qatorni topadi (`optionalPrefix`); «D166» (kod boshi) topadi; OE «58101-1MA00» bog'langan bo'lsa eng yuqori darajada chiqadi
- [ ] Zavod qatoriga asoslangan kartochka bor bo'lsa natijada qator o'rniga kartochka chiqadi; kartochka o'chirilsa qator qaytadi; ikkinchi kartochkani shu qatorga asoslash `409 CATALOG_ROW_ALREADY_BASED`
- [ ] Natija limitlari: 80 / 40 / 40; 17 belgili VIN so'rovi `vin` blokini va mos mijozlarni qaytaradi
- [ ] Hech narsa topilmagan 5+ belgili OE o'xshash so'rov `notFound.suggestAddOe = true`; shu OE bog'langach keyingi qidiruvda darhol chiqadi
- [ ] Kartochka FMSI ham brend kodi ham yo'q bo'lsa `400 CATALOG_CARD_NEEDS_CODE`; FMSI `D12` (pattern: 2–5 raqam) — `D12` o'tadi, `D1` va `X1234` o'tmaydi
- [ ] Operator kartochkani yoki OE bog'lanishini o'chirsa `403`, admin o'chiradi; OE 3 belgidan kam → `400 CATALOG_OE_TOO_SHORT`
- [ ] Zavod katalogini ikki marta yuklash qator sonini ko'paytirmaydi (`rowHash`); mashina nomi tarjimasi `lib/ai` (`CAR_NAME_TRANSLATE`) orqali yoziladi va `searchText`ga tushadi; `getAiProvider()` `null` bo'lsa ish xatosiz o'tadi
- [ ] Ishlatilgan kod turini o'chirish `409 CATALOG_CODE_TYPE_IN_USE`; `isPrimary` ikkita bo'lsa `400`
- [ ] AI ekstrakt: matn 60/soat, rasm 150/soat (`ai.limits.catalog`) limiti oshgach `429 AI_LIMIT_EXCEEDED`; AI provayder yo'q bo'lsa `503`; limit sirpanuvchi oynada
- [ ] Rasm: 7 MB, `.exe` ni `.png` qilib berilgan fayl, 13-rasm → rad etiladi; biriktirilmagan rasm 24 soatdan keyin tozalanadi; rasm `publicFileUrl` orqali tokensiz ochiladi
- [ ] Mijoz matni: mijoz tili ruscha bo'lsa ruscha shablon; tovar yo'q bo'lsa `stockLineNo`
- [ ] Qidiruv 30 000 zavod qatori + 10 000 kartochka + 50 000 tovarda p95 < 200 ms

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
- [ ] `GET /shop/products` 50 000 tovarda p95 < 200 ms; kuryer `listMyDeliveries` p95 < 50 ms

## 8.18. Qarorlar (14.12.2026)
Umumiy qoida: manbada qanday bo'lsa shunday; quyidagilar manba aniq aytmagan joylar yoki mo'rt joyni to'g'rilash.

**Kuryer va usta**
1. **Bot ruxsatlari alohida (`BOT_PERMISSIONS`).** 0.3.2 dagi «CRM ruxsati bo'sh» qoidasi o'zgarmaydi; bot funksiyalari `actor` + `courier.self` / `master.self` bilan servis ichida tekshiriladi. Sabab: kuryer va ustada sessiya yo'q, lekin «faqat `if (role===…)` emas, ruxsat kaliti» qoidasi (0.2) saqlansin; `attendance.self` 5-modul amallari uchun qo'shildi (S.5.3).
2. **Haq yopilganda qotiriladi** (`feeUzs`, zona narxi nusxasi). Manbada narx zonadan o'qiladi; zona narxi o'zgarsa o'tgan oylar ham jimgina o'zgarardi.
3. **Naqd qoldig'i agregat bilan hisoblanadi**, balans ustuni yuritilmaydi (chalkashib ketmaydi). Manfiy qoldiq ruxsat: manbada cheklov yo'q, kuryer oldindan topshirishi mumkin.
4. **Bir buyurtmaga bir vaqtda bitta `ON_ROUTE`**: ikki marta bosish naqd va haqni ikki hisoblab yubormasin. Qaytgandan keyin qayta berish ruxsat (manba 5.3).
5. **Manzil majburiy** (matn yoki koordinata): manbada ko'rsatilmagan, lekin manzilsiz yetkazish kartasi kuryerga foydasiz.
6. **Admin qo'lda yopish/tuzatish yo'llari kiritildi** (manbada server ruxsat etgan, interfeysi yo'q). Kuryer telefoni ishlamasa ish to'xtab qolmasin.
7. **Segment:** yetkazishlar jadvali va hisoblagichlar `ctx.segment` bo'yicha, kuryer qo'lidagi pul esa umumiy (bu kuryerning haqiqiy puli).
8. **Usta erkin ishi** faqat usta botda yozganda `PENDING`; admin yozganda tasdiqlangan (admin o'zi tasdiqlovchi). Tasdiqlangan ish `workedAt` oyiga tushadi.
9. **`sourceKey`** Telegram qayta yuborishiga qarshi; erkin matnda summa ajratish qoidasi aniq regex bilan (manbadagi «oxirgi raqam» mo'rt edi).
10. **Mijoz «yo'lda/yetkazildi» xabari matnlari va qaytish sabablari** Setting'da (kompaniyaga xos).
11. **Kuryerga ish haqi va usta oyligi 5-modul bilan bo'lingan:** bu modul faqat ish summasini beradi; oklad, jarima va oyni yopish 5-modulda (5.9).

**Katalog**
12. **Kod turlari jadvalda, sozlanadigan.** `FMSI` — asosiy tur (kartochka kaliti, OE nishoni); MONAER/SP/XL birinchi mijoz seed'ida. Brend kodlari va OE — doimiy tuzilma.
13. **`normalizeCode` yagona funksiya** (shared), 4-modul ham shuni ishlatadi; kirill o'xshash harflar lotinga o'giriladi.
14. **Zavod katalogi qo'lda tahrirlanmaydi**: «o'zgartirish» = asoslangan kartochka; import qayta ishlasa mijoz ishi yo'qolmaydi. Takror importda dublikat bo'lmasligi uchun `rowHash`.
15. **OE bog'lanishini o'chirish — alohida `DELETE`** (manbadagi «bo'sh kod yuborilsa o'chadi» tasodifiy o'chirishga olib keladi).
16. **Dublikat kartochka bloklanmaydi**, faqat ogohlantirish (manbada cheklov yo'q).
17. **«Barcha ma'lumotlar» va OE ro'yxati turi bo'yicha** alohida kursor bilan (turlarni bitta kursorda aralashtirib bo'lmaydi); xodim turni tanlaydi.
18. **AI limiti sirpanuvchi oyna**, hamma xodimga; xato chaqiruv sanalmaydi. AI, tarjima, SMS — `lib/ai`, `lib/sms` registrlari orqali, amalga oshirish 9-modulda (S.2.10).
19. **Tashqi katalog havolasi («Nagamochi») va VIN yo'l-yo'rig'i** kompaniyaga xos: Setting (`catalog.externalLookups`), standart bo'sh.
20. **Fayl saqlash** shartnomasi S.2.4 da (drayver `lib/storage` — 0-modul, `File` jadvali va `files` servisi — 2-modul); rasm serverda qayta kodlanadi (EXIF olib tashlanadi, miniatyura), fayllar `PUBLIC`.
21. **Tovar bazasi bilan bog'lash** kodning normallashgan qiymati bo'yicha (`Product.catalogNormalized`); 4-modul interfeysi 8.12 da yozilgan, 4-modul TZ'sida shu nomlar bilan mos kelishi kerak.

**Mobil do'kon**
22. **Alohida autentifikatsiya** (`shopAuth`, `ShopAccount`, `ShopSession`, `JWT_SHOP_SECRET`): xodim `Session`i `User`ga bog'langan. 4 xonali SMS kod xesh bilan saqlanadi va 5 urinish/5 daqiqa/soatiga 5 SMS limitlari bilan himoyalangan; ism so'ralganda kod sarflanmaydi.
23. **Ombor dasturi loyihaga kirmaydi**, shuning uchun do'kon katalogi 4-modul `Product`idan; buyurtma holatlarini xodim CRM'da yuritadi (`ShopOrder` ustidagi yengil holat mashinasi, o'tishlar manba aniq aytmagani uchun shu TZ'da belgilandi), 4-modulda «Mijozga berildi» bo'lsa `COMPLETED`. Keshbek kiritilmadi (Ombor funksiyasi).
24. **Lid manbasi:** yangi `kind` o'ylab topilmadi; `LeadSource (MOBILE_APP)` nom va segment bo'yicha topiladi yoki yaratiladi, nomlari Setting'da. `ingestLead` chaqiruvi tranzaksiyadan keyin, xato bo'lsa qayta urinadi, buyurtma bekor bo'lmaydi.
25. **Test rejimi:** `isTest` buyurtmalar 4-modulda analitika va ulushdan chiqarilishi talab qilinadi (8.12).
26. **Optom hisobini faqat admin beradi** (manba: «admin Omborda mijoz kartasida beradi»).
27. **«Aniq bo'lmay qolgan» bandlari:** 1C bilan almashinuv, «Buyurtmani 1C'ga yuborish», qoldiqni kamaytirish mockup mantig'i, qo'lda tovar qo'shish/o'chirish — 4/9-modul masalalari, bu yerda yo'q. Kuryer yozuvini admin qo'lda o'zgartirishi — 6-qaror bilan kiritildi. Sotuvdan keyingi vazifa muddati kunlari (`vehicles.types.days`) 1-modulda.
28. **Shartnomaga moslashtirish (13-shartnomalar.md, S.9.11, S.10):** 8-modul 9-modulni chaqirmaydi (Telegram — `notifyUserExternal`, SMS — `lib/sms`, AI — `lib/ai`); `staff.activity` o'rniga `recordActivity`, `payroll.work_changed` chiqariladi (41-qaror); davomat holatlari 5-modulniki (42-qaror); `attendance.self` (43-qaror); `Order.isTest` 4-modulda (45-qaror).
