# 1-modul. Mijozlar va lidlar (murojaatlar)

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
| Ish jadvali va smena | 5-modul. Bu yerda `isOnShift()` interfeysi ishlatiladi (1.9.4) |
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
| `ownerId` | uuid? | Mas'ul |
| `region` | string? | `Setting clients.regions` ro'yxatidan |
| `sourceCode` | string? | «Qayerdan keldi», `Setting clients.sources` ro'yxatidan |
| `leadSourceId` | uuid? | Qaysi manbadan kelgan (1.11) |
| `locale` | `uz` / `ru` | Mijozning tili, standart `uz` |
| `contactHours` | `{start,end}` | Standart 09:00–19:00 |
| `telegramUsername` | string? | 4–32 belgi, `[a-zA-Z0-9_]`. Saqlashda `@` va `t.me/` olib tashlanadi |
| `avatarUrl` | string? | |
| `customFields` | Json | `{ [fieldId]: value }` (1.10) |
| `isBlocked` | bool | Avtomatik xabarlar va qoidalar tegmaydi |
| `isHiddenNumberBucket` | bool | «Yashirin / noma'lum raqamlar» umumiy kartasi. Avtomatika tegmaydi |
| `pausedUntil` | timestamptz? | «Kelishilgan aloqa sanasi» (3-modul qo'yadi) |
| `waitingForProduct` | bool | Kutilayotgan tovar so'rovi bor |
| `lastInboundAt`, `lastOutboundAt`, `lastMessageAt` | timestamptz? | 2-modul yangilaydi |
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

### 1.4.5. Manzillar — `ClientAddress`
`id`, `clientId`, `lat`, `lng`, `label?`, `createdAt`.
- `addAddress(clientId, lat, lng)` servisi (2-modul chatdagi lokatsiyadan chaqiradi): mavjud manzildan **40 m** ichida bo'lsa qo'shilmaydi (Haversine formulasi bilan). Ko'pi bilan **8 ta**; to'qqizinchisi qo'shilmaydi.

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

Javob: har bosqich uchun quyidagi blok, `includeClosed` bo'lsa `WON` va `LOST` bloklari ham qo'shiladi:
```json
{ "stages": [ { "stageId": "…", "count": 41, "sumUzs": "12500000.00",
    "items": [ /* 20 ta kartochka */ ], "nextCursor": "…",
    "oldCount": 7 } ],
  "unsortedCount": 3, "noTaskCount": 5,
  "closed": { "wonCount": 120, "lostCount": 80 } }
```

1.6.2. **Faollik.** `Deal.lastActivityAt = max(deal.createdAt, client.lastInboundAt)`. Bu denormallashtirilgan ustun: 2-modul har kiruvchi xabarda yangilaydi. Ustunda faqat oxirgi **30 kunda** faol murojaatlar chiqadi, ular `lastActivityAt desc` bo'yicha tartiblanadi. Eskilari `oldCount`da sanaladi va alohida yo'l bilan olinadi.

1.6.3. **Bitta ustunni sahifalash:** `GET /api/v1/deals/board/stages/:stageId?cursor=&old=true|false&…filtrlar` → `{ items, nextCursor }`. Har sahifada 20 ta.

1.6.4. **Kartochka maydonlari:** `dealId`, `number`, `clientId`, `clientName`, `amount`, `needsReply`, `lastInboundText` (120 belgigacha), `channel` (oxirgi kiruvchi kanal; bo'lmasa telefondan boshqa birinchi kanal yoki manba), `lastInboundAt`, `primaryTask: { dueAt, isOverdue } | null`. `primaryTask` 3-modul ulangunga qadar `null` qaytadi.

1.6.5. **Summalar** `count` va `sumUzs` bitta `GROUP BY stageId` so'rovi bilan hisoblanadi. Har bosqich uchun alohida so'rov qilinmaydi.

1.6.6. **Indekslar:** `Deal (segment, status, stageId, lastActivityAt desc)`, `Client (segment, ownerId)`.

## 1.7. Murojaat amallari

Har amal: ruxsat tekshiriladi → `version` tekshiriladi (A.5.4) → bitta tranzaksiya → `ClientEvent` yoziladi → hodisa yuboriladi (1.16).

### 1.7.1. Bosqichni o'zgartirish — `PATCH /api/v1/deals/:id/stage`
Tana: `{ stageId, version }`.
- Faqat `OPEN` yoki `UNSORTED` murojaatda. `UNSORTED`dan o'tkazilsa, `status = OPEN` bo'ladi.
- `stageId` joriy segmentniki bo'lishi va o'chirilmagan bo'lishi shart.
- `Deal.stageChangedAt = now`, `stageChangedManuallyAt = now` (AI qoidasi 3 kun tegmasligi uchun, 6-modul) va `autoMessageCounter = 0`.
- Tarix: `deal.stage_changed { from, to }`. Yangi vazifa avtomatik qo'yilmaydi.

### 1.7.2. Sotildi — `POST /api/v1/deals/:id/win`
Tana: `{ amount?: Decimal (≥ 0), version }`.
- `Setting sales.wonOnlyFromOrder = true` bo'lsa → `409 DEAL_WON_ONLY_FROM_ORDER`.
- Natija: `status = WON`, `closedAt`, `wonAmount`, `needsReply = false`. Ochiq aloqa vazifalari yopiladi (`deal.closed` hodisasi orqali 3-modul yopadi). Tarixda `manual: true`.
- `amount` berilgan bo'lsa, 4-modul ulanganda qo'lda kiritilgan buyurtma yaratiladi (`deal.won` hodisasi orqali). Hozircha summa `Deal.wonAmount`da saqlanadi.

### 1.7.3. Olmadi — `POST /api/v1/deals/:id/lose`
Tana: `{ reasonCode, comment?, productText?, version }`.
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
- Avtomatik yopishda (6-modul) shu servis `actor = SYSTEM` bilan chaqiriladi. Izoh matni: «Javob bermadi (avto, 9 kun)» yoki «… (avto, Qayta aloqa 2 kun)».

### 1.7.4. Spam — `POST /api/v1/deals/:id/spam`
Tana: `{ reason: "AD_SPAM" | "WRONG_CHAT", comment?, version }`. Natija: `status = SPAM`, `closedAt`, `needsReply = false`. Doskada ko'rinmaydi.

### 1.7.5. Qayta ochish — `POST /api/v1/deals/:id/reopen`
Tana: `{ reason (1–500, majburiy), version }`.
- `WON`, `LOST` yoki `SPAM` holatidagi murojaat uchun. `SPAM`ni faqat `deals.reopenSpam` ruxsati bilan ochsa bo'ladi.
- Natija: `status = OPEN`, `stageId` = 1-bosqich, `needsReply = true`, yopilish maydonlari tozalanadi.
- Mijozda boshqa faol murojaat bo'lsa → `409 DEAL_ACTIVE_EXISTS`.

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
  defaultOwnerId?, targetStage?: 'UNSORTED' | 'FIRST' | stageId
}) → { client, deal, isNewClient, isNewDeal }
```

Ketma-ketlik (hammasi bitta tranzaksiyada, `SERIALIZABLE` emas, noyob indekslarga tayanadi):
1. **Mijozni topish:** avval `identity` bo'yicha, keyin `phones` bo'yicha (shu segmentda, `key`). Telefon bo'yicha qidiruv faqat `Setting leads.duplicateControl = true` (standart) bo'lsa ishlaydi. Topilmasa yangi mijoz yaratiladi:
   - `name`: berilgan ism → profil nomi → telefon → `"Ariza (manba nomi)"`;
   - `ownerId`: `defaultOwnerId` (manba sozlamasidan) yoki `null`.
   Parallel so'rovda noyob indeks xatosi chiqsa, mavjud mijoz qayta o'qiladi va 2-qadamga o'tiladi (ikkinchi mijoz yaratilmaydi).
2. **Mavjud mijozni boyitish:** viloyat bo'sh bo'lsa to'ldiriladi; yangi mashina bo'lsa qo'shiladi; yangi telefonlar qo'shimcha raqam bo'ladi; qo'shimcha maydonlar yangilanadi; yangi `identity` qo'shiladi.
3. **Murojaat:** faol murojaat bo'lsa, o'sha ishlatiladi (`isNewDeal = false`). Bo'lmasa yangisi ochiladi:
   - `forceStage = FIRST` bo'lsa → 1-bosqich (`OPEN`);
   - mijozning mas'uli bor bo'lsa → 1-bosqich;
   - aks holda `targetStage`: `UNSORTED` → `UNSORTED`; `FIRST` yoki aniq bosqich → `OPEN`;
   - `targetStage` berilmagan bo'lsa: `Setting leads.unsortedEnabled = true` (standart) → `UNSORTED`, aks holda 1-bosqich.
   - Agar `forceStage = FIRST` va faol murojaat `UNSORTED` bo'lsa, u 1-bosqichga o'tkaziladi.
4. `deal.needsReply = true`, `client.lastInboundAt = now`.
5. Tarix (`client.created`, `deal.created`) va hodisalar yoziladi. Bildirishnoma 3-modul qo'shilgach.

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
- 1 qator yangilansa: murojaat `UNSORTED` bo'lsa, `OPEN` va 1-bosqich bo'ladi; `needsReply = false`. Tarix: `deal.accepted`. Hodisa `deal.accepted` hammaga yuboriladi, shunda boshqalar ekranidan navbatdagi qator yo'qoladi.
- 0 qator yangilansa → `409 DEAL_ALREADY_TAKEN`, `details: { ownerId, ownerName }`.
- Admin, operator va optom menejer qabul qila oladi. Usta va kuryer qabul qila olmaydi → `403` (manba 1.3: «server rad etadi»).

### 1.9.3. Birinchi javob bergan xodimga avtomatik biriktirish
`claimOnFirstReply(clientId, userId)` servisi. 2-modul xodim xabar yuborganda, telefoniya esa xodim gaplashganda chaqiradi.
- Mijoz mas'ulsiz va xodim admin emas bo'lsa, 1.9.2 dagi SQL bilan mas'ul bo'ladi. Tarix: «birinchi yozdi — avtomatik biriktirildi».
- Murojaat `UNSORTED` bo'lsa, `OPEN` va 1-bosqich bo'ladi (manbadagi «2 daqiqada o'zi o'tadi» o'rniga darhol). Optom xodimi uchun ham murojaat o'tadi, lekin manbadagidek mas'ul **qilinmaydi** («admin va optom bo'lmasa»).
- Boshqa xodim allaqachon olgan bo'lsa, natija `TAKEN` qaytadi va 2-modul xabarni yubormaydi (manba 3.5, «poyga himoyasi»).

### 1.9.4. Taqsimlash sozlamasi — `DistributionConfig` (har segmentga bittadan)
| Maydon | Ma'nosi |
|---|---|
| `mode` | `ROUND_ROBIN` («🔁 Navbat bilan») yoki `FIRST_REPLY` («⚡ Kim birinchi javob bersa») |
| `members` | `[{ userId, receivesLeads: bool }]`. Faqat segmentga mos roldagi faol xodimlar |
| `lastAssignedUserId` | Aylanma navbatning oxirgi joyi |

- Yangi faol operator yaratilsa, avtomatik a'zo bo'ladi (`receivesLeads = true`). O'chirilgan yoki faolsizlantirilgan xodim ro'yxatdan olinadi. Bu 0-modul `user.*` hodisalarini tinglash orqali qilinadi.
- Smena: `isOnShift(userId, at)` interfeysi. 5-modul tayyor bo'lgunga qadar u `company.workHours` va dam olish kunisiz ishlaydi. 5-modul uni xodim jadvali va dam olish kunlari bilan almashtiradi.
- API: `GET /api/v1/distribution` va `PUT /api/v1/distribution` (`settings.manage`). Javobda har a'zo uchun `onShiftNow` ham qaytadi.

### 1.9.5. Navbat bilan taqsimlash ishi (worker, har 2 daqiqada, har segment uchun)
Faqat `mode = ROUND_ROBIN` bo'lsa ishlaydi:
1. Nomzodlar: `receivesLeads`, faol va hozir smenada bo'lgan a'zolar, `userId` bo'yicha tartiblangan. Bo'sh bo'lsa, ish to'xtaydi va murojaatlar navbatda qoladi.
2. Navbatdagilar: `UNSORTED` murojaatlar va mas'ulsiz mijozlarning `OPEN` murojaatlari, `lastActivityAt asc`, oxirgi **3 kun** ichidagilar. Bir o'tishda ko'pi bilan 200 ta.
3. Har biri uchun:
   - mijozda mas'ul bo'lsa, faqat 1-bosqichga o'tadi;
   - aks holda `lastAssignedUserId`dan keyingi nomzod tanlanadi va 1.9.2 SQL bilan mas'ul qilinadi (`ownerId IS NULL` sharti). Murojaat 1-bosqichga o'tadi. Tarix: «navbat bilan → xodim».
4. Har xodimga berilganlar ro'yxati bildirishnoma servisiga uzatiladi (Telegram matni integratsiyada).
5. Bir vaqtda ikki worker ishlamasligi uchun Redis lock `lock:distribution:{segment}` (TTL 90 s) olinadi.

### 1.9.6. Admin navbatdan xodimga berishi
Navbat oynasidagi «Xodimga berish…» alohida yo'l emas, 1.9.7 dagi `POST /api/v1/clients/assign` ishlatiladi.

### 1.9.7. Mas'ulni o'zgartirish — `POST /api/v1/clients/assign`
Ruxsat `clients.assign`. Tana: `{ clientIds: uuid[] (1–500), ownerId: uuid | null, reason: string (1–500, majburiy) }`.
- `ownerId` xodim faol va segmentga mos roldagi bo'lishi shart, admin ham bo'lishi mumkin. Aks holda `400 CLIENT_OWNER_INVALID`.
- Har mijozda: `UNSORTED` murojaat 1-bosqichga o'tadi, ochiq vazifalar yangi mas'ulga o'tadi (`client.assigned` hodisasi orqali 3-modul bajaradi). Oldingi sotuvlar egasi o'zgarmaydi. Tarix: `client.owner_changed { from, to, reason }`.
- Yangi mas'ulga bildirishnoma beriladi (3-modul).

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
  - Manbadagi «Kolodka bo'yicha ariza» va «5 daqiqada» matnlari kompaniyaga xos, shuning uchun ular seed sozlamasiga olinadi, kodga yozilmaydi.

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
  1. `FormSubmission` yoziladi: `id`, `leadSourceId`, `payload` (xom), `ip`, `userAgent`, `clientId`, `dealId`, `createdAt`.
  2. Maydonlar `mapTo` bo'yicha ajratiladi. `mapTo` bo'lmasa, nom bo'yicha taxmin qilinadi: ism/name → ism; phone/telefon/raqam → telefon; city/shahar/viloyat → viloyat; avto/mashina/car/model → mashina; qolgani izohga.
  3. Bir nechta ism qo'shib yoziladi. Birinchi telefon asosiy, qolganlari qo'shimcha.
  4. `ingestLead()` chaqiriladi. Forma uchun qoida: `targetStage = UNSORTED` bo'lsa-yu, mijozning mas'uli bor bo'lsa, murojaat 1-bosqichga tushadi (bu 1.8 ning 3-qadamida bor).
  5. `submissionsCount++`, `lastSubmissionAt` yangilanadi.
  6. `form.submitted` hodisasi yuboriladi: 2-modul chatga «📝 Yangi ariza» yozadi, 6-modul SMS va signal yuboradi.
- Javob `200 { ok: true }`. Frontend «✅ Rahmat! Arizangiz qabul qilindi…» matnini ko'rsatadi.

### 1.11.4. Umumiy sozlamalar
| Kalit | Standart |
|---|---|
| `leads.unsortedEnabled` (segment) | `true` |
| `leads.duplicateControl` (segment) | `true` |

## 1.12. Shikoyatlar va tovar so'rovlari

### 1.12.1. `Complaint`
`id`, `clientId`, `text` (1–2000, majburiy), `orderId?`, `status` (`OPEN` | `RESOLVED`), `resolution?` (`REPLACED` | `REFUNDED` | `EXPLAINED` | `OTHER`), `resolutionComment?`, `createdById`, `resolvedById?`, `createdAt`, `resolvedAt?`.
API: `POST /api/v1/clients/:id/complaints`, `POST /api/v1/complaints/:id/resolve`, `GET /api/v1/clients/:id/complaints`. Chatga hodisa qatorini 2-modul `complaint.created` hodisasi orqali yozadi.

### 1.12.2. `ProductRequest` (tovar so'rovi)
`id`, `clientId`, `dealId?`, `vehicleId?`, `text` (1–500), `status` (`PENDING` | `RESOLVED`), `resolution?` (`TOLD_CLIENT` | `CLIENT_BOUGHT` | `NOT_NEEDED` | `OTHER`), `resolutionComment?`, `createdById`, `resolvedById?`, `createdAt`, `resolvedAt?`.
- Yaratilganda `client.waitingForProduct = true`. Mijozning oxirgi `PENDING` so'rovi hal bo'lganda `false` bo'ladi.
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
Ruxsat `clients.export`. Filtrlar 1.13.1 dagidek. Ustunlar: ID, ism, telefonlar, mas'ul, mashinalar. Javob **oqim** (stream) bilan yuboriladi: kursor bilan 1000 tadan o'qiladi, xotiraga hammasi yuklanmaydi. UTF-8 BOM qo'yiladi (Excel uchun).

### 1.13.5. Savat
- `POST /api/v1/clients/trash` (`clients.trash`), tana: `{ clientIds }`. Natija: `deletedAt`, `deletedById`, tarixda «Savatga yuborildi». Telefon noyobligi bo'shaydi.
- `GET /api/v1/clients/trash` — oxirgi **30 kun** ichida o'chirilganlar.
- `POST /api/v1/clients/:id/restore` — tiklanadi. Telefoni boshqa kartada band bo'lib qolgan bo'lsa → `409 CLIENT_PHONE_TAKEN`, `details: { phone, clientId }`.
- 30 kundan eski o'chirilganlar ro'yxatda ko'rinmaydi, bazada yashirin qoladi (manbadagidek).

## 1.14. Mijoz kartasi

### 1.14.1. `GET /api/v1/clients/:id`
Javob: mijoz maydonlari, `phones`, `identities`, `vehicles`, `addresses` (8 tagacha), `customFields` (faqat o'chirilmagan ta'riflar), `wholesaleProfile`, `owner { id, name }`, `starred`, `activeDeal` (bosqich, raqam, sana, summa, mashina), `closedDeals` (oxirgi 20 tasi), `counts { purchases, openComplaints, pendingRequests }`.

### 1.14.2. Tahrirlash — `PATCH /api/v1/clients/:id`
Tana (hammasi ixtiyoriy): `{ name, phones: string[], telegramUsername, region, sourceCode, locale, customFields: { [id]: value|null }, wholesaleProfile, version }`.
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
Indeks: `(clientId, createdAt desc)`.
- `ClientEvent` — mijoz bo'yicha biznes tarixi, adminga kartada ko'rsatiladi.
- `AuditLog` (0.8) esa texnik va admin amallari jurnali. Ikkalasi alohida.

## 1.15. Kartalarni birlashtirish

### 1.15.1. Qo'lda — `POST /api/v1/clients/merge`
Ruxsat `clients.merge`. Tana: `{ primaryId, secondaryId }`.
- Ikkalasi bir segmentda, o'chirilmagan va har xil bo'lishi shart. Aks holda `400 CLIENT_MERGE_INVALID`.
- Ikki karta bir vaqtda birlashtirilmasligi uchun ikkalasi `SELECT … FOR UPDATE` bilan qulflanadi, ID tartibida.

### 1.15.2. `mergeClients(primary, secondary, actor)` servisi
Bitta tranzaksiyada:
1. **Birlashadigan ma'lumotlar** asosiy kartaga qo'shiladi:
   - telefonlar (takrorsiz; avval ikkinchisidan o'chiriladi, keyin asosiyga qo'shiladi, noyob indeks buzilmasligi uchun);
   - identity'lar, mashinalar, manzillar (8 ta limiti bilan);
   - avatar, viloyat, `telegramUsername` — asosiyda bo'sh bo'lsa;
   - `customFields` — asosiyda yo'q kalitlar;
   - optom profili — asosiyda bo'sh bo'lsa;
   - mas'ul — asosiyda bo'lmasa, `firstContactUserId` qoidasi bo'yicha (manba 3.3);
   - ism — asosiyning ismi faqat raqamdan iborat bo'lsa, ikkinchisining ismi olinadi.
2. **Ko'chiriladigan yozuvlar:** murojaatlar, shikoyatlar, so'rovlar, yulduzchalar, tarix. Boshqa modullar o'z yozuvlarini **merge hook** orqali ko'chiradi: `registerClientMergeHook(fn)`. 2-modul xabarlar va qo'ng'iroqlarni, 3-modul vazifalar va bildirishnomalarni, 4-modul buyurtma va takliflarni ko'chiradi. Hook'lar shu tranzaksiya ichida bajariladi.
3. **Ikkita faol murojaat** bo'lib qolsa:
   - bosqichi voronkada yuqoriroq bo'lgani qoladi (`OPEN` > `UNSORTED` > `SPAM`; ikkala `OPEN` bo'lsa, `position` kattasi);
   - ikkinchisi `LOST` qilinadi, `lostReasonCode = MERGED` (tizim sababi, ro'yxatda ko'rinmaydi);
   - uning xabarlari qolgan murojaatga bog'lanadi (hook orqali).
4. Ikkinchi karta savatga tushadi: `deletedAt`, `mergedIntoId = primaryId`.
5. Ikkala kartaning tarixiga `client.merged` yoziladi. Asosiy kartaning `searchText`i qayta hisoblanadi.
6. Hodisa `client.merged { primaryId, secondaryId }` yuboriladi. Ochiq turgan ekranlar ikkinchi kartani yopib, asosiysini ochadi.

### 1.15.3. Avtomatik birlashtirish
- Telefon va identity bo'yicha dublikat bazada noyob indeks tufayli **paydo bo'lmaydi** (1.4.2, 1.4.3), shuning uchun manbadagi «har 2 daqiqalik fon birlashtirish» kerak emas.
- «Reklama formasi + Instagram, 3 soat» qoidasi integratsiyalar modulida, shu `mergeClients` orqali qilinadi.

## 1.16. Hodisalar

### 1.16.1. Ichki hodisa shinasi
Modullar bir-birining kodini to'g'ridan-to'g'ri chaqirmasligi uchun **ichki hodisa shinasi** ishlatiladi: `domainEvents.emit(name, payload)`.
- Tinglovchilar sinxron yoki BullMQ orqali asinxron bo'ladi. Asinxron tinglovchilar faqat tranzaksiya **commit bo'lgandan keyin** ishga tushadi (outbox emas, oddiy `afterCommit` navbati).
- Bu qoida 01-arxitektura.md ga ham kiritilgan (A.1.8).

### 1.16.2. Bu modul hodisalari
| Hodisa | Payload | Kim tinglaydi |
|---|---|---|
| `client.created` | `{ clientId, segment }` | socket, 6-modul |
| `client.updated` | `{ clientId, fields }` | socket |
| `client.assigned` | `{ clientIds, from, to }` | 3 (vazifalarni o'tkazish), bildirishnoma, socket |
| `client.segment_moved` | `{ clientId, from, to, ownerId }` | 2, 3, socket |
| `client.merged` | `{ primaryId, secondaryId }` | socket |
| `client.trashed`, `client.restored` | `{ clientIds }` | 3, socket |
| `deal.created` | `{ dealId, clientId, status }` | socket, 6 |
| `deal.stage_changed` | `{ dealId, from, to, actorType }` | 6 (avtoxabar hisoblagichi), socket |
| `deal.accepted` | `{ dealId, clientId, userId }` | socket (navbatdan olish) |
| `deal.closed` | `{ dealId, status, reasonCode? }` | 3 (vazifalarni yopish), 6, socket |
| `deal.won` | `{ dealId, amount?, manual }` | 4 (qo'lda buyurtma) |
| `form.submitted` | `{ submissionId, leadSourceId, clientId, dealId }` | 2 (chat yozuvi), 6 (SMS, signal) |

Socket xonasi: segment xonasi. Operatorlarga faqat ular ko'ra oladigan yozuv hodisasi boradi (1.5): mas'uli o'zi bo'lgan yoki mas'ulsiz yozuvlar.

## 1.17. Yangi ruxsatlar (0.3 jadvaliga qo'shiladi)
| Kalit | ADMIN | OPERATOR | WHOLESALE_MANAGER |
|---|---|---|---|
| `deals.reopenSpam` | ✓ | — | — |
| `clients.moveToWholesale` | ✓ | ✓ | — |
| `clients.moveToRetail` | ✓ | — | ✓ |

`clients.readAll`, `clients.assign`, `clients.export`, `clients.trash`, `clients.merge`, `clients.history` 0.3 da bor.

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
  ownerId              String?   @db.Uuid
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
  autoMessageCounter     Int        @default(0)
  lastActivityAt         DateTime   @default(now()) @db.Timestamptz
  createdAt              DateTime   @default(now()) @db.Timestamptz
  updatedAt              DateTime   @updatedAt @db.Timestamptz
  version                Int        @default(0)
  @@index([segment, status, stageId, lastActivityAt(sort: Desc)])
  @@index([clientId, createdAt(sort: Desc)])
  // UNIQUE (clientId) WHERE status IN ('UNSORTED','OPEN','SPAM') — migratsiyada SQL
}

// ClientVehicle, ClientAddress, ClientWholesaleProfile, ClientStar, VehicleModel,
// CustomFieldDefinition, LeadSource, FormSubmission, DistributionConfig,
// Complaint, ProductRequest, ClientEvent — yuqoridagi bandlardagi maydonlar bilan.
```

