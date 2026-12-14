# 3-modul. Vazifalar, eslatmalar va bildirishnomalar

Manba: `../05-xodimlar-oylik-vazifalar.md` 6-bo'lim (to'liq) va 5.3; `../02-lidlar-mijozlar.md` 2.2, 4.2, 6.8, 6.9, 7.10; `../01-umumiy-rollar-sozlamalar.md` 3.1, 3.4, 3.5, 5.4; `../06-telefoniya-va-boshqalar.md` 1.3–1.4, 3.1, 4-jadval (3, 27, 32-qatorlar).
Umumiy qoidalar: [01-arxitektura.md](01-arxitektura.md). Rollar, ruxsatlar, sozlamalar: [02-modul-0-asos.md](02-modul-0-asos.md). Mijoz, murojaat, hodisalar: [03-modul-1-mijozlar-lidlar.md](03-modul-1-mijozlar-lidlar.md).

---

## 3.1. Maqsad va chegara

**Kiradi:**
- vazifa (`Task`): turlari, manbasi (qo'lda yoki avtomatik), egasi, mijoz va murojaat, muddat, holat, natija, yopilish sababi;
- «Vazifalar» sahifasi: uch ustunli doska (muddati o'tgan / bugun / keyingi kunlar), filtrlar, «Bajarilganlar»;
- vazifa oynasi («Vazifa va keyingi aloqa»), «Keyingi aloqa» qoidasi va mijoz pauzasi (`Client.pausedUntil`);
- natija oynasi («✓ Bajarildi») va keyingi sana;
- ommaviy vazifa (admin);
- «asosiy vazifa» va uni 1-modul savdo doskasiga berish;
- avtomatik vazifalar uchun umumiy servis (`upsertAutoTask`) va ularni avto-yopish, tozalash, mas'ulga moslash;
- 5-modul jarima hisobi uchun kerakli maydonlar;
- 1-modul hodisalariga reaksiya va merge hook;
- ilova ichidagi bildirishnomalar (🔔), Web Push (VAPID), menyu sanoqlari;
- vazifa vaqti kelganda push (worker, har daqiqa);
- xodimga tashqi xabar interfeysi `notifyUserExternal` (faqat interfeys).

**Kirmaydi:**
| Narsa | Qaysi modulda |
|---|---|
| Avtomatik vazifa **qoidalari**: «javob kutyapti» (15 daqiqa), 15 daqiqa qoidasi, lid zanjiri, «Qayta aloqa» 2 kun, forma signali, «Keyingi aloqa (avto) +12 soat», adminga «15 daqiqada bajarilmagan vazifalar», ertalabki va kechki Telegram hisobotlari | 6-modul. Ular shu moduldagi `upsertAutoTask` va boshqa servislarni chaqiradi |
| «Javobsiz qo'ng'iroq», «Mijoz raqamini berdi» vazifalarini qo'yish | 6-modul (qoida) va 9-modul (telefoniya hodisasi) |
| «Xariddan keyingi aloqa» (kolodka eslatmasi) vazifasini qo'yish, eslatma SMS | 4-modul (buyurtma berildi hodisasi) va 6-modul; SMS yuborish 9-modul |
| Vazifa kechikishi jarimasini **hisoblash** | 5-modul. Bu modul faqat maydonlar va o'qish servisini beradi (3.15) |
| Chatga ichki izoh yozish, «javob kerak» belgisi, o'qilmagan suhbatlar soni | 2-modul |
| Telegram bot, SMS, telefoniya, AI | 9-modul. Bu yerda faqat interfeys |
| Ish stoli va analitikadagi vazifa ko'rsatkichlari | 7-modul. Bu modul o'qish servisini beradi |

## 3.2. Asosiy tushunchalar va o'zgarmas qoidalar

3.2.1. **Vazifa** (`Task`) — xodim bajarishi kerak bo'lgan bitta ish. Har vazifa **bitta mijozga** bog'langan (manbada mijozsiz vazifa yo'q), ixtiyoriy ravishda shu mijozning murojaatiga ham.

3.2.2. **Turlari** (`TaskType`, manba 6.3):
| Enum | Nomi (UI) | Aloqa turi |
|---|---|---|
| `FOLLOW_UP` | Keyingi aloqa | ✓ |
| `REPLY` | Javob berish | ✓ |
| `CHECK_AND_REPLY` | Tekshirib javob berish | — |
| `COMPLAINT` | Shikoyat | — |
| `POST_PURCHASE` | Xariddan keyingi aloqa | — |
| `PRODUCT_ARRIVED` | Tovar keldi | — |
| `FIND_PRODUCT` | Mahsulot topish | — |

«Aloqa turi» (`FOLLOW_UP`, `REPLY`) uchun 3.7.3 dagi «bitta murojaatga bitta aloqa vazifasi» qoidasi ishlaydi. Turlar ro'yxati kodda qotirilgan, chunki biznes mantiq ularga bog'liq (3.29, 1-qaror).

3.2.3. **Holatlar** (`TaskStatus`): `OPEN` (ochiq), `DONE` (bajarildi), `CANCELED` (tizim bekor qildi). Vazifa hech qachon o'chirilmaydi.

3.2.4. **Manba** (`TaskOrigin`): `MANUAL` — xodim yoki admin qo'ygan; `AUTO` — avtomatika qo'ygan. Avtomatik vazifada `autoKind` (qoida kodi, 3.4) va `createdByType` (`AI` yoki `SYSTEM`) bo'ladi.

3.2.5. **«Ochiq murojaat»** shu modulda `status IN (UNSORTED, OPEN)` degani. `SPAM`, `WON`, `LOST` ochiq emas.

3.2.6. **Kompaniya vaqti.** «Bugun», «ertaga», «10:00» kabi hamma hisoblar `Setting company.timezone` bo'yicha qilinadi (A.4.6). Bazada `timestamptz` (UTC).

3.2.7. **Qulflash tartibi.** Bir mijoz yoki murojaat vazifalarini o'zgartiradigan har amal tranzaksiya ichida avval `pg_advisory_xact_lock(hashtext('task:client:'||clientId))`, kerak bo'lsa keyin `…'task:deal:'||dealId` qulfini oladi. Tartib doim «mijoz → murojaat», shuning uchun o'zaro qulflanib qolish (deadlock) bo'lmaydi.

## 3.3. Vazifa maydonlari — `Task`

| Maydon | Tur | Qoida |
|---|---|---|
| `id` | uuid v7 | |
| `segment` | `Segment` | Mijozdan ko'chiriladi. `client.segment_moved`da yangilanadi |
| `clientId` | uuid | Majburiy |
| `dealId` | uuid? | Murojaat. Berilmasa, mijozning ochiq murojaati (bo'lsa) |
| `ownerId` | uuid | Egasi (bajaruvchi). Majburiy |
| `type` | `TaskType` | |
| `text` | string? 0–2000 | «Nima qilish kerak». Chekka bo'shliqlar olinadi |
| `autoLines` | Json `[{ kind, code, params, at }]` | Avtomatik vazifa matnlari **kod** ko'rinishida (A.4.10). Birlashtirishda qatorlar qo'shiladi (3.12.3) |
| `preparedMessage` | string? 0–4000 | AI tayyorlagan xabar («📝 Tayyor xabar», manba 6.2) |
| `dueAt` | timestamptz | Muddat. Majburiy |
| `status` | `TaskStatus` | Standart `OPEN` |
| `origin` | `TaskOrigin` | |
| `autoKind` | string? | Avtomatik vazifa qoidasi kodi (3.4). `MANUAL`da `null` |
| `createdByType` | `ActorType` | `USER` / `AI` / `SYSTEM` |
| `createdById` | uuid? | Qo'ygan xodim (`USER` bo'lsa) |
| `isAutoSlot` | bool | Mijozning yagona avtomatik «slot» vazifasimi (3.12.2) |
| `closeOnlyByCall` | bool | Faqat gaplashilgan qo'ng'iroq yopadi |
| `isRecontact` | bool | «Qayta aloqa» deb belgilangan (filtr uchun, 3.6.3) |
| `penaltyEligible` | bool | Kechiksa jarimaga kiradimi (3.15). Yaratishda va «qo'lda» bo'lganda belgilanadi |
| `sourceMessageId` | uuid? | «Xabardan vazifa» bo'lsa, xabar ID (2-modul) |
| `result` | `TaskResult`? | Natija (3.8) |
| `resultComment` | string? 0–1000 | Natija izohi |
| `completedAt` | timestamptz? | Bajarilgan vaqt (faqat `DONE`) |
| `canceledAt` | timestamptz? | Bekor qilingan vaqt (faqat `CANCELED`) |
| `closedByType` | `ActorType`? | Kim yopdi: `USER` yoki `SYSTEM` |
| `closedById` | uuid? | Yopgan xodim. Tizim xodim harakati bilan yopsa, o'sha xodim |
| `closeReason` | `TaskCloseReason`? | Tizim yopgan bo'lsa sababi (3.3.1) |
| `dueChangedByUserAt` | timestamptz? | Xodim muddatni oxirgi marta o'zgartirgan vaqt (6-modul «Qayta aloqa» zanjiri uchun) |
| `duePushSentAt` | timestamptz? | «Vazifa vaqti» push yuborilgan vaqt (3.17.6) |
| `escalatedAt` | timestamptz? | Adminga «bajarilmadi» xabari ketgan vaqt (6-modul yozadi, 3.12.6) |
| `meta` | Json | Avtomatika holati (zanjir qadami, SMS yuborilgani va h.k.). Faqat `updateTaskMeta` orqali |
| `createdAt`, `updatedAt`, `version` | | Optimistic lock (A.5.4) |

### 3.3.1. Yopilish sabablari — `TaskCloseReason`
| Kod | Holat | Qachon |
|---|---|---|
| `STAFF_CONTACTED` | `DONE` | Xodim mijozga yozdi yoki gaplashdi («Avto: xodim mijoz bilan bog'landi») |
| `CALL_TALKED` | `DONE` | Gaplashilgan qo'ng'iroq bo'ldi («Avto: qayta qo'ng'iroq qilindi») |
| `DEAL_CLOSED` | `CANCELED` | Murojaat Sotildi / Olmadi / Spam bo'ldi |
| `CLIENT_TRASHED` | `CANCELED` | Mijoz savatga yuborildi |
| `CLIENT_INACTIVE` | `CANCELED` | 30 kundan beri yozishma yo'q (3.13.2) |
| `DUPLICATE` | `CANCELED` | «Takror — olib tashlandi» (3.7.3, 3.14.4) |
| `REPLACED` | `CANCELED` | Avtomatika keyingi qadam bilan almashtirdi (masalan «Qayta aloqa 1/2» → «2/2») |

Xodim o'zi bajargan vazifada `closeReason = null`, `closedByType = USER`.

## 3.4. Avtomatik vazifa turlari registri

3.4.1. Har avtomatik qoida o'z turini kodda ro'yxatdan o'tkazadi: `registerAutoTaskKind(def)`. Ro'yxatda yo'q `autoKind` bilan `upsertAutoTask` chaqirilsa — dasturchi xatosi (`Error`), API xatosi emas.
```ts
type AutoTaskKindDef = {
  code: string;                    // 'AWAITING_REPLY'
  type: TaskType;                  // qaysi turdagi vazifa bo'ladi
  slot: boolean;                   // «bir mijozga bitta avtomatik vazifa»da qatnashadimi
  closeOn: 'ANY_CONTACT' | 'CALL_ONLY' | 'NONE';
  penaltyEligible: boolean;        // kechiksa jarima (manba 5.3)
  recontact: boolean;              // «🔁 Qayta aloqa» filtriga kiradi
  inactiveCleanup: boolean;        // 30 kunlik tozalashga kiradi
  actions?: ('MARK_LOST')[];       // kartadagi qo'shimcha tugma («❌ Sotilmadi»)
};
```

3.4.2. **Standart turlar** (kodda, `packages/shared/tasks/autoKinds.ts`). Ularni qaysi modul qo'yishi ko'rsatilgan:
| `code` | `type` | slot | Yopiladi | Jarima | Qayta aloqa | 30 kun | Kim qo'yadi |
|---|---|---|---|---|---|---|---|
| `AWAITING_REPLY` | `CHECK_AND_REPLY` | ✓ | har aloqa | — | — | ✓ | 6 |
| `PHONE_GIVEN` | `CHECK_AND_REPLY` | ✓ | faqat qo'ng'iroq | — | — | ✓ | 6 |
| `CALL_MISSED` | `CHECK_AND_REPLY` | ✓ | faqat qo'ng'iroq | **✓** | — | ✓ | 6 (9-modul hodisasi bo'yicha) |
| `FORM_SIGNAL` | `CHECK_AND_REPLY` | ✓ | faqat qo'ng'iroq | — | — | ✓ | 6 |
| `SILENCE_1` | `CHECK_AND_REPLY` | ✓ | har aloqa | — | — | ✓ | 6 |
| `SILENCE_2` | `CHECK_AND_REPLY` | ✓ | har aloqa | — | ✓ | ✓ | 6 |
| `SILENCE_3` | `CHECK_AND_REPLY` | ✓ | har aloqa | — | — | ✓ | 6, `actions: ['MARK_LOST']` |
| `CHAIN_STEP` | `CHECK_AND_REPLY` | ✓ | har aloqa (telefon bo'lsa faqat qo'ng'iroq, `closeOnlyByCall` vazifaga beriladi) | — | ✓ | ✓ | 6 |
| `FOLLOW_UP_AUTO` | `FOLLOW_UP` | — | har aloqa | — | — | ✓ | 6 (3.7.3 qoidasi bilan) |
| `PURCHASE_REMINDER` | `POST_PURCHASE` | — | yopilmaydi | — | — | — | 4 / 6 |

> Manbaga ko'ra jarima faqat qo'lda qo'yilgan va «Javobsiz qo'ng'iroq» vazifalariga (5.3). Shuning uchun faqat `CALL_MISSED`da `penaltyEligible = true`.
> `PURCHASE_REMINDER` 100–300 kundan keyingi eslatma. Uni «bir mijozga bitta avto-vazifa», avto-yopish va 30 kunlik tozalash yo'q qilib yubormasligi uchun u slotga kirmaydi va yopilmaydi (3.29, 4-qaror).

## 3.5. Ko'rish va amal huquqi

| Amal | Admin (`tasks.readAll`) | Operator / Optom menejer |
|---|---|---|
| Vazifalar sahifasi | Joriy segmentdagi hamma vazifa, xodim filtri bilan | Faqat `ownerId = men` |
| Mijoz kartasidagi vazifalar (3.11.3) | ✓ | ✓ (kartani ocha oladigan hamma). Amal tugmalari faqat egasiga |
| Vazifa qo'yish | Har mijozga | Mas'uli o'zi yoki mas'ulsiz mijozga. Boshqaniki → `403 TASK_CLIENT_FORBIDDEN` |
| Tahrirlash («Ko'chirish»), bajarish | Har vazifani | Faqat egasi o'zi bo'lgan vazifani. Boshqaniki → `403 FORBIDDEN` |
| Ommaviy vazifa | `tasks.bulk` | — |

3.5.1. Hamma ro'yxatlarda: joriy segment (0.4) va o'chirilmagan mijoz (`client.deletedAt IS NULL`). Boshqa segment mijozining vazifasi ko'rinmaydi (manba 6.1).

3.5.2. Vazifa egasi bo'la oladigan xodim: faol, CRM roli (`ADMIN`, `OPERATOR`, `WHOLESALE_MANAGER`), admin bo'lmasa — roli mijoz segmentiga mos (0.2.1). Aks holda `400 TASK_OWNER_INVALID`. Egasini tanlash ro'yxati `GET /api/v1/users` (`users.readBasic`) dan olinadi.

## 3.6. Vazifalar doskasi

### 3.6.1. `GET /api/v1/tasks/board`
Parametrlar: `ownerId?` (faqat `tasks.readAll`), `q?` (kamida 2 belgi), `only?` (`AUTO` | `RECONTACT`).

Javob:
```json
{ "columns": {
    "overdue":  { "count": 12, "items": [ /* 20 ta */ ], "nextCursor": "…" },
    "today":    { "count": 5,  "items": [ … ], "nextCursor": null },
    "upcoming": { "count": 40, "items": [ … ], "nextCursor": "…" } },
  "now": "2026-12-14T09:12:00Z", "tomorrowStartsAt": "2026-12-14T19:00:00Z" }
```

3.6.2. **Ustunlar** (hammasi `status = OPEN`, `dueAt asc, id asc` tartibida):
| Ustun | Shart |
|---|---|
| `overdue` — Muddati o'tgan | `dueAt < now` |
| `today` — Bugun | `now ≤ dueAt < ertangi kun boshi` |
| `upcoming` — Keyingi kunlar | `dueAt ≥ ertangi kun boshi` |

«Ertangi kun boshi» kompaniya vaqt zonasida hisoblanadi va so'rovga UTC vaqt sifatida beriladi. Uchala `count` bitta so'rov bilan: `COUNT(*) FILTER (WHERE …)`. Javobdagi `now` va `tomorrowStartsAt` frontendga «⏰ bugun 14:00 / ertaga 10:00 / dd.mm hh:mm» yozuvini serverdagi bilan bir xil hisoblash uchun beriladi.

3.6.3. **Filtrlar:**
- `q`: mijoz ismi (`Client.searchText`, 1.13.2), mijoz raqami (`q` faqat raqam bo'lsa `client.number = q`) yoki vazifa matni (`text ILIKE`). Ochiq vazifalar to'plami kichik, shuning uchun vazifa matniga alohida trigram indeks kerak emas.
- `only=AUTO`: «✨ Avtomatik vazifalar» — `origin = AUTO`.
- `only=RECONTACT`: «🔁 Qayta aloqa» — `isRecontact = true` **yoki** murojaati `role = FOLLOW_UP` bosqichida (1.3.2). Manbada bu bosqich nomidagi «qayta/повтор» so'zi bilan topiladi; bizda `role` bilan, chunki nom o'zgarsa filtr jimgina buzilmaydi.

3.6.4. **Bitta ustunni sahifalash** («Yana ko'rsatish (N)»): `GET /api/v1/tasks/board/:column?cursor=&…filtrlar` → `{ items, nextCursor }`, har sahifada 20 ta. Kursor `(dueAt, id)`.

3.6.5. **«✓ Bajarilganlar»**: `GET /api/v1/tasks/done?ownerId=&q=&cursor=&limit=` — `status = DONE` (tizim bekor qilganlar kirmaydi), `completedAt desc, id desc` («yangisi tepada»).

3.6.6. **Sanoqlar**: `GET /api/v1/tasks/counts?ownerId=&q=` → `{ overdue, today, upcoming, auto, recontact, done }` — tepadagi tugmalardagi N lar. Bitta so'rov, `COUNT(*) FILTER`.

3.6.7. **Kartochka maydonlari:** `id`, `type`, `text`, `autoLines`, `hasPreparedMessage`, `dueAt`, `isOverdue`, `status`, `origin`, `autoKind`, `actions` (registrdan, masalan `["MARK_LOST"]`), `closeOnlyByCall`, `isRecontact`, `client { id, number, name }`, `dealId`, `owner { id, name }` (faqat `tasks.readAll` bo'lsa), bajarilganda `result`, `resultComment`, `completedAt`. Matn ko'rsatish tartibi frontendda: `text` → `autoLines` → tur nomi (manba 6.2).

3.6.8. **Indekslar:** `Task (ownerId, status, dueAt)`, `Task (segment, status, dueAt)`, `Task (ownerId, status, completedAt desc)`, `Task (segment, status, completedAt desc)`.

## 3.7. Vazifa qo'yish va tahrirlash

### 3.7.1. Yaratish — `POST /api/v1/tasks`
Tana:
```ts
{ clientId: uuid, dealId?: uuid, type: TaskType, text?: string,
  dueAt: ISO datetime, ownerId?: uuid, sourceMessageId?: uuid }
```
- `dueAt` majburiy (manba: «Sanani tanlang»). Standart qiymatni («bugun 14:00») frontend `Setting tasks.defaultDueTime`dan qo'yadi.
- `ownerId` berilmasa: mijoz mas'uli, mas'ul bo'lmasa joriy xodim. 3.5.2 bo'yicha tekshiriladi.
- `dealId` berilmasa: mijozning ochiq murojaati (3.2.5), bo'lmasa `null`. Berilgan `dealId` shu mijozniki bo'lmasa → `400 TASK_DEAL_INVALID`.
- Mijoz o'chirilgan yoki topilmasa → `404 CLIENT_NOT_FOUND`.
- Natija: `origin = MANUAL`, `createdByType = USER`, `penaltyEligible = true` (manba 6.3: «qo'lda qo'yilgan deb belgilanadi»).
- Aloqa turi va ochiq murojaat bo'lsa → 3.7.3 qoidasi (yangi qator ochilmasligi mumkin). Javob `201` (yangi) yoki `200` (mavjudi yangilandi), tanada vazifa va `{ action: "CREATED" | "UPDATED" }`.
- Tarix (1-modul `ClientEvent`): `task.due_set { taskId, type, from: null, to: dueAt }`.

### 3.7.2. Tahrirlash («Ko'chirish») — `PATCH /api/v1/tasks/:id`
Tana: `{ type?, text?, dueAt?, ownerId?, version }`.
- Faqat `OPEN` vazifa → aks holda `409 TASK_NOT_OPEN`. `version` mos kelmasa → `409 CONFLICT`.
- Oyna orqali saqlangan vazifa **qo'lda** hisoblanadi: `origin = MANUAL`, `penaltyEligible = true`, `isAutoSlot = false`, `dueChangedByUserAt = now` (agar `dueAt` o'zgargan bo'lsa). Manba 6.3: «Qo'lda belgilangan sana ustun»; avtomatik vazifa ham xodim sanasini qo'ygach qo'lda vazifaga aylanadi.
- `dueAt` o'zgarsa: `duePushSentAt = null` (yangi muddatda push yana boradi), tarix `task.due_set { from, to }`.
- Tur aloqa turiga o'zgarsa yoki aloqa turidagi vazifa tahrirlansa → 3.7.3.

### 3.7.3. «Bitta murojaatga bitta aloqa vazifasi» qoidasi
`setContactTask(tx, { clientId, dealId, type, dueAt, ownerId, text, origin, actor, editingTaskId? })`. Shart: `type ∈ {FOLLOW_UP, REPLY}` va murojaat ochiq. Aks holda oddiy vazifa sifatida yaratiladi yoki yangilanadi.
1. Qulflar (3.2.7). Murojaatning `OPEN` aloqa vazifalari o'qiladi.
2. **Qaysi biri qoladi:** tahrirlanayotgan vazifa (`editingTaskId`) bo'lsa — u; bo'lmasa mavjud aloqa vazifasi; u ham bo'lmasa — yangi yaratiladi.
3. Qolgan (ortiqcha) aloqa vazifalari `CANCELED`, `closeReason = DUPLICATE` («takror — olib tashlandi»).
4. `origin = AUTO` bo'lib, qoladigan vazifa `MANUAL` bo'lsa → hech narsa o'zgarmaydi, natija `SKIPPED` («qo'lda belgilangan sana ustun»).
5. Qoladigan vazifaga `type`, `dueAt`, `ownerId`, `text` yoziladi.
6. `origin = MANUAL` bo'lsa, mijoz pauzaga olinadi: 1-modul servisi `setClientPause(tx, clientId, until = dueAt, reason = 'AGREED_CONTACT')` («Kelishilgan aloqa sanasi»). Pauza davrida avtoxabarlar va «Qayta aloqa» zanjiri bezovta qilmaydi (6-modul `pausedUntil`ni o'qiydi).
7. Asosiy vazifa qayta hisoblanadi (3.11.2).

Bazada kafolat: `UNIQUE (dealId) WHERE status = 'OPEN' AND type IN ('FOLLOW_UP','REPLY')` (migratsiyada SQL). Parallel ikki so'rov ham ikkita aloqa vazifasi ocha olmaydi; ikkinchisi qulfni kutadi va 2-qadamda mavjud vazifani topadi.

3.7.4. Boshqa turlar (shikoyat, tovar keldi, …) — har safar yangi vazifa yaratiladi yoki tahrirlanayotgani yangilanadi (manba 6.3).

3.7.5. Pauza vazifa bajarilganda yoki bekor qilinganda **o'chirilmaydi**: manbada «shu sanagacha» deyilgan. Yangi aloqa sanasi qo'yilsa, pauza yangi sanaga o'zgaradi (oldingisidan erta bo'lsa ham).

## 3.8. Bajarildi — natija oynasi

### 3.8.1. `POST /api/v1/tasks/:id/complete`
Tana: `{ result: TaskResult, comment?: string (0–1000), nextDueAt?: ISO datetime, version }`.

| `TaskResult` | Nomi (UI) |
|---|---|
| `TALKED` | Gaplashdim |
| `WROTE_WAITING` | Yozdim — javob kutilmoqda |
| `CALLED_NO_ANSWER` | Qo'ng'iroq qildim — javob bermadi |
| `RESOLVED` | Masala hal qilindi |
| `WILL_CONTACT_LATER` | Keyinroq bog'lanaman |

Bitta tranzaksiyada:
1. `UPDATE "Task" SET status='DONE', result, resultComment, completedAt=now, closedByType='USER', closedById=$me, version=version+1 WHERE id=$id AND version=$v AND status='OPEN'`. 0 qator → `409 TASK_NOT_OPEN` yoki `409 CONFLICT`.
2. Tur `FIND_PRODUCT` bo'lsa: 1-modul `resolvePendingProductRequests(tx, clientId, { resolution: 'FOUND', actor })` — mijozning `PENDING` so'rovlari «topildi» bo'ladi va `waitingForProduct` qayta hisoblanadi.
3. `nextDueAt` berilsa:
   - vazifa aloqa turida va murojaat ochiq → `setContactTask(type = FOLLOW_UP, dueAt = nextDueAt, ownerId = shu vazifa egasi, origin = MANUAL)` va pauza (3.7.3);
   - aks holda xuddi shunday (tur, matn, mijoz, murojaat, egasi) yangi `MANUAL` vazifa yaratiladi.
4. Tarix: `task.completed { taskId, type, result, comment }`.
5. Asosiy vazifa qayta hisoblanadi.
6. Hodisa `task.completed` (3.22). 2-modul shu hodisa bo'yicha chatga ichki izoh yozadi: «vazifa turi · izoh» (izoh bo'sh bo'lsa natija nomi). Matn kod sifatida saqlanadi (A.4.10).

Javob `200 { task, nextTask: Task | null }`.

3.8.2. Mijoz javob bermasa ham bajarilgan harakat va natija saqlanadi (manba 6.4). Bajarilgan vazifa qayta ochilmaydi.

## 3.9. Ommaviy vazifa — `POST /api/v1/tasks/bulk`
Ruxsat `tasks.bulk`. Tana: `{ clientIds: uuid[] (1–500, takrorsiz), text: string (1–2000), dueAt }`.
- Har mijozning ochiq murojaatiga `setContactTask(type = FOLLOW_UP, origin = MANUAL, ownerId = mijoz mas'uli ?? admin o'zi)` (manba 6.6). Pauza ham qo'yiladi.
- Ochiq murojaati yo'q, o'chirilgan yoki boshqa segmentdagi mijoz o'tkazib yuboriladi va javobda sababi bilan ko'rsatiladi.
- 100 tadan bo'lib, har bo'lak alohida tranzaksiyada. Bitta mijoz xatosi boshqalarini to'xtatmaydi.
- Javob `200 { created: n, updated: n, skipped: [{ clientId, reason: 'NO_OPEN_DEAL' | 'NOT_FOUND' | 'OTHER_SEGMENT' }] }`. Audit: `task.bulk_create { count, dueAt }`.

## 3.10. Takroriy vazifa
Manbada avtomatik takrorlanadigan (har kuni / har hafta) vazifa **yo'q** (manba 6.5, 9-band). Shuning uchun bu modulda ham qilinmaydi. Takrorlash faqat ikki yo'l bilan bo'ladi:
1. bajarishda «Keyingi sana» berish (3.8.1, 3-qadam);
2. 6-moduldagi avtomatik zanjirlar (15 daqiqa qoidasi, «Qayta aloqa»).

## 3.11. Asosiy vazifa va savdo doskasi

3.11.1. **Ta'rif** (manba 02, 2.2): murojaatning asosiy vazifasi — shu murojaatga bog'langan `OPEN` vazifalardan `type ∈ {FOLLOW_UP, REPLY, CHECK_AND_REPLY}` bo'lganlari ichida eng erta muddatlisi (`dueAt asc, id asc`). Avtomatik «tekshirib javob bering» vazifalari ham kiradi, shuning uchun doskada ular ham «⏰» bilan ko'rinadi.

3.11.2. **Denormallashtirish.** Doska 50 000 murojaatda tez ishlashi va «⚠ Vazifa yo'q» filtri hamda sanog'i (`noTask`, `noTaskCount`, 1.6.1) arzon bo'lishi uchun asosiy vazifa `Deal`da saqlanadi:
- `Deal.primaryTaskId uuid?`, `Deal.primaryTaskDueAt timestamptz?` — bu ustunlar 1-modul jadvalida, lekin **faqat** 1-modul servisi `setDealPrimaryTask(tx, dealId, { taskId, dueAt } | null)` orqali yoziladi (A.1.3).
- `refreshPrimaryTask(tx, dealId)` shu modulda: yuqoridagi so'rov bilan topadi va qiymat o'zgargan bo'lsagina 1-modul servisini chaqiradi. Vazifa yaratilganda, muddati, turi, murojaati o'zgarganda, bajarilganda, bekor qilinganda va merge'da chaqiriladi. Hammasi o'sha tranzaksiya ichida.
- So'rov indeksi: `Task (dealId, dueAt, id) WHERE status = 'OPEN' AND type IN ('FOLLOW_UP','REPLY','CHECK_AND_REPLY')`.
- 1-modul doskada `primaryTask: { dueAt: primaryTaskDueAt, isOverdue: primaryTaskDueAt < now } | null` qaytaradi; `noTask` = `primaryTaskId IS NULL`. 1-moduldan kutilgan indeks: `Deal (segment, status) WHERE "primaryTaskId" IS NULL`.
- O'zgarganda socket `deal.primary_task_changed { dealId, clientId, primaryTask }` (1-modul ko'rinish qoidasi bilan, 1.16.2).

3.11.3. **Mijoz kartasi** («vazifa qatori», manba 02, 6.8): `GET /api/v1/clients/:id/tasks` → `{ primaryTask, open: Task[] (muddat bo'yicha), recentDone: Task[] (oxirgi 10 ta) }`. Asosiy vazifa bo'lmasa frontend «Keyingi qadam belgilanmagan» va «+ Vazifa qo'yish»ni ko'rsatadi.

## 3.12. Avtomatik vazifalar servisi

### 3.12.1. `upsertAutoTask`
6-modul (va 4, 9-modullar hodisalari bo'yicha 6-modul) avtomatik vazifani **faqat** shu servis orqali qo'yadi:
```ts
upsertAutoTask(tx | null, {
  clientId: string,
  kind: string,                          // registrdagi code (3.4)
  dueAt: Date,
  line: { code: string, params?: Record<string, unknown> },  // vazifa matni, kod ko'rinishida
  dealId?: string,                       // berilmasa: mijozning ochiq murojaati
  ownerId?: string,                      // berilmasa: resolveAutoTaskOwner (3.12.4)
  actorType: 'AI' | 'SYSTEM',
  dedupKey?: string,                     // masalan kiruvchi xabar ID
  closeOnlyByCall?: boolean,             // registrdagidan ustun (CHAIN_STEP uchun)
  preparedMessage?: string,
  onlyIf?: { noOpenTask?: boolean, noFutureManualTask?: boolean },
}) → Promise<{ task: Task | null, action: 'CREATED' | 'MERGED' | 'UPDATED' | 'SKIPPED',
               skipReason?: 'CLIENT_DELETED' | 'CLIENT_BLOCKED' | 'HIDDEN_BUCKET' | 'DEDUP'
                          | 'HAS_OPEN_TASK' | 'HAS_FUTURE_MANUAL_TASK' | 'MANUAL_WINS' | 'NO_OWNER' }>
```
`tx` berilmasa, servis o'z tranzaksiyasini ochadi.

Ketma-ketlik (mijoz qulfi ostida, 3.2.7):
1. **Mijoz tekshiruvi:** o'chirilgan → `SKIPPED CLIENT_DELETED`; `isBlocked` → `CLIENT_BLOCKED`; `isHiddenNumberBucket` → `HIDDEN_BUCKET` (1.4.1: avtomatika bularga tegmaydi).
2. **Takrorlanmaslik:** `dedupKey` berilgan va `TaskDedupKey (clientId, kind, key)` bor bo'lsa → `SKIPPED DEDUP`. Shunday qilib «shu xabar uchun avval yopilgan bo'lsa qayta qo'yilmaydi» qoidasi (manba 6.7) vazifa holatidan qat'i nazar ishlaydi. Yo'q bo'lsa, kalit shu tranzaksiyada yoziladi.
3. **Shartlar** (`onlyIf`): `noOpenTask` — mijozda boshqa `OPEN` vazifa bor → `HAS_OPEN_TASK`; `noFutureManualTask` — `MANUAL` va `dueAt > now` ochiq vazifa bor → `HAS_FUTURE_MANUAL_TASK`. Bu tekshiruvlar qulf ostida, shuning uchun 6-modul shartni tekshirib, keyin vazifa qo'yish orasida poyga bo'lmaydi.
4. **Egasi:** `ownerId ?? resolveAutoTaskOwner(client)`. Topilmasa → `SKIPPED NO_OWNER` (log `warn`).
5. **Tur bo'yicha yo'l:**
   - registrda `type` aloqa turi (`FOLLOW_UP_AUTO`) va ochiq murojaat bor → `setContactTask(origin = AUTO)` (3.7.3); qo'lda vazifa bo'lsa `SKIPPED MANUAL_WINS`;
   - `slot = true` → 3.12.2;
   - aks holda yangi vazifa (`CREATED`).
6. Yangi yoki o'zgargan vazifa uchun: `origin = AUTO`, `createdByType = actorType`, `penaltyEligible`, `isRecontact`, `closeOnlyByCall` registrdan (yoki parametrdan); `autoLines` ga `{ kind, code, params, at: now }` qo'shiladi.
7. `refreshPrimaryTask`, hodisa `task.created` yoki `task.updated`.

### 3.12.2. Bir mijozga bitta avtomatik vazifa (slot)
Manba (6.7, 7.10): «bittasi qoladi (qo'ng'iroq vazifasi ustun, keyin eng erta muddatli), matnlar birlashtiriladi, qolganlari yopiladi».
- Bazada kafolat: `UNIQUE (clientId) WHERE status = 'OPEN' AND "isAutoSlot"`. Shuning uchun ikkinchi slot vazifa hech qachon paydo bo'lmaydi va manbadagi «har 2 daqiqada birlashtirish» fon ishi kerak emas: birlashtirish **qo'yish paytida** bo'ladi.
- Ochiq slot vazifa bo'lmasa → yangisi yaratiladi (`isAutoSlot = true`, `CREATED`).
- Bor bo'lsa → o'sha qator yangilanadi (`MERGED`), ID o'zgarmaydi:
  - `closeOnlyByCall = eski || yangi` (qo'ng'iroq vazifasi ustun);
  - `autoKind`: yangisi qo'ng'iroq vazifasi bo'lib eskisi bo'lmasa — yangisi; aks holda muddati ertarog'i;
  - `dueAt = min(eski, yangi)`;
  - `autoLines` ga yangi qator qo'shiladi (bir xil `code` + `params` qatori takror qo'shilmaydi);
  - `penaltyEligible = eski || yangi`, `isRecontact = eski || yangi`;
  - `preparedMessage` — yangisi berilgan bo'lsa yangisi;
  - `ownerId` o'zgarmaydi (u allaqachon mas'ulga moslangan, 3.13.3).
- Slot vazifa xodim tomonidan tahrirlansa, u slotdan chiqadi (3.7.2). Keyingi avtomatik vazifa yangi slot ochadi.

### 3.12.3. Matn
Avtomatik vazifa matni `autoLines` da kod va parametrlar bilan saqlanadi (masalan `{ code: 'task.auto.awaitingReply', params: {} }`, `{ code: 'task.auto.silence', params: { attempt: 2, of: 3 } }`). Frontend xodim tilida ko'rsatadi; Telegram va push matnlarini server xodimning `locale`ida yasaydi (3.17.5). Bir nechta qator «·» bilan birlashtirib ko'rsatiladi.

### 3.12.4. `resolveAutoTaskOwner(client)`
1. `client.ownerId` faol bo'lsa — u.
2. `RETAIL` mijoz: 1-modul `DistributionConfig.members` ichidan `receivesLeads`, faol, `userId` bo'yicha birinchisi (manba 7.7: «taqsimot ro'yxatining birinchisi»).
3. `WHOLESALE` mijoz yoki 2-qadam bo'sh: `notifications.allClients` ruxsati bor faol xodimlardan birinchisi (`createdAt` bo'yicha) — ya'ni admin (manba: «optom — adminga»).
Ruxsat kaliti bilan qidiriladi, `role === 'ADMIN'` yozilmaydi (0.2).

### 3.12.5. Boshqa servislar (6-modul uchun)
| Servis | Vazifasi |
|---|---|
| `closeAutoTask(tx, { taskId } \| { clientId, kind }, reason: 'REPLACED' \| 'DEAL_CLOSED')` | Zanjirning oldingi qadamini yopish. `CANCELED` |
| `getClientTaskState(clientId)` → `{ hasOpenTask, hasFutureManualTask, autoSlotTask, contactTask, recontactTaskChangedByUser }` | Qoidalar sharti uchun bitta so'rov |
| `updateTaskMeta(tx, taskId, patch)` | `meta` ga JSONB `||` bilan yozish (zanjir qadami, SMS yuborilgani) |
| `markEscalated(taskIds)` | `escalatedAt = now` (adminga «15 daqiqada bajarilmagan vazifalar» bir marta) |
| `listTasksForDigest(userId, { today: 8, overdue: 5 })` | Ertalabki Telegram ro'yxati uchun |

3.12.6. 6-modulning «muddatidan 15 daqiqa o'tib bajarilmagan» so'rovi uchun indeks: `Task (dueAt) WHERE status = 'OPEN' AND origin = 'AUTO' AND "escalatedAt" IS NULL`.

## 3.13. Avtomatik vazifalarni yopish, tozalash va mas'ulga moslash

### 3.13.1. Xodim mijoz bilan bog'langanda avto-yopish
Manbada bu har 2 daqiqalik fon ishi (7.10). Bizda u **hodisa bo'yicha darhol** ishlaydi, chunki kechikish va keraksiz so'rovlar yo'qoladi.
- Tinglanadigan hodisalar:
  - `message.sent` (2-modul): `authorType = USER` (xodim qo'lda yozgan; AI, avtoxabar va ichki izoh emas) → `via = MESSAGE`;
  - `call.completed` (9-modul): `talkSeconds > 0` → `via = CALL`.
- `closeAutoTasksOnContact({ clientId, via, at, userId })`: mijozning `OPEN`, `origin = AUTO`, registrda `closeOn ≠ NONE`, `createdAt < at` bo'lgan vazifalari yopiladi. `via = MESSAGE` bo'lsa `closeOnlyByCall = true` va `closeOn = CALL_ONLY` vazifalar **yopilmaydi** (manba: «faqat chatga yozish yetmaydi»).
- Natija: `DONE`, `completedAt = at`, `closedByType = SYSTEM`, `closedById = userId`, `closeReason = STAFF_CONTACTED` yoki `CALL_TALKED`.
- «📝 Tayyor xabar» yuborilganda vazifa shu yo'l bilan yopiladi (xabar xodim nomidan ketadi).
- Hodisalar BullMQ orqali qayta urinish bilan ishlanadi; bir hodisa ikki marta kelsa ham natija bir xil (yopilgan vazifa `OPEN` emas).

### 3.13.2. 30 kunlik tozalash
`Setting tasks.autoInactiveDays` (standart 30) kundan beri yozishmasi yo'q mijozning (`client.lastMessageAt < now − N kun` yoki `lastMessageAt` yo'q va vazifa `createdAt < now − N kun`) `OPEN`, `origin = AUTO`, registrda `inactiveCleanup = true` vazifalari `CANCELED`, `closeReason = CLIENT_INACTIVE`. Worker, har soatda (3.20).

### 3.13.3. Mas'ulga moslash
- `client.assigned { clientIds, from, to }`:
  - `to` bor: mijozning `ownerId = from` bo'lgan hamma `OPEN` vazifasi `to` ga o'tadi (manba 02, 3.6: «Ochiq vazifalar yangi mas'ulga o'tadi»). Boshqa uchinchi xodimga qo'yilgan vazifa o'zgarmaydi.
  - `to = null`: `AUTO` vazifalar `resolveAutoTaskOwner` ga o'tadi; `MANUAL` vazifalar eski egasida qoladi (kimdir bajarishi kerak).
- Xavfsizlik to'ri (worker, har soatda): `OPEN`, `origin = AUTO`, `client.ownerId IS NOT NULL` va `task.ownerId ≠ client.ownerId` bo'lsa, egasi mas'ulga o'tkaziladi (manba 7.10: «Vazifa egasi mijoz mas'uliga mos bo'lmasa — mas'ulga o'tkaziladi»).
- Egasi o'zgarganda `duePushSentAt` o'zgarmaydi; socket hodisasi eski va yangi egaga boradi.

## 3.14. 1-modul hodisalariga reaksiya

| Hodisa | Reaksiya |
|---|---|
| `deal.closed { dealId, status }` | Murojaatning `OPEN` vazifalaridan `type ∈ {FOLLOW_UP, REPLY}` yoki (`origin = AUTO` va registrda `closeOn ≠ NONE`) bo'lganlari `CANCELED`, `closeReason = DEAL_CLOSED`. Shikoyat, «tekshirib javob berish» (qo'lda), tovar va boshqa qo'lda vazifalar **qoladi** (manba 02, 4.2: «Shikoyat va tekshirish vazifalari qoladi»). `refreshPrimaryTask`. |
| `client.assigned` | 3.13.3. Yangi mas'ulga bildirishnoma `DEAL_ASSIGNED` (3.16), agar `to ≠ actor` |
| `client.segment_moved { clientId, from, to, ownerId }` | Mijozning hamma vazifasida `segment = to`. `OPEN` vazifalar: `ownerId` (yangi mas'ul) bor bo'lsa unga; bo'lmasa egasi yangi segmentga mos kelmaydiganlari (3.5.2) `resolveAutoTaskOwner` ga |
| `client.trashed { clientIds }` | Hamma `OPEN` vazifa `CANCELED`, `closeReason = CLIENT_TRASHED`. Mijozning bildirishnomalari o'qilgan qilinadi |
| `client.restored { clientIds }` | `closeReason = CLIENT_TRASHED` bo'lgan `MANUAL` vazifalar qayta `OPEN` qilinadi (`canceledAt`, `closeReason` tozalanadi). Aloqa vazifasi bilan ziddiyat bo'lsa (3.7.3), qayta ochilmaydi. Avtomatik vazifalar qayta ochilmaydi — kerak bo'lsa qoidalar yangisini qo'yadi |
| `deal.created { status: UNSORTED }` | Bildirishnoma `NEW_DEAL` (3.16.2) |
| `form.submitted` | Bildirishnoma `FORM_SUBMITTED` |
| `complaint.created`, `product_request.created` | Bildirishnoma `COMPLAINT`, `PRODUCT_REQUEST`. Yaratgan xodimning o'ziga bormaydi |

### 3.14.1. Merge hook
`registerClientMergeHook(async (tx, { primaryId, secondaryId, dealMoves }) => …)`. `dealMoves`: `[{ fromDealId, toDealId }]` — 1.15.2 ning 3-qadamida `LOST (MERGED)` qilingan murojaatdan qolgan faol murojaatga. Hook o'sha tranzaksiyada, quyidagi tartibda (noyob indekslar buzilmasligi uchun avval takrorlar yopiladi, keyin ko'chiriladi):
1. Ikkala mijoz qulfi (ID tartibida).
2. **Slot:** ikkalasida ochiq slot vazifa bo'lsa, ikkinchisi birinchisiga 3.12.2 qoidasi bilan qo'shiladi va o'zi `CANCELED DUPLICATE`.
3. **Aloqa vazifasi:** `dealMoves` bo'yicha bir murojaatga ikkita aloqa vazifasi tushadigan bo'lsa, bittasi qoladi: avval `MANUAL`, keyin muddati ertarog'i; ikkinchisi `CANCELED DUPLICATE`.
4. `UPDATE "Task" SET "clientId" = primaryId WHERE "clientId" = secondaryId`; `dealMoves` bo'yicha `dealId` almashtiriladi.
5. `TaskDedupKey` ko'chiriladi (`ON CONFLICT DO NOTHING`), bildirishnomalar `clientId` ko'chiriladi; o'qilmagan bildirishnomalar `(userId, type)` bo'yicha bitta qatorga yig'iladi (`count` qo'shiladi).
6. Tegilgan murojaatlar uchun `refreshPrimaryTask`.

Murojaat `LOST (MERGED)` bo'lgani uchun keyin keladigan `deal.closed` hodisasi uning vazifalarini topmaydi (ular allaqachon ko'chirilgan) — bu to'g'ri.

