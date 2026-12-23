# 7-modul. Analitika, ish stoli, global qidiruv, tizim holati, zaxira, import/eksport, chop etish

Modullararo nomlar va imzolar: [13-shartnomalar.md](13-shartnomalar.md). Zid kelsa, shartnoma ustun.

Manba: `../05-xodimlar-oylik-vazifalar.md` 7.1 va 8-bo'lim; `../01-umumiy-rollar-sozlamalar.md` 3.1, 3.2, 4.7, 4.21, 6, 7; `../06-telefoniya-va-boshqalar.md` 3.2, 3.3, 3.5, 3.8, 3.9, 3.10. Umumiy qoidalar: [01-arxitektura.md](01-arxitektura.md). 0-modul: [02-modul-0-asos.md](02-modul-0-asos.md). 1-modul: [03-modul-1-mijozlar-lidlar.md](03-modul-1-mijozlar-lidlar.md).

---

## 7.1. Maqsad va chegara

**Kiradi:**
- **Analitika** (faqat admin): filtrlar, 4 asosiy ko'rsatkich, voronka, manbalar, xodimlar, to'lov usullari, rad etish sabablari, qoidaga asoslangan «Xulosa va maslahat». Hammasi agregat jadvallardan (rollup) o'qiladi (7.4);
- **Ish stoli**: rolga qarab bloklar, jamoa holati jadvali (admin), tizim holati kartochkasi (admin);
- **Global qidiruv** (Ctrl+K): 8 mijoz va 4 buyurtma;
- **Tizim holati**: tekshiruvlar registri, holatlar, adminga push, «Kuzatmaslik»;
- **Zaxira**: `pg_dump` + fayllar, shifrlash, tashqi joyga yuborish, saqlash muddati, tiklash tartibi, admin interfeysi uchun holat API;
- **Import va eksport**: mijozlar va tovarlar CSV, oqim bilan, worker'da, xatolar hisoboti;
- **Chop etish**: HTML → PDF worker'da, hujjat registri;
- **Avtomatik tozalash** ishlari: jamlanma jadvali va yagona jurnal.

