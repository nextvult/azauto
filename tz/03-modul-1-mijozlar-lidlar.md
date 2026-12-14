# 1-modul. Mijozlar va lidlar (murojaatlar)

Modullararo nomlar va imzolar: [13-shartnomalar.md](13-shartnomalar.md). Zid kelsa, shartnoma ustun.

Manba: `../02-lidlar-mijozlar.md` (1–6 va 8-bo'limlar). Umumiy qoidalar: [01-arxitektura.md](01-arxitektura.md). Rollar, ruxsatlar va segment: [02-modul-0-asos.md](02-modul-0-asos.md).

---

## 1.1. Maqsad va chegara

**Kiradi:**
- mijoz kartasi: telefonlar, kanal profillari, mashinalar, manzillar, qo'shimcha maydonlar, optom do'kon ma'lumoti;
- murojaat (Deal) va voronka bosqichlari;
- savdo doskasi;
- Sotildi, Olmadi, Spam va qayta ochish;
- «Yangi kelganlar» navbati va qabul qilish;
- operatorlarga taqsimlash (navbat bilan, kim birinchi);
- mas'ulni o'zgartirish;
- Dona ↔ Optom o'tkazish;
- dublikat nazorati, kartalarni birlashtirish, savat;
- shikoyatlar va tovar so'rovlari;
- muhim (★) belgisi;
- mijoz tarixi;
- lid manbalari va o'z formamiz (ochiq havola);
- hamma kanallar uchun umumiy **lid qabul qilish yo'li** (`ingestLead`);
- Sozlamalar: voronka, taqsimlash, manbalar, mijoz maydonlari, rad etish sabablari, viloyatlar.

**Kirmaydi:**
| Narsa | Qaysi modulda |
|---|---|
| Xabarlar, «javob kerak» belgisini xabar bo'yicha qo'yish, aralashuvlar jurnali, kanal tanlash | 2-modul |
| Vazifalar (doskadagi «⏰», «Vazifa yo'q», vazifa oynasi) | 3-modul. Bu modulda faqat ulanish nuqtasi bor |
| Buyurtmalar va «Xaridlar» tab | 4-modul |
| Ish jadvali va smena | `lib/shift` (S.2.6), 5-modul amalga oshiradi. Bu modul faqat `shift.isOnShift` / `shift.filterOnShift` ni chaqiradi (1.9.4) |
| 15 daqiqa qoidasi, 7+2 kun, AI bosqich o'tkazishi, avtoxabarlar, forma SMS va signal | 6-modul |
| Facebook Lead Ads, kanallar, telefoniya, mobil ilova arizasi | Integratsiyalar. Hammasi `ingestLead`ni chaqiradi |

## 1.2. Asosiy tushunchalar va o'zgarmas qoidalar

1.2.1. **Mijoz** (`Client`) — bitta odam yoki do'kon. Har mijoz bitta segmentda bo'ladi: `RETAIL` yoki `WHOLESALE`.

1.2.2. **Murojaat** (`Deal`) — mijozning bitta savdo jarayoni. Holatlari:
| `status` | Ma'nosi | `stageId` |
|---|---|---|
| `UNSORTED` | Saralanmagan, «Yangi kelganlar» navbatida | `null` |
| `OPEN` | Voronkada | majburiy |
| `WON` | Sotildi | oxirgi ochiq bosqich saqlanadi |
| `LOST` | Olmadi | xuddi shunday |
| `SPAM` | Spam / mavzuga aloqasiz | xuddi shunday |

1.2.3. **Bir mijozda bitta faol murojaat.** `UNSORTED`, `OPEN` va `SPAM` holatlari «faol» hisoblanadi. Manbaga ko'ra Spam ham faol: spam mijoz yana yozsa, xabar o'sha spam murojaatga tushadi va yangi murojaat ochilmaydi. Bu qoida bazada qisman noyob indeks bilan majburlanadi: `UNIQUE (clientId) WHERE status IN ('UNSORTED','OPEN','SPAM')`. Shuning uchun ikkita parallel so'rov ham ikkita murojaat ocha olmaydi.

1.2.4. **Murojaat raqami** `M1, M2…`: `Deal.number` (`Int`), PostgreSQL sequence orqali beriladi. O'zgarmaydi va takrorlanmaydi. **Mijoz raqami** `Client.number` ham xuddi shunday.

1.2.5. **Mas'ul** — `Client.ownerId`. Mas'ul murojaatga emas, **mijozga** biriktiriladi (manbadagidek).

1.2.6. Yangi xabar mijozning **faol** murojaatiga bog'lanadi. Faol murojaat bo'lmasa (oxirgisi `WON` yoki `LOST`), yangi murojaat ochiladi (1.8).

## 1.3. Voronka bosqichlari

1.3.1. Jadval `PipelineStage`: `id`, `segment`, `position`, `nameUz`, `nameRu`, `color`, `role?`, `isDeleted`.

1.3.2. **`role` (bosqich vazifasi).** Manbada avtomatik qoidalar bosqichni **nomidagi so'z** bo'yicha topadi («qiziq», «narx»…). Bu ishonchsiz: nom o'zgarsa, qoida jimgina o'chib qoladi. Bizda har bosqichga ixtiyoriy `role` beriladi va avtomatika shu bo'yicha ishlaydi. Bir segmentda har `role` ko'pi bilan bitta bosqichda bo'ladi.
| `role` | Standart bosqich (Dona) |
|---|---|
| `NEW` | Yangi so'rov |
| `VEHICLE` | Avtomobil aniqlanmoqda |
| `INTERESTED` | Qiziqmoqda |
| `PRICE_GIVEN` | Narx berildi |
| `FOLLOW_UP` | Qayta aloqa |

Optomda standart bosqichlar: Yangi so'rov (`NEW`) → Prays yuborildi → Sinov buyurtma → Doimiy mijoz.

1.3.3. Sotildi, Olmadi, Saralanmagan va Spam bosqich emas, `status`. Ular o'chirilmaydi va tartibi o'zgarmaydi.

1.3.4. **Qoidalar:**
- Har segmentda kamida 1 ta bosqich bo'ladi.
- Ichida `OPEN` murojaat bor bosqichni o'chirib bo'lmaydi → `409 STAGE_NOT_EMPTY`.
- Nom (uz) majburiy, 1–50 belgi. Ruscha nom bo'sh bo'lsa, o'zbekchasi ishlatiladi.
- O'chirish yumshoq (`isDeleted`), chunki tarixda eski bosqich nomi ko'rinishi kerak.
- Voronkadagi **1-bosqich** = `position` bo'yicha eng kichik o'chirilmagan bosqich.

1.3.5. API: `GET /api/v1/pipeline/stages` (hamma CRM rollari, joriy segment). `PUT /api/v1/pipeline/stages` (`settings.manage`) butun ro'yxatni bitta tranzaksiyada saqlaydi: `{ stages: [{ id?, nameUz, nameRu, color, role? }] }`. Tartib massivdagi joylashuv bo'yicha bo'ladi. Ro'yxatda yo'q eski bosqich o'chirilgan hisoblanadi, ichi bo'sh bo'lishi shart.

1.3.6. Seed: yangi bazada ikkala segment uchun standart bosqichlar yaratiladi.

## 1.4. Mijoz ma'lumotlari

### 1.4.1. `Client`
| Maydon | Tur | Qoida |
|---|---|---|
| `number` | Int, noyob | Sequence |
| `segment` | `Segment` | |
| `name` | string 1–150 | Majburiy |
| `ownerId` | uuid? | Mas'ul. Bazada `User`ga FK emas (0-modul jadvali o'zgarmasligi uchun); yaxlitlikni servis tekshiradi (1.22) |
| `region` | string? | `Setting clients.regions` ro'yxatidan |
| `sourceCode` | string? | «Qayerdan keldi», `Setting clients.sources` ro'yxatidan |
| `leadSourceId` | uuid? | Qaysi manbadan kelgan (1.11) |
| `locale` | `uz` / `ru` | Mijozning tili, standart `uz` |
| `contactHours` | `{start,end}` | Standart 09:00–19:00 |
| `telegramUsername` | string? | 4–32 belgi, `[a-zA-Z0-9_]`. Saqlashda `@` va `t.me/` olib tashlanadi |
| `avatarUrl` | string? | |
| `customFields` | Json | `{ [fieldId]: value }` (1.10) |
| `isBlocked` | bool | Avtomatik xabarlar va qoidalar tegmaydi. `PATCH /clients/:id` orqali o'zgaradi, faqat `clients.block` ruxsati bilan (1.14.2) |
| `isHiddenNumberBucket` | bool | «Yashirin / noma'lum raqamlar» umumiy kartasi. Avtomatika tegmaydi |
| `pausedUntil` | timestamptz? | «Kelishilgan aloqa sanasi» (3-modul qo'yadi) |
| `waitingForProduct` | bool | Kutilayotgan tovar so'rovi bor |
| `lastInboundAt`, `lastOutboundAt`, `lastMessageAt` | timestamptz? | `touchClientMessageTimes` (2-modul chaqiradi) va `ingestLead` 4-qadami yangilaydi |
| `lastInboundPreview` | string? (120) | Oxirgi kiruvchi xabar matnining boshi. Doska kartochkasi uchun (1.6.4) |
| `lastInboundChannel` | `Channel`? | Oxirgi kiruvchi xabar kanali. Doska kartochkasi uchun (1.6.4) |
| `firstContactUserId` | uuid? | Mijoz bilan birinchi bog'langan xodim (birlashtirishda kerak) |
| `searchText` | text | Qidiruv uchun normallashtirilgan matn (1.13.2) |
| `createdAt`, `updatedAt`, `deletedAt?`, `deletedById?`, `version` | | |

### 1.4.2. Telefonlar — `ClientPhone`
- Maydonlar: `id`, `clientId`, `segment` (mijoznikidan ko'chiriladi), `raw` (kiritilgani), `e164` (`+998901234567`), `key` (**oxirgi 9 raqam**, dublikat kaliti), `isPrimary`, `position`.
- Normallashtirish: hamma raqam bo'lmagan belgilar olinadi. Kamida 9 raqam bo'lishi kerak, aks holda `400 CLIENT_PHONE_INVALID`. 9 raqam bo'lsa, `+998` qo'shiladi.
- **Noyoblik:** `UNIQUE (segment, key)` faqat o'chirilmagan mijozlar uchun. Bitta raqam bitta segmentda faqat bitta kartada turadi. Dona va Optomda alohida karta bo'lishi mumkin (manba: birlashtirish faqat bir bo'limda).
  - Manbada dublikatlar har 2 daqiqada fon ishi bilan birlashtiriladi. Bizda dublikat bazaga umuman **tushmaydi**, shuning uchun bu fon ishi kerak emas.
- Kompaniyaning o'z raqamlari (`Setting company.ownPhones`) hech qachon mijozga qo'shilmaydi.
- Bitta mijozda bitta raqam ikki marta saqlanmaydi. Birinchi raqam asosiy (`isPrimary`).

### 1.4.3. Kanal profillari — `ClientIdentity`
Mijozning Telegram, Instagram va boshqa kanallardagi profili. Hozir jadval va servis tayyorlanadi, kanallar keyin ulanadi.
`id`, `clientId`, `channel` (`TELEGRAM` | `TELEGRAM_BUSINESS` | `INSTAGRAM` | `MESSENGER` | `WHATSAPP` | `SMS` | `PHONE` | `FORM` | `TEST`), `accountId` (qaysi ulangan akkauntimiz), `externalId`, `username?`, `displayName?`, `avatarUrl?`, `createdAt`.
- `UNIQUE (channel, accountId, externalId)`. Bir xil Instagram yoki Facebook ID ikkita kartada bo'la olmaydi, shuning uchun manbadagi bu fon birlashtirish ham kerak emas.

### 1.4.4. Mashinalar — `ClientVehicle`
`id`, `clientId`, `model` (majburiy, 1–100), `year?` (1950 – joriy yil + 1), `vehicleTypeCode?` (`Setting vehicles.types`dan: Benzin / Gibrid / Elektr), `mileageKm?` (≥ 0), `vin?` (17 belgi, katta harf), `plateNumber?` (katta harf, bo'shliqsiz saqlanadi), `createdAt`.
- `Deal.vehicleId` — murojaat uchun tanlangan mashina.
- Model kiritilganda `GET /api/v1/vehicles/models?q=` tayyor ro'yxatdan taklif beradi (`VehicleModel` ma'lumotnomasi, seed bilan to'ldiriladi).
- `VehicleModel` maydonlari (S.8): `id`, `make`, `model`, `name`, `key`, `imageUrl?`, `externalId?`, `isActive`, `searchText`. Noyoblik `make` va `model`dan normallashtirilgan `key` ustuni bo'yicha (1.22).
- Servislar (S.3.2): `resolveVehicleModel(text, { create }, opts) → { vehicleModelId } | null` (4 va 8-modul) va `upsertVehicleModels(items: { make, model, imageUrl?, externalId? }[], opts) → { created, updated }` (9-modul, 1C).

### 1.4.5. Manzillar — `ClientAddress`
`id`, `clientId`, `lat`, `lng`, `label?`, `createdAt`.
- `addAddress(clientId, { lat, lng, label? }, opts) → { added: boolean }` servisi (2-modul chatdagi lokatsiyadan chaqiradi): mavjud manzildan **40 m** ichida bo'lsa qo'shilmaydi (Haversine formulasi bilan). Ko'pi bilan **8 ta**; to'qqizinchisi qo'shilmaydi.

### 1.4.6. Optom do'kon — `ClientWholesaleProfile` (1:1)
`shopName?`, `priceType?` (`Setting wholesale.priceTypes`), `market?`, `forVehicles?`, `monthlyVolume?`.
«Qarz (1C)» maydoni integratsiyalarda qo'shiladi.

### 1.4.7. Muhim belgisi — `ClientStar`
`(userId, clientId)` juftligi. Har xodimning o'zi uchun; boshqalar ko'rmaydi.

## 1.5. Ko'rish huquqi (kim nimani ko'radi)

Hamma so'rovlar joriy segment (0.4) bo'yicha filtrlanadi. O'chirilgan mijozlar ko'rinmaydi, savat bundan mustasno.

| Joy | Admin (`clients.readAll`) | Operator / Optom menejer |
|---|---|---|
| Savdo doskasi | Hamma murojaat, mas'ul filtri bilan | Faqat `client.ownerId = men` bo'lgan murojaatlar |
| «Yangi kelganlar» | Hammasi | Hammasi (mas'ulsizlar) |
| Mijozlar sahifasi | Hammasi, mas'ul filtri bilan | **Segmentdagi hammasi** (manba 02, 1.3-band: «ro'yxat cheklanmagan»). Mas'ul filtri yo'q |
| Mijoz kartasini ochish | ✓ | ✓. Boshqa xodim mijoziga **yozish** 2-modul qoidasi bilan cheklanadi |
| Tarix (`ClientEvent`) | ✓ (`clients.history`) | — |

> Izoh: manbaning 01-faylidagi jadvalda «operator faqat o'ziniki» deyilgan, 02-faylda esa «Mijozlar sahifasida ro'yxat cheklanmagan». Batafsilroq manba 02 bo'lgani uchun shu olindi. 1.17-bandga qarang.

## 1.6. Savdo doskasi

### 1.6.1. `GET /api/v1/deals/board`
Parametrlar: `ownerId?` (faqat admin), `q?`, `noTask?` (bool), `includeClosed?` (bool).

Javob: har bosqich uchun quyidagi blok, `includeClosed` bo'lsa `won` va `lost` kalitlarida (`WON` va `LOST` murojaatlar) xuddi shunday bloklar ham qo'shiladi. `count` va `sumUzs` faqat oxirgi **30 kunda** faol murojaatlarni sanaydi; eskilari `oldCount`da (1.22):
```json
{ "stages": [ { "stageId": "…", "count": 41, "sumUzs": "12500000.00",
    "items": [ /* 20 ta kartochka */ ], "nextCursor": "…",
    "oldCount": 7 } ],
  "unsortedCount": 3, "noTaskCount": 5,
  "won":  { "count": 120, "sumUzs": "…", "items": [], "nextCursor": null, "oldCount": 0 },
  "lost": { "count": 80, "sumUzs": "…", "items": [], "nextCursor": null, "oldCount": 0 },
  "closed": { "wonCount": 120, "lostCount": 80 } }
```

1.6.2. **Faollik.** `Deal.lastActivityAt = max(deal.createdAt, client.lastInboundAt)`. Bu denormallashtirilgan ustun: `ingestLead` 4-qadami va `touchClientMessageTimes` (`lastInboundAt` bo'lsa) yangilaydi. Ustunda faqat oxirgi **30 kunda** faol murojaatlar chiqadi, ular `lastActivityAt desc` bo'yicha tartiblanadi. Eskilari `oldCount`da sanaladi va alohida yo'l bilan olinadi.

1.6.3. **Bitta ustunni sahifalash:** `GET /api/v1/deals/board/stages/:stageId?cursor=&old=true|false&…filtrlar` → `{ items, nextCursor }`. Har sahifada 20 ta.

1.6.4. **Kartochka maydonlari:** `dealId`, `number`, `version`, `clientId`, `clientName`, `amount`, `needsReply`, `lastInboundText` (`Client.lastInboundPreview`dan, 120 belgigacha), `channel` (`Client.lastInboundChannel`dan; bo'lmasa telefondan boshqa birinchi kanal yoki manba), `lastInboundAt`, `primaryTask: { dueAt, isOverdue } | null`. `primaryTask` `Deal.primaryTaskDueAt`dan olinadi; 3-modul `setDealPrimaryTask` chaqirguncha `null` qaytadi.

1.6.5. **Summalar** `count` va `sumUzs` (faqat oxirgi 30 kun, 1.6.1) bitta `GROUP BY stageId` so'rovi bilan hisoblanadi. Har bosqich uchun alohida so'rov qilinmaydi.

1.6.6. **Indekslar:** `Deal (segment, status, stageId, lastActivityAt desc)`, `Deal (segment, status) WHERE "primaryTaskId" IS NULL` («Vazifa yo'q» filtri uchun), `Client (segment, ownerId)`.

## 1.7. Murojaat amallari

Har amal: ruxsat tekshiriladi → `version` tekshiriladi (A.5.4) → bitta tranzaksiya → `ClientEvent` yoziladi → hodisa yuboriladi (1.16). Hamma amal servis orqali, `actor` va `opts` bilan bajariladi: `changeDealStage`, `winDeal`, `loseDeal`, `markSpam`, `reopenDeal`. HTTP yo'llari shu servislarni chaqiradi; 4 va 6-modul ham ularni to'g'ridan-to'g'ri ishlatadi (S.1.4, S.3.2).

### 1.7.1. Bosqichni o'zgartirish — `PATCH /api/v1/deals/:id/stage`
Tana: `{ stageId, expectedFromStageId?, version }`. Servis: `changeDealStage(dealId, { stageId, expectedFromStageId?, version? }, actor, opts) → { result: 'CHANGED' | 'STATE_CHANGED' }`.
- Faqat `OPEN` yoki `UNSORTED` murojaatda. `UNSORTED`dan o'tkazilsa, `status = OPEN` bo'ladi.
- `stageId` joriy segmentniki bo'lishi va o'chirilmagan bo'lishi shart.
- `expectedFromStageId` berilgan va murojaatning joriy bosqichi unga mos kelmasa (yoki murojaat `OPEN` emas), servis o'zgartirmaydi va `{ result: 'STATE_CHANGED' }` qaytaradi (xato emas).
- `Deal.stageChangedAt = now`. `stageChangedManuallyAt = now` faqat `actor.type = USER` bo'lganda qo'yiladi (AI qoidasi 3 kun tegmasligi uchun, 6-modul).
- Tarix: `deal.stage_changed { from, to }`. Hodisa `deal.stage_changed` payloadi S.4.1 bo'yicha (`{ dealId, clientId, segment, from, to, toRole, actorType, at }`). Yangi vazifa avtomatik qo'yilmaydi.

### 1.7.2. Sotildi — `POST /api/v1/deals/:id/win`
Tana: `{ amount?: Decimal (≥ 0), version }`.
- `Setting sales.wonOnlyFromOrder = true` bo'lsa → `409 DEAL_WON_ONLY_FROM_ORDER`.
- Natija: `status = WON`, `closedAt`, `wonAmount`, `needsReply = false`. Ochiq aloqa vazifalari yopiladi (`deal.closed` hodisasi orqali 3-modul yopadi). Tarixda `manual: true`.
- `amount` berilgan bo'lsa, 4-modul ulanganda qo'lda kiritilgan buyurtma yaratiladi (`deal.won` hodisasi, `manual = true`, orqali). Hozircha summa `Deal.wonAmount`da saqlanadi.
- Hodisa `deal.won { dealId, clientId, amount?, manual, orderId?, closedAt }` (S.4.1).
- Buyurtmadan sotilganda 4-modul `winDealFromOrder(dealId, { orderId, amount }, actor, opts)` servisini chaqiradi (S.3.2): `status = WON`, `deal.won { manual: false, orderId }`. `Setting sales.wonOnlyFromOrder` bu servisga ta'sir qilmaydi.

### 1.7.3. Olmadi — `POST /api/v1/deals/:id/lose`
Tana: `{ reasonCode, comment?, commentCode?, productText?, version }`. Servis: `loseDeal(dealId, { reasonCode, comment?, commentCode?, productText?, version? }, actor, opts)`.
- Sabablar `Setting deals.lostReasons` ro'yxatidan olinadi. Har sababda `requiresComment` va `requiresProduct` bayroqlari bor. Standart 9 ta sabab:

| code | Nomi | Majburiy qo'shimcha |
|---|---|---|
| `NO_ANSWER` | Javob bermadi | — |
| `WILL_THINK` | O'ylab ko'raman dedi | — |
| `PRICE` | Narxi to'g'ri kelmadi | — |
| `NOT_NEEDED_NOW` | Hozir kerak emas ekan | — |
| `TERMS` | Shartlari mos kelmadi | — |
| `BOUGHT_ELSEWHERE` | Boshqa joydan oldi | — |
| `OUT_OF_STOCK` | Tovar yo'q edi | `productText` |
| `JUST_ASKED_PRICE` | Shunchaki narx so'radi | — |
| `OTHER` | Boshqa sabab | `comment` |

- Natija: `status = LOST`, `lostReasonCode`, `lostComment`, `closedAt`, `needsReply = false`. 3-modul ochiq «Keyingi aloqa» va «Javob berish» vazifalarini bekor qiladi.
- `requiresProduct` bo'lsa: `ProductRequest` yaratiladi (1.12.2) va `client.waitingForProduct = true`.
- Avtomatik yopishda (6-modul) shu servis `actor = SYSTEM` bilan chaqiriladi va `commentCode` beradi: `auto_9d` yoki `auto_follow_up_2d`. Serverda matn saqlanmaydi: `lostComment = null`, kod `ClientEvent.data.commentCode`da turadi. Matnni («Javob bermadi (avto, 9 kun)», «… (avto, Qayta aloqa 2 kun)») frontend kod bo'yicha yasaydi (S.1.8).

### 1.7.4. Spam — `POST /api/v1/deals/:id/spam`
Tana: `{ reason: "AD_SPAM" | "WRONG_CHAT", comment?, version }`. Natija: `status = SPAM`, `closedAt`, `needsReply = false`. Doskada ko'rinmaydi.

### 1.7.5. Qayta ochish — `POST /api/v1/deals/:id/reopen`
Tana: `{ reason (1–500, majburiy), version }`.
- `WON`, `LOST` yoki `SPAM` holatidagi murojaat uchun. `SPAM`ni faqat `deals.reopenSpam` ruxsati bilan ochsa bo'ladi.
- Natija: `status = OPEN`, `stageId` = 1-bosqich, `needsReply = true`, yopilish maydonlari tozalanadi.
- Mijozda boshqa faol murojaat bo'lsa → `409 DEAL_ACTIVE_EXISTS`.
- Hodisa `deal.reopened { dealId, clientId }` chiqariladi (6-modul tinglaydi, S.4.1).

### 1.7.6. Mashina tanlash — `PATCH /api/v1/deals/:id`
Tana: `{ vehicleId?, amount?, version }`. Tarix: `deal.vehicle_selected`, `deal.amount_changed`.

### 1.7.7. «Javob kerak» belgisini qo'lda yoqish — `POST /api/v1/deals/:id/mark-unread`
`needsReply = true` qiladi. Belgini 2-modul avtomatik o'chiradi.

## 1.8. Lid qabul qilish yo'li — `ingestLead()`

Hamma manbalar (forma, keyin kanallar va telefoniya) lid yaratish uchun **bitta servis**dan foydalanadi:
```ts
ingestLead({
  segment, leadSourceId?, channel,
  identity?: { channel, accountId, externalId, username?, displayName?, avatarUrl? },
  phones?: string[], name?, region?, vehicle?: { model, year? },
  customFields?: Record<string, unknown>, note?,
  forceStage?: 'FIRST',      // telefon qo'ng'irog'i uchun
  defaultOwnerId?, targetStage?: 'UNSORTED' | 'FIRST' | stageId,
  inbound?: boolean = true,  // false: chiquvchi (echo), 4-qadam bajarilmaydi
  noDeal?: boolean = false   // true: murojaat ochilmaydi, deal = null
}, opts?: { tx? }) → { client, deal: Deal | null, isNewClient, isNewDeal }
```
Chaquvchilar: 1 (forma), 2, 8, 9 (S.3.2).

Ketma-ketlik (hammasi bitta tranzaksiyada, `SERIALIZABLE` emas; poygadan tranzaksiya qulfi himoya qiladi, noyob indekslar oxirgi to'siq bo'lib qoladi):
1. **Mijozni topish.** Qidirishdan oldin telefonlar (`segment` + `key`) va `identity` (`channel`, `accountId`, `externalId`) kalitlariga tranzaksiya qulfi olinadi (`pg_advisory_xact_lock`, kalitlar tartiblangan holda): parallel so'rovlar ketma-ket bajariladi (1.22). Keyin: avval `identity` bo'yicha, keyin `phones` bo'yicha (shu segmentda, `key`). Telefon bo'yicha qidiruv faqat `Setting leads.duplicateControl = true` (standart) bo'lsa ishlaydi. Topilmasa yangi mijoz yaratiladi:
   - `name`: berilgan ism → profil nomi → telefon → `"Ariza (manba nomi)"`;
   - `ownerId`: `defaultOwnerId` (manba sozlamasidan) yoki `null`.
   Qulf tufayli parallel so'rov ikkinchi mijoz yarata olmaydi: u birinchi tranzaksiya tugagach mavjud mijozni topadi va 2-qadamga o'tadi. (PostgreSQL xatodan keyin tranzaksiyani bekor qiladi, shuning uchun «noyob indeks xatosini ushlab, qayta o'qish» bitta tranzaksiyada ishlamaydi.)
2. **Mavjud mijozni boyitish:** viloyat bo'sh bo'lsa to'ldiriladi; yangi mashina bo'lsa qo'shiladi (`client.vehicle_added`); yangi telefonlar qo'shimcha raqam bo'ladi (har biri uchun `client.phone_added { source: 'LEAD' }`); qo'shimcha maydonlar yangilanadi; yangi `identity` qo'shiladi.
3. **Murojaat:** faol murojaat bo'lsa, o'sha ishlatiladi (`isNewDeal = false`). Bo'lmasa yangisi ochiladi (`noDeal = true` bo'lsa ochilmaydi va `deal = null` qaytadi):
   - `forceStage = FIRST` bo'lsa → 1-bosqich (`OPEN`);
   - mijozning mas'uli bor bo'lsa → 1-bosqich;
   - aks holda `targetStage`: `UNSORTED` → `UNSORTED`; `FIRST` yoki aniq bosqich → `OPEN`;
   - `targetStage` berilmagan bo'lsa: `Setting leads.unsortedEnabled = true` (standart) → `UNSORTED`, aks holda 1-bosqich.
   - Agar `forceStage = FIRST` va faol murojaat `UNSORTED` bo'lsa, u 1-bosqichga o'tkaziladi.
4. Faqat `inbound = true` bo'lsa (standart): `deal.needsReply = true`, `deal.lastActivityAt = now`, `client.lastInboundAt = now`. `inbound = false` bo'lsa bu qadam bajarilmaydi.
5. Tarix (`client.created`, `deal.created`) va hodisalar yoziladi (S.4.1: yangi telefon uchun `client.phone_added`, yangi mashina uchun `client.vehicle_added`). Bildirishnomani 3-modul `deal.created` hodisasi orqali beradi.

1.8.1. Mobil ilova, OLX va Uzum alohida mantiq emas. Ular `LeadSource` turi bo'lib, shu yo'ldan foydalanadi.

## 1.9. «Yangi kelganlar», qabul qilish va taqsimlash

### 1.9.1. Navbat — `GET /api/v1/deals/unsorted`
Ro'yxat sharti: `status = UNSORTED`, mijozning mas'uli yo'q, o'chirilmagan. `lastActivityAt asc` bo'yicha tartiblanadi (eng uzoq kutgan birinchi). Qatorda: mijoz, kanal, oxirgi xabar vaqti va matni.

> Manbada yana «hali hech bir xodim javob bermagan» sharti bor. Xodim javob bergan murojaat 1.9.3 bo'yicha darhol navbatdan chiqadi, shuning uchun alohida tekshiruv kerak emas.

### 1.9.2. Qabul qilish — `POST /api/v1/deals/:id/accept`
Poygaga chidamli bitta SQL bilan:
```sql
UPDATE "Client" SET "ownerId" = $me, version = version + 1
WHERE id = $clientId AND ("ownerId" IS NULL OR "ownerId" = $me) AND "deletedAt" IS NULL
RETURNING id
```
- 1 qator yangilansa: murojaat `UNSORTED` bo'lsa, `OPEN` va 1-bosqich bo'ladi; `needsReply = false`. Tarix: `deal.accepted`. Hodisa `deal.accepted` hammaga yuboriladi, shunda boshqalar ekranidan navbatdagi qator yo'qoladi. Mas'ul haqiqatan o'zgargan bo'lsa, `client.assigned { via: 'ACCEPT' }` ham chiqariladi.
- 0 qator yangilansa → `409 DEAL_ALREADY_TAKEN`, `details: { ownerId, ownerName }`.
- Admin, operator va optom menejer qabul qila oladi. Usta va kuryer CRM'ga umuman kira olmaydi (0.6.3), ruxsat to'plami bo'sh (S.5.1), shuning uchun `accept` uchun ularga alohida tekshiruv kerak emas (1.22).

### 1.9.3. Birinchi javob bergan xodimga avtomatik biriktirish
`claimOnFirstReply(clientId, userId, opts) → { result: 'CLAIMED' | 'NOT_CLAIMED' | 'TAKEN', ownerId, ownerName }` servisi. 2-modul xodim xabar yuborganda, 9-modul telefoniya esa xodim gaplashganda chaqiradi.
- Mijoz mas'ulsiz va xodim admin emas bo'lsa, 1.9.2 dagi SQL bilan mas'ul bo'ladi (`CLAIMED`). Tarix: «birinchi yozdi — avtomatik biriktirildi». Biriktirilsa, `client.assigned { via: 'FIRST_REPLY' }` chiqariladi.
- Murojaat `UNSORTED` bo'lsa, `OPEN` va 1-bosqich bo'ladi (manbadagi «2 daqiqada o'zi o'tadi» o'rniga darhol). Optom xodimi uchun ham murojaat o'tadi, lekin manbadagidek mas'ul **qilinmaydi** («admin va optom bo'lmasa»).
- Boshqa xodim allaqachon olgan bo'lsa, natija `TAKEN` qaytadi va 2-modul xabarni yubormaydi (manba 3.5, «poyga himoyasi»).

### 1.9.4. Taqsimlash sozlamasi — `DistributionConfig` (har segmentga bittadan)
| Maydon | Ma'nosi |
|---|---|
| `mode` | `ROUND_ROBIN` («🔁 Navbat bilan») yoki `FIRST_REPLY` («⚡ Kim birinchi javob bersa») |
| `members` | `[{ userId, receivesLeads: bool }]`. Faqat segmentga mos roldagi faol xodimlar. A'zolar **o'qishda** segment xodimlaridan (`users.listSegmentStaff`) hisoblanadi: saqlangan ro'yxatda yo'q xodim `receivesLeads = true` bilan chiqadi, faolsizlantirilgan yoki o'chirilgan chiqmaydi (1.22) |
| `lastAssignedUserId` | Aylanma navbatning oxirgi joyi |

- Yangi faol operator yaratilsa, avtomatik a'zo bo'ladi (`receivesLeads = true`). O'chirilgan yoki faolsizlantirilgan xodim ro'yxatdan olinadi. Ro'yxatni o'qishda hisoblash shunday ta'minlanadi; 0-modul `user.created`, `user.updated`, `user.deleted` hodisalarining tinglovchilari (async) esa saqlangan ro'yxatni tozalaydi.
- Servis `getDistributionMembers(segment) → { userId, receivesLeads }[]` (`userId` tartibida, faqat faol). 3 va 6-modul shuni chaqiradi.
- Smena: `shift.isOnShift(userId, at?)` va `shift.filterOnShift(userIds, at?)` (`lib/shift`, S.2.6). 5-modul `registerShiftProvider` bilan o'z amalga oshirishini ulagunga qadar standart: `company.workHours` va dam olish kunisiz. 5-modul uni xodim jadvali va dam olish kunlari bilan almashtiradi.
- API: `GET /api/v1/distribution` va `PUT /api/v1/distribution` (`settings.manage`). Javobda har a'zo uchun `onShiftNow` ham qaytadi.

### 1.9.5. Navbat bilan taqsimlash ishi (worker, har 2 daqiqada, har segment uchun)
Faqat `mode = ROUND_ROBIN` bo'lsa ishlaydi:
1. Nomzodlar: `receivesLeads`, faol va hozir smenada (`shift.filterOnShift`) bo'lgan a'zolar, `userId` bo'yicha tartiblangan. Bo'sh bo'lsa, ish to'xtaydi va murojaatlar navbatda qoladi.
2. Navbatdagilar: `UNSORTED` murojaatlar va mas'ulsiz mijozlarning `OPEN` murojaatlari, `lastActivityAt asc`, oxirgi **3 kun** ichidagilar. Bir o'tishda ko'pi bilan 200 ta.
3. Har biri uchun (faqat `UNSORTED` murojaat 1-bosqichga o'tkaziladi; `OPEN` murojaat o'z bosqichida qoladi, 1.22):
   - mijozda mas'ul bo'lsa, `UNSORTED` murojaat 1-bosqichga o'tadi, `OPEN` murojaatga tegilmaydi;
   - aks holda `lastAssignedUserId`dan keyingi nomzod tanlanadi va 1.9.2 SQL bilan mas'ul qilinadi (`ownerId IS NULL` sharti). `UNSORTED` murojaat 1-bosqichga o'tadi; mas'ulsiz mijozning `OPEN` murojaati o'z bosqichida qoladi, faqat mas'ul tayinlanadi. Tarix: «navbat bilan → xodim».
4. Har mijoz uchun `client.assigned { via: 'ROUND_ROBIN' }` chiqariladi. Bildirishnoma va Telegramni 3-modul beradi (S.4.1).
5. Bir vaqtda ikki worker ishlamasligi uchun Redis lock `lock:distribution:{segment}` (TTL 90 s) olinadi.

### 1.9.6. Admin navbatdan xodimga berishi
Navbat oynasidagi «Xodimga berish…» alohida yo'l emas, 1.9.7 dagi `POST /api/v1/clients/assign` ishlatiladi.

### 1.9.7. Mas'ulni o'zgartirish — `POST /api/v1/clients/assign`
Ruxsat `clients.assign`. Tana: `{ clientIds: uuid[] (1–500), ownerId: uuid | null, reason: string (1–500, majburiy) }`.
- `ownerId` xodim faol va segmentga mos roldagi bo'lishi shart, admin ham bo'lishi mumkin. Aks holda `400 CLIENT_OWNER_INVALID`.
- Har mijozda: `UNSORTED` murojaat 1-bosqichga o'tadi, ochiq vazifalar yangi mas'ulga o'tadi (`client.assigned` hodisasi orqali 3-modul bajaradi). Oldingi sotuvlar egasi o'zgarmaydi. Tarix: `client.owner_changed { from, to, reason }`.
- Hodisa `client.assigned { via: 'MANUAL' }`. Yangi mas'ulga bildirishnoma beriladi (3-modul).

## 1.10. Qo'shimcha maydonlar

1.10.1. `CustomFieldDefinition`: `id`, `segment?` (null = ikkalasi uchun), `name` (1–60), `type` (`TEXT` | `NUMBER` | `DATE` | `SELECT` | `PHONE` | `BOOLEAN`), `options` (`SELECT` uchun, 1–100 ta, takrorsiz), `position`, `isDeleted`.

1.10.2. Qiymatlar `Client.customFields` JSONB ustunida `{ [definitionId]: value }` ko'rinishida saqlanadi. Bu alohida EAV jadvaldan tez, kartani bitta so'rovda o'qish mumkin. Filtrlash uchun GIN indeks bor.

1.10.3. Validatsiya qiymat turi bo'yicha:
| Tur | Qiymat |
|---|---|
| `TEXT` | 0–1000 belgi |
| `NUMBER` | Son |
| `DATE` | `YYYY-MM-DD` |
| `SELECT` | `options` ichidan |
| `PHONE` | 1.4.2 dagi normallashtirish, lekin dublikat tekshiruvisiz |
| `BOOLEAN` | `true` / `false` |

`null` qiymat tozalash degani.

1.10.4. Maydon o'chirilsa, qiymatlari bazada qoladi, lekin API ularni qaytarmaydi (manba: «ko'rinmay qoladi»).

1.10.5. API: `GET /api/v1/custom-fields`, `PUT /api/v1/custom-fields` (`settings.manage`, butun ro'yxat bitta tranzaksiyada; nomsiz qatorlar tashlab yuboriladi).

## 1.11. Lid manbalari va formalar

### 1.11.1. `LeadSource`
| Maydon | Ma'nosi |
|---|---|
| `type` | `CHANNEL` (kanal sozlamasi) / `FORM` (o'z formamiz) / `LEAD_ADS` (keyin) / `MOBILE_APP` (keyin) |
| `channel?` | `CHANNEL` turi uchun |
| `segment` | Qaysi segmentga tushadi |
| `name`, `kind?` | Nom va kichik tur (`SITE` / `OLX` / `UZUM` / `INSTAGRAM_BIO`) |
| `slug` | Ochiq havola uchun: 10 belgili tasodifiy, noyob |
| `isActive` | ❚❚ / ▶ |
| `targetStage` | `DEFAULT` (umumiy qoida) / `UNSORTED` / `stageId` |
| `defaultOwnerId?` | `null` = taqsimot bo'yicha |
| `form` | Json: `{ title, description, buttonText, fields: [{ key, label, type: TEXT\|PHONE\|TEXTAREA, required, mapTo }] }` |
| `submissionsCount`, `lastSubmissionAt` | |
| `deletedAt?` | |

- `mapTo` qiymatlari: `client.name`, `client.phone`, `client.vehicle`, `client.region`, `deal.note`, `custom:{definitionId}`, `skip`.
- Yangi forma standart qiymatlari: sarlavha «Ariza qoldiring», matn «Operatorimiz tez orada siz bilan bog'lanadi.», tugma «Yuborish». Maydonlar: Ism (majburiy → `client.name`), Telefon (majburiy → `client.phone`), Mashina (→ `client.vehicle`).
  - Bu standart matnlar hozircha kodda turadi (`packages/shared`dagi `DEFAULT_LEAD_FORM`): shartnoma S.6 da bunga sozlama kaliti yo'q (1.22).
  - Manbadagi «Kolodka bo'yicha ariza» va «5 daqiqada» matnlari kompaniyaga xos, shuning uchun standartga kirmaydi: admin ularni forma sozlamasida (`form`) o'zi yozadi.

### 1.11.2. Admin API (`settings.manage`)
`GET/POST /api/v1/lead-sources`, `PATCH/DELETE /api/v1/lead-sources/:id`. O'chirilganda kelgan arizalar o'chmaydi.

### 1.11.3. Ochiq forma API (login talab qilinmaydi)
- `GET /api/public/forms/:slug` → forma ko'rinishi (sarlavha, maydonlar, logotip `company.logoUrl`). Faol bo'lmasa yoki topilmasa → `404 FORM_NOT_FOUND`.
- `POST /api/public/forms/:slug` → `application/json` yoki `application/x-www-form-urlencoded` qabul qilinadi. Tashqi saytdan ham yuborsa bo'ladi: bu yo'lda CORS ochiq, cookie yo'q.
- **Himoya:**
  - yashirin `website` maydoni (honeypot) to'ldirilgan bo'lsa, `200` qaytadi, lekin ariza saqlanmaydi;
  - bitta IP'dan 10 daqiqada 15 tadan ortiq ariza → `429`;
  - majburiy maydonlar va telefon tekshiriladi → `400` (maydon bo'yicha xatolar bilan).
- **Ishlash:**
  1. `FormSubmission` yoziladi: `id`, `leadSourceId`, `kind` (`FORM` | `LEAD_ADS`; bu yerda `FORM`), `payload` (xom), `ip`, `userAgent`, `clientId`, `dealId`, `submittedAt`, `externalId?` (Lead Ads uchun), `createdAt`.
  2. Maydonlar `mapTo` bo'yicha ajratiladi. `mapTo` bo'lmasa, nom bo'yicha taxmin qilinadi: ism/name → ism; phone/telefon/raqam → telefon; city/shahar/viloyat → viloyat; avto/mashina/car/model → mashina; qolgani izohga.
  3. Bir nechta ism qo'shib yoziladi. Birinchi telefon asosiy, qolganlari qo'shimcha.
  4. `ingestLead()` chaqiriladi. Forma uchun qoida: `targetStage = UNSORTED` bo'lsa-yu, mijozning mas'uli bor bo'lsa, murojaat 1-bosqichga tushadi (bu 1.8 ning 3-qadamida bor).
  5. `submissionsCount++`, `lastSubmissionAt` yangilanadi.
  6. `form.submitted` hodisasi yuboriladi, payload S.4.1 bo'yicha: `{ submissionId, leadSourceId, leadSourceName, leadSourceType, kind: 'FORM', clientId, dealId, submittedAt, fields: { label, value }[] }`. 2-modul chatga «📝 Yangi ariza» yozadi, 3-modul `FORM_SUBMITTED` vazifasini ochadi, 6-modul SMS va signal yuboradi.
- Javob `200 { ok: true }`. Frontend «✅ Rahmat! Arizangiz qabul qilindi…» matnini ko'rsatadi.

**Tashqi forma arizasi (Lead Ads).** 9-modul `recordExternalFormSubmission({ leadSourceId, kind: 'LEAD_ADS', externalId, submittedAt, fields, clientId, dealId }, opts) → { submissionId }` servisini chaqiradi (S.3.2): `FormSubmission` yozadi, `submissionsCount` va `lastSubmissionAt`ni yangilaydi va `form.submitted { kind: 'LEAD_ADS' }` chiqaradi. Mijoz va murojaatni 9-modul oldin `ingestLead` bilan ochadi. Bir xil `(leadSourceId, externalId)` ikkinchi marta kelsa, mavjud `submissionId` qaytadi.

### 1.11.4. Umumiy sozlamalar
| Kalit | Standart |
|---|---|
| `leads.unsortedEnabled` (segment) | `true` |
| `leads.duplicateControl` (segment) | `true` |

## 1.12. Shikoyatlar va tovar so'rovlari

### 1.12.1. `Complaint`
`id`, `clientId`, `text` (1–2000, majburiy), `orderId?`, `status` (`OPEN` | `RESOLVED`), `resolution?` (`REPLACED` | `REFUNDED` | `EXPLAINED` | `OTHER`), `resolutionComment?`, `createdById`, `resolvedById?`, `createdAt`, `resolvedAt?`.
API: `POST /api/v1/clients/:id/complaints`, `POST /api/v1/complaints/:id/resolve`, `GET /api/v1/clients/:id/complaints`. Chatga hodisa qatorini 2-modul `complaint.created` hodisasi orqali yozadi. Payload (S.4.1): `{ complaintId, clientId, orderId?, text, createdById }`; 3-modul `COMPLAINT` bildirishnomasini beradi.

### 1.12.2. `ProductRequest` (tovar so'rovi)
`id`, `clientId`, `dealId?`, `vehicleId?`, `text` (1–500), `status` (`PENDING` | `RESOLVED`), `resolution?` (`FOUND` | `TOLD_CLIENT` | `CLIENT_BOUGHT` | `NOT_NEEDED` | `OTHER`), `resolutionComment?`, `createdById`, `resolvedById?`, `createdAt`, `resolvedAt?`.
- Yaratilganda `client.waitingForProduct = true`. Mijozning oxirgi `PENDING` so'rovi hal bo'lganda `false` bo'ladi.
- Yaratilganda hodisa `product_request.created { productRequestId, clientId, dealId?, text, createdById }` chiqariladi (2-modul chat yozuvi, 3-modul `PRODUCT_REQUEST`).
- `resolvePendingProductRequests(clientId, { resolution: 'FOUND', actor }, opts) → { count }` servisi (3-modul tovar topilganda chaqiradi): mijozning hamma `PENDING` so'rovlarini yopadi.
- API: `POST /api/v1/clients/:id/product-requests`, `POST /api/v1/product-requests/:id/resolve`.

## 1.13. Mijozlar sahifasi

### 1.13.1. `GET /api/v1/clients`
Parametrlar: `tab` (`ALL` | `BOUGHT` | `NOT_BOUGHT` | `REQUESTS_PENDING` | `REQUESTS_RESOLVED` | `COMPLAINTS_OPEN` | `COMPLAINTS_RESOLVED`), `q?`, `ownerId?` (admin), `cursor`, `limit` (standart 20).
- Qator maydonlari: `id`, `number`, `name`, `avatarUrl`, `starred` (joriy xodim uchun), `primaryPhone`, `region`, `firstVehicle` (`model · yil`), `vehicleCount`, `channel` (telefondan boshqa birinchi kanal yoki manba), `ownerName`, `purchasesSumUzs`, `lastMessageAt`, so'rov yoki shikoyat tablarida `text`.
- Tartib: `lastMessageAt desc nulls last, id`.
- `BOUGHT` va `NOT_BOUGHT` tablari, shuningdek `purchasesSumUzs`, 4-modul ulanguncha `Client.purchasesCount` va `purchasesSumUzs` denormallashtirilgan maydonlariga tayanadi. 4-modul buyurtma berilganda bu maydonlarni yangilaydi.

`GET /api/v1/clients/counts?q=&ownerId=` — tablar bo'yicha sonlar, bitta so'rovda (`COUNT(*) FILTER (WHERE …)`).

### 1.13.2. Qidiruv (bu yerda va doskada)
- `Client.searchText` = ism, raqam, hamma telefonlar (raqamlari), usernamelar, mashina modellari va davlat raqamlari. Hammasi kichik harfda va **kirill → lotin** transliteratsiyasida («Али» va «Ali» bir xil topiladi).
- Mijoz, telefon, identity yoki mashina o'zgarganda servis `searchText`ni qayta hisoblaydi.
- Indeks: `pg_trgm` GIN (`searchText gin_trgm_ops`). So'rov ham shu tarzda normallashtiriladi va `ILIKE '%…%'` bilan qidiriladi. Kamida 2 belgi.
- So'rovda faqat raqamlar bo'lsa (≥ 4 ta), qo'shimcha ravishda `ClientPhone.key LIKE '%…'` bo'yicha ham qidiriladi.

### 1.13.3. Yangi mijoz — `POST /api/v1/clients`
Tana: `{ name, phone, vehicle?: { model, vehicleTypeCode? } }`.
- Telefon shu segmentda bazada bo'lsa → `409 CLIENT_EXISTS`, `details: { clientId }`. Frontend mavjud kartani ochadi.
- Yaratiladi:
  - mijoz: manba `PHONE`, mas'ul = joriy xodim (admin yaratsa, mas'ulsiz), segment = joriy;
  - murojaat: `OPEN`, 1-bosqichda.
- Tarix: `client.created`.

### 1.13.4. Eksport — `GET /api/v1/clients/export.csv`
Ruxsat `clients.export`. Filtrlar 1.13.1 dagidek. So'rov `exportClientRows(ctx)` servisi bilan bajariladi (7.9 fon eksporti bilan umumiy). Ustunlar 7-modulning 7.9.3 to'plami bo'yicha: `id` (`Client.number`), `name`, `phone` (`;` bilan), `region`, `source`, `owner` (login), `vehicle_model`, `vehicle_year` (bir nechta mashina bo'lsa birinchisi), `telegram`. Javob **oqim** (stream) bilan yuboriladi: kursor bilan 1000 tadan o'qiladi, xotiraga hammasi yuklanmaydi. UTF-8 BOM qo'yiladi (Excel uchun).

Import va fon eksporti uchun 1-modul `lib/registries.ts` dagi registrga o'zini ulaydi: `registerDataEntity({ entity: 'CLIENTS', importPermission: 'clients.import', exportPermission: 'clients.export', importRow: importClient, exportRows: exportClientRows })` (S.2.9, 7.9.3).

### 1.13.5. Savat
- `POST /api/v1/clients/trash` (`clients.trash`), tana: `{ clientIds }`. Natija: `deletedAt`, `deletedById`, tarixda «Savatga yuborildi». Telefon noyobligi bo'shaydi.
- `GET /api/v1/clients/trash` — oxirgi **30 kun** ichida o'chirilganlar.
- `POST /api/v1/clients/:id/restore` — tiklanadi. Telefoni boshqa kartada band bo'lib qolgan bo'lsa → `409 CLIENT_PHONE_TAKEN`, `details: { phone, clientId }`.
- 30 kundan eski o'chirilganlar ro'yxatda ko'rinmaydi, bazada yashirin qoladi (manbadagidek).

## 1.14. Mijoz kartasi

### 1.14.1. `GET /api/v1/clients/:id`
Javob: mijoz maydonlari, `phones`, `identities`, `vehicles`, `addresses` (8 tagacha), `customFields` (faqat o'chirilmagan ta'riflar), `wholesaleProfile`, `owner { id, name }`, `starred`, `activeDeal` (bosqich, raqam, sana, summa, mashina), `closedDeals` (oxirgi 20 tasi), `counts { purchases, openComplaints, pendingRequests }`.

### 1.14.2. Tahrirlash — `PATCH /api/v1/clients/:id`
Tana (hammasi ixtiyoriy): `{ name, phones: string[], telegramUsername, region, sourceCode, locale, isBlocked, customFields: { [id]: value|null }, wholesaleProfile, version }`.
- `isBlocked` ni faqat `clients.block` ruxsati bor xodim o'zgartiradi, aks holda `403`.
- Servislar (S.3.2): `updateClient(clientId, patch: { name?, region?, locale?, telegramUsername?, customFields?, isBlocked? }, actor, opts)` va `replaceClientPhones(clientId, phones[], actor, opts)`; ikkinchisi quyidagi qoidani bajaradi.
- `phones` berilsa, ro'yxat to'liq almashtiriladi: takrorlar birlashtiriladi, birinchisi asosiy bo'ladi. Boshqa kartadagi raqam → `409 CLIENT_PHONE_TAKEN`, `details: { phone, clientId, clientName }`.
- `customFields` qisman yangilanadi (JSONB `||`). `null` qiymat kalitni o'chiradi.
- Tarixga faqat o'zgargan maydonlar `before → after` ko'rinishida yoziladi.

### 1.14.3. Mashinalar
`POST /api/v1/clients/:id/vehicles`, `PATCH /api/v1/vehicles/:id`, `DELETE /api/v1/vehicles/:id`.
Mashina tanlash 1.7.6 dagi yo'l bilan bo'ladi.

### 1.14.4. Muhim belgisi
`PUT /api/v1/clients/:id/star` va `DELETE /api/v1/clients/:id/star`.

### 1.14.5. Segment almashtirish — `POST /api/v1/clients/:id/move-segment`
Tana: `{ to: "RETAIL" | "WHOLESALE" }`.

Kim qila oladi:
| Yo'nalish | Ruxsat |
|---|---|
| `RETAIL` → `WHOLESALE` | Admin yoki `OPERATOR` |
| `WHOLESALE` → `RETAIL` | Admin yoki `WHOLESALE_MANAGER` |

Boshqa hollarda `403`. Bir tranzaksiyada:
1. Telefon noyobligi tekshiriladi. Yangi segmentda shu raqamli karta bo'lsa → `409 CLIENT_PHONE_TAKEN` (avval birlashtirish kerak).
2. Mas'ul:
   - Optomga o'tishda: faol optom menejer bitta bo'lsa, u mas'ul bo'ladi; aks holda eski mas'ul optom xodimi bo'lsa qoladi, bo'lmasa `null`.
   - Donaga qaytishda: mas'ul optom xodimi bo'lsa, `null` bo'ladi.
3. Faol murojaat yangi segment voronkasining 1-bosqichiga o'tadi (`UNSORTED` bo'lsa, o'z holida qoladi).
4. `client.segment`, `ClientPhone.segment` va `Deal.segment` yangilanadi.
5. Hodisa `client.segment_moved`: 3-modul vazifalarni yangi mas'ulga o'tkazadi, 2-modul chatga «🏬 Optom bo'limiga o'tkazildi (kim)» yoki «🛒 Dona bo'limiga qaytarildi» ichki izohini yozadi.

### 1.14.6. Tarix — `GET /api/v1/clients/:id/events?cursor=`
Ruxsat `clients.history`. `ClientEvent` jadvali:
`id`, `clientId`, `dealId?`, `actorType` (`USER` | `AI` | `SYSTEM`), `actorId?`, `type`, `data` (Json: `{ from, to, reason, … }`), `createdAt`.
Indekslar: `(clientId, createdAt desc)` va `(createdAt)` (7-modul davr bo'yicha o'qiydi).
- `ClientEvent` — mijoz bo'yicha biznes tarixi, adminga kartada ko'rsatiladi.
- `AuditLog` (0.8) esa texnik va admin amallari jurnali. Ikkalasi alohida.

## 1.15. Kartalarni birlashtirish

### 1.15.1. Qo'lda — `POST /api/v1/clients/merge`
Ruxsat `clients.merge`. Tana: `{ primaryId, secondaryId }`.
- Ikkalasi bir segmentda, o'chirilmagan va har xil bo'lishi shart. Aks holda `400 CLIENT_MERGE_INVALID`.
- Ikki karta bir vaqtda birlashtirilmasligi uchun ikkalasi `SELECT … FOR UPDATE` bilan qulflanadi, ID tartibida.

### 1.15.2. `mergeClients(primaryId, secondaryId, actor, opts)` servisi
Imzo va hook konteksti S.2.3 da: `mergeClients(...) → { primaryId }`, `registerClientMergeHook(key, fn)`, `ClientMergeContext = { tx, primaryId, secondaryId, dealMoves, actor }`. `dealMoves` — `LOST (MERGED)` qilingan murojaatdan qolgan faol murojaatga ko'rsatuvchi `{ fromDealId, toDealId }` massivi (3-qadam).

Bitta tranzaksiyada:
1. **Birlashadigan ma'lumotlar** asosiy kartaga qo'shiladi:
   - telefonlar (takrorsiz; avval ikkinchisidan o'chiriladi, keyin asosiyga qo'shiladi, noyob indeks buzilmasligi uchun);
   - identity'lar, mashinalar, manzillar (8 ta limiti bilan);
   - avatar, viloyat, `telegramUsername` — asosiyda bo'sh bo'lsa;
   - `customFields` — asosiyda yo'q kalitlar;
   - optom profili — asosiyda bo'sh bo'lsa;
   - mas'ul — asosiyda bo'lmasa, `firstContactUserId` qoidasi bo'yicha (manba 3.3);
   - ism — asosiyning ismi faqat raqamdan iborat bo'lsa, ikkinchisining ismi olinadi.
2. **Ko'chiriladigan yozuvlar:** murojaatlar, shikoyatlar, so'rovlar, yulduzchalar, tarix. Boshqa modullar o'z yozuvlarini **merge hook** orqali ko'chiradi: `registerClientMergeHook(key, fn)` (`key` — yagona nom, masalan `4.sales`). 2-modul xabarlar va chatdagi qo'ng'iroq qatorlarini (`Call` ni 9-modul o'zi ko'chiradi), 3-modul vazifalar va bildirishnomalarni, 4-modul buyurtma va takliflarni ko'chiradi. Hook'lar modul raqami tartibida (2 → 3 → 4 → 6 → 8 → 9) va shu tranzaksiya ichida bajariladi.
3. **Ikkita faol murojaat** bo'lib qolsa:
   - bosqichi voronkada yuqoriroq bo'lgani qoladi (`OPEN` > `UNSORTED` > `SPAM`; ikkala `OPEN` bo'lsa, `position` kattasi);
   - ikkinchisi `LOST` qilinadi, `lostReasonCode = MERGED` (tizim sababi, ro'yxatda ko'rinmaydi);
   - uning xabarlari va buyurtmalari qolgan murojaatga bog'lanadi (hook'lar `dealMoves` bo'yicha).
4. Ikkinchi karta savatga tushadi: `deletedAt`, `mergedIntoId = primaryId`.
5. Ikkala kartaning tarixiga `client.merged` yoziladi. Asosiy kartaning `searchText`i qayta hisoblanadi.
6. Hodisa `client.merged { primaryId, secondaryId }` yuboriladi. Ochiq turgan ekranlar ikkinchi kartani yopib, asosiysini ochadi.

### 1.15.3. Avtomatik birlashtirish
- Telefon va identity bo'yicha dublikat bazada noyob indeks tufayli **paydo bo'lmaydi** (1.4.2, 1.4.3), shuning uchun manbadagi «har 2 daqiqalik fon birlashtirish» kerak emas.
- «Reklama formasi + Instagram, 3 soat» qoidasi integratsiyalar modulida, shu `mergeClients` orqali qilinadi.

## 1.16. Hodisalar

### 1.16.1. Ichki hodisa shinasi
Modullar bir-birining kodini to'g'ridan-to'g'ri chaqirmasligi uchun **ichki hodisa shinasi** ishlatiladi: `domainEvents.emit(name, payload, { tx })` (S.2.2).
- Tinglovchilar sinxron yoki BullMQ orqali asinxron bo'ladi. Sinxron tinglovchi emit qiluvchining `tx`ida bajariladi; asinxron tinglovchilar faqat tranzaksiya **commit bo'lgandan keyin** ishga tushadi (outbox emas, oddiy `afterCommit` navbati).
- Bu qoida 01-arxitektura.md ga ham kiritilgan (A.1.8). Hodisa nomlari va payloadlarning yagona manbasi S.4.1: jadvalda yo'q hodisani chiqarish taqiqlanadi.

### 1.16.2. Bu modul hodisalari
Jadval S.4.1 dagi 1-modul jadvaliga mos. Payload `packages/shared/events.ts` dagi `DomainEventMap`da.

| Hodisa | Payload | Tinglovchilar (rejim) |
|---|---|---|
| `client.created` | `{ clientId, segment, leadSourceId?, bulk? }` | 6 proyeksiya (async). `bulk: true` bo'lsa socket yuborilmaydi |
| `client.updated` | `{ clientId, fields: string[] }` (`isBlocked`, `pausedUntil` ham) | 6 (async) |
| `client.assigned` | `{ clientIds, from: string \| null, to: string \| null, reason?, via: 'MANUAL' \| 'ROUND_ROBIN' \| 'ACCEPT' \| 'FIRST_REPLY' }` | 3 vazifalarni o'tkazish (**sync**); 3 `DEAL_ASSIGNED` bildirishnomasi va Telegram «📥 Sizga N ta» (async, `to ≠ actor`) |
| `client.segment_moved` | `{ clientId, from, to, ownerId }` | 3 vazifa segmenti va egasi (**sync**); 2 chatga izoh, 6 (async) |
| `client.merged` | `{ primaryId, secondaryId }` | socket; ko'chirish hook'lar orqali (S.2.3) |
| `client.trashed`, `client.restored` | `{ clientIds }` | 4 `Order.clientHidden` (**sync**); 3 vazifalar, 6 (async) |
| `client.vehicle_added` | `{ clientId, vehicleId, model }` | 6 `ai_stage_advance` (async) |
| `client.phone_added` | `{ clientId, e164, source: 'USER' \| 'AI_EXTRACT' \| 'LEAD' \| 'IMPORT' }` | 6 `phone_given` (async) |
| `deal.created` | `{ dealId, clientId, segment, status, leadSourceId? }` | 3 `NEW_DEAL` (`UNSORTED` bo'lsa), 6, 9 CAPI (async) |
| `deal.stage_changed` | `{ dealId, clientId, segment, from, to, toRole, actorType, at }` | 6 (async) |
| `deal.accepted` | `{ dealId, clientId, userId }` | socket |
| `deal.closed` | `{ dealId, clientId, status, reasonCode? }` | 3 vazifalarni bekor qilish, 6 (async) |
| `deal.won` | `{ dealId, clientId, amount?, manual, orderId?, closedAt }` | 4 qo'lda buyurtma (`manual = true`), 9 CAPI (async) |
| `deal.reopened` | `{ dealId, clientId }` | 6 (async) |
| `form.submitted` | `{ submissionId, leadSourceId, leadSourceName, leadSourceType, kind: 'FORM' \| 'LEAD_ADS', clientId, dealId, submittedAt, fields: { label, value }[] }` | 2 chat yozuvi, 3 `FORM_SUBMITTED`, 6 `form_signal`/`form_sms` (async) |
| `complaint.created` | `{ complaintId, clientId, orderId?, text, createdById }` | 2 chat yozuvi, 3 `COMPLAINT` (async) |
| `product_request.created` | `{ productRequestId, clientId, dealId?, text, createdById }` | 2 chat yozuvi, 3 `PRODUCT_REQUEST` (async) |

Socket xonasi: segment xonasi. Operatorlarga faqat ular ko'ra oladigan yozuv hodisasi boradi (1.5): mas'uli o'zi bo'lgan yoki mas'ulsiz yozuvlar.

## 1.17. Ruxsatlar (yagona manba: S.5.2)
Ruxsatlar jadvali shartnomaning S.5.2 bandida; 0.3.1 ham shunga havola qiladi. Bu modulning kalitlari: `clients.readAll`, `clients.assign`, `clients.export`, `clients.import`, `clients.trash`, `clients.merge`, `clients.history`, `clients.block`, `clients.moveToWholesale`, `clients.moveToRetail`, `deals.reopenSpam`.

1-modul qo'shadigan kalitlar:
| Kalit | ADMIN | OPERATOR | WHOLESALE_MANAGER |
|---|---|---|---|
| `deals.reopenSpam` | ✓ | — | — |
| `clients.moveToWholesale` | ✓ | ✓ | — |
| `clients.moveToRetail` | ✓ | — | ✓ |
| `clients.import` | ✓ | — | — |
| `clients.block` | ✓ | — | — |

`clients.import` 7.9 importi uchun (7.14 dan ko'chdi). `clients.block` `isBlocked` ni o'zgartirish uchun (1.14.2). Qolgan kalitlar ham S.5.2 jadvalida.

## 1.18. Sozlamalar registriga qo'shiladi
| Kalit | Scope | Standart |
|---|---|---|
| `leads.unsortedEnabled` | segment | `true` |
| `leads.duplicateControl` | segment | `true` |
| `sales.wonOnlyFromOrder` | GLOBAL | `false` |
| `deals.lostReasons` | GLOBAL | 1.7.3 dagi 9 ta |
| `clients.regions` | GLOBAL | 14 ta viloyat (manba 6.3): Toshkent shahri, Toshkent viloyati, Andijon, Buxoro, Farg'ona, Jizzax, Xorazm, Namangan, Navoiy, Qashqadaryo, Samarqand, Sirdaryo, Surxondaryo, Qoraqalpog'iston |
| `clients.sources` | GLOBAL | Instagram, Telegram, Facebook, WhatsApp, Telefon, OLX, Uzum, Tavsiya |
| `vehicles.types` | GLOBAL | `[{code:"PETROL",name:"Benzin",days:100},{code:"HYBRID",name:"Gibrid",days:200},{code:"ELECTRIC",name:"Elektr",days:300}]` |
| `wholesale.priceTypes` | GLOBAL | `[]` (admin to'ldiradi) |
| `company.ownPhones` | GLOBAL | `[]` |

## 1.19. Prisma sxema (asosiy qismlar)

```prisma
enum DealStatus { UNSORTED OPEN WON LOST SPAM }
enum StageRole { NEW VEHICLE INTERESTED PRICE_GIVEN FOLLOW_UP }
enum ActorType { USER AI SYSTEM }
enum Channel { TELEGRAM TELEGRAM_BUSINESS INSTAGRAM MESSENGER WHATSAPP SMS PHONE FORM TEST }

model PipelineStage {
  id        String     @id @default(uuid(7)) @db.Uuid
  segment   Segment
  position  Int
  nameUz    String
  nameRu    String?
  color     String     @default("#888888")
  role      StageRole?
  isDeleted Boolean    @default(false)
  deals     Deal[]
  @@index([segment, isDeleted, position])
  // (segment, role) noyob: WHERE role IS NOT NULL AND isDeleted = false — migratsiyada SQL
}

model Client {
  id                   String    @id @default(uuid(7)) @db.Uuid
  number               Int       @unique @default(autoincrement())
  segment              Segment
  name                 String
  ownerId              String?   @db.Uuid  // User'ga FK emas (0-modul jadvali o'zgarmasin); yaxlitlikni servis tekshiradi
  region               String?
  sourceCode           String?
  leadSourceId         String?   @db.Uuid
  locale               Locale    @default(uz)
  contactHours         Json      @default("{\"start\":\"09:00\",\"end\":\"19:00\"}")
  telegramUsername     String?
  avatarUrl            String?
  customFields         Json      @default("{}")
  isBlocked            Boolean   @default(false)
  isHiddenNumberBucket Boolean   @default(false)
  pausedUntil          DateTime? @db.Timestamptz
  waitingForProduct    Boolean   @default(false)
  purchasesCount       Int       @default(0)
  purchasesSumUzs      Decimal   @default(0) @db.Decimal(14, 2)
  lastInboundAt        DateTime? @db.Timestamptz
  lastOutboundAt       DateTime? @db.Timestamptz
  lastMessageAt        DateTime? @db.Timestamptz
  lastInboundPreview   String?   @db.VarChar(120)
  lastInboundChannel   Channel?
  firstContactUserId   String?   @db.Uuid
  mergedIntoId         String?   @db.Uuid
  searchText           String    @default("")
  createdAt            DateTime  @default(now()) @db.Timestamptz
  updatedAt            DateTime  @updatedAt @db.Timestamptz
  deletedAt            DateTime? @db.Timestamptz
  deletedById          String?   @db.Uuid
  version              Int       @default(0)
  phones     ClientPhone[]
  identities ClientIdentity[]
  vehicles   ClientVehicle[]
  addresses  ClientAddress[]
  deals      Deal[]
  @@index([segment, ownerId])
  @@index([segment, lastMessageAt(sort: Desc)])
  // searchText: GIN gin_trgm_ops; customFields: GIN — migratsiyada SQL
}

model ClientPhone {
  id        String  @id @default(uuid(7)) @db.Uuid
  clientId  String  @db.Uuid
  client    Client  @relation(fields: [clientId], references: [id], onDelete: Cascade)
  segment   Segment
  raw       String
  e164      String
  key       String  // oxirgi 9 raqam
  isPrimary Boolean @default(false)
  position  Int     @default(0)
  // UNIQUE (segment, key) WHERE client o'chirilmagan — buning uchun ClientPhone.isActive ustuni
  // (client.deletedAt bilan sinxron) va qisman indeks: UNIQUE (segment, key) WHERE "isActive"
  isActive  Boolean @default(true)
  @@index([key])
}

model ClientIdentity {
  id          String  @id @default(uuid(7)) @db.Uuid
  clientId    String  @db.Uuid
  client      Client  @relation(fields: [clientId], references: [id], onDelete: Cascade)
  channel     Channel
  accountId   String
  externalId  String
  username    String?
  displayName String?
  avatarUrl   String?
  createdAt   DateTime @default(now()) @db.Timestamptz
  @@unique([channel, accountId, externalId])
  @@index([clientId])
}

model Deal {
  id                     String     @id @default(uuid(7)) @db.Uuid
  number                 Int        @unique @default(autoincrement())
  clientId               String     @db.Uuid
  client                 Client     @relation(fields: [clientId], references: [id])
  segment                Segment
  status                 DealStatus
  stageId                String?    @db.Uuid
  stage                  PipelineStage? @relation(fields: [stageId], references: [id])
  vehicleId              String?    @db.Uuid
  amount                 Decimal?   @db.Decimal(14, 2)
  wonAmount              Decimal?   @db.Decimal(14, 2)
  needsReply             Boolean    @default(false)
  note                   String?
  lostReasonCode         String?
  lostComment            String?
  spamReason             String?
  closedAt               DateTime?  @db.Timestamptz
  stageChangedAt         DateTime?  @db.Timestamptz
  stageChangedManuallyAt DateTime?  @db.Timestamptz
  primaryTaskId          String?    @db.Uuid         // 3-modul `setDealPrimaryTask` yozadi (S.8)
  primaryTaskDueAt       DateTime?  @db.Timestamptz  // xuddi shunday
  lastActivityAt         DateTime   @default(now()) @db.Timestamptz
  createdAt              DateTime   @default(now()) @db.Timestamptz
  updatedAt              DateTime   @updatedAt @db.Timestamptz
  version                Int        @default(0)
  @@index([segment, status, stageId, lastActivityAt(sort: Desc)])
  @@index([clientId, createdAt(sort: Desc)])
  // (segment, status) WHERE "primaryTaskId" IS NULL — «Vazifa yo'q» filtri, migratsiyada qisman indeks
  // UNIQUE (clientId) WHERE status IN ('UNSORTED','OPEN','SPAM') — migratsiyada SQL
}

enum FormSubmissionKind { FORM LEAD_ADS }

model VehicleModel {
  id         String   @id @default(uuid(7)) @db.Uuid
  make       String
  model      String
  name       String
  key        String   @unique  // normallashtirilgan `make|model` (S.8, 1.22)
  imageUrl   String?
  externalId String?  @unique
  isActive   Boolean  @default(true)
  searchText String   @default("")
  // searchText: GIN gin_trgm_ops — migratsiyada
}

model FormSubmission {
  // … 1.11.3 dagi maydonlar bilan, qo'shimcha:
  kind        FormSubmissionKind @default(FORM)
  submittedAt DateTime           @default(now()) @db.Timestamptz
  externalId  String?
  // UNIQUE (leadSourceId, externalId): Lead Ads arizasi ikki marta yozilmaydi
}

// ProductRequest.resolution enumiga `FOUND` qo'shiladi (1.12.2).
// ClientEvent: indekslar (clientId, createdAt desc) va (createdAt) (1.14.6).
// ClientVehicle, ClientAddress, ClientWholesaleProfile, ClientStar,
// CustomFieldDefinition, LeadSource, DistributionConfig,
// Complaint, ProductRequest, ClientEvent — yuqoridagi bandlardagi maydonlar bilan.
```

> `ClientPhone.isActive` qo'shildi, chunki PostgreSQL qisman indeksda boshqa jadval ustuniga (`client.deletedAt`) murojaat qila olmaydi. Savatga yuborish va tiklashda bu ustun servis tomonidan sinxron yangilanadi.

## 1.20. Xato kodlari (1-modul)
`STAGE_NOT_EMPTY`, `STAGE_INVALID`, `DEAL_NOT_FOUND`, `DEAL_INVALID_STATUS`, `DEAL_ACTIVE_EXISTS`, `DEAL_ALREADY_TAKEN`, `DEAL_WON_ONLY_FROM_ORDER`, `DEAL_LOST_REASON_INVALID`, `CLIENT_NOT_FOUND`, `CLIENT_EXISTS`, `CLIENT_PHONE_INVALID`, `CLIENT_PHONE_TAKEN`, `CLIENT_OWNER_INVALID`, `CLIENT_MERGE_INVALID`, `CUSTOM_FIELD_INVALID`, `FORM_NOT_FOUND`, `LEAD_SOURCE_NOT_FOUND`.

`DEAL_STATE_CHANGED` kodi shart emas: `expectedFromStageId` mos kelmasa `changeDealStage` xato tashlamaydi, `{ result: 'STATE_CHANGED' }` qaytaradi (1.7.1). Qo'shimcha kod yo'q.

## 1.21. Qabul qilish mezonlari (testlar)

**Murojaat va bosqich**
- [ ] Bir mijozga parallel 10 ta `ingestLead` → 1 ta mijoz va 1 ta faol murojaat
- [ ] `WON` murojaatli mijozga yangi lid → yangi murojaat, raqami keyingi `M…`
- [ ] `SPAM` murojaatli mijozga yangi lid → yangi murojaat ochilmaydi
- [ ] Ichida murojaat bor bosqichni o'chirish → `409 STAGE_NOT_EMPTY`
- [ ] «Olmadi» + `OUT_OF_STOCK` sababi `productText`siz → `400`; `productText` bilan → `ProductRequest` yaratiladi va `waitingForProduct = true`
- [ ] Spam'ni operator qayta ocholmaydi (`403`), admin ochadi

**Qabul qilish va taqsimlash**
- [ ] 5 ta operator bir vaqtda bitta lidni qabul qiladi → faqat 1 tasi `200`, qolgani `409 DEAL_ALREADY_TAKEN` (mas'ul ismi bilan)
- [ ] `ROUND_ROBIN`: 3 operator, 6 lid → har biriga 2 tadan, navbat bilan; smenada yo'q operatorga berilmaydi
- [ ] 3 kundan eski navbatdagi lid avtomatik berilmaydi
- [ ] `ROUND_ROBIN`: mas'ulsiz mijozning `OPEN` murojaati o'z bosqichida qoladi, faqat mas'ul tayinlanadi; `UNSORTED` murojaat 1-bosqichga o'tadi
- [ ] Mas'ulsiz mijozga birinchi yozgan operator mas'ul bo'ladi; ikkinchisining xabari `TAKEN` qaytaradi

**Mijozlar**
- [ ] Bir segmentda bir xil telefonli ikkinchi kartani yaratish yoki tahrirlash mumkin emas (`409`); Dona va Optomda alohida kartalar mumkin
- [ ] Qidiruv: «али» so'rovi «Ali» ismli mijozni topadi; «4567» telefon oxiri bo'yicha topadi
- [ ] Merge: xabarlar, murojaatlar va vazifalar (hook'lar orqali) asosiy kartaga o'tadi; ikkita faol murojaatdan bittasi qoladi; ikkinchi karta savatda
- [ ] Savatdan tiklashda telefon band bo'lsa → `409`
- [ ] Segment almashtirish: optom menejer bitta bo'lsa, u mas'ul bo'ladi; murojaat optom 1-bosqichiga o'tadi
- [ ] Operator doskada faqat o'z mijozlarini ko'radi, Mijozlar sahifasida esa segmentdagi hammasini
- [ ] Doska: 30 kundan eski murojaat `count` va `sumUzs`ga kirmaydi, `oldCount`da sanaladi; `includeClosed` bilan `won` va `lost` kalitlari qaytadi
- [ ] `changeDealStage` `expectedFromStageId` mos kelmasa `STATE_CHANGED` qaytaradi va hech narsa o'zgartirmaydi
- [ ] `isBlocked` ni `clients.block`siz o'zgartirish → `403`

**Forma**
- [ ] Honeypot to'ldirilgan ariza `200` qaytaradi, lekin bazaga yozilmaydi
- [ ] 16-ariza 10 daqiqa ichida → `429`
- [ ] Mavjud telefon bilan ariza → yangi mijoz ochilmaydi, viloyat bo'sh bo'lsa to'ldiriladi
- [ ] To'xtatilgan forma → `404`

**Tezlik**
- [ ] Doska 50 000 murojaatli bazada 300 ms dan tez javob beradi (har bosqich 20 ta, yig'indilar bilan)
- [ ] Mijozlar qidiruvi 100 000 mijozda 200 ms dan tez

## 1.22. Qarorlar (14.12.2026)
1. **Operator Mijozlar sahifasida** segmentdagi hamma mijozni ko'radi (manba 02, 1.3-band). Savdo doskasida esa faqat o'z mijozlarini ko'radi. Boshqa xodim mijoziga yozish 2-modulda «sabab» qoidasi bilan cheklanadi.
2. **Javob berilgan lid navbatdan darhol chiqadi** (1.9.3). Manbadagi 2 daqiqalik fon ishi kerak emas: natija bir xil, faqat tezroq.
3. **`ingestLead` qidirishdan oldin tranzaksiya qulfini oladi** (1.8, 1-qadam): telefon va identity kalitlariga `pg_advisory_xact_lock`. Sabab: PostgreSQL xatodan keyin tranzaksiyani bekor qiladi, shuning uchun «noyob indeks xatosini ushlab, qayta o'qish» bitta tranzaksiyada ishlamaydi. Noyob indekslar (1.4.2, 1.4.3) oxirgi to'siq bo'lib qoladi.
4. **Doskada `count` va `sumUzs` faqat oxirgi 30 kunda faol murojaatlarni sanaydi** (1.6.1). Eskilari `oldCount`da. Yopilganlar (`WON`, `LOST`) javobda `won` va `lost` kalitlarida.
5. **Taqsimlashda faqat `UNSORTED` murojaat 1-bosqichga o'tkaziladi** (1.9.5). Mas'ulsiz mijozning `OPEN` murojaati o'z bosqichida qoladi, faqat mas'ul tayinlanadi.
6. **Usta va kuryer `accept` uchun alohida tekshirilmaydi** (1.9.2): ular CRM'ga umuman kira olmaydi (0.6.3), ruxsat to'plami bo'sh.
7. **`Client.ownerId` bazada `User`ga FK emas** (0-modul jadvali o'zgarmasligi uchun). Yaxlitlikni servis tekshiradi (`CLIENT_OWNER_INVALID`, 1.9.7).
8. **`VehicleModel` noyobligi** `make` va `model`dan normallashtirilgan `key` ustuni bo'yicha (1.4.4, 1.19).
9. **Taqsimlash a'zolari o'qishda segment xodimlaridan hisoblanadi** (1.9.4). `user.*` tinglovchilari saqlangan ro'yxatni tozalaydi.
10. **Eksport ustunlari** 7-modulning 7.9.3 to'plami bo'yicha (1.13.4).
11. **Formaning standart matnlari** (sarlavha, tugma) hozircha kodda turadi: shartnoma S.6 da bunga kalit yo'q (1.11.1).

## 1.23. Boshqa modullarga beriladigan servislar
Jadval shartnomaning S.3.2 bandiga mos (imzo va nomlarda S.3.2 ustun). Yozuvchi servislar oxirgi argument sifatida `opts?: { tx? }` oladi (S.1.4), jadvalda takrorlanmaydi.

| Servis | Imzo | Kim chaqiradi |
|---|---|---|
| `ingestLead` | `(input, opts) → { client, deal: Deal \| null, isNewClient, isNewDeal }`; 1.8 dagi maydonlar + `inbound?`, `noDeal?` | 1 (forma), 2, 8, 9 |
| `recordExternalFormSubmission` | `({ leadSourceId, kind: 'LEAD_ADS', externalId, submittedAt, fields, clientId, dealId }, opts) → { submissionId }`; `form.submitted` chiqaradi | 9 |
| `claimOnFirstReply` | `(clientId, userId, opts) → { result: 'CLAIMED' \| 'NOT_CLAIMED' \| 'TAKEN', ownerId, ownerName }` | 2, 9 |
| `clearNeedsReply`, `markNeedsReply` | `(clientId, opts) → void` | 2 |
| `touchClientMessageTimes` | `(clientId, { lastInboundAt?, lastOutboundAt?, lastMessageAt, lastInboundPreview?, lastInboundChannel? }, opts)`. `lastInboundAt` bo'lsa faol murojaatning `lastActivityAt` ham yangilanadi | 2 |
| `addAddress` | `(clientId, { lat, lng, label? }, opts) → { added: boolean }` | 2 |
| `addClientPhone` | `(clientId, phone, { source: 'USER' \| 'AI_EXTRACT' \| 'LEAD' \| 'IMPORT' }, actor, opts) → { added, e164 }`; band raqam → `CLIENT_PHONE_TAKEN` | 6, 9 |
| `replaceClientPhones` | `(clientId, phones[], actor, opts)` (1.14.2 qoidasi) | 8 |
| `addClientVehicle` | `(clientId, { model, year?, vehicleTypeCode? }, actor, opts) → ClientVehicle` | 6, 9 |
| `updateClient` | `(clientId, patch: { name?, region?, locale?, telegramUsername?, customFields?, isBlocked? }, actor, opts)` | 6, 8 |
| `attachIdentity` | `(clientId, identity, opts)` | 9 |
| `getClientBrief` | `(clientId, opts) → { id, number, name, segment, ownerId, ownerName, locale, isBlocked, isHiddenNumberBucket, deletedAt, pausedUntil, phones: { e164, isPrimary }[], vehicles: { id, model, year, vehicleTypeCode }[] }` | 2–9 |
| `findClientByPhone` | `(segment, phone) → Client \| null` | 8, 9 |
| `findClientsByVin` | `(vin, segment) → ClientBrief[]` | 8 |
| `getClientDefaultAddress` | `(clientId) → { lat, lng, label } \| null` | 4, 8 |
| `getHiddenNumberBucket` | `(segment, opts) → Client` | 9 |
| `createLeadSource` | `(input, actor, opts) → LeadSource` | 8, 9 |
| `setClientPause` | `(clientId, until: Date \| null, reason, opts)` | 3 |
| `setPurchaseStats` | `(clientId, { count, sumUzs }, opts)` | 4 |
| `recordClientEvent` | `({ clientId, dealId?, actor: ActorRef, type, data }, opts)` | 3, 4, 6, 8, 9 |
| `resolvePendingProductRequests` | `(clientId, { resolution: 'FOUND', actor }, opts) → { count }` | 3 |
| `searchClientIds` | `(q, segment, limit) → string[]` | 4, 7 |
| `importClient`, `exportClientRows` | 7.9.1 `DataEntityHandler` (`CLIENTS`) | 7 |
| `mergeClients`, `registerClientMergeHook` | S.2.3 (1.15.2) | 9 / 2, 3, 4, 6, 8, 9 |
| `getDealById` | `(dealId, opts) → Deal \| null` | 4 |
| `getActiveDeal` | `(clientId, opts) → Deal \| null` | 2, 4, 6 |
| `changeDealStage` | `(dealId, { stageId, expectedFromStageId?, version? }, actor, opts) → { result: 'CHANGED' \| 'STATE_CHANGED' }` | 1 (API), 6 |
| `loseDeal` | `(dealId, { reasonCode, comment?, commentCode?, productText?, version? }, actor, opts)` | 1 (API), 6 |
| `winDealFromOrder` | `(dealId, { orderId, amount }, actor, opts)`; `deal.won { manual: false }` | 4 |
| `ensureActiveDealForOrder` | `(clientId, { amount, stageId? }, actor, opts) → { dealId }` | 4 |
| `getStageByRole`, `getFirstStage` | `(segment, role?) → PipelineStage \| null` | 4, 6 |
| `setDealPrimaryTask` | `(dealId, { taskId, dueAt } \| null, opts)` | 3 |
| `getDistributionMembers` | `(segment) → { userId, receivesLeads }[]` (`userId` tartibida, faqat faol) | 3, 6 |
| `resolveVehicleModel` | `(text, { create }, opts) → { vehicleModelId } \| null` | 4, 8 |
| `upsertVehicleModels` | `(items: { make, model, imageUrl?, externalId? }[], opts) → { created, updated }` | 9 (1C) |
| `getLeadsDayStats` | `({ segment, date }) → { newDeals, wonToday, unsortedNow }` | 6 |
| `toSearchText`, `normalizePhone` | `packages/shared` | 2, 4, 7, 8, 9 |