## 3.15. Jarima uchun ma'lumot (5-modul hisoblaydi)

3.15.1. Manba 5.3 bo'yicha kerakli maydonlar shu modulda saqlanadi:
| Talab | Maydon |
|---|---|
| Egasi shu xodim | `ownerId` |
| Faqat qo'lda qo'yilgan va «Javobsiz qo'ng'iroq» | `penaltyEligible` (yaratishda: `MANUAL` → `true`; avtomatik → registrdan; tahrirda 3.7.2) |
| Kim qo'ygani | `origin`, `createdByType`, `createdById`, `autoKind` |
| Muddat | `dueAt` |
| Bajarilgan vaqt | `completedAt` (`null` bo'lgan `DONE` hisobga olinmaydi — import qilingan eski ma'lumot uchun) |
| Tizim yopgani (bekor qilingan) | `status = CANCELED` (`closeReason` bilan) — hisobga olinmaydi |
| Ochiq vazifa har kuni o'sadi | `status = OPEN`, hisob `now` bilan |

3.15.2. O'qish servisi: `getPenaltyTaskCandidates({ ownerId, dueFrom, dueTo })` → `{ id, clientId, clientName, dueAt, status, completedAt }[]`. Shart: `penaltyEligible AND status IN ('OPEN','DONE') AND dueAt ∈ [dueFrom, dueTo)` va `DONE` bo'lsa `completedAt IS NOT NULL`. Kunlar, summa, «2026-11-04 dan keyin» kabi chegaralar va stavkalar 5-modulda. Indeks: `Task (ownerId, dueAt) WHERE "penaltyEligible"`.