**Kirmaydi (boshqa modullarda):**
| Narsa | Qaysi modulda |
|---|---|
| Oylik, davomat hisobi, «Bugun» katakchasi mantig'i | 5-modul. Bu modul faqat `getTodayAttendance()` ni chaqiradi |
| Vazifalar mantig'i | 3-modul. Bu modul faqat `getTaskCounts()` ni chaqiradi |
| Buyurtma, to'lov, kurs, tovar bazasi | 4-modul |
| Suhbat murabbiyi (AI ball, kunlik reja, Telegram hisobotlar), «Suhbatlar tahlili» oynasi | 6-modul va integratsiyalar (9-modul). Ish stolida faqat u yerga havola bo'ladi |
| SMS, Meta, Telegram, 1C, AI, ovoz→matn, telefoniya ilovasi tekshiruvlarining **ichi** | 9-modul. Ular o'z tekshiruvini 7.7 registriga ro'yxatdan o'tkazadi |
| Sinov rejimi paneli (xabar, qo'ng'iroq simulyatsiyasi) | Qilinmaydi. Buning o'rniga 2-moduldagi `test` kanal adapteri va seed ishlatiladi (7.20.13) |
| «Kelishilgan qoidalar kitobi» matni | Matn kompaniyaga xos, kodga yozilmaydi: `Setting print.rulesBook` (7.10.4) |
| Brauzer JSON zaxira va JSON tiklash | Qilinmaydi (7.20.14) |
| Narx-list PDF/Excel yaratish (tovar tanlash, narx turi) | 4-modul. PDF dvigateli `lib/pdf` (shu modul egasi), 4-modul uni chaqiradi (7.10) |
| 1.13.4 dagi `GET /clients/export.csv` (filtrlangan ro'yxatni darhol yuklash) | 1-modulda qoladi. Bu modulda katta hajm uchun fon eksporti bor (7.9.7) |
| «Oxirgi o'zgarishlar» (30 ta yozuv), Savat | Yangi yo'l kerak emas: 0.8.3 `GET /audit?limit=30` va 1.13.5 (7.2.5) |

---

## 7.2. Umumiy qoidalar va manba ma'lumotlari

### 7.2.1. Papka tuzilishi (A.3 bo'yicha)
```
modules/
├─ analytics/   analytics.{routes,controller,service,schemas}.ts, rollup.worker.ts, advice.ts, sources/ (7.2.3)
├─ dashboard/   dashboard.{routes,controller,service}.ts
├─ search/      search.{routes,controller,service}.ts
├─ monitor/     monitor.registry.ts, monitor.worker.ts, monitor.service.ts, checks/core.*.ts, checks/backup.*.ts
├─ backup/      backup.{service,worker}.ts, crypto.ts, s3.ts, cli/ (backup, restore, verify, decrypt)
├─ data/        data.{routes,service,worker}.ts, csv/, handlers/ (registerDataEntity)
├─ print/       print.{routes,service,worker}.ts, engine.ts, templates/, i18n/
└─ cleanup/     cleanup.registry.ts, cleanup.worker.ts
```

### 7.2.2. Kim nimani ko'radi
- Analitika, tizim holati (to'liq), zaxira, import/eksport, chop etish (qoidalar kitobi): faqat `ADMIN` (7.14).
- Ish stoli (asosiy bloklar) va global qidiruv: hamma CRM rollari. Jamoa jadvali va tizim holati kartochkasi: faqat admin.
- Hamma yo'llar joriy segment (0.4) bilan ishlaydi. `X-Segment` faqat admin uchun (0.2.1).

### 7.2.3. Boshqa modul jadvallaridan o'qish (A.1.3 ga istisno)
A.1.3 bo'yicha modul boshqa modul jadvaliga **yozmaydi**. Analitika esa 0–6-modul ma'lumotlarini **faqat o'qiydi** va ularni yig'adi. Har qator uchun servis funksiyasini chaqirish N+1 va sekinlik beradi, shuning uchun:
- barcha «begona» jadvallarga murojaat qiluvchi SQL **bitta joyda** turadi: `modules/analytics/sources/*.ts` (har modul uchun bitta fayl: `deals.ts`, `messages.ts`, `orders.ts`, `tasks.ts`, `calls.ts`);
- boshqa modulda ustun nomi o'zgarsa, faqat shu papka o'zgaradi;
- murakkab biznes qoidasi bor joyda (vazifa «muddati o'tgan» hisobi, davomat katakchasi, `isOnShift`) SQL emas, shu modulning servis funksiyasi chaqiriladi (7.5.4).

### 7.2.4. Shartnoma: bu modul 0–6-moduldan nimani kutadi
Quyidagi jadval va maydonlar bo'lishi shart. Nomi boshqacha bo'lsa, faqat `sources/*.ts` o'zgaradi. 2–6-modul TZ'lari yozilganda shu jadvalga moslashtiriladi. `AnPaymentDay.methodCode` / `firmName` shu modulning o'z ustunlari: manba `OrderPayment.method` / `firmCode` (7.4.3).

| Jadval | Modul | Kerakli maydonlar | Nima uchun |
|---|---|---|---|
| `Deal` | 1 | `id, clientId, segment, status, stageId, lostReasonCode, createdAt, closedAt, needsReply` | Hamma murojaat ko'rsatkichlari |
| `Client` | 1 | `id, number, segment, ownerId, sourceCode, leadSourceId, deletedAt, searchText, lastMessageAt` | Mas'ul va manba kesimi, qidiruv |
| `LeadSource` | 1 | `id, type, kind, channel` | Manba kaliti (7.4.2) |
| `PipelineStage` | 1 | `id, segment, position, nameUz, nameRu, color, role, isDeleted` | Voronka, `FOLLOW_UP` roli |
| `ClientPhone` | 1 | `clientId, segment, key, e164, isPrimary, isActive` | Qidiruv |
| `ClientEvent` | 1 | `clientId, dealId?, type, createdAt` | **O'zgarishlar oqimi** (7.4.4): rollup qaysi kun o'zgarganini shundan biladi |
| `Message` | 2 | `id, clientId, direction ('IN'\|'OUT'\|'INTERNAL'), authorType ('CLIENT'\|'USER'\|'AI'\|'AUTO'\|'SYSTEM'), userId?, type ('TEXT'\|'MEDIA'\|'CALL'\|…), createdAt, payload` (`type = 'CALL'` qatorida `payload.callId`; ichki izoh `direction = 'INTERNAL'`) | Birinchi javob, bugungi javoblar, qo'ng'iroqlar |
| `Task` | 3 | `ownerId, clientId, status, dueAt` | Faqat 7.5.4 dagi servis orqali |
| `Call` | 9 | `id, userId, talkSec` (`sources/calls.ts`; 9-modul bo'lmasa `talkSec = 0`, ya'ni gaplashilgan qo'ng'iroq yo'q) | Gaplashilgan qo'ng'iroq: birinchi javob, jamoa jadvali |
| `Order` | 4 | `id, number, segment, clientId, sellerId?, status ('CANCELLED' bor), isTest, createdAt, updatedAt, totalUzs` (hisobga faqat `isTest = false`) | Savdo summasi, qidiruv |
| `OrderPayment` | 4 | `orderId, method, firmCode?, amountUzs` (dollar to'lov buyurtma kursi bilan allaqachon so'mga o'girilgan holda saqlanadi) | To'lov usullari, chegirma/nasiya |
| Davomat | 5 | `getTodayAttendance(userIds, date?)` | Ish stoli jadvali |

Qo'shimcha talablar:
- 4-modul `Order.updatedAt` ni buyurtma, to'lov va holat har o'zgarganda yangilaydi (7.4.4);
- 2-modul `Message.createdAt` ustida BRIN indeks, 4-modul `Order.isTest Boolean @default(false)` ni beradi, 1-modul `ClientEvent.createdAt` ustida indeks qo'shadi.

### 7.2.5. «Ma'lumot va tiklash» sahifasi: qaysi imkoniyat qayerda (manba 01: 4.7 va 6)
| Manbadagi tugma | Bizda |
|---|---|
| Zaxira nusxasini yuklab olish | `GET /api/v1/backups/:id/download` (7.8.8) |
| Zaxiradan tiklash (faylni tanlab) | Faqat serverda buyruq bilan (7.8.7). Interfeysda yo'q |
| Mijozlar ro'yxatini jadval faylga | 1.13.4 (tez) va 7.9 (fon eksporti) |
| Savat | 1.13.5 |
| Oxirgi o'zgarishlar (30 ta) | 0.8.3: `GET /audit?limit=30` |
| Server zaxirasi holati, «Hozir zaxira olish» | `GET /backups/status`, `POST /backups/run` (7.8.8) |

---

## 7.3. Analitika

### 7.3.1. Filtrlar
`GET /api/v1/analytics` parametrlari:
| Parametr | Qoida |
|---|---|
| `preset` | `today` (bugun), `7d` (bugun va oldingi 6 kun), `month` (shu oyning 1-sanasidan oy oxirigacha). Standart `month` |
| `from`, `to` | `YYYY-MM-DD`, ikkalasi ham kiritiladi, kompaniya vaqt zonasida, chegaralari kiradi. Berilsa `preset` e'tiborga olinmaydi |
| `userId` | Ixtiyoriy. Berilsa hamma bo'lim shu xodim bo'yicha: murojaat — mijozning mas'uli (`Client.ownerId`), buyurtma — sotuvchi (`Order.sellerId`), birinchi javob — javob bergan xodim |

- `from > to` yoki faqat bittasi berilsa → `400 ANALYTICS_RANGE_INVALID` (frontend «Sana oralig'ini tekshiring» ko'rsatadi).
- Sana oralig'iga cheklov qo'yilmaydi: rollup tufayli uzun davr ham tez ishlaydi.
- «Bugun», «oy» kompaniya vaqt zonasi bo'yicha (A.4.6, `company.timezone`).
- Qaysi ma'lumot kiradi:
  - **Murojaatlar:** `Deal.createdAt` davr ichida, `Deal.segment` = joriy segment, mijozi o'chirilmagan, `SPAM` emas, tizim sababli (`MERGED`) yopilgan emas;
  - **Buyurtmalar:** `Order.createdAt` davr ichida, mijozi o'chirilmagan, `status <> 'CANCELLED'`, `Order.segment` = joriy segment.

### 7.3.2. Javob tuzilishi
```json
{
  "period": { "from": "2026-12-01", "to": "2026-12-31", "preset": "month", "timezone": "Asia/Tashkent" },
  "asOf": "2026-12-14T09:41:12Z",
  "kpi": { "deals": 320, "won": 41, "conversionPct": 12.81, "spam": 7,
           "salesUzs": "125000000.00", "orders": 52, "avgCheckUzs": "2403846.15" },
  "advice": [ { "code": "SOURCE_COMPARE", "severity": "INFO", "params": { } } ],
  "funnel": [ { "key": "UNSORTED", "kind": "UNSORTED", "stageId": null, "count": 3, "sharePct": 0.94 } ],
  "sources": [ { "key": "INSTAGRAM", "name": null, "deals": 90, "won": 14, "conversionPct": 15.56, "salesUzs": "40100000.00" } ],
  "employees": [ { "userId": "…", "name": "Ali", "deals": 80, "won": 12, "conversionPct": 15, "firstResponse": { "medianSec": 240, "cases": 61, "grade": "GOOD" }, "orders": 15, "salesUzs": "31000000.00" } ],
  "payments": { "items": [ { "methodCode": "CASH", "firmName": null, "amountUzs": "50000000.00" } ],
                "shortfallUzs": "1200000.00", "shortfallKind": "DISCOUNT", "usdRate": "12100.0000" },
  "lostReasons": [ { "code": "PRICE", "count": 18, "sharePct": 36 } ]
}
```
- Pul `string` (Decimal), foiz `number` (2 xona, bo'luvchi 0 bo'lsa `null`).
- Foizni ko'rsatish qoidasi frontendda: 0 dan katta va 10% dan kichik bo'lsa 1 xona (0,3%), aks holda butun son; `null` bo'lsa «—».
- Matnlar (maslahat, sabab nomi, bosqich nomi) kod va `params` bilan qaytadi (A.4.10). Bosqich nomlari `PipelineStage`dan, sabab nomlari `Setting deals.lostReasons`dan olinadi, ularni frontend `code` bo'yicha topadi.

### 7.3.3. 4 asosiy ko'rsatkich: aniq ta'rif
Hamma ta'rif `AnDealDay` va `AnOrderDay` agregat jadvallariga (7.4) so'rov. `[F]` = `segment = $s AND day BETWEEN $from AND $to`, `userId` berilsa deallar uchun `AND "ownerKey" = $u`, buyurtmalar uchun `AND "sellerKey" = $u`.

| Ko'rsatkich | SQL | Nima sanaladi |
|---|---|---|
| `deals` (Murojaatlar) | `SELECT COALESCE(SUM(deals),0) FROM "AnDealDay" WHERE [F] AND bucket <> 'SPAM'` | Davrda ochilgan murojaatlar (spamsiz), holatidan qat'i nazar |
| `won` (Sotildi) | `… SUM(deals) … AND bucket = 'WON'` | Shu murojaatlardan **hozir** `WON` bo'lganlari. Davrdan keyin sotilgan ham kiradi (manbadagidek: «hozir Sotildi bosqichidagilar») |
| `conversionPct` | `won / deals × 100`; `deals = 0` bo'lsa `null` | |
| `spam` | `… SUM(deals) … AND bucket = 'SPAM'` | Faqat ma'lumot uchun, konversiyaga kirmaydi |
| `salesUzs` | `SELECT SUM("totalUzs") FROM "AnOrderDay" WHERE [F]` | Davrda yaratilgan bekor qilinmagan buyurtmalar summasi |
| `orders` | `SELECT SUM(orders) FROM "AnOrderDay" WHERE [F]` | Buyurtmalar soni |
| `avgCheckUzs` | `salesUzs / orders`, `orders = 0` bo'lsa `null` | O'rtacha chek |

### 7.3.4. Voronka — «hozir qaysi bosqichda»
```sql
SELECT bucket, SUM(deals) AS cnt FROM "AnDealDay"
WHERE [F] AND bucket <> 'SPAM' GROUP BY bucket;
```
- `bucket` qiymati: `OPEN` murojaat uchun `stageId` (matn), qolganlari uchun `UNSORTED`, `WON`, `LOST`.
- Tartib: `UNSORTED` («Yangi kelganlar»), keyin `PipelineStage.position` bo'yicha bosqichlar (o'chirilgan bosqich faqat sanog'i bo'lsa), keyin `WON`, `LOST`. Soni 0 bo'lgan joriy bosqichlar ham chiqadi.
- `sharePct = cnt / kpi.deals × 100`.
- Bosqich meta'si (`nameUz`, `nameRu`, `color`, `role`) javobga qo'shiladi.

### 7.3.5. Mijozlar qayerdan keldi (manbalar)
```sql
-- murojaatlar
SELECT "sourceKey", SUM(deals) FILTER (WHERE bucket <> 'SPAM') AS deals,
       SUM(deals) FILTER (WHERE bucket = 'WON') AS won
FROM "AnDealDay" WHERE [F] GROUP BY "sourceKey";
-- shu manba mijozlarining buyurtmalari
SELECT "sourceKey", SUM("totalUzs") AS sales FROM "AnOrderDay" WHERE [F] GROUP BY "sourceKey";
```
- Ikki natija `sourceKey` bo'yicha birlashtiriladi, keyin `Setting analytics.sourceGroups` (7.15) orqali guruhlanadi: har guruh bir nechta xom kalitni (`code:instagram`, `ls:CHANNEL:INSTAGRAM`…) yig'adi. Guruhga tushmagan kalit **o'z nomi bilan** alohida qator bo'lib chiqadi (jimgina yo'qolmaydi).
- Har qator: `deals`, `won`, `conversionPct`, `salesUzs` («sotildi N · % · summa» izohi shundan). `deals` kamayish tartibida.
- Manba kaliti qanday topilishi — 7.4.2.

### 7.3.6. Xodimlar jadvali
Ustunlar: Xodim · Murojaat · Sotildi · Konversiya · Birinchi javob · Summa. Uch alohida agregat `userId` bo'yicha birlashtiriladi:
```sql
-- Murojaat, Sotildi (mas'ul bo'yicha)
SELECT "ownerKey", SUM(deals) FILTER (WHERE bucket <> 'SPAM'), SUM(deals) FILTER (WHERE bucket = 'WON')
FROM "AnDealDay" WHERE [F-userSiz] GROUP BY "ownerKey";
-- Summa (sotuvchi bo'yicha)
SELECT "sellerKey", SUM(orders), SUM("totalUzs") FROM "AnOrderDay" WHERE [F-userSiz] GROUP BY "sellerKey";
-- Birinchi javob (javob bergan xodim bo'yicha mediana)
SELECT "responderId", COUNT(*) AS cases,
       percentile_cont(0.5) WITHIN GROUP (ORDER BY seconds) AS median_sec
FROM "AnFirstResponse"
WHERE segment = $s AND "createdDay" BETWEEN $from AND $to
  AND "responderId" IS NOT NULL AND seconds IS NOT NULL
GROUP BY "responderId";
```
- `ownerKey = 'NONE'` → «Mas'ulsiz» qatori, `sellerKey = 'NONE'` → «Do'kon» (sotuvchisiz). Ular `userId: null` bilan qaytadi.
- O'chirilgan xodim ham o'z ma'lumoti bor bo'lsa chiqadi (ismi yumshoq o'chirilgan yozuvdan).
- `firstResponse.grade`: `medianSec <= goodMinutes*60` → `GOOD`; `> badMinutes*60` → `BAD`; aks holda `NORMAL`. Chegaralar `Setting analytics.firstResponse` (standart 5 va 30 daqiqa).
- **Birinchi javob ta'rifi** (manba 8.4/3): shu murojaat ochilgandan keyin mijozning birinchi kiruvchi xabari vaqti `t0`; `t0` dan keyin xodimning birinchi **qo'lda yozgan** javobi (`direction='OUT' AND authorType='USER'`; `INTERNAL` izoh sanalmaydi) yoki birinchi **gaplashilgan qo'ng'irog'i** (`type='CALL'` va `Call.talkSec > 0`) — qaysi biri oldin bo'lsa. AI, avtoxabar, ichki izoh sanalmaydi. Murojaat yopilgan bo'lsa, `closedAt` dan keyingi xabarlar keyingi murojaatniki. Hisoblash 7.4.5 da.
- Filtr `userId` berilsa, jadvalda faqat shu xodim qatori bo'ladi.

### 7.3.7. To'lov usullari
```sql
SELECT "methodCode", "firmName", SUM("amountUzs") AS amount FROM "AnPaymentDay"
WHERE [F] GROUP BY 1, 2 ORDER BY amount DESC;
SELECT SUM("shortfallUzs") FROM "AnOrderDay" WHERE [F];
```
- Dollar to'lov buyurtma kursi bilan so'mga allaqachon o'girilgan (`OrderPayment.amountUzs`). Firma orqali to'lov `firmName` bilan alohida qator.
- **Farq (`shortfallUzs`)** = har buyurtmada `max(0, totalUzs − to'langan)` yig'indisi (7.4.3). Dona segmentda `shortfallKind = "DISCOUNT"` (chegirma), optomda `"DEBT"` (nasiya, 4-modul 9-band: optomda farq qarz). Manbada ikkalasi «chegirma» deb atalgan, bu optomda xato, shuning uchun alohida belgilanadi.
- `usdRate` — joriy kurs: 4-modul `fx.getCurrentRate()` (S.2.7), bo'lmasa `company.currency.fallbackRate`.
- To'lov yo'q bo'lsa `items: []` (frontend «Bu davrda to'lov yo'q»).

### 7.3.8. Nega olmadi
```sql
SELECT "reasonKey", SUM(deals) FROM "AnDealDay" WHERE [F] AND bucket = 'LOST' GROUP BY "reasonKey" ORDER BY 2 DESC;
```
- `reasonKey` = `Deal.lostReasonCode`; bo'sh bo'lsa `''` (frontend «Sabab yozilmagan»). `MERGED` (1.15.2) murojaatlar bu yerga **kirmaydi** (ular haqiqiy rad emas, dublikat).
- `sharePct = count / jami LOST × 100`. Hech narsa bo'lmasa `[]` («Bu davrda rad etilgan murojaat yo'q»).

### 7.3.9. 💡 Xulosa va maslahat (qoidaga asoslangan, AI emas)
`advice.ts` toza funksiya: yuqoridagi, tayyor hisoblangan natijalarni (`funnel`, `sources`, `employees`, `lostReasons`) oladi va `{ code, severity, params }` ro'yxatini qaytaradi. Hech qanday tashqi chaqiruv yo'q. Chegaralar `Setting analytics.advice` (7.15). Tartib: `WARN` oldin, `INFO` keyin; ichida quyidagi tartibda.

| Kod | Shart | `params` | Daraja |
|---|---|---|---|
| `SOURCE_COMPARE` | Murojaati `max(minDeals, ceil(total × minSharePct/100))` dan kam bo'lmagan kamida 2 manba bor. Eng yaxshi (konversiya katta) va eng yomon (kichik) manba. Eng yomonning konversiyasi eng yaxshisidan **kam** bo'lsa | `best: {key, pct}`, `worst: {key, deals, pct}` | `INFO` |
| `FOLLOW_UP_HEAVY` | `role = FOLLOW_UP` bosqichi bor va undagi murojaatlar ulushi `followUpSharePct` (20%) dan **ko'p**. Bosqich **roli** bo'yicha topiladi, nomi bo'yicha emas | `count`, `sharePct`, `stageId` | `WARN` |
| `UNSORTED_WAITING` | Hozir «Yangi kelganlar»da olinmagan murojaat bor (`Deal.status='UNSORTED'`, mas'ulsiz, segment bo'yicha **jonli** sanaladi, davrga bog'liq emas) | `count` | `WARN` |
| `LOST_TOP_REASON` | Davrdagi `LOST` soni `lostMinCount` (5) dan kam emas. Eng ko'p sabab va ulushi. `adviceKind` = `analytics.advice.lostReasonKinds[code] ?? 'GENERIC'` | `code`, `pct`, `kind` (`PRICE` / `NO_ANSWER` / `GENERIC`) | `WARN` |
| `SLOW_FIRST_RESPONSE` | Kamida `slowMinCases` (5) holati bor va medianasi `slowMedianMinutes` (30) dan katta xodimlar. Maqsad `targetFirstResponseMinutes` (5) | `users: [{userId, medianMin}]`, `targetMin` | `WARN` |

- `LOST_TOP_REASON` ni sababning **nomidan** emas, **kodidan** topamiz: manbada «narx», «javob bermadi» so'zlari nom bo'yicha qidirilgan, nom o'zgarsa maslahat jimgina o'chib qolardi.
- Qoida bajarilmasa, u maslahatda chiqmaydi. Hech qoida bajarilmasa `advice: []`.

---

## 7.4. Agregat jadvallar (rollup)

### 7.4.1. Nega aynan shunday
- Murojaatlar bo'yicha «Sotildi» ko'rsatkichi **kohorta** hisobi: davrda ochilgan murojaatning *hozirgi* holati. Murojaat bir oy keyin sotilsa, o'tgan oy ko'rsatkichi o'zgaradi. Shuning uchun «hodisa kuniga +1» turidagi oddiy hisoblagich ishlamaydi.
- Yechim: agregatlar **murojaat ochilgan kun** bo'yicha saqlanadi. Murojaat o'zgarsa, faqat o'sha **kun** qayta hisoblanadi (bir kunlik murojaatlar kam, qayta hisoblash arzon).
- Materialized view tanlanmadi: `REFRESH MATERIALIZED VIEW` har safar butun so'rovni boshidan hisoblaydi (yillar bo'yicha hamma murojaat), kunma-kun yangilab bo'lmaydi, `CONCURRENTLY` esa qo'shimcha noyob indeks va ikki barobar joy talab qiladi.
- Mediana (birinchi javob) agregatdan yig'ilmaydi, shuning uchun murojaat darajasidagi kichik fakt jadvali bor (`AnFirstResponse`).

### 7.4.2. Manba kaliti (`sourceKey`) va mas'ul kaliti
SQL bo'lagi `SOURCE_KEY_SQL` (`sources/deals.ts`da bitta joyda):
```sql
CASE
  WHEN NULLIF(btrim(c."sourceCode"), '') IS NOT NULL THEN 'code:' || lower(btrim(c."sourceCode"))
  WHEN ls.id IS NOT NULL THEN 'ls:' || COALESCE(ls.kind::text, ls.type::text || COALESCE(':' || ls.channel::text, ''))
  ELSE 'unknown'
END
```
- `c` = `Client`, `ls` = `LeadSource` (`LEFT JOIN … ON ls.id = c."leadSourceId"`).
- Mijozning qo'lda tanlangan `sourceCode` (1.4.1) avtomatik `leadSourceId` dan ustun: admin xatoni tuzatsa, tahlilda ham tuzaladi.
- `ownerKey` = `COALESCE(c."ownerId"::text, 'NONE')`, `sellerKey` = `COALESCE(o."sellerId"::text, 'NONE')`.
- Manbalarni guruhlash xarita **o'qishda** qo'llanadi (`analytics.sourceGroups`), shuning uchun xarita o'zgarsa qayta hisoblash kerak emas.

### 7.4.3. Jadvallarni to'ldirish SQL'i
Hammasi bitta `(segment, kun)` uchun, `REPEATABLE READ` tranzaksiyada: avval shu kun satrlari o'chiriladi, keyin yangisi qo'yiladi. `[$a, $b)` — kun boshi va oxiri, `company.timezone`da hisoblangan `timestamptz`; `day` = `($a AT TIME ZONE $tz)::date`.

**`AnDealDay`:**
```sql
INSERT INTO "AnDealDay" (segment, day, "ownerKey", "sourceKey", bucket, "reasonKey", deals)
SELECT d.segment, $day, COALESCE(c."ownerId"::text, 'NONE'), <SOURCE_KEY_SQL>,
       CASE WHEN d.status = 'OPEN' THEN d."stageId"::text ELSE d.status::text END,
       CASE WHEN d.status = 'LOST' THEN COALESCE(d."lostReasonCode", '') ELSE '' END,
       COUNT(*)
FROM "Deal" d
JOIN "Client" c ON c.id = d."clientId" AND c."deletedAt" IS NULL
LEFT JOIN "LeadSource" ls ON ls.id = c."leadSourceId"
WHERE d.segment = $segment AND d."createdAt" >= $a AND d."createdAt" < $b
  AND NOT (d.status = 'LOST' AND d."lostReasonCode" = 'MERGED')
GROUP BY 1, 3, 4, 5, 6;
```
(`SPAM` jadvalda saqlanadi, o'qishda `bucket <> 'SPAM'` bilan chiqarib tashlanadi.)

**`AnOrderDay`:**
```sql
INSERT INTO "AnOrderDay" (segment, day, "sellerKey", "sourceKey", orders, "totalUzs", "paidUzs", "shortfallUzs")
SELECT o.segment, $day, COALESCE(o."sellerId"::text, 'NONE'), <SOURCE_KEY_SQL>,
       COUNT(*), SUM(o."totalUzs"), SUM(pay.paid), SUM(GREATEST(o."totalUzs" - pay.paid, 0))
FROM "Order" o
JOIN "Client" c ON c.id = o."clientId" AND c."deletedAt" IS NULL
LEFT JOIN "LeadSource" ls ON ls.id = c."leadSourceId"
CROSS JOIN LATERAL (SELECT COALESCE(SUM(p."amountUzs"), 0) AS paid FROM "OrderPayment" p WHERE p."orderId" = o.id) pay
WHERE o.segment = $segment AND o."createdAt" >= $a AND o."createdAt" < $b AND o.status <> 'CANCELLED' AND o."isTest" = false
GROUP BY 1, 3, 4;
```

**`AnPaymentDay`:** xuddi shu filtrlar, `JOIN "OrderPayment" p ON p."orderId" = o.id`, `GROUP BY seller, p."method", COALESCE(p."firmCode", '')`, `SUM(p."amountUzs")`, `COUNT(*)`.

### 7.4.4. Qaysi kun «iflos» ekanini bilish
`AnDirty` jadvali (`key` noyob): `DEAL_DAY:{segment}:{kun}`, `ORDER_DAY:{segment}:{kun}`. Belgilash ikki yo'l bilan, ikkalasi ham `ON CONFLICT DO NOTHING`:

1. **O'zgarishlar oqimi (asosiy, bardoshli).** `rollup:scan` ishi (har 30 soniya):
   - `ClientEvent` da `createdAt > watermark` bo'lgan yozuvlar. 1-modul har murojaat/mijoz o'zgarishida (bosqich, yopilish, mas'ul, segment, savat, birlashtirish) `ClientEvent`ni **o'sha tranzaksiyada** yozadi (1.7), shuning uchun `afterCommit` hodisasi yo'qolsa ham (jarayon qulasa) iz qoladi. `dealId` bor bo'lsa shu murojaat, bo'lmasa mijozning hamma murojaatlari olinadi → ularning `(segment, kun(createdAt))` juftliklari belgilanadi. `client.segment_moved` da **eski** segment kuni ham belgilanadi (hodisa `data.from`);
   - `Order.updatedAt > watermark` → `(segment, kun(createdAt))`;
   - `watermark` har safar `skanerlash boshlanishi − 2 daqiqa`ga suriladi (uzoq tranzaksiya kech commit bo'lishi mumkin; takror belgilash zararsiz). `AnState['scan.watermark']`da saqlanadi.
2. **Tungi tekshiruv.** Kuniga 1 marta 03:30 (kompaniya vaqti) oxirgi **35 kun**, har yakshanba 04:00 oxirgi **400 kun** hamma `(segment, kun)` qayta hisoblanadi (yo'qolgan o'zgarishdan himoya).

Boshqa tetiklar:
- `company.timezone` o'zgarsa (`settings.updated`) kunlar chegarasi siljiydi → **to'liq qayta hisoblash** (`rollup:rebuild`) navbatga qo'yiladi;
- qo'lda: `POST /api/v1/analytics/rebuild { from?, to? }` (`analytics.manage`) va `pnpm analytics:rebuild [--from --to]`. Mavjud ma'lumotli bazaga 7-modul migratsiyasidan keyin birinchi marta shu ishga tushiriladi.

### 7.4.5. Birinchi javob faktlari — `AnFirstResponse`
Murojaat uchun bitta qator. `rollup:scan` da nomzodlar:
- oqimdagi `deal.created` turidagi `ClientEvent`lar murojaatlari;
- `Message.createdAt > watermark` bo'lgan (kiruvchi xabar, xodimning chiquvchi xabari yoki qo'ng'irog'i) mijozlarning, oxirgi **30 kunda** yaratilgan va hali javob topilmagan (`respondedAt IS NULL`) murojaatlari.

Har nomzod uchun (partiyalab, `dealId = ANY($ids)`):
```sql
-- t0: murojaatdan keyingi mijozning birinchi kiruvchi xabari
SELECT min(m."createdAt") FROM "Message" m
WHERE m."clientId" = $client AND m.direction = 'IN'
  AND m."createdAt" >= $dealCreatedAt AND ($closedAt IS NULL OR m."createdAt" < $closedAt);
-- javob: t0 dan keyin xodimning birinchi qo'lda yozgan xabari yoki gaplashilgan qo'ng'irog'i
SELECT m."createdAt", COALESCE(m."userId", cl."userId") AS "userId" FROM "Message" m
LEFT JOIN "Call" cl ON m.type = 'CALL' AND cl.id = (m.payload->>'callId')::uuid
WHERE m."clientId" = $client AND m."createdAt" >= $t0 AND ($closedAt IS NULL OR m."createdAt" < $closedAt)
  AND m.direction <> 'INTERNAL'
  AND COALESCE(m."userId", cl."userId") IS NOT NULL
  AND ( (m.direction = 'OUT' AND m."authorType" = 'USER')
     OR (m.type = 'CALL' AND cl."talkSec" > 0) )
ORDER BY m."createdAt" LIMIT 1;
```
`seconds = respondedAt − t0`. Javob topilgach qator **o'zgarmas** bo'ladi. `t0` topilmasa (murojaat qo'ng'iroq yoki formadan ochilgan, mijoz yozmagan) `seconds = NULL` va medianaga kirmaydi. Spam murojaatlar ham fakt jadvalida bor: javob tezligi xodim xulqi, murojaat natijasidan mustaqil.

### 7.4.6. Yangilanish va kesh
| Bosqich | Qachon | Kechikish |
|---|---|---|
| `rollup:scan` | har 30 soniya (BullMQ `repeat`, `jobId: 'rollup-scan'`) | — |
| `rollup:flush` | scan tugagach, `AnDirty` dan bir o'tishda ko'pi bilan 200 ta `(segment, kun)` qayta hisoblanadi, so'ng ular o'chiriladi | bugungi o'zgarish ~30–60 s da ko'rinadi |
| Tungi tekshiruv, yakshanbalik | 7.4.4 | — |

- `rollup:flush` boshlanishida olingan `AnDirty` qatorlari ID bilan o'chiriladi (qayta hisoblash vaqtida kelgan yangi belgi saqlanadi).
- Bir vaqtda bitta worker: Redis `lock:rollup:flush` (TTL 120 s) + `FOR UPDATE SKIP LOCKED`.
- **Kesh:** javob Redis'da `an:{segment}:{v}:{sha1(parametrlar)}`, TTL 10 daqiqa. `v` — `an:ver:{segment}` hisoblagichi, `rollup:flush` shu segmentda biror kunni qayta hisoblasa 1 ga oshadi. Natijada o'zgarish bo'lmasa kesh uzoq turadi, o'zgarsa darhol bekor bo'ladi. Bir xil so'rov kelganda jarayon ichida bitta hisoblash (single-flight).
- `asOf` = `AnState['flush.lastAt']`. Frontend uni «yangilangan vaqt» sifatida ko'rsatadi.
- Rollup qatorlari **o'chirilmaydi** (yiliga ~100 000 qator, hajmi kichik).

---

## 7.5. Ish stoli

### 7.5.1. Yo'llar
| Yo'l | Ruxsat | Vazifasi |
|---|---|---|
| `GET /api/v1/dashboard` | `dashboard.read` | Rolga mos bloklar (7.5.2) |
| `GET /api/v1/dashboard/team` | `dashboard.team` | Jamoa holati jadvali (7.5.4) |

Bloklar `Promise.allSettled` bilan yig'iladi: biri xato bersa, javobda o'sha blok `{ "error": { "code": … } }` bo'lib qoladi, qolgani ishlaydi. Natija Redis'da 20 soniya keshlanadi (`dash:{segment}:{userId|admin}`), `rollup`ga bog'liq qismlar bundan yangiroq emas. Frontend TanStack Query bilan 60 soniyada yangilaydi va `client.*`, `deal.*`, `task.*`, `monitor.updated` socket hodisalarida bekor qiladi.

### 7.5.2. Rolga qarab bloklar
| Blok | Admin | Operator / Optom menejer | Manba |
|---|---|---|---|
| `tasks`: muddati o'tgan / bugun / keyingi kunlar soni | segmentdagi hamma xodim | faqat o'ziniki | `getTaskCounts(actor, segment)` (3-modul) |
| `deals`: ochiq murojaatlar bosqich bo'yicha, `needsReplyCount`, `unsortedCount`, `newToday`, `wonToday` | hammasi | o'z mijozlari (`ownerId = men`); `unsortedCount` hamma uchun bir xil | 7.5.3 |
| `orders`: bugungi buyurtmalar soni va summasi | hammasi | o'zi sotganlari (`sellerId = men`) | `AnOrderDay` (bugun) |
| `system`: umumiy holat va muammolar (5 tagacha) | ✓ | — | `monitorService.summary()` (7.7) |
| `links`: Suhbatlar tahlili, Chekni topish, Tizim holati | ✓ | — | Faqat havola kalitlari, sahifalar boshqa modulda |

### 7.5.3. `deals` bloki SQL'i
```sql
-- bosqich bo'yicha ochiq murojaatlar
SELECT d."stageId", COUNT(*)::int FROM "Deal" d
JOIN "Client" c ON c.id = d."clientId" AND c."deletedAt" IS NULL
WHERE d.segment = $s AND d.status = 'OPEN' AND ($owner::uuid IS NULL OR c."ownerId" = $owner)
GROUP BY d."stageId";
-- javob kutayotganlar: xuddi shunday, d.status IN ('OPEN','UNSORTED') AND d."needsReply"
-- yangi kelganlar: d.status = 'UNSORTED' AND c."ownerId" IS NULL
-- bugun yangi: d."createdAt" >= $dayStart AND d.status <> 'SPAM'
-- bugun sotildi: d.status = 'WON' AND d."closedAt" >= $dayStart
```
`$owner` operator uchun o'zining ID'si, admin uchun `NULL`. Ular 1.6.6 dagi indekslardan foydalanadi; qo'shimcha bitta indeks kerak: `Deal (segment, createdAt)` (7.17).

### 7.5.4. Jamoa holati jadvali (admin, manba 05: 7.1)
Qatorlar: segmentga mos roldagi (`OPERATOR` yoki `WHOLESALE_MANAGER`) **faol** xodimlar, ism bo'yicha. Admin qatorga kirmaydi (uning davomati va oyligi yo'q, 5.2.3). Hamma ustun **xodimlar ro'yxati bo'yicha bitta guruhlangan so'rov** bilan olinadi (N+1 yo'q):

| Ustun | Ta'rif |
|---|---|
| **Bugun** | `getTodayAttendance(userIds)` → `Map<userId, { state: 'DAY_OFF' \| 'AT_WORK' \| 'LEFT' \| 'NOT_ARRIVED', firstAt?, leftAt?, lateMinutes? }>`. Mantiq 5-modulda (05: 4.8) |
| **Javob** | Bugun javob berilgan **turli mijozlar** soni: `SELECT m."userId", COUNT(DISTINCT m."clientId") FROM "Message" m JOIN "Client" c ON c.id = m."clientId" AND c.segment = $s AND c."deletedAt" IS NULL WHERE m.direction = 'OUT' AND m."authorType" = 'USER' AND m."createdAt" >= $dayStart AND m."createdAt" < $dayEnd AND m."userId" = ANY($ids) GROUP BY 1` |
| **Qo'ng'.** | Bugun gaplashilgan qo'ng'iroqlar: `Call` (9-modul, `sources/calls.ts`): `"talkSec" > 0`, `"userId" = ANY($ids)`, bugungi `startedAt` bo'yicha, `COUNT(*)`; 9-modul bo'lmasa 0 |
| **Mijozlar** | Xodimga tegishli ochiq murojaatlar: `SELECT c."ownerId", COUNT(*) FROM "Deal" d JOIN "Client" c ON c.id = d."clientId" AND c."deletedAt" IS NULL WHERE d.segment = $s AND d.status = 'OPEN' AND c."ownerId" = ANY($ids) GROUP BY 1` |
| **Kechikkan** | Muddati o'tgan ochiq vazifalar: `getOverdueCountsByOwner(segment, userIds)` → `Record<userId, number>` (3-modul; «ko'rinmaydigan vazifalar» qoidalari shu yerda). `> 0` bo'lsa qizil, bosilsa shu xodimning vazifalari ochiladi (frontend `tasks?ownerId=`) |
| **Sotuv** | Bugungi buyurtmalar soni va summasi: `AnOrderDay` bugungi qatorlari, `sellerKey = ANY($ids)` |

Qator bosilsa — xodimning oylik sahifasi (frontend yo'li: 5-modul). Javobda har qatorga `userId`, `name` qo'shiladi.
`dayStart` / `dayEnd` — bugun, `company.timezone` bo'yicha. Kesh 20 soniya (7.5.1).

---

## 7.6. Global qidiruv (Ctrl+K)

### 7.6.1. `GET /api/v1/search?q=`
Ruxsat `search.global`. Segment: joriy (0.4). Tezlik cheklovi: bitta xodimga 30 so'rov / 10 soniya (`RATE_LIMITED`).

Javob:
```json
{ "tooShort": false,
  "clients": [ { "id": "…", "number": 1204, "name": "Ali Valiyev", "avatarUrl": null,
                 "primaryPhone": "+998901234567", "ownerName": "Zafar", "matchedBy": "TEXT" } ],
  "orders":  [ { "id": "…", "number": 1234, "clientId": "…", "clientName": "Ali Valiyev",
                 "totalUzs": "850000.00", "status": "DELIVERED", "createdAt": "…" } ] }
```
- `q` kerakli normallashtirishdan keyin 2 belgidan kam bo'lsa `200` `{ tooShort: true, clients: [], orders: [] }`.
- Normallashtirish 1.13.2 dagidek (kichik harf, kirill → lotin), `toSearchText()` (`packages/shared`, S.3.2) chaqiriladi. Qidiruv matnidagi `%`, `_`, `\` belgilari ekranlanadi.
- Operatorga faqat o'z segmentidagi mijozlar chiqadi (1.5 «Mijozlar sahifasi» bilan bir xil: segmentdagi hammasi).

### 7.6.2. Mijozlar (8 tagacha)
Uch manba tartib bilan birlashtiriladi (takrorsiz, birinchi uchrashgani qoladi), so'ng 8 tasi olinadi:
1. **ID bo'yicha** (`q` faqat raqam, ≤ 9 xona): `Client.number = $n`. `matchedBy = 'NUMBER'`. Noyob indeks.
2. **Telefon bo'yicha** (`q` faqat raqam va `+ - ( )` bo'shliq, kamida 9 raqam): `ClientPhone.key = $oxirgi9 AND segment = $s AND isActive`. `matchedBy = 'PHONE'`. Indeks `ClientPhone(key)`.
3. **Matn bo'yicha** (ism, telefon bo'lagi, usernamelar, mashina — hammasi `searchText`da):
```sql
SELECT c.id, c.number, c.name, c."avatarUrl", c."ownerId", c."lastMessageAt"
FROM "Client" c
WHERE c.segment = $s AND c."deletedAt" IS NULL AND c."searchText" ILIKE '%' || $qn || '%' ESCAPE '\'
ORDER BY c."lastMessageAt" DESC NULLS LAST, c.id
LIMIT 50;
```
   `pg_trgm` GIN indeksi (1.13.2) ishlatiladi. 50 ta nomzod dasturda tartiblanadi: ism `qn` bilan boshlansa oldin, keyin telefoni `qn` raqamlari bilan tugasa, keyin qolgani (`lastMessageAt` tartibi saqlanadi). `matchedBy = 'TEXT'`.
- Yakuniy 8 mijoz uchun asosiy telefon va mas'ul ismi **ikkita guruhlangan so'rov** bilan olinadi (`clientId = ANY`, `id = ANY`).

### 7.6.3. Buyurtmalar (4 tagacha)
- Faqat `q` `^[a-zа-я]{0,2}\s*#?\s*\d{1,9}$` ko'rinishida bo'lsa (ixtiyoriy 1–2 harfli prefiks, masalan `Z1234`, `#1234`, `1234`). Prefiks e'tiborga olinmaydi, raqam qismi `$d`. Boshqa `q` uchun `orders: []`.
```sql
SELECT o.id, o.number, o."clientId", c.name, o."totalUzs", o.status, o."createdAt"
FROM "Order" o JOIN "Client" c ON c.id = o."clientId" AND c."deletedAt" IS NULL
WHERE o.segment = $s AND o.status <> 'CANCELLED' AND o.number::text LIKE $d || '%'
ORDER BY (o.number = $d::int) DESC, o.number DESC
LIMIT 4;
```
- Aniq mos kelgan oldin, keyin raqami shu raqamlar bilan boshlanadigan so'nggi buyurtmalar. Indeks: `Order ((number::text) text_pattern_ops)` (7.17).
- Bekor qilingan va o'chirilgan mijoz buyurtmalari chiqmaydi (manba 04: 2.1, 2.4).
- Raqam prefiksini ko'rsatish (Z1234) frontend va 4-modul sozlamasi ishi.

### 7.6.4. Klaviatura
Ctrl+K, Enter (birinchi natija), Esc — frontend ishi. Backend uchun talab: har bir natija elementida kartani ochish uchun yetarli `id` bor.

---

## 7.7. Tizim holati (Monitoring)

### 7.7.1. `/health` bilan farqi
| | `GET /api/v1/health` (0.9) | Tizim holati |
|---|---|---|
| Kim chaqiradi | Load balancer, tashqi uptime-monitor, Docker `HEALTHCHECK` | Admin interfeysi, worker |
| Ruxsat | Ochiq | `monitor.read` / `monitor.manage` |
| Nimani tekshiradi | Faqat shu jarayonning DB va Redis'i. 1 soniyadan kam, tashqi servis yo'q | Biznes va tashqi servislar: SMS balansi, reklama, kanallar, zaxira, disk va h.k. |
| Tezlik | Har so'rovda jonli | Worker davriy bajaradi, natija bazada. O'qish arzon |
| Javob | `{ status, db, redis }` | Har tekshiruv bo'yicha holat, sabab kodi, qachondan beri |
| Muammoda | Orqa fon qayta ishga tushiriladi | Adminga push (7.7.5) |

`/health` ga maydon qo'shilmaydi. Bu modul tekshiruvlari `core.db` va `core.redis` ham o'sha ikki ping'ni takrorlaydi, shunda admin ularni ko'radi.

### 7.7.2. Tekshiruvlar registri
Har modul yoki integratsiya o'z tekshiruvini ishga tushishda ro'yxatdan o'tkazadi (`modules/<x>/<x>.health.ts`, `bootstrap`dan chaqiriladi). Yadro hech narsani oldindan bilmaydi.
```ts
type CheckStatus = 'OK' | 'WARN' | 'CRIT' | 'OFF';   // OFF: ulanmagan yoki kuzatilmaydi, sanalmaydi
interface CheckResult {
  subject?: string;               // bir tekshiruv ko'p ob'ekt: Telegram akkaunt, reklama akkaunti
  status: CheckStatus;
  code: string;                   // 'SMS_BALANCE_LOW' (A.4.10: matnni frontend tarjima qiladi)
  params?: Record<string, unknown>;   // { balance: 21000, min: 30000 }
}
interface HealthCheck {
  key: string;                    // noyob, 'modul.nom': 'sms.balance'
  group: 'core' | 'backup' | 'channels' | 'billing' | 'integrations' | 'phone';
  external: boolean;              // tashqi servisga boradimi (7.7.6)
  ignorable: boolean;             // «Kuzatmaslik» tugmasi bormi
  timeoutMs?: number;             // standart 10 000
  run(ctx: { now: Date; getSetting: GetSetting; logger: Logger }): Promise<CheckResult | CheckResult[]>;
}
registerHealthCheck(check: HealthCheck): void;
```
- Registr funksiyalari (`registerHealthCheck`, `registerCleanupJob`, `cleanupReport`, `registerDataEntity`, `registerPrintable`) `lib/registries.ts` da, egasi 7-modul (S.2.9): 0–6-modullar ularni 7-moduldan oldin chaqira oladi; ishga tushiruvchi (monitor ishi) 7-modulda. 9-moduldagi boshqa imzo (`title`, `monitorable`, `level`) ishlatilmaydi.
- Takroriy `key` → ishga tushish xatosi.
- Tekshiruv xato tashlasa yoki vaqti tugasa: natija `WARN` / `CHECK_ERROR` (hech qachon «hammasi joyida» bo'lib qolmaydi).
- Natijalar saqlanishi: `MonitorState (key, subject)` — holat, kod, parametrlar, `since` (holat o'zgargan vaqt), `checkedAt`, `lastAlertAt`. Hozir ro'yxatda yo'q (o'chirilgan) tekshiruv yozuvi keyingi ishda tozalanadi.
- Yangi tekshiruv yozish uchun modulga faqat `registerHealthCheck` kerak.

### 7.7.3. Yadro tekshiruvlari (bu modul yozadi)
| Kalit | Guruh | Holat qoidasi | Eslatma |
|---|---|---|---|
| `core.db` | core | `SELECT 1` xato → CRIT; 500 ms dan sekin → WARN | |
| `core.redis` | core | `PING` xato → CRIT | |
| `core.worker` | core | Worker yurak urishi (`worker:heartbeat`, har 15 s) 120 s dan eski → CRIT | **Jonli** hisoblanadi (7.7.4) |
| `core.queues` | core | Har BullMQ navbatda: oxirgi soatda `failed` ≥ 50 → WARN; eng eski kutayotgan ish 10 daqiqadan eski → WARN, 60 daqiqadan eski → CRIT | |
| `core.disk` | core | `fs.statfs(FILES_DIR)` va `BACKUP_LOCAL_DIR`: bo'sh joy `< 20%` → WARN, `< 10%` → CRIT | Manba: server diski. Chegara `monitor.disk` |
| `core.cleanup` | core | 7.11.3 bo'yicha: biror ish muddatidan 2 barobar uzoq vaqt hisobot bermagan → WARN | |
| `analytics.rollup` | core | `AnDirty` da eng eski qator 5 daqiqadan eski → WARN, 30 daqiqadan eski → CRIT | |
| `print.engine` | core | Kuniga 1 marta Chromium ishga tushib, bo'sh sahifadan PDF yasay oladimi. Xato → WARN | |
| `backup.enabled` | backup | `BACKUP_ENABLED=false` → WARN `BACKUP_DISABLED` | Manba: «yoqilmagan» |
| `backup.fresh` | backup | Oxirgi muvaffaqiyatli zaxira `max(3 soat, 3 × interval)` dan eski → CRIT. Zaxira hali bo'lmagan va yoqilgan → WARN `BACKUP_NEVER`; WARN shu muddatdan uzoq tursa CRIT | O'chiq bo'lsa `OFF` |
| `backup.remote` | backup | Tashqi joy sozlanmagan → WARN; sozlangan, lekin oxirgi yuborish `FAILED` yoki 3 baravar muddatdan eski → CRIT | |
| `backup.files` | backup | Oxirgi zaxirada fayllar xatosi (`filesErrors > 0`) → WARN | |

Boshqa modullar ro'yxatdan o'tkazishi **kutilayotgan** tekshiruvlar (manba 01: 7-bo'lim; ichki mantiq va chegara sozlamalari egasi modulda, `monitor.<kalit>.*` nomi bilan):

| Kalit | Egasi | Holatlar | `ignorable` |
|---|---|---|---|
| `sms.balance` | 9 | chegaradan kam (standart 30 000) WARN; 0 CRIT; olib bo'lmasa WARN | yo'q |
| `meta.adAccount` (subject = akkaunt) | 9 | to'lov o'tmagan, o'chirilgan, yopilgan, yopilish arafasida, tekshiruvda → CRIT (qarz summasi bilan); ruxsat yo'q → WARN | ha |
| `meta.leadForms` | 9 | olib bo'lmayotgan → WARN | ha |
| `hosting.account` | 9 | hisob faol emas CRIT; token yaroqsiz WARN | yo'q |
| `channels.telegram` (subject = akkaunt) | 9 | uzilgan → CRIT | yo'q |
| `channels.instagram` | 9 | 24 soatdan beri xabar yo'q → WARN | ha |
| `channels.whatsapp` | 9 | 48 soatdan beri xabar yo'q → WARN | ha |
| `catalog.1c` | 9 | yangilanmayotgan → WARN | ha |
| `ai.credit` | 9 | mablag' tugagan → CRIT | yo'q |
| `stt.balance` | 9 | kalit ishlamasa WARN; tugagan CRIT; kam WARN | yo'q |
| `phone.apps` (subject = qurilma) | 9 | ish vaqtida (standart 09:30–19:00) 30 daqiqadan beri aloqa yo'q → WARN | ha |

Bular uchun chegara sozlamalari (SMS 30 000, jim turish soatlari va h.k.) egasi modul sozlamasi bo'lib, «Tizim holati» sozlamalar bo'limida chiqadi.

### 7.7.4. Ishga tushirish
- Worker navbati `monitor:run`: server ishga tushgach **60 soniya** o'tib, keyin har `monitor.intervalMinutes` (20) da. `jobId` doimiy, shuning uchun ikkita nusxa ikki marta ishlatmaydi.
- Bir ishda tekshiruvlar bir vaqtda ko'pi bilan 5 tadan parallel bajariladi, har biri o'z `timeoutMs` bilan.
- **«Hozir tekshirish»:** `POST /api/v1/system/status/check` (`monitor.manage`) → `202`, navbatga `monitor:run` (manual) qo'yadi; ish allaqachon ketayotgan bo'lsa shu ishga ulanadi. Natija tugagach `monitor.updated` socket hodisasi.
- **Monitor o'z-o'zini kuzatadi.** Tekshiruvlar worker'da ishlagani uchun worker o'lsa hech narsa yangilanmaydi. Shuning uchun `GET /system/status` javobida:
  - `core.worker` tekshiruvi so'rov paytida **jonli** hisoblanadi (Redis'dan bitta o'qish), bazadagi eski qiymat emas;
  - eng oxirgi `checkedAt` 2 × interval dan eski bo'lsa javobga `stale: true` qo'shiladi.
- **Watchdog.** Har API nusxasida har 60 soniyada yengil taymer (Redis `lock:monitor:watchdog`, TTL 55 s, bitta nusxa ishlaydi) yurak urishini tekshiradi; 3 daqiqadan eski bo'lsa `core.worker` CRIT sifatida 7.7.5 dagi ogohlantirish yo'lidan o'tadi. Shunda worker o'lganini admin bilib oladi.

### 7.7.5. Adminga xabar
- Faqat **CRIT** va faqat `OFF`/ignorelanmagan tekshiruv uchun. Har natija qatori `(key, subject)` bo'yicha alohida kuzatiladi.
- Holat CRIT bo'lsa va `lastAlertAt` yo'q yoki `now − lastAlertAt ≥ monitor.alertCooldownHours` (12 soat) bo'lsa: `lastAlertAt = now`, `domainEvents.emit('monitor.alert_raised', { checkKey, subject, group, code, params })`.
  - 7-modul o'zi `notify({ type: 'MONITOR_ALERT', userIds, data })` (3-modul servisi, `monitor.read` egalari) va `sendPush(userIds, …)` ni chaqiradi: ilova ichida bildirishnoma va push;
  - 9-modul `group = 'backup'` bo'lsa adminning Telegram'iga ham yuboradi.
- Holat CRIT dan chiqsa `lastAlertAt = NULL` (hisoblagich tozalanadi), `monitor.alert_resolved` hodisasi chiqadi; keyin yana CRIT bo'lsa darhol yangi xabar ketadi.
- `WARN` push **qilinmaydi** (manbadagidek faqat jiddiy muammo).
- Har ish tugagach agar umumiy hisob (`crit`, `warn`) o'zgargan bo'lsa `monitor.updated { crit, warn }` `admins` xonasiga yuboriladi. Brauzerda har 10 daqiqada so'rash o'rniga shu hodisa ishlatiladi (A.1.6).

### 7.7.6. Test muhitida
`EXTERNAL_CHECKS_ENABLED=false` bo'lsa, `external: true` tekshiruvlar ishga tushmaydi, natijasi `OFF` / `EXTERNAL_DISABLED`. Standart qiymat `INTEGRATIONS_MODE = live` bo'lsa `true`, aks holda (`sandbox`, `off`) `false` (S.7).

### 7.7.7. «Kuzatmaslik»
- Kuzatmaslik **faqat** `Setting monitor.ignored: string[]` da saqlanadi (`Integration.isMonitored` va `monitoring.mutedKeys` yo'q, S.10, 50-qaror) — `"key"` yoki `"key#subject"` qatorlari. Faqat `ignorable: true` tekshiruvlar. Ignorelangan tekshiruv: holati `OFF` / `IGNORED` bo'lib ko'rinadi, ogohlantirish va push yo'q, hisobga kirmaydi.
- `PUT /api/v1/system/status/ignore { key, subject?, ignored: bool }` (`monitor.manage`): ichida settings servisi `actor` bilan chaqiriladi va audit (`setting.update`) yoziladi. `ignorable: false` uchun `409 MONITOR_NOT_IGNORABLE`, noma'lum kalit uchun `404 MONITOR_CHECK_UNKNOWN`.

### 7.7.8. API
| Yo'l | Ruxsat | Javob |
|---|---|---|
| `GET /api/v1/system/status` | `monitor.read` | `{ checkedAt, stale, overall: 'OK'\|'WARN'\|'CRIT', counts: {crit, warn, ok}, items: [{ key, subject, group, status, code, params, since, checkedAt, ignorable, ignored }] }`. Tartib: CRIT, WARN, OK, OFF |
| `GET /api/v1/system/status/summary` | `monitor.read` | `{ overall, crit, warn, top: [5 tagacha eng og'ir element] }`. Tepadagi «⚠ n» belgisi va Ish stoli kartochkasi uchun; `crit + warn = 0` bo'lsa belgi ko'rinmaydi |
| `POST /api/v1/system/status/check` | `monitor.manage` | 202 |
| `PUT /api/v1/system/status/ignore` | `monitor.manage` | 200 |

---

## 7.8. Zaxira

### 7.8.1. Umumiy qoidalar
- Standart **o'chiq** (`BACKUP_ENABLED=false`). Yoqish serverdagi `.env` orqali, interfeysdan emas. Sabab: zaxira sozlamasi bazaga bog'liq bo'lmasligi, tiklash paytida ham o'qilishi va maxfiy kalitlar (S3, shifr paroli) bazada turmasligi kerak.
- Bajaruvchi: worker navbati `backup` (BullMQ `repeat`, `concurrency = 1`). Server cron ham ishlatilishi mumkin: `pnpm backup:run` bir xil kodni bir marta ishga tushiradi (cron tarafdorlari uchun). Ikkalasi bir vaqtda ishlamaydi: PostgreSQL **advisory lock** (`pg_try_advisory_lock(7001)`, Redis'ga bog'liq emas). Lock olinmasa `BACKUP_ALREADY_RUNNING`.
- **Past ustuvorlik**: `pg_dump` bola jarayon sifatida `nice -n 19 ionice -c3` bilan ishga tushadi. Node ichida baza oqimi o'qilmaydi, shuning uchun API bloklanmaydi. Zaxira ishlari alohida worker jarayonida bo'lishi mumkin (`WORKER_QUEUES=backup,print,data`, 7.12).
- Qo'lda «Hozir zaxira olish» zaxira o'chiq bo'lsa ham ishlaydi (tiklashdan oldingi nusxa ham har doim olinadi), faqat `BACKUP_LOCAL_DIR` sozlangan bo'lishi shart.

### 7.8.2. Muhit o'zgaruvchilari (Zod bilan tekshiriladi)
| O'zgaruvchi | Standart | Izoh |
|---|---|---|
| `BACKUP_ENABLED` | `false` | Jadval bo'yicha zaxira |
| `BACKUP_INTERVAL_MINUTES` | `60` | Eng kami `5` |
| `BACKUP_LOCAL_DIR` | — | `0700` ruxsat. Ichida `db/`, `pre-restore/`, `tmp/` |
| `BACKUP_LOCAL_KEEP` | `24` | Mahalliy soatlik nusxalar soni |
| `BACKUP_PRE_RESTORE_KEEP` | `10` | Tiklashdan oldingi nusxalar |
| `BACKUP_ENCRYPTION_PASSPHRASE` | — | Kamida 16 belgi. Tashqi joyga yuborish uchun **majburiy** |
| `BACKUP_S3_ENDPOINT`, `_REGION`, `_BUCKET`, `_ACCESS_KEY`, `_SECRET_KEY`, `_PREFIX` | — | S3 bilan mos (DigitalOcean Spaces, MinIO, AWS). Hammasi bo'lsa «tashqi joy sozlangan» |
| `BACKUP_REMOTE_KEEP_DAYS` | `30` | 7.8.5 |
| `BACKUP_FILES_MAX_MB` | `300` | Bundan katta fayl zaxiraga olinmaydi |
| `FILES_DIR` | — (majburiy) | Lokal fayllar ildizi va `workDir()` (S.7; 2-modul `STORAGE_LOCAL_DIR`, 8-modul `UPLOAD_DIR` o'rniga). Shu modul `exports/`, `imports/`, `print/`, `tmp/` ni ham shu yerda saqlaydi. Fayllar zaxirasi faqat `STORAGE_DRIVER=local` da (`s3` bo'lsa fayllar allaqachon tashqarida, zaxiraga olinmaydi) |
| `EXTERNAL_CHECKS_ENABLED` | `INTEGRATIONS_MODE = live` bo'lsa `true` | 7.7.6 |

### 7.8.3. Zaxira bosqichlari
1. Lock (7.8.1). `BackupRun` yoziladi (`RUNNING`). Bo'sh joy tekshiriladi: oxirgi dump hajmining 2 baravari yo'q bo'lsa → `FAILED`, `BACKUP_NO_SPACE`.
2. **Baza:** `pg_dump --format=custom --no-owner --file=<tmp>`. Custom format o'zi siqilgan va `pg_restore` bilan parallel tiklanadi. Bitta tranzaksiya (snapshot), ya'ni nusxa ichki ziddiyatsiz. `pg_dump` versiyasi server asosiy versiyasi bilan bir xil bo'lishi shart (worker image'da PostgreSQL 17 klienti).
3. **Tekshirish:** hajm > 0; `pg_restore --list <fayl>` xatosiz; SHA-256 hisoblanadi. Tekshiruvdan o'tmasa — nusxa o'chiriladi, `FAILED`. («Bitta tekshirilgan nusxa» — manba.)
4. **Shifrlash** (parol berilgan bo'lsa): 7.8.4. Natija `db/azauto-{kind}-{YYYYMMDD-HHmmss}.dump.enc` (shifrsiz bo'lsa `.dump`).
5. **Fayllar** (faqat `STORAGE_DRIVER=local` da; `s3` da bu bosqich o'tkazib yuboriladi): `FILES_DIR` dan quyidagilar **faqat yangi yoki o'zgarganlari** olinadi (taqqoslash: `size` + `mtimeMs`, `BACKUP_LOCAL_DIR/files-manifest.json`; manifest yo'qolsa hammasi qayta yuboriladi, zararsiz). Chiqarib tashlanadi: `exports/`, `imports/`, `print/`, `tmp/`, `media/sticker-cache/` (Telegram stiker keshi), `BACKUP_FILES_MAX_MB` dan katta fayllar (soni `filesSkipped`da). Har fayl shifrlanib, `…/files/<nisbiy yo'l>.enc` kaliti bilan tashqi joyga yuklanadi. Tashqi joy bo'lmasa fayllar zaxirasi **o'tkazib yuboriladi** va holatda yoziladi (mahalliy nusxasi uni tiklay olmaydi, chunki fayllar o'sha diskda).
6. **Yuklash:** dump S3'ga multipart yuklanadi (3 marta urinish, eksponensial kutish), SHA-256 obyekt metama'lumotida. Yuklanmasa: mahalliy nusxa qoladi, `remoteStatus = FAILED`; keyingi ishda yuborilmay qolgan mahalliy nusxalar (eng yangisidan boshlab, 3 tagacha) qayta yuboriladi.
7. **Tozalash:** 7.8.5. `BackupRun` yangilanadi (`OK` yoki `FAILED`, hajm, yuborilgan fayllar soni). `backup.progress` va `backup.finished` socket hodisalari `admins` xonasiga.

`kind`: `SCHEDULED`, `MANUAL`, `PRE_RESTORE`, `PRE_DEPLOY` (deploy skripti `pnpm backup:run --kind=pre-deploy` chaqiradi), `VERIFY`. `PRE_RESTORE` va `PRE_DEPLOY` nusxalari `pre-restore/` papkasiga tushadi.

### 7.8.4. Shifrlash formati
AES-256-GCM, oqim bilan (katta fayl xotiraga yuklanmaydi). Fayl: `"AZBK"` (4 bayt) + versiya `1` (1 bayt) + `salt` (16) + `iv` (12) + shifrlangan oqim + GCM `authTag` (16). Kalit: `scrypt(passphrase, salt, N=2^15, r=8, p=1) → 32 bayt`. Bir zaxira ishida **bitta `salt`** ishlatiladi (kalit bir marta hisoblanadi, minglab fayl uchun sekin bo'lmasligi uchun), har faylning `iv` si tasodifiy va noyob. Deshifrlash: `pnpm backup:decrypt <kirish> <chiqish>`.
Ogohlantirish (hujjatlarga va Tizim holati matniga): **`BACKUP_ENCRYPTION_PASSPHRASE`, `ENCRYPTION_KEY` (A.6) va `JWT_*` kalitlari serverdan tashqarida (admin seyfida) saqlanadi.** Dump ichidagi kanal tokenlari `ENCRYPTION_KEY` bilan shifrlangan: kalitsiz tiklangan baza tokenlarni o'qiy olmaydi. Parol yo'qolsa zaxira ochilmaydi.

### 7.8.5. Saqlash muddati
| Joy | Qoida |
|---|---|
| Mahalliy `db/` | Oxirgi `BACKUP_LOCAL_KEEP` (24) ta |
| Mahalliy `pre-restore/` | Oxirgi `BACKUP_PRE_RESTORE_KEEP` (10) ta |
| Tashqi, oxirgi 2 kun | Hammasi |
| Tashqi, 2 kundan `BACKUP_REMOTE_KEEP_DAYS` (30) gacha | Har **kunning birinchisi** (kompaniya vaqti bo'yicha) va `PRE_RESTORE`/`PRE_DEPLOY` nusxalari |
| Tashqi, 30 kundan eski | O'chiriladi |
| Tashqi `files/` | **Hech qachon o'chirilmaydi** (manbadagidek; fayl o'chsa ham zaxirada qoladi) |
| `BackupRun` yozuvlari | 365 kun |

### 7.8.6. Tiklash tartibi (faqat serverda, CRM interfeysidan emas)
Manba shunday: tiklash administrator tomonidan texnik buyruq bilan bajariladi. Buyruq mavjud bazani **o'chirmaydi**: yangi bazaga tiklab, tekshirib, keyin almashtiradi.

`pnpm backup:restore <ref> [--dry-run] [--skip-pre] [--yes]` (`<ref>` — mahalliy fayl yoki tashqi kalit; `pnpm backup:list` ikkalasini ko'rsatadi):
1. Fayl yuklab olinadi (tashqi bo'lsa), SHA-256 solishtiriladi, shifri ochiladi, `pg_restore --list` tekshiriladi.
2. API va worker to'xtatilganini tekshiradi (`pg_stat_activity` da boshqa ulanish bor bo'lsa to'xtaydi; `--force` bilan o'tadi).
3. **Joriy holat zaxirasi** (`PRE_RESTORE`) olinadi. Olinmasa tiklash **bajarilmaydi** (`--skip-pre` bilan qo'lda o'chiriladi). (Manba qoidasi.)
4. Yangi baza `{db}_restore_{ts}` yaratilib, `pg_restore --jobs=4` bilan to'ldiriladi.
5. Tekshiruv: `_prisma_migrations` bor, `User` da kamida bitta faol `ADMIN`, asosiy jadvallarda qatorlar bor. `--dry-run` shu yerda to'xtaydi va yangi bazani o'chiradi.
6. Almashtirish: ulanishlar uziladi, `{db}` → `{db}_old_{ts}`, `{db}_restore_{ts}` → `{db}` nomi o'zgaradi. Xato bo'lsa nomlar qaytariladi.
7. Eski baza `{db}_old_{ts}` **o'chirilmaydi** (admin qo'lda o'chiradi), shuning uchun tiklash orqaga qaytariladi.
8. Tugagach buyruq «Keyingi qadamlar» chiqaradi: `prisma migrate deploy` (kod yangiroq bo'lsa), Redis kesh kalitlarini (`sess:*`, `settings:*`, `an:*`, `dash:*`) tozalash (buyruq o'zi qiladi), API va worker'ni ishga tushirish, `pnpm analytics:rebuild`, Tizim holatini tekshirish.
- Fayllar: `pnpm backup:restore-files --to <papka> [--prefix media/]` tashqi joydan yuklaydi va shifrini ochadi. Mavjud fayllarni **ustiga yozmaydi**.
- `pnpm backup:verify [ref]`: oxirgi dumpni vaqtinchalik bazaga tiklab, 7.8.6/5 tekshiruvlarini bajaradi va bazani o'chiradi, natijani `BackupRun(kind=VERIFY)` ga yozadi. Oyda bir marta qo'lda yoki cron bilan ishga tushirish tavsiya qilinadi («tiklab ko'rilmagan zaxira — zaxira emas»).
- Tiklashdan keyin `BackupRun` va barcha jadvallar dump vaqtidagi holatga qaytadi. Dump vaqtidan keyingi sessiya tokenlari (`sid`) bazada bo'lmaydi, xodimlar qayta kiradi.

### 7.8.7. Admin interfeysi uchun holat
`GET /api/v1/backups/status` (`backup.read`):
```json
{ "enabled": true, "intervalMinutes": 60, "running": false,
  "lastOk": { "id": "…", "finishedAt": "…", "dbBytes": 734003200, "remoteStatus": "OK" },
  "lastRun": { "status": "FAILED", "error": "BACKUP_UPLOAD_FAILED", "finishedAt": "…" },
  "remote": { "configured": true, "encrypted": true },
  "localCount": 24, "preRestore": ["azauto-pre_restore-20261201-101500.dump.enc"],
  "warnings": ["BACKUP_DISABLED", "BACKUP_REMOTE_NOT_CONFIGURED", "BACKUP_NEVER", "BACKUP_STALE", "BACKUP_REMOTE_FAILED", "BACKUP_FILES_ERRORS"] }
```
Frontend holatni manbadagi ko'rinishda chiqaradi: «Oxirgi zaxira: vaqt · hajm · tashqi joyda / yuborilmadi / faqat serverda», `warnings` bo'yicha ogohlantirish (yoqilmagan bo'lsa deploy hujjatiga ko'rsatma), xato kodi, tiklashdan oldingi nusxalar nomlari. `warnings` Tizim holatidagi `backup.*` tekshiruvlari bilan bir xil manbadan.

### 7.8.8. API
| Yo'l | Ruxsat | Vazifasi |
|---|---|---|
| `GET /api/v1/backups/status` | `backup.read` | 7.8.7 |
| `GET /api/v1/backups?cursor&limit` | `backup.read` | `BackupRun` tarixi |
| `POST /api/v1/backups/run` | `backup.run` | `202 { runId }`. Zaxira ketayotgan bo'lsa `409 BACKUP_ALREADY_RUNNING` |
| `GET /api/v1/backups/:id/download` | `backup.download` | Mahalliy nusxani oqim bilan yuboradi (`Content-Disposition: attachment`). Fayl yo'q bo'lsa `410 BACKUP_FILE_MISSING`. Audit `backup.download` |

`backup.run` ham audit'ga yoziladi (`backup.run`).

---

## 7.9. Import va eksport (CSV)

### 7.9.1. Tushuncha
Bitta umumiy mexanizm (`DataJob`), ob'ektlar `registerDataEntity()` bilan ulanadi. Hozir ikkita: `CLIENTS` (1-modul ro'yxatdan o'tkazadi) va `PRODUCTS` (4-modul). `registerDataEntity` `lib/registries.ts` da (S.2.9), shuning uchun 1 va 4-modul uni 7-moduldan oldin chaqira oladi. Hamma og'ir ish **worker'da**, **oqim bilan** (fayl xotiraga to'liq yuklanmaydi).
```ts
interface DataEntityHandler<Opts> {
  entity: string;                              // 'CLIENTS' | 'PRODUCTS'
  importPermission: Permission; exportPermission: Permission;
  columns: { key: string; aliases: string[]; required: boolean; description: string }[];
  optionsSchema: ZodType<Opts>;                // import parametrlari (mavjud bo'lsa nima qilish)
  exportRows(ctx: { segment: Segment; actor: Actor; filters: unknown }): AsyncIterable<Record<string, string>[]>; // kursor bilan 1000 tadan
  importRow(row: Record<string, string>, ctx: { segment: Segment; actor: Actor; opts: Opts; dryRun: boolean }):
    Promise<'CREATED' | 'UPDATED' | 'SKIPPED'>;  // xato bo'lsa DataRowError(code, field)
}
registerDataEntity(handler): void;
```
- `importRow` servisni **egasi modul** yozadi (A.1.3: boshqa modul jadvaliga yozilmaydi). `dryRun = true` da hech narsa yozilmaydi, faqat tekshiriladi.

### 7.9.2. CSV qoidalari
- Kodlash: UTF-8 (BOM bo'lsa olinadi). Fayl UTF-8 emasligi aniqlansa (`TextDecoder` `fatal`) `windows-1251` sifatida o'qiladi (eski Excel «CSV» saqlashi).
- Ajratuvchi sarlavha qatoridan aniqlanadi: `,`, `;` yoki tab (qaysi biri ko'p bo'lsa). Qo'shtirnoq `"`.
- Sarlavha bo'yicha ustun topish: kichik harf, chekka bo'shliqsiz, `aliases` (uz/ru/en: `ism`, `имя`, `name`). Noma'lum ustunlar e'tiborga olinmaydi (ogohlantirish sifatida natijada ko'rsatiladi). Majburiy ustun yo'q → `DATA_MISSING_COLUMNS`, ish `FAILED`.
- **Eksportda formula in'ektsiyasidan himoya:** katak `=`, `@`, tab, CR bilan boshlansa, yoki `+` / `-` dan keyin raqam/bo'shliq bo'lmasa, boshiga `'` qo'yiladi (telefon `+998…` va manfiy sonlar buzilmaydi).
- Eksport fayli: UTF-8 + BOM (Excel uchun), `\r\n`, ajratuvchi `,`.

### 7.9.3. Mijozlar (1-modul handler'i)
| Ustun | Majburiy | Qoida |
|---|---|---|
| `name` | ha | 1–150 |
| `phone` | ha | Bir yoki bir nechta (`;` bilan). 1.4.2 bo'yicha normallashtiriladi, noto'g'ri → `IMPORT_ROW_PHONE_INVALID` |
| `region` | yo'q | `clients.regions` ro'yxatidan, aks holda `IMPORT_ROW_REGION_UNKNOWN` |
| `source` | yo'q | `clients.sources` dan (`sourceCode`) |
| `owner` | yo'q | Xodim `login`i. Topilmasa yoki segmentga mos emas → `IMPORT_ROW_OWNER_INVALID` |
| `telegram`, `vehicle_model`, `vehicle_year` | yo'q | 1.4.1, 1.4.4 qoidalari |

Parametr `onExisting`: `SKIP` yoki `FILL_EMPTY` (standart). Mavjud mijoz — shu segmentda telefon kaliti (`key`) bo'yicha. `FILL_EMPTY`: faqat bo'sh maydonlar to'ldiriladi, qo'shimcha telefon/mashina qo'shiladi, mavjud qiymat **ustiga yozilmaydi**.
- Yangi mijoz uchun murojaat **ochilmaydi** (import tarixiy baza; murojaat mijoz yozganda ochiladi). 1-modul buning uchun `importClient(row, ctx)` beradi (eksport uchun `exportClientRows(ctx)`, `DataEntityHandler.exportRows` ga shu ulanadi); u `client.created` ni `bulk: true` bilan chiqaradi (socket tinglovchilari `bulk` bo'lsa jo'natmaydi, 7.13) va `ClientEvent(actorType = SYSTEM, data.importJobId)` yozadi.
- Eksport ustunlari: `id` (`Client.number`), `name`, `phone` (`;` bilan), `region`, `source`, `owner` (login), `vehicle_model`, `vehicle_year` (bir nechta mashina bo'lsa birinchisi), `telegram`. 1.13.4 dagi to'plamdan (ID, ism, telefonlar, mas'ul, mashinalar) keng, shuning uchun eksportni qayta import qilish mumkin.

### 7.9.4. Tovarlar (4-modul handler'i)
Kalit — tovar kodi (`code`); mavjud bo'lsa `UPDATE` (standart) yoki `SKIP`. Import va eksport ruxsati `products.manage` (`products.import`/`products.export` yo'q). Ustunlar ro'yxati va qoidalari 4-modul TZ'sining 4.5.4 bandida (manba 04: 8.2: nomi, katalog raqami, kod, brend, sifat, birlik, narxlar, qoldiq). Tannarx ustuni eksportda faqat `products.costPrice` ruxsati bor xodimga chiqadi. CSV orqali qo'shilgan tovarlar `source = 'CSV'` bilan belgilanadi, 1C sinxroni (9-modul) ularni o'chirmaydi (manba 04: 8.1).

### 7.9.5. Oqim
**Import:**
1. `POST /api/v1/data/imports` (`multipart/form-data`: `file`, `entity`, `options` JSON). Fayl to'g'ridan-to'g'ri diskka oqim bilan yoziladi (`FILES_DIR/imports/{jobId}.csv`), tana 1 MB limitidan (A.6) istisno. `Setting data.maxImportMb` (50) dan katta → `413 DATA_FILE_TOO_LARGE`. Ruxsat handler'ning `importPermission`i (servis tekshiradi, `403`).
2. Ish `phase = VALIDATE`, `dryRun = true` bilan navbatga tushadi: butun fayl o'qiladi, har qator `importRow(dryRun)` dan o'tadi. Natija: `AWAITING_CONFIRM`, sonlar (`totalRows`, `created`, `updated`, `skipped`, `failed`), xatolar hisoboti.
3. Admin natijani ko'rib `POST /api/v1/data/jobs/:id/apply` bosadi → `phase = APPLY`, `dryRun = false`. Yana butun fayl o'qiladi. Faylda xatoli qatorlar bo'lsa ham qolgan to'g'ri qatorlar saqlanadi (xatolar hisobotga yoziladi); admin xohlamasa bekor qiladi.
4. Har qator o'z tranzaksiyasida bajariladi (bitta xato butun faylni to'xtatmaydi). Ish takrorlanganda (worker qulasa, BullMQ 2 urinish) `processed` dan davom etadi; qatorlar kalit bo'yicha idempotent.
5. Progress har 500 qatorda yoki 2 soniyada `DataJob.processed` ga va `data.job.progress` socket hodisasi bilan `user:{id}` xonasiga yuboriladi. Bekor qilish: `POST /data/jobs/:id/cancel` → `cancelRequested`, ish keyingi partiyada to'xtaydi.

**Eksport:** `POST /api/v1/data/exports { entity, filters? }` (handler'ning `exportPermission`i) → `202 { jobId }`. Worker `exportRows` ni kursor bilan 1000 tadan o'qib `Readable.from(generator) → csv → fs.createWriteStream` quvuri bilan yozadi. Tugagach `data.job.updated`.

### 7.9.6. Xatolar hisoboti
`errors.csv` (UTF-8 + BOM): `row` (fayldagi qator raqami, sarlavha 1), `field`, `code`, `message` (uz), `original` (asl qator). Xato kodlari `IMPORT_ROW_*` (handler beradi) va umumiy: `IMPORT_ROW_REQUIRED_MISSING`, `IMPORT_ROW_TOO_LONG`, `IMPORT_ROW_UNKNOWN`. Hisobotda 10 000 qator saqlanadi, undan ortig'i `failed` hisoblagichida ko'rinadi (fayl cheksiz o'smasligi uchun). Yuklab olish: `GET /api/v1/data/jobs/:id/errors`.

### 7.9.7. 1.13.4 bilan munosabat
`GET /clients/export.csv` (1-modul) — ko'rinib turgan filtrlangan ro'yxatni **darhol** yuklash, so'rov ichida oqim bilan. Bu yo'l kichik hajm uchun qoladi. Katta hajm (butun baza) so'rov vaqtidan oshib ketmasligi uchun fon eksporti (7.9.5). Ikkalasi bir xil `csv` yordamchisi (`lib/csv.ts`: BOM, in'ektsiyadan himoya) va bir xil mijoz so'rovi (`exportClientRows`) bilan ishlaydi.

### 7.9.8. Fayllar va API
- Eksport va xatolar fayli `Setting data.fileRetentionDays` (7 kun) dan keyin o'chiriladi (7.11). Yuklab olishda muddati o'tgan bo'lsa `410 DATA_FILE_EXPIRED`.
- Import yuklangan manba fayl ish tugagach (`DONE`/`FAILED`/`CANCELLED`) shu muddatda saqlanadi.

| Yo'l | Ruxsat | Vazifasi |
|---|---|---|
| `GET /api/v1/data/entities` | kirgan | Foydalanuvchi ruxsati bor ob'ektlar va ustunlar |
| `GET /api/v1/data/entities/:entity/template.csv` | import ruxsati | Sarlavha + bitta namuna qator |
| `POST /api/v1/data/imports` | import ruxsati | 202 `{ jobId }` |
| `POST /api/v1/data/exports` | eksport ruxsati | 202 `{ jobId }` |
| `GET /api/v1/data/jobs?entity=&kind=&cursor=` | kirgan | O'zinikilari; admin hammasini |
| `GET /api/v1/data/jobs/:id` | egasi yoki admin | Holat va sonlar |
| `POST /api/v1/data/jobs/:id/apply` | import ruxsati | Faqat `AWAITING_CONFIRM` da, aks holda `409 DATA_JOB_INVALID_STATE` |
| `POST /api/v1/data/jobs/:id/cancel` | egasi yoki admin | 204 |
| `GET /api/v1/data/jobs/:id/result` | egasi yoki admin | Eksport fayli |
| `GET /api/v1/data/jobs/:id/errors` | egasi yoki admin | `errors.csv` |

---

## 7.10. Chop etish (HTML → PDF)

### 7.10.1. Hujjatlar
| Tur | Kim yaratadi | Ruxsat | Izoh |
|---|---|---|---|
| `PRICE_LIST` | 4-modul (`registerPrintable`; 4-modul o'zi ro'yxatdan o'tkazadi) | 4-modul beradi | Narx-list PDF (manba 04: 2.7): ustunlar, sana, narx turi, mijoz nomi, kurs. Excel varianti 4-moduldа, bu yerda emas |
| `RULES_BOOK` | Shu modul | `settings.read` | «Kelishilgan qoidalar kitobi» (manba 06: 3.9, 3.10). Matn `Setting print.rulesBook`dan (7.10.4) |

Manbada boshqa hujjat chop etilmaydi (ombor hujjatlari loyihaga kirmaydi, 0.13). Yangi hujjat turi (masalan buyurtma varaqasi) modul `registerPrintable` bilan qo'shiladi, yadro o'zgarmaydi:
```ts
interface Printable<P> {
  type: string;                                 // 'PRICE_LIST'
  permission: Permission;
  paramsSchema: ZodType<P>;
  build(params: P, ctx: { actor: Actor; segment: Segment; locale: 'uz' | 'ru' }): Promise<{
    html: string;                               // faqat escape qilingan, tashqi manbasiz
    filename: string;
    pageSize?: 'A4' | 'A5'; landscape?: boolean;
  }>;
}
registerPrintable(p: Printable<any>): void;
renderHtmlToPdf(input: { html: string; pageSize?: 'A4' | 'A5'; landscape?: boolean }): Promise<Readable>;   // lib/pdf.ts, Playwright (S.2.9)
```
`registerPrintable` va `renderHtmlToPdf` `lib/registries.ts` / `lib/pdf.ts` da, egasi 7-modul. Loyihada PDF dvigateli bitta: `renderHtmlToPdf` 4-modul (narx-list) bilan birga yoziladi, 7-modul `print` navbati ham shuni ishlatadi.

### 7.10.2. Oqim
1. `POST /api/v1/print/jobs { type, params, locale? }` → ruxsat turi bo'yicha tekshiriladi → `PrintJob(PENDING)`, `202 { jobId }`.
2. Worker (`print` navbati, `concurrency = 2`) `build()` ni chaqiradi, HTML ni PDF ga aylantiradi, faylni `FILES_DIR/print/{jobId}.pdf` ga yozadi, `PrintJob = DONE`, `print.job.updated` socket hodisasi `user:{requestedById}` xonasiga.
3. `GET /api/v1/print/jobs/:id` (holat) va `GET /api/v1/print/jobs/:id/file` (PDF, `Content-Type: application/pdf`, `inline`). Frontend PDF ni ochadi va brauzerning chop etish oynasini ishga tushiradi. Ruxsat: so'rovchining o'zi yoki `settings.read`. Muddati o'tgan fayl → `410 PRINT_FILE_EXPIRED`.
4. `GET /api/v1/print/types` — foydalanuvchi ruxsati bor hujjat turlari.

### 7.10.3. Dvigatel va xavfsizlik
- **Playwright + Chromium** (headless), worker image'ida o'rnatilgan. Har worker jarayonida bitta brauzer, har ish uchun yangi kontekst; 100 ishdan keyin brauzer qayta ishga tushadi. Ish vaqti 30 soniya (oshsa `PRINT_RENDER_FAILED`).
- **Tarmoq yopiq:** sahifada `route` bilan hamma `http(s)` so'rovi bloklanadi (SSRF va tashqi resurs yo'q). Rasmlar `data:` URI sifatida ichiga qo'yiladi (logotip `company.logoUrl` va tovar rasmlari serverdan o'qilib).
- HTML shablonlari oddiy TS funksiyalari, hamma qiymat `esc()` bilan ekranlanadi. Foydalanuvchi kiritgan HTML hech qachon xom qo'yilmaydi.
- Shrift: loyihada saqlanadigan Noto Sans (o'zbek lotin `oʻ gʻ`, kirill va ruscha). Tizim shriftiga tayanilmaydi.
- Sahifa: A4, chetlari 12 mm, sarlavhada `company.name` va logotip, sana kompaniya vaqt zonasida, pastda sahifa raqami.
- Statik yorliqlar (ustun nomlari, «Sana», «Kurs») `print/i18n/{uz,ru}.ts` lug'atidan: PDF — tayyor hujjat, A.4.10 ning «matnni frontend tarjima qiladi» qoidasiga istisno.

### 7.10.4. Qoidalar kitobi
`Setting print.rulesBook = { uz: { title, body }, ru: { title, body } }`, standart bo'sh. `body` — oddiy matn: `# ` sarlavha, `## ` kichik sarlavha, `- ` ro'yxat, bo'sh qator — abzats. Kichik ichki konvertor (Markdown emas) uni ekranlab HTML'ga aylantiradi. Bo'sh bo'lsa `400 PRINT_RULES_BOOK_EMPTY`.

---

## 7.11. Avtomatik tozalash ishlari

### 7.11.1. Jamlanma jadvali
Quyida **hamma modul** tozalash ishlari bir joyda. Har modul o'z ishini o'zi yozadi va o'z TZ'sida tasvirlaydi; bu yerda takrorlanmaydi, faqat ro'yxatga olinadi. Vaqt kompaniya vaqt zonasida, standart tozalash oynasi 03:00–05:00 (og'ir ishlar bir vaqtga to'g'ri kelmasligi uchun surilgan).

| Modul | Ish | Qachon | Nima tozalanadi | Muddat | Holat |
|---|---|---|---|---|---|
| 0 | Sessiyalar | kuniga 1 marta | `expiresAt` yoki `revokedAt` dan 30 kun o'tgan sessiyalar | 30 kun | 0.6.12 |
| 0 | Audit | kuniga 1 marta | `AuditLog` yozuvlari | `Setting audit.retentionDays` (365) | 0.8.2 |
| 1 | Savat | tozalanmaydi | O'chirilgan mijoz 30 kun ro'yxatda ko'rinadi, bazadan **o'chirilmaydi** | 30 kun (ko'rinish) | 1.13.5. Manbada o'chiriladi, 1-modul yashirishni tanlagan |
| 2 | `2.files.unattached`: biriktirilmagan fayllar | kuniga 1 marta | Hech bir xabar va qoralamaga tegishli bo'lmagan fayllar | 24 soat | 2.11.3 |
| 3 | `3.notifications`, `3.tasks.autoMaintenance` | kuniga 1 marta | «Yangi xabar» turi — 2 kundan eski; boshqalari — 30 kundan eski. Chiqib ketgan xodimning push qurilmalari | 2 / 30 kun | 3.20 |
| 4 | — | — | 4-modul tozalash ishini ro'yxatdan o'tkazmaydi | — | Tozalash yo'q |
| 5 | `5.activity` | kuniga 1 marta | `ActivityBucket` (faollik bo'laklari) | 400 kun | 5.7.8 |
| 6 | `6.housekeeping` | har kuni 03:30 | `RuleRun` va `RuleFiring` yozuvlari, to'xtagan zanjirlar | 30 / 90 / 90 kun | 6.6.18 |
| 7 | Bajarilgan eksport/import fayllari va `DataJob` yozuvlari | kuniga 1 marta | Fayllar `data.fileRetentionDays` (7 kun) dan keyin; `DataJob` yozuvlari 90 kundan keyin | 7 / 90 kun | Shu modul |
| 7 | PDF fayllari va `PrintJob` | kuniga 1 marta | Fayllar `print.fileRetentionDays` (7 kun) dan keyin; yozuvlar 30 kundan keyin | 7 / 30 kun | Shu modul |
| 7 | Zaxira | har zaxiradan keyin | 7.8.5 | 7.8.5 | Shu modul |
| 7 | `BackupRun`, `CleanupRun` yozuvlari | kuniga 1 marta | 365 kundan eskilari / 90 kundan eskilari | 365 / 90 kun | Shu modul |
| 7 | `AnDirty` | har `rollup:flush` | Qayta hisoblangan belgilar | darhol | Shu modul |
| 7 | `MonitorState` | har tekshiruv ishida | Ro'yxatdan chiqarilgan tekshiruv yozuvlari | darhol | Shu modul |
| Yadro | BullMQ | doimiy | `removeOnComplete: { age: 86400, count: 1000 }`, `removeOnFail: { age: 604800 }` | 1 / 7 kun | A.1.5 |
| 9 | `9.webhookInbox` | kuniga 1 marta | `WebhookInbox` yozuvlari | 14 / 30 kun | 9-modul TZ |
| 9 | `9.coachReports` | kuniga 1 marta | `CoachDailyReport` yozuvlari | 60 kun | 9-modul TZ |
| 9 | `9.metaPermissionChecks` | kuniga 1 marta | `MetaPermissionCheck` yozuvlari | oxirgi 30 ta | 9-modul TZ |
| 9 | `9.sandboxOutbox` | kuniga 1 marta | `SandboxOutbox` yozuvlari | 7 kun | 9-modul TZ |

Chek rasmlari va qo'ng'iroq yozuvlari tozalanmaydi (manbada ham tozalanmaydi, zaxiraga kiradi).

Manbadagi boshqa tozalashlar bu yerga olinmadi:
- «Bir martalik tozalashlar» (06/4, 33-qator: eski xabarlarni yashirish, templatelarni almashtirish, fayllarni bazadan diskka ko'chirish, takror mijozlarni birlashtirish) eski bazani tuzatish uchun edi. Noldan qurilgan loyihada kerak emas.
- «Brauzerga 45 kundan eski tarixni yubormaslik» (34-qator) brauzer saqlash cheklovi edi. Bizda ro'yxatlar kursor bilan sahifalanadi (A.5.2), alohida qoida kerak emas.

### 7.11.2. Yagona ro'yxat va jurnal
```ts
registerCleanupJob({ key: '0.sessions', module: 0, everyHours: 24, description: 'SESSIONS_EXPIRED' }): void;
cleanupReport(key: string, result: { deleted: number; error?: string }): Promise<void>;   // har ish tugagach chaqiradi
```
Har tozalash ishi tugagach `cleanupReport` ni chaqiradi; natija `CleanupRun (key, ranAt, deleted, error)` ga yoziladi. Bu modullarga qo'shimcha mantiq emas, faqat bir qator chaqiruv.

### 7.11.3. Nazorat
`core.cleanup` tekshiruvi (7.7.3): ro'yxatdan o'tgan har ish `everyHours × 2` dan uzoq vaqt hisobot bermagan yoki oxirgi hisoboti xato bilan tugagan bo'lsa → WARN, `subject = key`. Sabab: tozalash jimgina to'xtasa disk to'lib qoladi.
`GET /api/v1/system/cleanup` (`monitor.read`): ro'yxat, har ish uchun oxirgi bajarilish vaqti, o'chirilgan soni, xato.

---

## 7.12. Fon ishlari (bu modul)

| Navbat | Ish | Jadval | Parallel | Takrorlanmaslik |
|---|---|---|---|---|
| `analytics` | `rollup:scan` + `rollup:flush` | har 30 s | 1 | `jobId: 'rollup-scan'`, `lock:rollup:flush` |
| `analytics` | `rollup:reconcile` | har kuni 03:30; yakshanba 04:00 (400 kun) | 1 | `jobId` sana bilan |
| `analytics` | `rollup:rebuild` | qo'lda yoki `company.timezone` o'zgarganda | 1 | `jobId: 'rollup-rebuild'` |
| `monitor` | `monitor:run` | start + 60 s, keyin har `monitor.intervalMinutes` | 1 | `jobId: 'monitor-run'` |
| `backup` | `backup:run` | har `BACKUP_INTERVAL_MINUTES` (faqat `BACKUP_ENABLED`) | 1 | PG advisory lock |
| `data` | `data:import`, `data:export` | so'rov bilan | 2 | `jobId = DataJob.id` |
| `print` | `print:render` | so'rov bilan | 2 | `jobId = PrintJob.id` |
| `cleanup` | `cleanup:7` | kuniga 1 marta 03:10 | 1 | `jobId` sana bilan |

`WORKER_QUEUES` (standart `all`) bilan navbatlar jarayonlarga bo'linadi: masalan asosiy worker `analytics,monitor,cleanup`, og'ir worker (alohida konteyner, past ustuvor) `backup,print,data`. Bitta jarayon hamma navbatni ishlatsa ham to'g'ri ishlaydi.

---

## 7.13. Hodisalar

**Bu modul chiqaradi** (`domainEvents.emit`):
| Hodisa | Payload | Kim tinglaydi |
|---|---|---|
| `monitor.alert_raised` | `{ checkKey, subject, group, code, params }` | 7 o'zi `notify` + `sendPush` chaqiradi (7.7.5), 9 (`group='backup'` bo'lsa Telegram) |
| `monitor.alert_resolved` | `{ checkKey, subject }` | — (jurnal) |
| `backup.finished` | `{ runId, kind, status, remoteStatus }` | socket (`admins`) |
| `data.job_finished` | `{ jobId, kind, entity, status, requestedById }` | socket (`user:{id}`); 7 o'zi `notify({ type: 'DATA_JOB_FINISHED', userIds: [requestedById] })` chaqiradi |
| `print.job_finished` | `{ jobId, status, requestedById }` | socket |
| `analytics.rolled_up` | `{ segment, days }` | ichki (keshni bekor qilish) |

Socket hodisalari: `monitor.updated { crit, warn }`, `backup.progress`, `backup.finished` — `admins` xonasi; `data.job.progress`, `data.job.updated`, `print.job.updated` — `user:{requestedById}` xonasi.

**Bu modul tinglaydi:**
| Hodisa | Nima qiladi |
|---|---|
| `settings.updated { keys }` | `company.timezone` bo'lsa — `rollup:rebuild`; `monitor.*` o'zgarsa — jadvalni qayta o'qiydi |
| `client.created` (`bulk` belgisi) | Bu modul tinglamaydi. Faqat shartnoma: `bulk: true` bo'lsa 1-modul socket tinglovchilari yubormaydi (7.9.3) |

Rollup `afterCommit` hodisalariga **tayanmaydi**: o'zgarishlarni `ClientEvent` va `Order.updatedAt` oqimidan oladi (7.4.4). Hodisa yo'qolsa ham hisob to'g'ri qoladi.

---

## 7.14. Yangi ruxsatlar (0.3 jadvaliga qo'shiladi)
| Kalit | ADMIN | OPERATOR | WHOLESALE_MANAGER | Izoh |
|---|---|---|---|---|
| `analytics.manage` | ✓ | — | — | Rollupni qayta hisoblash (`analytics.read` S.5.2 yagona jadvalida) |
| `dashboard.read` | ✓ | ✓ | ✓ | Ish stoli (o'z ko'rinishi) |
| `dashboard.team` | ✓ | — | — | Jamoa holati jadvali |
| `search.global` | ✓ | ✓ | ✓ | Ctrl+K |
| `monitor.read` | ✓ | — | — | Tizim holati |
| `monitor.manage` | ✓ | — | — | «Hozir tekshirish», «Kuzatmaslik» |
| `backup.read` | ✓ | — | — | Zaxira holati va tarixi |
| `backup.run` | ✓ | — | — | «Hozir zaxira olish» |
| `backup.download` | ✓ | — | — | Zaxira faylini yuklab olish |
| `clients.import` | ✓ | — | — | Mijozlar CSV import (1-modul kaliti sifatida qoladi). Eksport uchun `clients.export` (0.3) |

Tovarlar CSV importi va eksporti uchun yangi kalit yo'q: 4-modul `products.manage` (7.9.4).

Chop etish uchun alohida kalit yo'q: har hujjat turi o'z ruxsatini ko'rsatadi (7.10.1).

---

## 7.15. Sozlamalar registriga qo'shiladi
| Kalit | Scope | Public | Standart | Sxema |
|---|---|---|---|---|
| `analytics.sourceGroups` | GLOBAL | — | Quyida | `[{ key, nameUz, nameRu, match: string[] }]` |
| `analytics.advice` | GLOBAL | — | `{ minDeals: 10, minSharePct: 5, followUpSharePct: 20, lostMinCount: 5, slowMinCases: 5, slowMedianMinutes: 30, targetFirstResponseMinutes: 5, lostReasonKinds: { "PRICE": "PRICE", "NO_ANSWER": "NO_ANSWER" } }` | Sonlar ≥ 1, foizlar 1–100, `lostReasonKinds` qiymati `PRICE` \| `NO_ANSWER` \| `GENERIC` |
| `analytics.firstResponse` | GLOBAL | ✓ | `{ goodMinutes: 5, badMinutes: 30 }` | `good < bad` |
| `analytics.dailyPlan` | GLOBAL | — | `{ multiplier: 1.1, minReplies: 5, minCalls: 3, lookbackWorkdays: 7, workdayWindowDays: 14, workdayMinActions: 3 }` | `multiplier` ≥ 1; qolganlari butun ≥ 1. 9-moduldagi `coach.plan` shu yerga ko'chdi (S.6); `getStaffPlan` (7.21) ishlatadi |
| `monitor.intervalMinutes` | GLOBAL | — | `20` | 5–240 |
| `monitor.alertCooldownHours` | GLOBAL | — | `12` | 1–168 |
| `monitor.disk` | GLOBAL | — | `{ warnFreePct: 20, critFreePct: 10 }` | `crit < warn` |
| `monitor.ignored` | GLOBAL | — | `[]` | Qatorlar ro'yxati (7.7.7). 9-moduldagi `monitoring.mutedKeys` va `Integration.isMonitored` shu yerga qo'shildi. `PATCH /settings` bilan emas, faqat 7.7.7 yo'li bilan |
| `data.maxImportMb` | GLOBAL | — | `50` | 1–500 |
| `data.fileRetentionDays` | GLOBAL | — | `7` | 1–90 |
| `print.fileRetentionDays` | GLOBAL | — | `7` | 1–90 |
| `print.rulesBook` | GLOBAL | — | `{ uz: {title:"",body:""}, ru: {title:"",body:""} }` | `body` ≤ 200 000 belgi |

`analytics.sourceGroups` standart qiymati (manba 05: 8.4/2, kompaniyaga xos nomlarsiz; «Eski baza (amoCRM)» kabi guruhni admin o'zi qo'shadi):
```json
[
 { "key": "INSTAGRAM", "nameUz": "Instagram", "nameRu": "Instagram", "match": ["code:instagram", "ls:CHANNEL:INSTAGRAM"] },
 { "key": "MESSENGER", "nameUz": "Facebook (Messenger)", "nameRu": "Facebook (Messenger)", "match": ["code:facebook", "ls:CHANNEL:MESSENGER"] },
 { "key": "TELEGRAM",  "nameUz": "Telegram", "nameRu": "Telegram", "match": ["code:telegram", "ls:CHANNEL:TELEGRAM", "ls:CHANNEL:TELEGRAM_BUSINESS"] },
 { "key": "WHATSAPP",  "nameUz": "WhatsApp", "nameRu": "WhatsApp", "match": ["code:whatsapp", "ls:CHANNEL:WHATSAPP"] },
 { "key": "PHONE",     "nameUz": "Qo'ng'iroq", "nameRu": "Звонок", "match": ["code:telefon", "ls:CHANNEL:PHONE"] },
 { "key": "AD_FORM",   "nameUz": "Reklama formasi (lid)", "nameRu": "Рекламная форма", "match": ["ls:LEAD_ADS"] },
 { "key": "SITE_FORM", "nameUz": "Sayt formasi", "nameRu": "Форма сайта", "match": ["ls:SITE", "ls:FORM"] },
 { "key": "OLX",       "nameUz": "OLX", "nameRu": "OLX", "match": ["code:olx", "ls:OLX"] },
 { "key": "UZUM",      "nameUz": "Uzum", "nameRu": "Uzum", "match": ["code:uzum", "ls:UZUM"] },
 { "key": "REFERRAL",  "nameUz": "Tavsiya", "nameRu": "Рекомендация", "match": ["code:tavsiya"] },
 { "key": "UNKNOWN",   "nameUz": "Noma'lum", "nameRu": "Неизвестно", "match": ["unknown"] }
]
```
Zaxira, tashqi joy va `EXTERNAL_CHECKS_ENABLED` sozlamalari bu jadvalda emas, `.env`da (7.8.2).

---

## 7.16. API yo'llari (jamlanma)
| Metod va yo'l | Ruxsat | Javob |
|---|---|---|
| `GET /api/v1/analytics` | `analytics.read` | 200 / 400 `ANALYTICS_RANGE_INVALID` |
| `POST /api/v1/analytics/rebuild` | `analytics.manage` | 202 |
| `GET /api/v1/dashboard` | `dashboard.read` | 200 |
| `GET /api/v1/dashboard/team` | `dashboard.team` | 200 |
| `GET /api/v1/search?q=` | `search.global` | 200 / 429 |
| `GET /api/v1/system/status` | `monitor.read` | 200 |
| `GET /api/v1/system/status/summary` | `monitor.read` | 200 |
| `POST /api/v1/system/status/check` | `monitor.manage` | 202 |
| `PUT /api/v1/system/status/ignore` | `monitor.manage` | 200 / 404 / 409 |
| `GET /api/v1/system/cleanup` | `monitor.read` | 200 |
| `GET /api/v1/backups/status` | `backup.read` | 200 |
| `GET /api/v1/backups` | `backup.read` | 200 |
| `POST /api/v1/backups/run` | `backup.run` | 202 / 409 |
| `GET /api/v1/backups/:id/download` | `backup.download` | 200 / 404 / 410 |
| `GET /api/v1/data/entities` | kirgan | 200 |
| `GET /api/v1/data/entities/:entity/template.csv` | import ruxsati | 200 / 404 |
| `POST /api/v1/data/imports` | import ruxsati | 202 / 400 / 413 |
| `POST /api/v1/data/exports` | eksport ruxsati | 202 |
| `GET /api/v1/data/jobs`, `GET /api/v1/data/jobs/:id` | kirgan (egasi / admin) | 200 / 404 |
| `POST /api/v1/data/jobs/:id/apply`, `…/cancel` | egasi / import ruxsati | 200 / 204 / 409 |
| `GET /api/v1/data/jobs/:id/result`, `…/errors` | egasi / admin | 200 / 410 |
| `GET /api/v1/print/types` | kirgan | 200 |
| `POST /api/v1/print/jobs` | tur ruxsati | 202 / 400 / 403 |
| `GET /api/v1/print/jobs/:id`, `…/file` | so'rovchi / `settings.read` | 200 / 404 / 410 |

Terminal buyruqlar (API emas): `pnpm backup:run`, `backup:list`, `backup:restore`, `backup:restore-files`, `backup:verify`, `backup:decrypt`, `analytics:rebuild`.

---

## 7.17. Prisma sxema

```prisma
enum MonitorStatus  { OK WARN CRIT OFF }
enum BackupKind     { SCHEDULED MANUAL PRE_RESTORE PRE_DEPLOY VERIFY }
enum BackupStatus   { RUNNING OK FAILED }
enum RemoteStatus   { NOT_CONFIGURED PENDING OK FAILED }
enum DataJobKind    { IMPORT EXPORT }
enum DataJobPhase   { VALIDATE APPLY EXPORT }
enum DataJobStatus  { QUEUED RUNNING AWAITING_CONFIRM DONE FAILED CANCELLED }
enum PrintJobStatus { PENDING RUNNING DONE FAILED }

// ---- Analitika (agregat jadvallar; sums uchun Decimal(16,2): yillik yig'indi 14,2 dan oshishi mumkin) ----
model AnDirty {
  key       String   @id          // 'DEAL_DAY:RETAIL:2026-12-14'
  kind      String
  segment   Segment
  day       DateTime @db.Date
  createdAt DateTime @default(now()) @db.Timestamptz
  @@index([createdAt])
}

model AnDealDay {
  segment   Segment
  day       DateTime @db.Date
  ownerKey  String                 // User.id yoki 'NONE'
  sourceKey String                 // 7.4.2
  bucket    String                 // stageId | UNSORTED | WON | LOST | SPAM
  reasonKey String   @default("")  // faqat LOST uchun
  deals     Int
  @@id([segment, day, ownerKey, sourceKey, bucket, reasonKey])
  @@index([segment, day])
}

model AnOrderDay {
  segment       Segment
  day           DateTime @db.Date
  sellerKey     String
  sourceKey     String
  orders        Int
  totalUzs      Decimal  @db.Decimal(16, 2)
  paidUzs       Decimal  @db.Decimal(16, 2)
  shortfallUzs  Decimal  @db.Decimal(16, 2)
  @@id([segment, day, sellerKey, sourceKey])
  @@index([segment, day])
}

model AnPaymentDay {
  segment    Segment
  day        DateTime @db.Date
  sellerKey  String
  methodCode String
  firmName   String   @default("")
  amountUzs  Decimal  @db.Decimal(16, 2)
  payments   Int
  @@id([segment, day, sellerKey, methodCode, firmName])
  @@index([segment, day])
}

model AnFirstResponse {
  dealId      String    @id @db.Uuid
  segment     Segment
  createdDay  DateTime  @db.Date
  inboundAt   DateTime? @db.Timestamptz
  respondedAt DateTime? @db.Timestamptz
  responderId String?   @db.Uuid
  seconds     Int?
  checkedAt   DateTime  @default(now()) @db.Timestamptz
  @@index([segment, createdDay, responderId])
}

model AnState {            // 'scan.watermark', 'flush.lastAt'
  key       String   @id
  value     Json
  updatedAt DateTime @updatedAt @db.Timestamptz
}

// ---- Tizim holati ----
model MonitorState {
  key         String
  subject     String        @default("")
  group       String
  status      MonitorStatus
  code        String
  params      Json?
  since       DateTime      @db.Timestamptz
  checkedAt   DateTime      @db.Timestamptz
  lastAlertAt DateTime?     @db.Timestamptz
  @@id([key, subject])
}

// ---- Zaxira ----
model BackupRun {
  id            String       @id @default(uuid(7)) @db.Uuid
  kind          BackupKind
  status        BackupStatus
  startedAt     DateTime     @default(now()) @db.Timestamptz
  finishedAt    DateTime?    @db.Timestamptz
  requestedById String?      @db.Uuid
  fileName      String?
  dbBytes       BigInt?
  sha256        String?
  encrypted     Boolean      @default(false)
  remoteStatus  RemoteStatus @default(NOT_CONFIGURED)
  remoteKey     String?
  filesUploaded Int          @default(0)
  filesSkipped  Int          @default(0)
  filesErrors   Int          @default(0)
  error         String?
  @@index([startedAt(sort: Desc)])
  @@index([status, kind, finishedAt(sort: Desc)])
}

// ---- Import / eksport ----
model DataJob {
  id              String        @id @default(uuid(7)) @db.Uuid
  kind            DataJobKind
  entity          String
  segment         Segment
  phase           DataJobPhase
  status          DataJobStatus @default(QUEUED)
  options         Json?         // import parametrlari yoki eksport filtrlari
  sourceFile      String?       // FILES_DIR ichidagi nisbiy yo'l
  resultFile      String?
  errorsFile      String?
  totalRows       Int?
  processed       Int           @default(0)
  created         Int           @default(0)
  updated         Int           @default(0)
  skipped         Int           @default(0)
  failed          Int           @default(0)
  warnings        Json?         // noma'lum ustunlar va h.k.
  error           String?
  cancelRequested Boolean       @default(false)
  requestedById   String        @db.Uuid
  createdAt       DateTime      @default(now()) @db.Timestamptz
  startedAt       DateTime?     @db.Timestamptz
  finishedAt      DateTime?     @db.Timestamptz
  expiresAt       DateTime?     @db.Timestamptz
  @@index([requestedById, createdAt(sort: Desc)])
  @@index([status, expiresAt])
}

// ---- Chop etish ----
model PrintJob {
  id            String         @id @default(uuid(7)) @db.Uuid
  type          String
  params        Json
  locale        Locale         @default(uz)
  status        PrintJobStatus @default(PENDING)
  file          String?
  error         String?
  requestedById String         @db.Uuid
  createdAt     DateTime       @default(now()) @db.Timestamptz
  finishedAt    DateTime?      @db.Timestamptz
  expiresAt     DateTime?      @db.Timestamptz
  @@index([requestedById, createdAt(sort: Desc)])
  @@index([expiresAt])
}

// ---- Tozalash jurnali ----
model CleanupRun {
  id      String   @id @default(uuid(7)) @db.Uuid
  key     String
  ranAt   DateTime @default(now()) @db.Timestamptz
  deleted Int      @default(0)
  error   String?
  @@index([key, ranAt(sort: Desc)])
}
```

**Boshqa modul jadvallariga qo'shiladigan indekslar** (egasi modul qo'shgan bo'lsa takrorlanmaydi; qo'shilmagan bo'lsa 7-modul migratsiyasi `CREATE INDEX IF NOT EXISTS` bilan qo'shadi, faqat indeks, ma'lumotga tegmaydi):
| Jadval | Indeks | Nima uchun |
|---|---|---|
| `Deal` | `(segment, createdAt)` | Kunni qayta hisoblash, ish stoli «bugun yangi» |
| `ClientEvent` | `(createdAt)` | O'zgarishlar oqimi (7.4.4) |
| `Message` | BRIN `(createdAt)`; `(userId, createdAt) WHERE direction = 'OUT'` | Birinchi javob oqimi; jamoa jadvali |
| `Order` | `(segment, createdAt)`; `(updatedAt)`; `((number::text) text_pattern_ops)` | Kun hisobi; oqim; qidiruv |
| `ClientPhone` | `(key)` (1-modulda bor) | Qidiruv |

---

## 7.18. Xato kodlari (7-modul)
`ANALYTICS_RANGE_INVALID`, `MONITOR_CHECK_UNKNOWN`, `MONITOR_NOT_IGNORABLE`, `BACKUP_ALREADY_RUNNING`, `BACKUP_NOT_FOUND`, `BACKUP_FILE_MISSING`, `BACKUP_DISABLED`, `BACKUP_NEVER`, `BACKUP_STALE`, `BACKUP_NO_SPACE`, `BACKUP_UPLOAD_FAILED`, `BACKUP_NO_PASSPHRASE`, `BACKUP_REMOTE_NOT_CONFIGURED`, `BACKUP_REMOTE_FAILED`, `BACKUP_FILES_ERRORS`, `DATA_ENTITY_UNKNOWN`, `DATA_FILE_TOO_LARGE`, `DATA_FILE_INVALID`, `DATA_MISSING_COLUMNS`, `DATA_JOB_NOT_FOUND`, `DATA_JOB_INVALID_STATE`, `DATA_FILE_EXPIRED`, `IMPORT_ROW_REQUIRED_MISSING`, `IMPORT_ROW_TOO_LONG`, `IMPORT_ROW_UNKNOWN`, `IMPORT_ROW_PHONE_INVALID`, `IMPORT_ROW_REGION_UNKNOWN`, `IMPORT_ROW_OWNER_INVALID`, `PRINT_TYPE_UNKNOWN`, `PRINT_JOB_NOT_FOUND`, `PRINT_FILE_EXPIRED`, `PRINT_RENDER_FAILED`, `PRINT_RULES_BOOK_EMPTY`, `CHECK_ERROR`, `EXTERNAL_DISABLED`, `IGNORED`. Umumiy: `VALIDATION_ERROR`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`.
(`BACKUP_DISABLED` … `BACKUP_FILES_ERRORS`, `CHECK_ERROR`, `EXTERNAL_DISABLED`, `IGNORED` — HTTP xato emas, holat/ogohlantirish kodlari.)

---

## 7.19. Qabul qilish mezonlari (testlar)

**Analitika (to'g'rilik)**
- [ ] Davrda 10 murojaat ochilgan, 2 tasi keyinroq `WON` bo'ldi → `deals = 10`, `won = 2`, `conversionPct = 20`; keyinroq yana biri `WON` bo'lsa, `rollup:flush` dan keyin `won = 3` (kohorta qayta hisoblandi)
- [ ] `SPAM` murojaat `deals` ga kirmaydi, `spam` sanog'ida bor; `LOST` + `MERGED` hech qayerda yo'q
- [ ] O'chirilgan mijoz murojaati hisobdan chiqadi; savatdan tiklansa qaytadi
- [ ] Mijoz mas'uli o'zgardi (`client.assigned`) → o'tgan kunlardagi murojaatlar yangi mas'ulga o'tadi, `userId` filtri yangi natijani beradi
- [ ] Bekor qilingan buyurtma `salesUzs` ga kirmaydi; buyurtma summasi 100, to'lov 80 → `shortfallUzs = 20`; to'lov summadan ko'p bo'lsa farq 0 (manfiy emas)
- [ ] Dollar to'lov buyurtma kursi bilan so'mda hisoblanadi; firma to'lovi `firmName` bilan alohida qator
- [ ] Optom segmentda `shortfallKind = "DEBT"`, donada `"DISCOUNT"`
- [ ] Manba: `sourceCode` bor mijoz shu manbaga, yo'q bo'lsa `LeadSource` ga, ikkalasi ham yo'q bo'lsa `UNKNOWN`; guruhga tushmagan kalit o'z nomi bilan chiqadi
- [ ] Birinchi javob: mijoz 10:00 da yozdi, xodim 10:04 da javob berdi → 240 s; AI yoki avtoxabar javobi sanalmaydi; gaplashilgan qo'ng'iroq oldin bo'lsa o'sha olinadi; 3 holat → mediana to'g'ri (juft sonda `percentile_cont` o'rtachasi)
- [ ] Murojaat yopilgach kelgan xabar eski murojaatning javobi hisoblanmaydi
- [ ] Bosqich nomi o'zgartirilsa `FOLLOW_UP_HEAVY` maslahati yo'qolmaydi (rol bo'yicha); roli yo'q bo'lsa qoida o'tkazib yuboriladi
- [ ] Maslahat chegaralari: 9 murojaatli manba `SOURCE_COMPARE` ga kirmaydi; 4 ta `LOST` bo'lsa `LOST_TOP_REASON` yo'q; 5 ta bo'lsa bor; sabab `PRICE` → `kind = PRICE`
- [ ] `preset=7d` bugun va oldingi 6 kunni oladi; `from > to` → `400 ANALYTICS_RANGE_INVALID`
- [ ] `company.timezone` o'zgarsa rollup qayta hisoblanadi, kun chegarasi yangi zonada
- [ ] Rollup uzilishdan himoya: `rollup:scan` ni to'xtatib 5 ta murojaatni o'zgartirib, qayta yoqilsa hammasi hisoblanadi; tungi tekshiruv qasddan o'chirilgan qatorni tiklaydi
- [ ] `analytics.read` yo'q xodim `403`

**Ish stoli**
- [ ] Operator ish stolida faqat o'z mijozlari/buyurtmalari/vazifalari; `unsortedCount` hammaga bir xil; `dashboard/team` → `403`
- [ ] Admin jamoa jadvali: bugun 3 javob berilgan mijoz, 2 ta kiruvchi gaplashilgan qo'ng'iroq, 1 ta muddati o'tgan vazifa, 2 ta buyurtma — hammasi mos ustunlarda; ichki izoh va AI xabari «Javob» ga kirmaydi
- [ ] Bitta blok xato bersa (masalan `tasksService` tashlasa) boshqa bloklar qaytadi, o'shasi `{ error }`
- [ ] 20 xodimli jadval uchun SQL so'rovlar soni xodimlar soniga bog'liq emas (≤ 7)

**Global qidiruv**
- [ ] «али» → «Ali» ismli mijozni topadi; `1204` → `Client.number = 1204` birinchi; «4567» telefon oxiri bo'yicha topadi; to'liq raqam `PHONE` deb belgilanadi
- [ ] 1 belgili so'rov `tooShort: true`
- [ ] Natija 8 mijoz va 4 buyurtmadan oshmaydi; `Z123` → raqami 123 bilan boshlanadigan so'nggi 4 buyurtma, aniq `123` birinchi; matn so'rovi («ali») buyurtma qidirmaydi
- [ ] Boshqa segment mijozi va o'chirilgan mijoz, bekor qilingan buyurtma chiqmaydi
- [ ] `%` va `_` belgilari qidiruvda oddiy belgi sifatida ishlaydi

**Tizim holati**
- [ ] Ikkita tekshiruv bir `key` bilan ro'yxatdan o'tsa ishga tushish xatosi
- [ ] Xato tashlagan tekshiruv `WARN / CHECK_ERROR` bo'ladi, boshqalari to'xtamaydi; 10 s dan oshgan tekshiruv to'xtatiladi
- [ ] CRIT paydo bo'ldi → 1 ta `monitor.alert_raised`; 12 soat ichida qayta tekshiruvda yana CRIT → ikkinchi xabar yo'q; CRIT yo'qolib qaytsa darhol yangi xabar; `WARN` xabar yubormaydi
- [ ] `ignorable: false` tekshiruvni ignore qilish → `409`; ignorelangan tekshiruv `OFF`, xabar yo'q; qayta yoqilsa kuzatiladi
- [ ] Worker to'xtatilsa API javobida `core.worker = CRIT` (jonli) va `stale: true`; watchdog 3 daqiqada ogohlantiradi
- [ ] `EXTERNAL_CHECKS_ENABLED=false` da `external` tekshiruvlar ishlamaydi
- [ ] `/api/v1/health` tashqi servis tekshirmaydi va 1 s dan tez

**Zaxira**
- [ ] `BACKUP_ENABLED=false`: jadval bo'yicha zaxira yo'q, `backup.enabled = WARN`; qo'lda `POST /backups/run` ishlaydi
- [ ] Zaxira: dump hosil bo'ladi, `pg_restore --list` o'tadi, SHA-256 yoziladi; shifrlangan fayl `backup:decrypt` bilan asl `pg_dump` fayliga teng qaytadi; noto'g'ri parol bilan ochilmaydi
- [ ] Parolsiz tashqi joyga yuborish rad etiladi (`BACKUP_NO_PASSPHRASE`)
- [ ] Ikki zaxira bir vaqtda: ikkinchisi `409 BACKUP_ALREADY_RUNNING` (ikki konteynerdan ham)
- [ ] Tashqi joy xato bersa: mahalliy nusxa qoladi, `remoteStatus = FAILED`, `backup.remote = CRIT`; keyingi ishda qayta yuboriladi
- [ ] Saqlash: 30 ta mahalliy nusxadan 24 tasi qoladi; tashqi joyda 2 kundan eski nusxalardan har kunning birinchisi qoladi, `files/` o'chirilmaydi
- [ ] Fayllar: faqat o'zgarganlari yuboriladi; 300 MB dan katta va `sticker-cache/` olinmaydi
- [ ] `backup:restore`: ataylab buzilgan dump rad etiladi, joriy baza tegilmaydi; `PRE_RESTORE` olinmasa tiklash bajarilmaydi; muvaffaqiyatda eski baza `_old_` nomi bilan qoladi
- [ ] `backup:verify` oxirgi dumpni vaqtinchalik bazada tiklaydi va bazani o'chiradi
- [ ] `backup.download`siz xodim `403`; yuklab olish auditga yoziladi
- [ ] Zaxira vaqtida API `p95` javob vaqti 20% dan ko'p oshmaydi

**Import / eksport**
- [ ] 100 000 qatorli CSV import: xotira (RSS) o'sishi 150 MB dan kam, fayl xotiraga to'liq yuklanmaydi
- [ ] `;` ajratuvchili `windows-1251` fayl to'g'ri o'qiladi; BOMli UTF-8 ham
- [ ] Majburiy ustun yo'q → `FAILED / DATA_MISSING_COLUMNS`; noma'lum ustun ogohlantirish
- [ ] Tekshiruv bosqichi (`dryRun`) bazaga hech narsa yozmaydi; `apply` dan keyin sonlar mos keladi
- [ ] 3 ta xatoli qator bo'lsa, qolgani saqlanadi va `errors.csv` da 3 qator, qator raqami va kodi bilan
- [ ] Mavjud telefonli mijoz `FILL_EMPTY` da faqat bo'sh maydonlarni to'ldiradi, mavjudini o'zgartirmaydi; `SKIP` da tegmaydi
- [ ] Import qilingan mijozga murojaat ochilmaydi, socket `client.created` yuborilmaydi (`bulk`)
- [ ] Worker import o'rtasida qulab qayta ishga tushsa, `processed` dan davom etadi, takroriy mijoz yaratilmaydi
- [ ] Eksport: 100 000 mijoz < 60 s, fayl BOM bilan; `=cmd` bilan boshlangan ism `'` bilan chiqadi, `+998…` telefon buzilmaydi
- [ ] Ruxsatsiz xodim (`clients.import` yo'q) → `403`; `maxImportMb` dan katta fayl → `413`
- [ ] 7 kundan eski fayllar tozalanadi, keyin yuklash `410`

**Chop etish**
- [ ] `RULES_BOOK` PDF: o'zbekcha `oʻ gʻ` va ruscha harflar to'g'ri chiqadi; bo'sh matnda `400`
- [ ] HTML ichiga kiritilgan `<script>` va `<img src="http://…">` ekranlanadi/bloklanadi: PDF'da tashqi so'rov yo'q
- [ ] 30 soniyadan oshgan ish `FAILED / PRINT_RENDER_FAILED`, brauzer qayta ishga tushadi, keyingi ish ishlaydi
- [ ] Boshqa xodimning PDF'ini ochish `403`; muddati o'tgan fayl `410`

**Tozalash**
- [ ] Ro'yxatdan o'tgan tozalash ishi 2 × muddatdan uzoq hisobot bermasa `core.cleanup = WARN`
- [ ] 7 kunlik fayl va `DataJob`/`PrintJob` yozuvlari tozalanadi, faol ishning fayli tegilmaydi

**Tezlik** (test bazasi: 100 000 mijoz, 500 000 murojaat, 2 000 000 xabar, 300 000 buyurtma, 2 yillik)
- [ ] `GET /analytics` kesh yo'q: bir yillik davr 300 ms dan tez; kesh bor: 30 ms dan tez
- [ ] Admin `GET /dashboard` 250 ms dan tez; `GET /dashboard/team` (20 xodim) 200 ms dan tez
- [ ] `GET /search` p95 100 ms dan tez
- [ ] 200 ta iflos kunni qayta hisoblash 5 s dan tez; `rollup:scan` bo'sh oqimda 100 ms dan tez
- [ ] Hamma tarixni to'liq qayta hisoblash (`rollup:rebuild`, 2 yil) 5 daqiqadan tez
- [ ] Rollup'dan keyingi o'zgarish `/analytics` da 60 soniya ichida ko'rinadi
- [ ] Analitika va ish stoli so'rovlarida `EXPLAIN` da `Seq Scan` yo'q (katta jadvallarda)

---

## 7.20. Qarorlar (14.12.2026)
Umumiy qoida: manbada qanday bo'lsa shunday; manbadagi mo'rt yoki xato joylar to'g'rilandi, sababi bir jumlada.

1. **Rollup, materialized view emas.** «Sotildi» kohorta hisobi bo'lgani va MV har safar butun so'rovni boshidan hisoblagani uchun kunma-kun, o'zgargan kunni qayta hisoblaydigan jadvallar tanlandi (7.4.1).
2. **Rollup `ClientEvent` va `Order.updatedAt` oqimidan o'qiydi**, `afterCommit` hodisalaridan emas: hodisa jarayon qulaganda yo'qolishi mumkin, tranzaksiyada yozilgan `ClientEvent` yo'qolmaydi. Tungi tekshiruv qo'shimcha himoya.
3. **`SPAM` va `MERGED` hisobdan chiqarildi.** Manba buni aytmaydi, lekin spam savdo urinishi emas, birlashtirishdagi yopilish esa haqiqiy rad emas; ikkalasi konversiyani sun'iy pasaytirardi. Spam soni alohida ko'rsatiladi.
4. **Manbadagi «arxivlangan bosqichdagi murojaat hisobga kirmaydi» sharti olinmadi.** Bizda yopilgan murojaat bosqich bilan emas holat (`status`) bilan sanaladi, ochiq murojaat esa o'chirilgan bosqichda tura olmaydi (1.3.4).
5. **«Qayta aloqa» bosqichi va rad etish sababi maslahatlari nom bo'yicha emas, `role` va sabab `code` bo'yicha topiladi.** Manbada nomdagi so'z qidiriladi, nom o'zgarsa qoida jimgina o'chib qolardi.
6. **Manba guruhlari `Setting analytics.sourceGroups`da.** Manbada guruh ro'yxati kodda; kompaniyaga xos. Guruhsiz kalit o'z nomi bilan chiqadi, hech narsa yo'qolmaydi. Mijozning qo'lda tanlangan `sourceCode`i avtomatik `leadSourceId`dan ustun.
7. **Manba chegarasi «kamida 10 (yoki 5%)»** manbada ikki xil o'qiladi. `max(10, 5%)` olindi, chunki «yoki» kichik umumiy sonda 3 ta murojaatli manbani «yaxshi/yomon» deyishga olib kelardi. Ikkala son `analytics.advice`da o'zgaradi.
8. **«Yangi kelganlar» maslahati jonli** (davrdan mustaqil): maslahatning maqsadi hozir olinmay turgan murojaatni ko'rsatish.
9. **Birinchi javob** javob bergan xodimga yoziladi (mas'ulga emas), chunki jadvalda «birinchi javob» tezligi shu odamniki; murojaat mas'ul bo'yicha, summa sotuvchi bo'yicha sanaladi (manbadagidek).
10. **Optomda «chegirma» emas «nasiya»** (4-modul: optomda to'lov farqi qarz). Manbada ikkalasi bir xil atalgan.
11. **Analitika boshqa modul jadvallarini faqat o'qiydi**, hammasi `sources/` papkasida. A.1.3 yozishni taqiqlaydi, o'qishni emas; qator-qator servis chaqirish agregatda N+1 beradi.
12. **Davr uzunligiga cheklov yo'q**, rollup tufayli kerak emas. Xodim filtri hamma bo'limga (maslahat ham) bir xil qo'llanadi.
13. **Sinov rejimi paneli qilinmaydi.** Bizda 2-modul `test` kanal adapteri va seed bor; sinov tugmalari ishlab chiqarishda xavfli.
14. **Brauzer JSON zaxira/tiklash qilinmaydi.** Manbada u brauzer xotirasidagi ma'lumotni birlashtirib tiklaydi, fayldagi yo'q yozuvlarni «yashiradi», xabarlar va tarixni tiklamaydi (faqat 45 kun). Bu mo'rt. Bizda to'liq `pg_dump` bor, tiklash yangi bazaga qilinib almashtiriladi va orqaga qaytariladi. Interfeysda «zaxirani yuklab olish» va holat qoldi, tiklash — serverda (manbadagi server tiklashi shunday).
15. **Zaxira sozlamasi `.env`da**, Setting'da emas: baza tiklanayotganda ham o'qilishi, S3 kaliti va shifr paroli bazada turmasligi kerak. Qulf: PostgreSQL advisory lock (Redis ishlamasa ham zaxira ishlaydi).
16. **Tiklash o'rniga ustiga yozish emas, yangi bazaga tiklab almashtirish.** Tiklash buzilsa joriy baza saqlanadi; eski baza `_old_` nomi bilan qoladi.
17. **Tizim holati monitori o'zini ham kuzatadi** (`core.worker` jonli, `stale`, watchdog). Aks holda worker o'lganda hamma narsa «yashil» ko'rinib qolardi.
18. **Brauzer har 10 daqiqada so'rashi o'rniga socket** (`monitor.updated`) (A.1.6).
19. **`/health` o'zgarmaydi** (0.9), yengil va ochiq. Murakkab tekshiruvlar faqat adminga ochiq Tizim holatida.
20. **Import ikki bosqichli** (tekshirish, keyin tasdiq): xato qatorlar hisoboti oldindan ko'rinadi, noto'g'ri fayl bazani buzmaydi. Mavjud mijoz ma'lumoti standart holda ustiga yozilmaydi (`FILL_EMPTY`).
21. **Eksportda formula in'ektsiyasidan himoya** qilindi (CSV Excel'da ochiladi). Manbada bunday himoya yo'q.
22. **PDF Playwright/Chromium bilan, tarmoq yopiq.** HTML → PDF talab qilingan; tashqi so'rovlarni bloklash SSRF va tashqi resurslarga tayanishni oldini oladi. Hujjat turlari ro'yxati manbada ikkita (narx-list, qoidalar kitobi); yangi turlar `registerPrintable` bilan qo'shiladi.
23. **Tozalash ishlarini har modul o'zi yozadi**, bu modul jamlaydi va nazorat qiladi (`cleanupReport`, `core.cleanup`). «Bir martalik tozalashlar» va «brauzer 45 kun» noldan qurilgan loyihada kerak emas. Savat bo'yicha 1-modul qarori (yashirish, o'chirmaslik) saqlandi.
24. **Jamoa jadvalida faqat CRM'ga kiruvchi rollar** (operator, optom menejer).
25. **Pul agregatlari `Decimal(16,2)`** (A.4.5 dagi `14,2` dan kengroq): yillik yig'indi bitta buyurtma uchun mo'ljallangan sig'imdan oshishi mumkin.
26. **Qidiruvda buyurtma raqami prefiksi e'tiborga olinmaydi** (`Z1234` va `1234` bir xil): prefiks ko'rinishi 4-modul sozlamasi, qidiruv unga bog'lanib qolmasligi kerak.

### Loyiha egasi qarori (16.12.2026)
27. **16.12.2026, loyiha egasi qarori:** kuryer va usta hamda Katalog (FMSI) loyihadan olib tashlandi; manbada bor, lekin bu mijozga kerak emas. Shu sababli 7-modulda: tozalash ishi `8.catalog.images` olib tashlandi; jamoa jadvalidan usta/kuryer haqidagi izoh olib tashlandi. `catalog.1c` monitor tekshiruvi 1C tovar bazasiga tegishli (4/9-modul), qoladi.

### Kod yozishda qabul qilingan qarorlar (18.12.2026)
28. **Rollup:** iflos kun kaliti har kunlik tranzaksiya ichida o'chiriladi; bir vaqtda faqat bitta flush ishlaydi (Redis qulfi va PG advisory lock 7002).
29. **Mas'ul almashganda** (`client.*` hodisalari) butun mijoz bo'yicha qayta hisoblanadi (7.4.4): eski va yangi mas'ulning kunlari ham to'g'ri bo'lishi uchun.
30. **Qo'ng'iroqlar 9-modulgacha `Message`dan** (`type=CALL`, `payload.durationSec`) olinadi; 9-modul `Call` jadvali kelganda almashtiriladi.
31. **Buyurtma qidiruvi `text_pattern_ops` indeksi o'rniga raqam oraliqlari bilan:** Prisma bunday indeksni ifodalay olmaydi. `orders.readAll` siz faqat o'z sotuvi ko'rinadi, `clientHidden` hisobga olinadi.
32. **Qidiruv provayderlari reyestri;** birinchi javob beruvchi `Message.userId` bo'yicha aniqlanadi; qoidalar kitobi uchun `settings.read` kerak.
33. **Zaxira yuklab olish havolasi** 5 daqiqalik, imzolangan va bir martalik; har ishlatilganda xodim faolligi va `backup.download` ruxsati qayta tekshiriladi. SHA-256 shifrlanmagan dump uchun hisoblanadi. Tashqi joy sozlangan, lekin parol yo'q bo'lsa ish OK, `remoteStatus = FAILED`, `BACKUP_NO_PASSPHRASE`. Osilib qolgan `RUNNING` yozuv (qulf, 2 daqiqa, BullMQ holati bo'yicha) `FAILED/BACKUP_INTERRUPTED` bo'ladi.
34. **S3:** o'z SigV4 klienti (AWS rasmiy namunalarida tekshirilgan), 64 MiB dan katta fayl bo'laklab (multipart) yuklanadi, so'rovlarda vaqt chegarasi bor; oddiy `http` faqat lokal manzil uchun. Haqiqiy S3 bilan hali sinalmagan.
35. **Import/eksport:** ish boshlanishida egasining faolligi va ruxsati qayta tekshiriladi (bloklangan xodim nomidan bajarilmaydi, `FAILED/FORBIDDEN`). Tasdiq kutayotgan import `data.fileRetentionDays` dan keyin avtomatik bekor qilinadi. CSV shablonida ixtiyoriy namuna qatori bor. Tovar eksportida tannarx faqat `products.costPrice` ruxsati bilan. `pg_dump`/`pg_restore` ga `PGSSL*` uzatiladi.
36. **Worker heap chegarasi `WORKER_MAX_OLD_SPACE_MB`** (standart 384); worker `scripts/worker.mjs` orqali ishga tushadi. 100k qatorli importda RSS +91 MB (chegara 150).
37. **`apiWritable: false` kalitlarni** `PATCH` va `DELETE /settings` orqali o'zgartirib bo'lmaydi (`NOT_WRITABLE`); analitika keshi kalitiga sozlamalar kiradi.
38. **`print.engine` natijasi 24 soat keshlanadi;** `PRINT_TYPE_UNKNOWN` 400 qaytaradi; yurak urishi umuman yo'q bo'lsa `core.worker` CRIT; `WORKER_QUEUES` faqat 7-modul navbatlariga ta'sir qiladi.

**Loyiha egasi tasdiqladi (18.12.2026), manbada yo'q cheklovlar:** import 1 000 000 qatorgacha (`dataConfig.maxRows`), katak 5000 belgigacha, chop etish qoidalar kitobi sarlavhasi 300 belgigacha.

**Ochiq (mayda):** asinxron qayta urinishda bildirishnoma takrorlanishi mumkin; chop etishda vaqt tugasa umumiy brauzer yopiladi; `BackupRun` yozuvisiz S3 dan tiklashda sha256 solishtirilmaydi; tozalashdagi bitta xato keyingi tozalash ishlarini to'xtatadi.

---

### Kod yozishda qabul qilingan qarorlar (23.12.2026)
39. **Bosh sahifa `/` — Ish stoli.** `/dashboard*` va `/control` sahifalari yo'q (F.8.2 da bo'lmagan).
40. **Sozlamalar sahifalari:** tizim holati `/settings/system`; zaxira va CSV import/eksport `/settings/backup` («Ma'lumot va tiklash»); kelishilgan qoidalarni chop etish `/settings/rules-book` (manba 06: 3.9). «Oxirgi o'zgarishlar» `/settings/audit` ga havola.
41. **Mijozlar CSV yuklab olish** fon eksporti (7.9) orqali; zaxira yuklab olish imzolangan havola orqali (33-qaror).
42. **Global qidiruv faqat `GET /search`** (mijozlar 8, buyurtmalar 4); sahifa ichidagi qidiruv yo'q.
43. **`PRODUCTS` importida** `options.onExisting = UPDATE (standart) | SKIP` (7.9.4); mijozlar importida `FILL_EMPTY | SKIP`.
44. **Frontend joyi yo'q sozlamalar:** analitika sozlamalari (`sourceGroups`, `advice`, `firstResponse`, `dailyPlan`), `data.*` va `print.fileRetentionDays` uchun TZ'da UI berilmagan; hozircha UI yo'q.
45. **Javob Zod sxemalari** `packages/shared/src/responses-analytics.ts` da (F.3.2).

## 7.21. Boshqa modullarga beriladigan servislar

Servis nomlari va imzolari shartnomada (S.3.8) tuzatilgan. Hammasi o'qish servislari: `opts?: { tx?: Tx }` qabul qiladi (S.1.4), hisob rollup va `sources/*.ts` dan olinadi (7.2.3).

| Servis | Imzo | Kim chaqiradi |
|---|---|---|
| `getStaffDailyMetrics` | `({ userIds, date }) → Record<userId, { messages, repliedClients, salesCount, salesSumUzs, overdueTasks, callsOut, callsIn, callsNotReached, talkSec }>` | 9 (murabbiy kunlik hisoboti) |
| `getTeamDailyAverages` | `({ segment, date }) → { messages, calls, repliedClients }` | 9 |
| `getSalesToday` | `({ segment? }) → { count, sumUzs, bySeller }` | 9 |
| `getStaffPlan` | `({ userIds, date }) → Record<userId, { repliesTarget, callsTarget, avgReplies, avgCalls }>` | 9; 6-modul `morning_plan.plan` bo'limi orqali |

- `getStaffPlan` formulasi `Setting analytics.dailyPlan` (7.15) bo'yicha (9-moduldagi `coach.plan` hisobi, 9.13.3): javob berilgan mijozlar maqsadi (`repliesTarget`) = max(`minReplies`, ⌈oxirgi `lookbackWorkdays` ish kuni o'rtachasi × `multiplier`⌉), qo'ng'iroq maqsadi (`callsTarget`) = max(`minCalls`, ⌈… × `multiplier`⌉). Ish kuni = oxirgi `workdayWindowDays` kundagi (javob + qo'ng'iroq) soni kamida `workdayMinActions` bo'lgan kun. `avgReplies`, `avgCalls` — shu o'rtachalar. Reja AI'siz ham hisoblanadi (S.10, 37-qaror).
- 7-modul 6-modulga `registerReportSection` bilan quyidagi bo'limlarni beradi (S.2.11, S.3.8): `daily_summary.employees` (javob qismi), `morning_plan.plan`, `morning_plan.weekCompare`.
- Bu servislarni 7-moduldan keyin quriladigan 9-modul to'g'ridan-to'g'ri chaqiradi. 6-modul (7 dan oldin quriladi) servisni chaqirmaydi: u bo'limlarni `registerReportSection` orqali oladi (S.1.3).