> `ClientPhone.isActive` qo'shildi, chunki PostgreSQL qisman indeksda boshqa jadval ustuniga (`client.deletedAt`) murojaat qila olmaydi. Savatga yuborish va tiklashda bu ustun servis tomonidan sinxron yangilanadi.

## 1.20. Xato kodlari (1-modul)
`STAGE_NOT_EMPTY`, `STAGE_INVALID`, `DEAL_NOT_FOUND`, `DEAL_INVALID_STATUS`, `DEAL_ACTIVE_EXISTS`, `DEAL_ALREADY_TAKEN`, `DEAL_WON_ONLY_FROM_ORDER`, `DEAL_LOST_REASON_INVALID`, `CLIENT_NOT_FOUND`, `CLIENT_EXISTS`, `CLIENT_PHONE_INVALID`, `CLIENT_PHONE_TAKEN`, `CLIENT_OWNER_INVALID`, `CLIENT_MERGE_INVALID`, `CUSTOM_FIELD_INVALID`, `FORM_NOT_FOUND`, `LEAD_SOURCE_NOT_FOUND`.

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
- [ ] Mas'ulsiz mijozga birinchi yozgan operator mas'ul bo'ladi; ikkinchisining xabari `TAKEN` qaytaradi

**Mijozlar**
- [ ] Bir segmentda bir xil telefonli ikkinchi kartani yaratish yoki tahrirlash mumkin emas (`409`); Dona va Optomda alohida kartalar mumkin
- [ ] Qidiruv: «али» so'rovi «Ali» ismli mijozni topadi; «4567» telefon oxiri bo'yicha topadi
- [ ] Merge: xabarlar, murojaatlar va vazifalar (hook'lar orqali) asosiy kartaga o'tadi; ikkita faol murojaatdan bittasi qoladi; ikkinchi karta savatda
- [ ] Savatdan tiklashda telefon band bo'lsa → `409`
- [ ] Segment almashtirish: optom menejer bitta bo'lsa, u mas'ul bo'ladi; murojaat optom 1-bosqichiga o'tadi
- [ ] Operator doskada faqat o'z mijozlarini ko'radi, Mijozlar sahifasida esa segmentdagi hammasini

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