3.15.3. Tizim gaplashilgan qo'ng'iroq bilan yopgan `CALL_MISSED` vazifasi `DONE` hisoblanadi va `completedAt` = qo'ng'iroq vaqti. Kechikish shu vaqt bo'yicha hisoblanadi (3.29, 9-qaror).

## 3.16. Bildirishnomalar (ilova ichida, 🔔)

### 3.16.1. `Notification` jadvali
`id`, `userId` (qabul qiluvchi), `type`, `segment?`, `clientId?`, `dealId?`, `taskId?`, `data` (Json: matn parametrlari — kanal, qisqa matn 180 belgigacha, xodim ismi, sabab va h.k.), `count` (standart 1, «× n»), `isRead`, `readAt?`, `createdAt`, `lastAt` (oxirgi takrorlanish vaqti).
Har qabul qiluvchi uchun **alohida qator** (fan-out on write). Shuning uchun o'qildi belgisi har xodimda alohida va «boshqaga mo'ljallangan»ni ko'rmaslik qoidasi so'rovsiz bajariladi.

### 3.16.2. Turlar — `NotificationType` (manba 01, 3.5)
| Tur | Matn ma'nosi | Kim yaratadi | Auditoriya |
|---|---|---|---|
| `NEW_MESSAGE` | Yangi kiruvchi xabar (Instagram izohi ham, `data.isComment`) | 2-modul | Mijoz |
| `MISSED_CALL` | «Javobsiz qo'ng'iroq — qayta telefon qiling» | 9-modul / 2-modul | Mijoz |
| `FORM_SUBMITTED` | Forma arizasi («5 daqiqa ichida qo'ng'iroq qiling») | shu modul (`form.submitted`) | Mijoz |
| `NO_REPLY` | «Javob yo'q — tekshiring» | 6-modul | Mijoz |
| `NEW_DEAL` | Yangi murojaat («kim birinchi javob bersa, o'sha oladi») | shu modul (`deal.created`) | Mijoz |
| `DEAL_ASSIGNED` | «Sizga biriktirildi» (N ta bo'lsa `data.count`) | shu modul (`client.assigned`), 1-modul taqsimlash | Aniq xodim |
| `STAFF_INTERVENED` | «Ism mijozingizga yozdi / gaplashdi: sabab» | 2-modul | Aniq xodim (mas'ul) |
| `MENTION` | Ichki izohda @ bilan chaqirish | 2-modul | Aniq xodim |
| `MESSAGE_FAILED` | «Xabar yuborilmadi — tekshiring» | 2-modul | Aniq xodim (yuborgan) |
| `COMPLAINT` | Yangi shikoyat | shu modul (`complaint.created`) | Mijoz |
| `PRODUCT_REQUEST` | Yangi tovar so'rovi | shu modul (`product_request.created`) | Mijoz |

Turlar registri (`packages/shared/notifications/types.ts`): har tur uchun `audience` (`CLIENT` | `TARGETED`), `push` (yuboriladimi), `retention` (`SHORT` | `LONG`), `sound` (frontend signali: `message` / `alert` / `form`, manba 01, 3.4).
`push = true`: `NEW_MESSAGE`, `MISSED_CALL`, `FORM_SUBMITTED` (manba 01, 5.4). Qolganlari faqat ilova ichida.

### 3.16.3. Kimga boradi — `resolveRecipients`
**`CLIENT` auditoriya** (manba 01, 5.4 va 3.4):
1. Mijozning mas'uli faol bo'lsa — faqat u.
2. Mas'ul yo'q bo'lsa — shu segmentdagi hamma faol xodim (segment roldan, 0.2.1).
3. Ular ham yo'q bo'lsa — `notifications.allClients` ruxsati borlar.
4. **Nusxa:** `Setting notifications.adminCopy = true` bo'lsa, `notifications.allClients` ruxsati bor (1–3 da kirmagan) xodimlar ham qator oladi, lekin **push olmaydi** (manba: «admin hammasini eshitadi»; push esa faqat 1–3 bo'yicha).

**`TARGETED` auditoriya:** chaqiruvchi bergan `userIds` + 4-banddagi nusxa (manba: admin bo'lmagan xodim boshqaga mo'ljallanganini ko'rmaydi; admin ko'radi).

Har ikkalasida harakatni qilgan xodim (`actorId`) ro'yxatdan chiqariladi. Segment bo'yicha faol xodimlar ro'yxati Redis'da keshlanadi (`users:segment:{segment}`), 0-modul `user.*` hodisalarida tozalanadi.

### 3.16.4. Yaratish servisi — `notify()`
```ts
notify({
  type: NotificationType,
  clientId?: string, dealId?: string, taskId?: string,
  userIds?: string[],             // TARGETED uchun
  data: Record<string, unknown>,  // matn parametrlari
  actorId?: string,
}) → Promise<{ recipients: number }>
```
- Tranzaksiya commit bo'lgandan keyin ishlaydi (chaqiruvchi tranzaksiyasi bekor bo'lsa, bildirishnoma ham ketmaydi). Ichida bitta SQL bilan hamma qabul qiluvchiga yoziladi va birlashtiriladi:
```sql
INSERT INTO "Notification" ("id","userId","type","clientId",…,"count","lastAt")
SELECT uuidv7(), u, $type, $clientId, …, 1, now() FROM unnest($userIds::uuid[]) u
ON CONFLICT ("userId","type","clientId") WHERE "isRead" = false AND "clientId" IS NOT NULL
DO UPDATE SET "count" = "Notification"."count" + 1, "lastAt" = now(), "data" = EXCLUDED."data"
RETURNING "id","userId","count";
```
- **«× n» birlashtirish** (manba 01, 3.5): bir mijoz bo'yicha bir turdagi **o'qilmagan** bildirishnoma bo'lsa, yangisi qo'shilmaydi, `count` oshadi va `lastAt` yangilanadi. Kafolat — qisman noyob indeks `UNIQUE (userId, type, clientId) WHERE isRead = false AND clientId IS NOT NULL`. `clientId` siz bildirishnomalar birlashtirilmaydi.
- Har qabul qiluvchiga socket: yangi qator → `notification.created`, birlashgan → `notification.updated { id, count, lastAt }`, va `badges.changed { keys: ['notifications'] }`.
- `push = true` tur bo'lsa, 3.16.3 dagi push oluvchilarga `push.send` navbatiga ish qo'yiladi (3.17).

### 3.16.5. API (kirgan har xodim, faqat o'z qatorlari)
| Yo'l | Vazifasi |
|---|---|
| `GET /api/v1/notifications?cursor=&limit=` | `lastAt desc, id desc`. Qatorda: `id, type, segment, client { id, name } | null, dealId, taskId, data, count, isRead, createdAt, lastAt`. Mijoz nomi o'qishda qo'shiladi (nom o'zgarsa ham to'g'ri) |
| `GET /api/v1/notifications/unread-count` | `{ count }` — o'qilmagan **qatorlar** soni |
| `POST /api/v1/notifications/:id/read` | «Ochish» bosilganda. Boshqa xodim qatori → `404 NOTIFICATION_NOT_FOUND`. Takror chaqirish xato emas (`204`) |
| `POST /api/v1/notifications/read-all` | «Hammasini o'qildi». `204` |

- Segment bo'yicha filtr **yo'q**: admin ikkala segment bildirishnomasini ko'radi; qatordagi `segment` bo'yicha frontend «Ochish»da segmentni almashtiradi.
- O'qilganda socket `notifications.read { ids | all: true }` shu xodimning hamma tablariga, va `badges.changed`.

### 3.16.6. Mijoz bo'yicha o'qildi qilish
`markClientNotificationsRead({ clientId, types })` — hamma xodimlar uchun. 2-modul va 9-modul chaqiradi: xodim mijozga yozsa yoki gaplashsa `NEW_MESSAGE` va `MISSED_CALL` o'qilgan bo'ladi (manba 06, 1.3, 8-band). Socket `notifications.read` tegishli xodimlarga.

### 3.16.7. Saqlash muddati
Worker kuniga bir marta (03:30 kompaniya vaqti): `retention = SHORT` (`NEW_MESSAGE`) — `lastAt` `Setting notifications.retention.newMessageDays` (standart **2**) kundan eski; qolganlari — `otherDays` (standart **30**) kundan eski qatorlar qattiq o'chiriladi (manba 06, 3.5). 10 000 tadan bo'lib o'chiriladi.

## 3.17. Web Push (VAPID)

3.17.1. Kutubxona `web-push`. Kalitlar `.env`da: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:` yoki `https:`). Har mijoz serveri o'z kalitiga ega; `pnpm vapid:generate` buyrug'i juft kalit chiqaradi. Kalit yo'q bo'lsa server ishga tushmaydi (A.6).

3.17.2. **`PushSubscription` jadvali:** `id`, `userId`, `sessionId` (0-modul `Session`), `endpoint` (noyob), `p256dh`, `auth`, `userAgent?`, `createdAt`, `lastSuccessAt?`, `failCount` (standart 0). Bir xodimda bir nechta qurilma bo'lishi mumkin (manba 01, 5.4).

3.17.3. **API** (kirgan har xodim):
| Yo'l | Vazifasi |
|---|---|
| `GET /api/v1/push/vapid-public-key` | `{ publicKey }` |
| `POST /api/v1/push/subscriptions` | Tana: `{ endpoint (https url), keys: { p256dh, auth } }`. `endpoint` bo'yicha upsert: boshqa xodimda bo'lsa, unga o'tkaziladi (bitta brauzerda boshqa xodim kirgan). `sessionId = joriy` |
| `DELETE /api/v1/push/subscriptions` | Tana: `{ endpoint }`. Faqat o'ziniki. `204` |

3.17.4. **Yaroqsizlarni o'chirish:** push xizmati `404` yoki `410` qaytarsa — obuna darhol o'chiriladi; boshqa xatoda `failCount++`, 5 tadan oshsa o'chiriladi; muvaffaqiyatda `failCount = 0`, `lastSuccessAt = now`. Xodim chiqsa (0-modul `session.revoked` hodisasi, har sabab bilan) — shu sessiya obunalari o'chiriladi (manba 06, 3.1: «xodim chiqib ketsa o'chiriladi»).

3.17.5. **Yuborish servisi** — `sendPush(userIds, payload)`: har xodimning har obunasi uchun `push.send` BullMQ ishi (worker, parallel 20, 3 marta qayta urinish, eksponensial kutish). Payload (4 KB dan kichik):
```json
{ "title": "📲 Ali Valiyev", "body": "Assalomu alaykum, narxi qancha…",
  "url": "/clients/0193…?open=chat", "tag": "client:0193…:NEW_MESSAGE", "ts": 1765700000000 }
```
- Matn serverda xodimning `User.locale` tilida yasaladi (0.5.1: push tili). Lug'at `packages/shared/i18n/push.ts`.
- `tag` bir mijoz va tur bo'yicha: qurilmada eski bildirishnoma yangisi bilan almashadi.
- Web Push `TTL` 24 soat, `urgency: high`.
- «CRM ochiq va ko'rinib turgan bo'lsa bildirishnoma chiqmaydi» va bosilganda mijozni ochish — service worker ishi (frontend, 12-fayl): `clients.matchAll()` da ko'rinib turgan oyna bo'lsa ko'rsatmaydi.
- Push turlari: 3.16.2 dagi `push = true` turlar, vazifa vaqti (3.17.6) va boshqa modullar to'g'ridan-to'g'ri chaqiradiganlar (tizim holati — adminlarga, kunlik hisobot — 6, 7-modullar).

3.17.6. **Vazifa vaqti keldi** (manba 06, 4-jadval 27-qator; 01, 5.4). Worker `tasks.duePush` har daqiqada:
```sql
UPDATE "Task" SET "duePushSentAt" = now()
WHERE id IN (SELECT id FROM "Task"
  WHERE status = 'OPEN' AND "duePushSentAt" IS NULL
    AND "dueAt" <= now() AND "dueAt" > now() - interval '10 minutes'
  ORDER BY "dueAt" LIMIT 1000 FOR UPDATE SKIP LOCKED)
RETURNING id, "ownerId", "clientId";
```
- Har vazifaga bir marta: egasiga push «⏰ Vazifa vaqti: mijoz ismi» (`url` mijoz kartasi, `tag` = `task:{id}`), socket `task.due { taskId, clientId }` egasiga va `badges.changed { keys: ['tasks'] }` egasiga va `admins` xonasiga (muddati o'tganlar soni o'zgardi).
- 10 daqiqalik oyna: worker to'xtab qolib qayta yonsa, eski vazifalar uchun push «yomg'iri» bo'lmaydi. Oynadan tashqarida qolganlar uchun `duePushSentAt` qo'yilmaydi va ular boshqa yuborilmaydi.
- Ilova ichida qator yaratilmaydi (manba 01, 3.5 turlar ro'yxatida vazifa vaqti yo'q).
- Indeks: `Task (dueAt) WHERE status = 'OPEN' AND "duePushSentAt" IS NULL`.

## 3.18. Tashqi xabar interfeysi — `notifyUserExternal`

Xodimga ilovadan tashqari (hozir Telegram bot) xabar yuborish uchun umumiy interfeys. Amalga oshirish 9-modulda.
```ts
interface ExternalNotifier {
  sendToUser(userId: string, msg: { code: string; params?: Record<string, unknown>; url?: string },
             opts?: { dedupKey?: string; silent?: boolean }): Promise<'SENT' | 'NOT_CONNECTED' | 'DISABLED' | 'DUPLICATE'>;
  isConnected(userId: string): Promise<boolean>;
}
registerExternalNotifier(adapter: ExternalNotifier): void
notifyUserExternal(userId, msg, opts?)            // adapter yo'q bo'lsa 'DISABLED', xato emas
notifyUsersExternal(userIds, msg, opts?)          // ko'pi bilan N kishiga cheklovni chaqiruvchi beradi
```
- Matn kod va parametr bilan beriladi; adapter xodimning `locale`ida yasaydi.
- `dedupKey` bo'yicha takrorni adapter Redis'da 24 soat saqlaydi («har mijoz uchun kuniga bir marta» kabi qoidalar uchun).
- 1-modul (taqsimlash «📥 Sizga N ta…»), 5 va 6-modullar shu interfeysni chaqiradi. «Telegram'ni ulamagan operatorlar» ro'yxati (manba 02, 8.5) `isConnected` orqali.

## 3.19. Menyu sanoqlari (badges)

3.19.1. `GET /api/v1/badges` → `{ conversationsUnread, tasksOverdue, notificationsUnread }`. Har kalitni o'z moduli beradi: `registerBadgeProvider(key, (actor) => Promise<number>)`.
| Kalit | Modul | Hisob |
|---|---|---|
| `conversationsUnread` | 2-modul | O'qilmagan suhbatlar soni |
| `tasksOverdue` | shu modul | `OPEN`, `dueAt < now`, joriy segment, mijoz o'chirilmagan. Operator — faqat o'ziniki; `tasks.readAll` — segmentdagi hammasi (manba 01, 3.1; 05, 6.1) |
| `notificationsUnread` | shu modul | 3.16.5 |

Provayder 2-modul ulanmagan bo'lsa kalit `0` qaytadi. Hamma provayderlar parallel chaqiriladi.

3.19.2. Yangilanish polling bilan emas: sanoq o'zgaradigan joyda socket `badges.changed { keys }` yuboriladi va frontend faqat shu kalitlar uchun `GET /badges`ni qayta so'raydi. Manbadagi «har 4 soniyada so'rash» va Android ilovasining «har 20 soniyada so'rash»i o'rniga (A.1.6). Vaqt o'tishi bilan «muddati o'tgan»ga aylanish 3.17.6 dagi worker orqali xabar qilinadi.

3.19.3. 7-modul (Ish stoli, «Kechikkan» ustuni) uchun: `getOverdueCountsByOwner(segment, userIds?)` → `Record<userId, number>`, bitta `GROUP BY` so'rovi.

## 3.20. Fon ishlari (worker)

| Ish | Qachon | Nima qiladi |
|---|---|---|
| `tasks.duePush` | Har 1 daqiqa | 3.17.6 |
| `tasks.autoMaintenance` | Har soatda | 30 kunlik tozalash (3.13.2); avtomatik vazifa egasini mas'ulga moslash (3.13.3); xavfsizlik to'ri: yopilgan murojaat yoki o'chirilgan mijozda qolib ketgan `OPEN` vazifalarni 3.14 qoidasi bilan yopish (hodisa yo'qolgan holat uchun). Har qadam 1000 tadan |
| `notifications.cleanup` | Kuniga 1 marta, 03:30 | 3.16.7 |
| `push.send` | Navbat | 3.17.5 |

Hammasi BullMQ `repeat` va noyob `jobId` bilan, bir vaqtda ikki marta bajarilmaydi (A.7). Manbadagi «avto-vazifa tozalash va birlashtirish — har 2 daqiqada» (06, 4-jadval 3-qator) o'rniga: birlashtirish qo'yish paytida (3.12.2), avto-yopish hodisa bo'yicha (3.13.1), faqat 30 kunlik tozalash soatlik.

## 3.21. API yo'llari (jamlanma)

| Metod va yo'l | Ruxsat | Javob |
|---|---|---|
| `GET /api/v1/tasks/board` | kirgan (`ownerId` uchun `tasks.readAll`) | 200 |
| `GET /api/v1/tasks/board/:column` | xuddi shunday | 200 / 400 (`column` noto'g'ri) |
| `GET /api/v1/tasks/done` | xuddi shunday | 200 |
| `GET /api/v1/tasks/counts` | xuddi shunday | 200 |
| `GET /api/v1/tasks/:id` | egasi yoki `tasks.readAll` | 200 / 404 |
| `POST /api/v1/tasks` | kirgan, 3.5 | 201 / 200 / 400 / 403 / 404 |
| `PATCH /api/v1/tasks/:id` | egasi yoki `tasks.readAll` | 200 / 400 / 403 / 409 |
| `POST /api/v1/tasks/:id/complete` | egasi yoki `tasks.readAll` | 200 / 403 / 409 |
| `POST /api/v1/tasks/bulk` | `tasks.bulk` | 200 / 400 |
| `GET /api/v1/clients/:id/tasks` | mijoz kartasini ocha oladigan | 200 / 404 |
| `GET /api/v1/notifications` | kirgan | 200 |
| `GET /api/v1/notifications/unread-count` | kirgan | 200 |
| `POST /api/v1/notifications/:id/read` | kirgan (o'ziniki) | 204 / 404 |
| `POST /api/v1/notifications/read-all` | kirgan | 204 |
| `GET /api/v1/push/vapid-public-key` | kirgan | 200 |
| `POST /api/v1/push/subscriptions` | kirgan | 201 / 400 |
| `DELETE /api/v1/push/subscriptions` | kirgan (o'ziniki) | 204 |
| `GET /api/v1/badges` | kirgan | 200 |

`MASTER` va `COURIER` CRM'ga kira olmaydi (0.6.3), shuning uchun «kirgan» degani CRM rollaridan biri.

## 3.22. Hodisalar

### 3.22.1. Ichki hodisalar (`domainEvents`)
| Hodisa | Payload | Kim tinglaydi |
|---|---|---|
| `task.created` | `{ taskId, clientId, dealId, ownerId, type, origin, autoKind, dueAt }` | socket, 6, 7 |
| `task.updated` | `{ taskId, clientId, changes: { dueAt?, ownerId?, type?, origin? }, byUser }` | socket, 6 (xodim sanani o'zgartirdi) |
| `task.completed` | `{ taskId, clientId, dealId, type, result, comment, closedByType, closedById, closeReason }` | 2 (chatga ichki izoh, faqat `closedByType = USER`), 6, 7, socket |
| `task.canceled` | `{ taskId, clientId, dealId, closeReason }` | 6, socket |
| `task.due` | `{ taskId, ownerId, clientId }` | socket |
| `notification.created` | `{ ids, type, clientId }` | — (keyin 9-modul kerak bo'lsa) |

### 3.22.2. Socket hodisalari
| Hodisa | Xona | Payload |
|---|---|---|
| `task.created` / `task.updated` / `task.completed` / `task.canceled` | `user:{ownerId}` (egasi o'zgarsa eskisiga ham), `admins` (shu segment) | `{ taskId, clientId, dealId, ownerId, status, dueAt }` |
| `task.due` | `user:{ownerId}` | `{ taskId, clientId }` |
| `deal.primary_task_changed` | 1-modul qoidasi (1.16.2) | `{ dealId, clientId, primaryTask }` |
| `notification.created` / `notification.updated` | `user:{userId}` | qator yoki `{ id, count, lastAt }` |
| `notifications.read` | `user:{userId}` | `{ ids } | { all: true }` |
| `badges.changed` | `user:{userId}` yoki `admins` | `{ keys }` |

### 3.22.3. Bu modul tinglaydigan hodisalar
0-modul: `session.revoked`, `user.*`. 1-modul: `deal.closed`, `deal.created`, `client.assigned`, `client.segment_moved`, `client.trashed`, `client.restored`, `form.submitted`, `complaint.created`, `product_request.created`, merge hook. 2-modul: `message.sent`. 9-modul: `call.completed`.

## 3.23. Modullar orasidagi interfeyslar

### 3.23.1. Bu modul beradi
| Servis | Kim ishlatadi |
|---|---|
| `upsertAutoTask`, `closeAutoTask`, `getClientTaskState`, `updateTaskMeta`, `markEscalated`, `listTasksForDigest`, `registerAutoTaskKind` | 6-modul (4, 9 hodisalari bo'yicha ham) |
| `closeAutoTasksOnContact` | ichki (2 va 9 hodisalari bo'yicha) |
| `getPenaltyTaskCandidates` | 5-modul |
| `getOverdueCountsByOwner` | 7-modul |
| `notify`, `markClientNotificationsRead` | 1, 2, 6, 9-modullar |
| `sendPush` | 6, 7, 9-modullar (tizim holati, kunlik hisobot) |
| `notifyUserExternal`, `notifyUsersExternal`, `registerExternalNotifier` | 1, 5, 6 chaqiradi; 9 adapterni ro'yxatdan o'tkazadi |
| `registerBadgeProvider` | 2-modul |

### 3.23.2. Bu modul boshqalardan kutadi
| Modul | Kerak narsa |
|---|---|
| 0 | `session.revoked { sessionId, userId, reason }` va `user.created/updated/deactivated/deleted` ichki hodisalari (hozir faqat socket bor) |
| 1 | `setDealPrimaryTask(tx, dealId, value)` servisi va `Deal.primaryTaskId`, `Deal.primaryTaskDueAt` ustunlari + indeks (3.11.2); `setClientPause(tx, clientId, until, reason)`; `recordClientEvent(tx, …)`; `resolvePendingProductRequests(tx, clientId, { resolution: 'FOUND' })` va `ProductRequest.resolution`ga `FOUND` qiymati; `product_request.created` hodisasi; merge hook payloadida `dealMoves`; `DistributionConfig` a'zolarini o'qish servisi |
| 2 | `message.sent { messageId, clientId, dealId?, authorType: 'USER' \| 'AI' \| 'AUTO' \| 'SYSTEM', authorId?, at }` (ichki izohda chiqarilmaydi); `task.completed` bo'yicha chatga ichki izoh; `conversationsUnread` badge provayderi; `notify()` ni `NEW_MESSAGE`, `MESSAGE_FAILED`, `MENTION`, `STAFF_INTERVENED` uchun chaqirish; `markClientNotificationsRead` |
| 6 | Avtomatik qoidalar 3.4.2 dagi turlarni ishlatadi; `NO_REPLY` bildirishnomasi |
| 9 | `call.completed { callId, clientId, direction, talkSeconds, userId?, at }`; `MISSED_CALL` bildirishnomasi; `ExternalNotifier` adapteri (Telegram) |

## 3.24. Yangi ruxsatlar (0.3 jadvaliga qo'shiladi)
| Kalit | ADMIN | OPERATOR | WHOLESALE_MANAGER | Izoh |
|---|---|---|---|---|
| `tasks.readAll` | ✓ | — | — | Hamma xodimlar vazifalari, xodim filtri, boshqaning vazifasini tahrirlash va bajarish |
| `notifications.allClients` | ✓ | — | — | Hamma mijoz bildirishnomalari nusxasi va zaxira qabul qiluvchi (3.16.3, 3.12.4) |

`tasks.bulk` 0.3 da bor.

## 3.25. Sozlamalar registriga qo'shiladi
| Kalit | Scope | Public | Standart | Sxema |
|---|---|---|---|---|
| `tasks.defaultDueTime` | GLOBAL | ✓ | `"14:00"` | `HH:mm` |
| `tasks.autoInactiveDays` | GLOBAL | — | `30` | 1–365 |
| `notifications.retention` | GLOBAL | — | `{ newMessageDays: 2, otherDays: 30 }` | 1–365 har biri |
| `notifications.adminCopy` | GLOBAL | — | `true` | bool |
| `push.promptSnoozeDays` | GLOBAL | ✓ | `3` | 0–90 («Keyin» bosilsa necha kun so'ramaslik, manba 01, 5.4) |

«Keyingi aloqa (avto) +12 soat» sozlamasi 6-modul registrida.

## 3.26. Prisma sxema (3-modul)

```prisma
enum TaskType { FOLLOW_UP REPLY CHECK_AND_REPLY COMPLAINT POST_PURCHASE PRODUCT_ARRIVED FIND_PRODUCT }
enum TaskStatus { OPEN DONE CANCELED }
enum TaskOrigin { MANUAL AUTO }
enum TaskResult { TALKED WROTE_WAITING CALLED_NO_ANSWER RESOLVED WILL_CONTACT_LATER }
enum TaskCloseReason { STAFF_CONTACTED CALL_TALKED DEAL_CLOSED CLIENT_TRASHED CLIENT_INACTIVE DUPLICATE REPLACED }
enum NotificationType { NEW_MESSAGE MISSED_CALL FORM_SUBMITTED NO_REPLY NEW_DEAL DEAL_ASSIGNED STAFF_INTERVENED MENTION MESSAGE_FAILED COMPLAINT PRODUCT_REQUEST }

model Task {
  id                 String           @id @default(uuid(7)) @db.Uuid
  segment            Segment
  clientId           String           @db.Uuid
  dealId             String?          @db.Uuid
  ownerId            String           @db.Uuid
  type               TaskType
  text               String?
  autoLines          Json             @default("[]")
  preparedMessage    String?
  dueAt              DateTime         @db.Timestamptz
  status             TaskStatus       @default(OPEN)
  origin             TaskOrigin
  autoKind           String?
  createdByType      ActorType
  createdById        String?          @db.Uuid
  isAutoSlot         Boolean          @default(false)
  closeOnlyByCall    Boolean          @default(false)
  isRecontact        Boolean          @default(false)
  penaltyEligible    Boolean          @default(false)
  sourceMessageId    String?          @db.Uuid
  result             TaskResult?
  resultComment      String?
  completedAt        DateTime?        @db.Timestamptz
  canceledAt         DateTime?        @db.Timestamptz
  closedByType       ActorType?
  closedById         String?          @db.Uuid
  closeReason        TaskCloseReason?
  dueChangedByUserAt DateTime?        @db.Timestamptz
  duePushSentAt      DateTime?        @db.Timestamptz
  escalatedAt        DateTime?        @db.Timestamptz
  meta               Json             @default("{}")
  createdAt          DateTime         @default(now()) @db.Timestamptz
  updatedAt          DateTime         @updatedAt @db.Timestamptz
  version            Int              @default(0)

  @@index([ownerId, status, dueAt])
  @@index([segment, status, dueAt])
  @@index([ownerId, status, completedAt(sort: Desc)])
  @@index([segment, status, completedAt(sort: Desc)])
  @@index([clientId, status])
  // Migratsiyada SQL bilan:
  // UNIQUE (dealId) WHERE status='OPEN' AND type IN ('FOLLOW_UP','REPLY')                 — 3.7.3
  // UNIQUE (clientId) WHERE status='OPEN' AND "isAutoSlot"                                  — 3.12.2
  // (dealId, dueAt, id) WHERE status='OPEN' AND type IN ('FOLLOW_UP','REPLY','CHECK_AND_REPLY') — 3.11.2
  // (dueAt) WHERE status='OPEN' AND "duePushSentAt" IS NULL                                 — 3.17.6
  // (dueAt) WHERE status='OPEN' AND origin='AUTO' AND "escalatedAt" IS NULL                 — 3.12.6
  // (ownerId, dueAt) WHERE "penaltyEligible"                                                — 3.15.2
}

model TaskDedupKey {
  clientId  String   @db.Uuid
  kind      String
  key       String
  taskId    String   @db.Uuid
  createdAt DateTime @default(now()) @db.Timestamptz
  @@id([clientId, kind, key])
}

model Notification {
  id        String           @id @default(uuid(7)) @db.Uuid
  userId    String           @db.Uuid
  type      NotificationType
  segment   Segment?
  clientId  String?          @db.Uuid
  dealId    String?          @db.Uuid
  taskId    String?          @db.Uuid
  data      Json             @default("{}")
  count     Int              @default(1)
  isRead    Boolean          @default(false)
  readAt    DateTime?        @db.Timestamptz
  createdAt DateTime         @default(now()) @db.Timestamptz
  lastAt    DateTime         @default(now()) @db.Timestamptz

  @@index([userId, lastAt(sort: Desc)])
  @@index([type, lastAt])
  @@index([clientId])
  // Migratsiyada SQL bilan:
  // UNIQUE (userId, type, clientId) WHERE "isRead" = false AND "clientId" IS NOT NULL — 3.16.4
  // (userId) WHERE "isRead" = false                                                  — unread-count
}

model PushSubscription {
  id            String    @id @default(uuid(7)) @db.Uuid
  userId        String    @db.Uuid
  sessionId     String?   @db.Uuid
  endpoint      String    @unique
  p256dh        String
  auth          String
  userAgent     String?
  failCount     Int       @default(0)
  lastSuccessAt DateTime? @db.Timestamptz
  createdAt     DateTime  @default(now()) @db.Timestamptz
  @@index([userId])
  @@index([sessionId])
}
```
> `Task.clientId`, `ownerId` va `Notification.userId` uchun FK bor (`onDelete: Restrict`; mijoz va xodim yumshoq o'chiriladi). Munosabatlar 1-modul va 0-modul modellariga qo'shiladi. `Deal.primaryTaskId` ga FK qo'yilmaydi (ikki tomonlama bog'lanish va qulflanishning oldini olish uchun), uni faqat `refreshPrimaryTask` boshqaradi.

## 3.27. Xato kodlari (3-modul)
`TASK_NOT_FOUND` (404), `TASK_NOT_OPEN` (409), `TASK_OWNER_INVALID` (400), `TASK_DEAL_INVALID` (400), `TASK_CLIENT_FORBIDDEN` (403), `TASK_COLUMN_INVALID` (400), `NOTIFICATION_NOT_FOUND` (404), `PUSH_SUBSCRIPTION_INVALID` (400). Umumiy: `CLIENT_NOT_FOUND`, `VALIDATION_ERROR`, `FORBIDDEN`, `CONFLICT`.

## 3.28. Qabul qilish mezonlari (testlar)

**Doska va ko'rinish**
- [ ] Kompaniya zonasi `Asia/Tashkent`, hozir 23:30: muddati 23:45 bo'lgan vazifa «Bugun»da, ertaga 00:10 dagisi «Keyingi kunlar»da, 23:00 dagisi «Muddati o'tgan»da
- [ ] Operator faqat o'z vazifalarini ko'radi; `ownerId` boshqasiniki bo'lsa e'tiborga olinmaydi yoki `403`; admin xodim filtri bilan ko'radi
- [ ] Optom mijoz vazifasi Dona segmentidagi doskada ko'rinmaydi; savatdagi mijoz vazifasi ko'rinmaydi
- [ ] `only=RECONTACT` `isRecontact` vazifani va `FOLLOW_UP` rolli bosqichdagi murojaat vazifasini qaytaradi; bosqich nomi o'zgarsa ham ishlaydi
- [ ] «Bajarilganlar»da `CANCELED` yo'q, yangisi tepada
- [ ] `q` mijoz ismi (kirillcha ham), mijoz raqami va vazifa matni bo'yicha topadi

**Keyingi aloqa va pauza**
- [ ] Ochiq murojaatga ikkinchi `FOLLOW_UP` qo'yilsa, yangi qator ochilmaydi, mavjudi yangilanadi (`200 UPDATED`); `client.pausedUntil = dueAt`
- [ ] Parallel 10 ta `POST /tasks` (`FOLLOW_UP`, bir murojaat) → bitta ochiq aloqa vazifasi
- [ ] `CHECK_AND_REPLY` vazifani `FOLLOW_UP` ga tahrirlansa, eski `FOLLOW_UP` `CANCELED DUPLICATE` bo'ladi
- [ ] `FOLLOW_UP_AUTO` qo'lda qo'yilgan aloqa vazifasini o'zgartirmaydi (`SKIPPED MANUAL_WINS`)
- [ ] Murojaati yo'q mijozga `FOLLOW_UP` oddiy vazifa sifatida yaratiladi, pauza qo'yilmaydi
- [ ] Operator boshqa xodim mijoziga vazifa qo'ya olmaydi (`403 TASK_CLIENT_FORBIDDEN`)

**Natija**
- [ ] Bajarish `completedAt`, `closedById`, natijani yozadi; `task.completed` hodisasi chiqadi
- [ ] `nextDueAt` bilan aloqa vazifasi bajarilsa yangi `FOLLOW_UP` va pauza; `COMPLAINT` bajarilsa xuddi shunday yangi `COMPLAINT`
- [ ] `FIND_PRODUCT` bajarilsa mijozning `PENDING` so'rovlari `FOUND`, `waitingForProduct = false`
- [ ] Eski `version` bilan bajarish `409 CONFLICT`; bajarilgan vazifani qayta bajarish `409 TASK_NOT_OPEN`

**Avtomatik vazifalar**
- [ ] Bir mijozga `AWAITING_REPLY`, keyin `CALL_MISSED` → bitta vazifa, `closeOnlyByCall = true`, `autoKind = CALL_MISSED`, ikkala matn qatori, muddat — ertarog'i
- [ ] Parallel 10 ta `upsertAutoTask` bir mijozga → bitta ochiq slot vazifa
- [ ] Bir `dedupKey` bilan vazifa qo'lda bajarilgach, qayta chaqiruv `SKIPPED DEDUP`
- [ ] Xodim xabari `AWAITING_REPLY` ni `DONE STAFF_CONTACTED` qiladi, `CALL_MISSED`ni yopmaydi; `talkSeconds > 0` qo'ng'iroq yopadi
- [ ] Vazifa yaratilishidan **oldingi** xabar uni yopmaydi
- [ ] `PURCHASE_REMINDER` xodim yozganda ham, 30 kun o'tganda ham yopilmaydi va slotga kirmaydi
- [ ] Bloklangan va «Yashirin raqamlar» mijozga avtomatik vazifa qo'yilmaydi
- [ ] 31 kun yozishmasiz mijozning avtomatik vazifasi soatlik ishda `CANCELED CLIENT_INACTIVE`

**1-modul hodisalari**
- [ ] `deal.closed (LOST)`: aloqa va avtomatik vazifalar bekor, qo'lda `COMPLAINT` va `CHECK_AND_REPLY` qoladi; `Deal.primaryTaskId` yangilanadi
- [ ] `client.assigned`: eski mas'ulning ochiq vazifalari yangisiga o'tadi, uchinchi xodimniki o'zgarmaydi; yangi mas'ulga `DEAL_ASSIGNED`
- [ ] Savatga yuborish hamma ochiq vazifani bekor qiladi; tiklash qo'lda vazifalarni qaytaradi
- [ ] Merge: ikkala kartada slot vazifa bo'lsa bittasi qoladi; ikkita aloqa vazifasidan qo'lda qo'yilgani qoladi; hammasi asosiy kartaga o'tadi, noyob indeks xatosi yo'q

**Asosiy vazifa**
- [ ] Murojaatda `FOLLOW_UP` (ertaga) va avtomatik `CHECK_AND_REPLY` (hozir) → asosiy vazifa avtomatik; u yopilsa `FOLLOW_UP` ga o'tadi; hammasi yopilsa `primaryTaskId = null` va doskada «⚠ Vazifa yo'q»

**Jarima ma'lumoti**
- [ ] `getPenaltyTaskCandidates` faqat `penaltyEligible` va `CANCELED` bo'lmaganlarni qaytaradi; tahrirlangan avtomatik vazifa `penaltyEligible = true`

**Bildirishnomalar va push**
- [ ] Bir mijozdan 5 ta xabar → mas'ulda bitta o'qilmagan qator, `count = 5`; o'qilgandan keyingi xabar yangi qator ochadi
- [ ] Mas'ulsiz mijoz xabari segmentdagi hamma operatorga boradi; mas'uli bor bo'lsa faqat unga; admin nusxa oladi, lekin push olmaydi
- [ ] Operator boshqa xodimga qaratilgan `MENTION`ni ko'rmaydi; boshqa xodim bildirishnomasini o'qish `404`
- [ ] «Hammasini o'qildi» `unread-count = 0` qiladi va socket hodisasi boradi
- [ ] Xodim mijozga yozsa `NEW_MESSAGE` hamma qabul qiluvchida o'qilgan bo'ladi
- [ ] 3 kunlik `NEW_MESSAGE` va 31 kunlik `COMPLAINT` tozalash ishida o'chadi; 29 kunlik `COMPLAINT` qoladi
- [ ] Push xizmati `410` qaytarsa obuna o'chadi; logout'dan keyin shu sessiya obunasi yo'q
- [ ] Muddati kelgan vazifaga push bir marta ketadi (ikki worker parallel ishlasa ham); 20 daqiqa oldin muddati o'tgan vazifaga ketmaydi; muddat ko'chirilsa yana bir marta ketadi
- [ ] Push matni xodim `locale`ida (`ru` xodimga ruscha)

**Tezlik**
- [ ] 200 000 vazifali bazada (50 000 ochiq) admin doskasi 200 ms dan, operator doskasi 100 ms dan tez
- [ ] `GET /tasks/counts` va `GET /badges` 100 ms dan tez; `unread-count` 10 ms dan tez
- [ ] `upsertAutoTask` p95 20 ms dan tez
- [ ] 50 qabul qiluvchili `notify()` bitta SQL bilan, 30 ms dan tez
- [ ] `tasks.duePush` bir tickda 1000 vazifani 2 soniyadan tez ishlaydi

## 3.29. Qarorlar (14.12.2026)
Umumiy qoida: manbada qanday bo'lsa, shunday; mo'rt joylar to'g'ri loyihalashtiriladi.
1. **Vazifa turlari** kodda qotirilgan 7 ta enum (manba 6.3). Ular sozlamaga olinmaydi, chunki «bitta aloqa vazifasi», «Mahsulot topish → so'rovlar topildi» va asosiy vazifa ta'rifi aynan shu turlarga bog'liq.
2. **Avtomatik vazifalar** `CHECK_AND_REPLY` turida (manbadagi kartochka matni «Mijoz javob bermadi — tekshiring» shuni ko'rsatadi), shuning uchun ular asosiy vazifa bo'lib doskada ko'rinadi. Qoida kodi `autoKind`da, xususiyatlari registrda (3.4).
3. **Asosiy vazifa** `Deal.primaryTaskId/primaryTaskDueAt`da denormallashtiriladi va faqat 1-modul servisi orqali yoziladi. Sabab: doska va «Vazifa yo'q» filtri har kartochka uchun alohida so'rovsiz ishlaydi.
4. **«Bir mijozga bitta avto-vazifa»** faqat slot turlariga tegishli. `PURCHASE_REMINDER` va `FOLLOW_UP_AUTO` slotga kirmaydi: birinchisi uzoq muddatli eslatma (aks holda 30 kunlik tozalash va xodim xabari uni yo'q qiladi), ikkinchisi «bitta aloqa vazifasi» qoidasiga bo'ysunadi.
5. **Birlashtirish va takrorlanmaslik** fon ishi bilan emas, qo'yish paytida qulf va qisman noyob indekslar bilan (manbadagi har 2 daqiqalik ish ikki vazifa orasida poyga qoldirardi). «Shu xabar uchun yopilgan bo'lsa qayta qo'yilmaydi» — `TaskDedupKey` jadvali, chunki birlashgan vazifa bir nechta kalitga ega bo'lishi mumkin.
6. **Avto-yopish hodisa bo'yicha darhol** (`message.sent`, `call.completed`), manbadagi 2 daqiqalik polling o'rniga. 30 kunlik tozalash va xavfsizlik to'ri soatlik.
7. **Xodim vazifani o'chira olmaydi va bekor qila olmaydi** (manbada bunday tugma yo'q). Bekor qilishni faqat tizim qiladi, sababi bilan. Aks holda qo'lda vazifani bekor qilib jarimadan qochish mumkin bo'lardi.
8. **Avtomatik vazifani oynada saqlash** uni qo'lda vazifaga aylantiradi (`MANUAL`, jarimaga kiradi, slotdan chiqadi) — manba 6.3 «qo'lda qo'yilgan deb belgilanadi».
9. **Jarima:** `CANCELED` hisobga olinmaydi; `DONE` (shu jumladan tizim gaplashilgan qo'ng'iroq bilan yopgan `CALL_MISSED`) `completedAt` bo'yicha hisoblanadi. Aks holda manbadagi «Javobsiz qo'ng'iroq vazifasi kechiksa jarima bor» qoidasi hech qachon ishlamas edi.
10. **Savat:** ochiq vazifalar bekor qilinadi; tiklanganda faqat qo'lda vazifalar qaytadi. Shunda o'chirilgan mijoz vazifalari sanoq va jarimaga kirmaydi, ro'yxatlar esa mijoz jadvaliga qo'shilmasdan tez ishlaydi.
11. **Mas'ul o'zgarsa** eski mas'ulning ochiq vazifalari yangisiga o'tadi; mas'ul olib tashlansa qo'lda vazifalar eski egasida qoladi, avtomatiklar zaxira egaga o'tadi. Faolsizlantirilgan xodim vazifalari avtomatik ko'chirilmaydi (manbada yo'q); admin `PATCH` bilan egasini almashtiradi.
12. **Operator faqat o'z yoki mas'ulsiz mijozga vazifa qo'yadi** — manbadagi «poyga himoyasi» (02, 3.5: boshqa xodim mijoziga tegishli vazifa o'zgarishlari saqlanmaydi) va «faqat o'ziniki» ko'rinish qoidasiga mos. Egasi sifatida esa istalgan mos faol xodimni tanlay oladi (manba 6.3).
13. **Pauza** vazifa bajarilganda o'chirilmaydi («shu sanagacha»), yangi aloqa sanasi bilan almashtiriladi.
14. **Bildirishnomalar** har qabul qiluvchiga alohida qator; «× n» qisman noyob indeks va `ON CONFLICT` bilan. Admin nusxasi `notifications.allClients` ruxsati va `notifications.adminCopy` sozlamasi bilan (rol tekshiruvi kodda yo'q, 0.2). Admin nusxasi push olmaydi.
15. **Bildirishnomalar segment bo'yicha filtrlanmaydi** — admin hech narsani o'tkazib yubormasligi uchun; qatorda `segment` bor.
16. **«Vazifa vaqti keldi»** faqat push va socket, ilova ichida qator yo'q (manba 01, 3.5 turlar ro'yxatiga mos). 10 daqiqadan eski muddatlarga push yuborilmaydi.
17. **Push matni serverda** xodim tilida yasaladi (service worker tarjima qila olmaydi); obuna sessiyaga bog'langan va chiqishda o'chiriladi.
18. **Menyu sanoqlari** `GET /badges` + socket `badges.changed`; manbadagi 4 va 20 soniyalik polling yo'q.
19. **Takroriy vazifa** qilinmaydi — manbada yo'q (6.5).
20. **«Qayta aloqa» filtri** bosqich nomidagi so'z bilan emas, `StageRole.FOLLOW_UP` bilan (1.3.2 dagi sabab).
21. **Telegram** faqat `notifyUserExternal` interfeysi; adapter ulanmaguncha chaqiruv jim `DISABLED` qaytaradi va hech bir qoida buzilmaydi.
