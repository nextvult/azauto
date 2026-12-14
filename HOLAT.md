# HOLAT — ish jurnali

Oxirgi yangilanish: 14.12.2026

## Hozirgi bosqich
**Shartnomani TZ'ga kiritish + 1-modul kodi** (foydalanuvchi ruxsati bilan, 14.12). 9 ta agent parallel ishlayapti, hech biri commit qilmaydi:
| Agent | Model | Vazifasi | Holati |
|---|---|---|---|
| **Quruvchi-1** | Opus / high | 1-modul kodi va testlari (`apps/api`) | Ishlayapti |
| **Tahrirchi-A** | Sonnet / high | `00-README`, `01-arxitektura`, `02-modul-0` (+ Quruvchi topgan 3 ta kamchilik) | Tayyor: 24 ta o'zgarish |
| **Tahrirchi-2** | Sonnet / high | `04-modul-2-suhbatlar` | Tayyor: 22 ta o'zgarish |
| **Tahrirchi-3** | Sonnet / high | `05-modul-3-vazifalar` | Tayyor: 19 ta o'zgarish |
| **Tahrirchi-4** | Sonnet / high | `06-modul-4-sotuv` | Tayyor: 18 ta o'zgarish |
| **Tahrirchi-5/7** | Sonnet / high | `07-modul-5-xodimlar`, `09-modul-7-analitika` | Tayyor: 13 + 14 ta o'zgarish |
| **Tahrirchi-6** | Sonnet / high | `08-modul-6-avtomatika` | Tayyor: 24 ta o'zgarish |
| **Tahrirchi-8** | Sonnet / high | `10-modul-8-kuryer-usta-katalog` | Tayyor: 18 ta o'zgarish + merge hook `8.delivery_shop` |
| **Tahrirchi-9F** | Sonnet / high | `11-modul-9-integratsiyalar`, `12-frontend` | Tayyor: 33 + 10 ta o'zgarish |

`03-modul-1` TZ fayliga hozir tegilmaydi. Uni Quruvchi-1 hisobotidan keyin asosiy sessiya yangilaydi. Unga kiritiladiganlar:
- `registerClientMergeHook(fn)` → `(key, fn)` (1.15.2)
- `isOnShift()` → `shift.isOnShift` / `shift.filterOnShift` (1.9.4)
- `form.submitted` payloadi S.4.1 ga moslansin
- «`clients.*` 0.3 da bor» → S.5.2 havolasi
- fayl boshiga «Modullararo nomlar…» qatori
- shartnoma S.9.4 dagi 29 ta o'zgarish (Quruvchi-1 ularni kodga kiritgan)
Ochiq kichik masala: `Message.purpose`da `ORDER_READY` yozilgan, SMS turi esa `ORDER_DELIVERED`. Tahrirlardan keyin bitta nomga (`ORDER_DELIVERED`) keltiriladi.
Ochiq kichik masala: kartalar birlashtirilganda (merge) 4.17.3 da buyurtma va taklifning `dealId`i o'zgarmaydi deyilgan. Shunda ular `LOST(MERGED)` holatidagi murojaatda qolib ketadi. **Qaror:** 4-modulning merge hook'i ham `dealMoves`ni qo'llaydi (2- va 3-modullar kabi). 4.17.3 shunga tuzatiladi.
Tekshirish: 4-modul `getDeliveryContext` → `deliverable = status ∈ {NEW, CONFIRMED}` (Tahrirchi-4 talqini; 8-modul bilan solishtirish kerak).
Shartnomaning o'zida tuzatish kerak: S.3.8 da `getStaffPlan`ni chaqiruvchilar «6, 9» deb yozilgan. 6-modul 7-moduldan oldin quriladi, shuning uchun chaqiruvchi «9; 6-modul `morning_plan.plan` bo'limi orqali» bo'lishi kerak.
Push obunasini o'chirish yo'li: 3-modulda tana `{ endpoint }` bilan, 9-modulda `DELETE /push/subscriptions/:id`. **Qaror:** 3-modul yo'li kanonik (`DELETE /push/subscriptions`, tana `{ endpoint }`), 9-modul shunga keltiriladi.
`client.assigned`: vazifalarni o'tkazish sync, bildirishnoma va Telegram async (S.4.1 bo'yicha).
Yakuniy tuzatish ro'yxati — **«Tozalovchi» tugatdi, hammasi yopildi** (Quote.dealId: taklif murojaatga bog'lanmagan, clientId bo'yicha ko'chadi; kuryerga berish: `status ≠ CANCELLED`, manbada cheklov yo'q):
- `registerCleanupJob` hamma joyda obyekt imzosi bilan yozilsin: `{ key, module, everyHours, … }`. 6-modul qisqa shaklni ishlatgan
- shartnomadagi noto'g'ri havolalar: S.6 `automation.missedCall` → S.10 19-qaror; S.2.10 → S.10 8-qaror
- `resolveAutoTaskOwner` S.3.4 katalogiga qo'shilsin. `closeAutoTask` sabablariga `CHAIN_NEXT_STEP` va `CHAIN_STOPPED` qo'shilsin
- `call.missed` payloadiga `line` va `segment` (6-modul `OTHER_SEGMENT_LINE` uchun)
- `ORDER_READY` → `ORDER_DELIVERED`; 4.17.3 dagi merge; S.3.8 `getStaffPlan`; push obunasini o'chirish yo'li (yuqorida)
Tugagach: commitlar (TZ tahrirlari bitta commit, 1-modul kodi alohida commitlar), push, sessiya jurnali, foydalanuvchiga hisobot.

## TZ fayllari holati
| Fayl | Kim yozdi | Model | Holati |
|---|---|---|---|
| `tz/00-README.md` | Asosiy sessiya | — | Tayyor |
| `tz/01-arxitektura.md` | Asosiy sessiya | — | Tayyor |
| `tz/02-modul-0-asos.md` | Asosiy sessiya | — | Tayyor |
| `tz/03-modul-1-mijozlar-lidlar.md` | Asosiy sessiya | — | Tayyor. Boshqa modullar so'ragan qo'shimchalar kiritilishi kerak (pastda) |
| `tz/04-modul-2-suhbatlar.md` | **Agent «Suhbatchi»** | Opus / high | Tayyor (2.1–2.24) |
| `tz/05-modul-3-vazifalar.md` | **Agent «Vazifachi»** | Opus / medium | Tayyor (3.1–3.29) |
| `tz/06-modul-4-sotuv.md` | **Agent «Sotuvchi»** | Opus / high | Tayyor (4.1–4.25) |
| `tz/07-modul-5-xodimlar.md` | **Agent «Kadrchi»** | Opus / high | Tayyor (5.1–5.25, misol hisoblar python bilan tekshirilgan) |
| `tz/08-modul-6-avtomatika.md` | **Agent «Avtomatchi»** | Opus / high | Tayyor (6.1–6.16) |
| `tz/09-modul-7-analitika.md` | **Agent «Tahlilchi»** | Sonnet / high | Tayyor (7.1–7.20) |
| `tz/10-modul-8-kuryer-usta-katalog.md` | **Agent «Katalogchi»** | Sonnet / high | Tayyor (8.1–8.18) |
| `tz/11-modul-9-integratsiyalar.md` | **Agent «Integrator»** | Opus / high | Tayyor (9.1–9.30; qurilish tartibi 9.22 da) |
| `tz/12-frontend.md` | **Agent «Frontendchi»** | Sonnet / medium | Tayyor (F.1–F.16) |
| `tz/13-shartnomalar.md` | **Agent «Shartnomachi»** | Opus / high | Tayyor (S.1–S.10). **Modul fayliga zid bo'lsa, shartnoma ustun** |

## Hamma agent tugagach: moslashtirish ro'yxati
Modullar bir-biridan so'ragan narsalar. Kerakli fayllarga kiritiladi, keyin umumiy tekshiruv o'tkaziladi.

**Frontendchi** backenddan so'radi (F.16):
- [ ] doska kartochkasiga `version` maydoni
- [ ] `segment.set` socket hodisasi
- [ ] `X-App-Version` sarlavhasi va eski frontendga `426` javobi
- [ ] web va API bitta domenda
- [ ] so'rov vaqt chegarasi 15 s

**Vazifachi** (3-modul) so'radi:
- [ ] 0-modulga: `session.revoked` va `user.*` ichki hodisalari
- [ ] 1-modulga:
  - `Deal.primaryTaskId` va `primaryTaskDueAt` ustunlari, ularga yozadigan `setDealPrimaryTask` servisi va indeks
  - `setClientPause`, `recordClientEvent`, `resolvePendingProductRequests` servislari
  - `ProductRequest` natijalariga `FOUND`
  - `product_request.created` hodisasi
  - merge hook payloadida `dealMoves`
  - taqsimlash a'zolarini o'qish servisi
- [ ] 2-modulga: `message.sent` hodisasi (`authorType` bilan), `conversationsUnread`, `task.completed` bo'lganda chatga izoh, `notify()` chaqiruvlari
- [ ] 9-modulga: `call.completed` hodisasi (`talkSeconds` bilan), `MISSED_CALL` bildirishnomasi, Telegram adapteri

**Katalogchi** (8-modul) so'radi:
- [ ] 0-modul: `lib/storage` (fayl saqlash) shartnomasi. Hozir 8-modul TZ'si belgilagan, 2-modul bilan bitta qilinadi
- [ ] 0.3 ga yangi ruxsatlar: `deliveries.read|create|cancel|manage|seeFee`, `couriers.cash`, `masterWorks.read|manage`, `services.read`, `catalog.read|write|delete|import|ai`, `shop.orders|manage`. Botda ishlaydigan kuryer va usta uchun alohida `BOT_PERMISSIONS`: `courier.self`, `master.self`
- [ ] 1-modul: `findClientsByVin`, `getClientDefaultAddress`, `updateClient`, telefon almashtirish servislari
- [ ] 2-modul: `sendSystemMessage`. 3-modul: `notify`
- [ ] 4-modul: `getOrderForDelivery` (`collectableUzs` bilan), `createExternalOrder`, `cancelExternalOrder`, `getClientBalance`, `getReconciliation`, `ProductLookup`, `Product.catalogNormalized`. Aniq imzolar 8.12 da
- [ ] 5-modul: `getAttendanceToday`, `staff.activity` hodisasini tinglash
- [ ] 9-modul: `isBotLinked`, `resolveBotActor`
- 8-modul beradigan servislar: `getCourierEarnings`, `getMasterEarnings` (5-modulga), `normalizeCode` (4-modulga), bot servislari (9-modulga)

**Kadrchi** (5-modul) so'radi:
- [ ] 0-modul: `sess:{sid}` keshida `deviceType`; `user.*` hodisalari
- [ ] 0.3 ga yangi ruxsatlar: `payroll.readOwn`, `schedule.read`, `schedule.manage`
- [ ] 2-modul: xabarda `ownerIdAtReceive` (xabar kelgan paytdagi mas'ul), `listInboundForPenalty`, `message.created` va `call.ended` hodisalari
- [ ] 3-modul: vazifada `manual` belgisi, `listTasksForPenalty`
- [ ] 4-modul: doimiy ID'li `Brand` jadvali; `getSalesLines` (bron/berildi, `paidUzs`)
- [ ] 8-modul: `getMonthWorks`, `payroll.work_changed` hodisasi
- [ ] 9-modul: `getUsdRate`, `rate.updated` hodisasi
- [ ] Faollik uchun `X-User-Action: 1` sarlavhasi: frontend qo'shishi kerak (12-frontend.md)
- 5-modul beradigan servislar: `isOnShift`, `filterOnShift`, `getWorkDay`, `getUpcomingDaysOff`, `recordActivity`, `attendanceService.checkIn/checkOut`, `attendanceReminders.*`

**Sotuvchi** (4-modul) so'radi:
- [ ] 1-modul:
  - `ensureActiveDealForOrder`
  - `winDealFromOrder` (`deal.won` hodisasini `manual: false` bilan yuboradi)
  - `clients.setPurchaseStats`, `resolveVehicleModel`, `clientEvents.add`, `searchClientIds`, `deals.getById`
  - `VehicleModel` jadvaliga `make`, `model`, `imageUrl` maydonlari
- [ ] 2-modul: `messages.sendToClient`, `messages.canSendToClient`, `files.saveStream`
- [ ] 3-modul: `tasks.createSystemTask`, `POST_PURCHASE` vazifa turi va `dedupeKey`
- [ ] 6-modul: avtomatik SMS sozlamasi va mantig'i
- [ ] Nom ziddiyati: 5-modul `getSalesLines` va `Brand` jadvalini kutadi, 4-modul esa `orders.payrollLines`ni beradi. Bitta nomga keltiriladi. 8-modul `getOrderForDelivery` kutadi, 4-modul `getDeliveryContext` beradi: bu ham bitta nomga keltiriladi
- 4-modul beradigan narsalar:
  - hodisalar: `order.*`, `invoice.paid`, `invoice.refunded`, `receipt.confirmed`
  - 9-modulga: `PaymentProviderAdapter`, `products.upsertFromExternal`, `fx.setRate`, `receipts.ingest`

**Tahlilchi** (7-modul) so'radi (shartnoma jadvali 7.2.4 da):
- [ ] 0-modul: A.2 ga `FILES_DIR`, `WORKER_QUEUES`, `BACKUP_*`, `EXTERNAL_CHECKS_ENABLED` env kalitlari
- [ ] 0.3 ga yangi ruxsatlar: `analytics.manage`, `dashboard.read/team`, `search.global`, `monitor.read/manage`, `backup.read/run/download`, `clients.import`, `products.import/export`
- [ ] 1-modul: `importClient()` (`bulk: true` hodisa bilan), `normalizeSearchText`, `ClientEvent(createdAt)` indeksi, `exportRows`
- [ ] 2-modul: `Message` maydonlari (`direction`, `authorKind`, `authorUserId`, `isInternal`, `kind=CALL`, `callTalkSec`) va BRIN indeks
- [ ] 3-modul: `dashboardCounts`, `overdueByUser`
- [ ] 4-modul: `Order.sellerId`, `OrderPayment.amountUzs`, har o'zgarishda yangilanadigan `updatedAt`
- [ ] 5-modul: `attendanceService.todayCells()`
- [ ] 9-modul: integratsiya holati tekshiruvlarini `registerHealthCheck` orqali ro'yxatdan o'tkazish
- [ ] Bir xil narsaga ikki nom: kurs olish uchun 5-modul `getUsdRate`ni 9-moduldan, 7-modul `ratesService.getUsdRate`ni 4-moduldan kutyapti. 4-modul `fx.setRate` beradi. Kurs servisi bitta egaga beriladi: **4-modul `fx`**
- 7-modul beradigan interfeyslar: `registerHealthCheck`, `registerDataEntity`, `registerPrintable`, `registerCleanupJob`

**Suhbatchi** (2-modul) so'radi (2.16.4):
- [ ] 0-modul: `domainEvents` sinxron tinglovchilari emit qiluvchining `{ tx }`ini olsin (bitta tranzaksiya)
- [ ] 0.3 ga yangi ruxsatlar: `interventions.read`, `channels.simulate`
- [ ] 1-modul:
  - `ingestLead(input, { tx })` va `inbound: false` (echo uchun); 4-qadamda `Deal.lastActivityAt` ham yangilanadi
  - servislar: `clearNeedsReply`, `markNeedsReply`, `touchClientMessageTimes`, `addAddress`
  - `claimOnFirstReply` javobiga `ownerName`
  - merge hook kontekstiga `dealRemap` (3-moduldagi `dealMoves` bilan bitta nomga keltiriladi)
  - `product_request.created` va `complaint.created` hodisalari
- [ ] Fayl saqlash: 2-modul `FileStorage` va `createFileFromStream`, 8-modul `lib/storage`, 4-modul `files.saveStream`ni belgilagan. Bitta interfeys qilinadi (**`lib/storage`, egasi 0-modul**)
- [ ] Hodisa nomi farqi: 2-modul `message.received`/`message.sent` beradi, 5-modul `message.created`ni kutadi. Bitta nomga keltiriladi
- [ ] 1-modulga Conversation sinxronlash uchun PostgreSQL trigger kerak bo'ladi (2-modul jadvaliga yozadi)
- 2-modul beradigan interfeyslar: `ChannelAdapter`, `processInboundEvent`, `sendSystemMessage`, `upsertCallMessage`, `checkIntervention`, `registerMessageAssistant`, `registerTranscriber`

**Integrator** (9-modul) so'radi (9.24.4):
- [ ] 1-modul: `ingestLead`ga `noDeal` (chiquvchi qo'ng'iroq murojaat ochmaydi), `attachIdentity`, `addClientPhone`, `getHiddenNumberBucket`, `createLeadSource`
- [ ] 2-modul: `receiveInbound`, `applyStatus`, `applyReadUpTo`, `applyClientEdit`, `applyClientDelete`, `recordCallMessage`, `findClientsByPhoneInMessages`, `logIntervention`. Ko'plari 2-modul bergan nomlarga mos kelmaydi: `processInboundEvent`, `updateMessageStatus`, `upsertCallMessage`, `recordIntervention`. 2-modul nomlari asos qilib olinadi
- [ ] 4-modul: `invoices.*`, `catalogImport.*`. 5-modul: `isDayOff`, `setDayOff`, `checkIn`, `getTeamToday`. 7-modul: `getStaffDailyMetrics`, `getTeamDailyAverages`
- [ ] 8-modul: `completeDelivery`, `returnDelivery`, `addMasterJob`. Bular 8-moduldagi bot servislari nomlariga keltiriladi
- [ ] `form.submitted` hodisasiga `kind` va `submittedAt` maydonlari qo'shiladi
- [ ] `Call` jadvali 9-modulniki, chatdagi qo'ng'iroq qatori 2-modulniki
**Avtomatchi** (6-modul) so'radi (6.10.2):
- [ ] Hamma servislar `{tx}` qabul qilsin (bitta tranzaksiyada ishlash uchun)
- [ ] 1-modul: `changeDealStage` (`expectedFromStageId` bilan), `loseDeal` (`commentCode` bilan), `getStageByRole`; hodisalar `client.vehicle_added`, `client.phone_added {source}`, `deal.reopened`
- [ ] 1-moduldan `Deal.autoMessageCounter` olib tashlanadi: hisob 6-moduldagi `RuleFiring`dan olinadi
- [ ] 2-modul: `sendAutomatedMessage`, `queueSms` (`idempotencyKey` bilan), `getClientMessageSummary`, `message.created` va `message.failed` hodisalari
- [ ] 3-modul: `upsertAutoTask` (`kind`, `closeOn`, `penaltyExempt` bilan), `closeAutoTask`, `hasFutureManualTask`, `task.due_changed`
- [ ] Sinov rejimi uchun `EXTERNAL_SEND_MODE=mock` env kaliti
- [ ] 0.3 ga yangi ruxsatlar: `automation.read`, `automation.manage`, `automation.adminAlerts`, `automation.personalReports`, `automation.reminderSms`

- 9-modul beradigan interfeyslar: `channelRegistry`, `AiProvider`, `SpeechToTextProvider`, `sms.sendAutomated`, `PaymentProvider`, `registerExternalNotifier`, `registerPushSender`

## Keyingi qadamlar
1. Tahrirchilar va Quruvchi-1 natijasini tekshirish, commit va push qilish.
2. Foydalanuvchiga hisobot berish; u aytgach 2-modul kodiga o'tish.
3. Keyingi modullar kodi. Keyin modullar ketma-ket: 2 → 3 → 4 → 5 → 6 → 7 → 8. Integratsiyalar (9) eng oxirida.

## Qilingan ishlar jurnali
- 14.12: manba hujjatlari o'qildi; stack va ish tartibi kelishildi.
- 14.12: TZ 00, 01 (arxitektura), 0-modul, 1-modul yozildi. Arxitektura bandlari `A.x` raqamlashiga o'tkazildi.
- 14.12: 9 ta agent 2–9-modullar va frontend TZ'sini yozishga yuborildi.
- 14.12: lokal muhit tayyorlandi: Node 24.24.0, PostgreSQL 17 (parol `1`), Redis 8.6, `scripts/dev-services.sh`.
- 14.12: Frontendchi va Vazifachi tugatdi.
- 14.12: Katalogchi tugatdi.
- 14.12: Kadrchi tugatdi.
- 14.12: Sotuvchi tugatdi.
- 14.12: Tahlilchi tugatdi.
- 14.12: Suhbatchi tugatdi.
- 14.12: Integrator tugatdi.
- 14.12: Avtomatchi tugatdi. 9 ta agentning hammasi tayyor.
- 14.12: Quruvchi tugatdi.
  - Versiyalar: Express 5.3, Prisma 7.10.1 (8.0 hali rc), TypeScript 6.0.3 (7.x'ni typescript-eslint hali qo'llamaydi), Zod 4.6, BullMQ 6.7, Socket.IO 4.8, pnpm 12.29.
  - `domainEvents` 3 rejimda ishlaydi: `sync` (`tx` bilan), `afterCommit`, `async` (BullMQ).
  - Frontend versiyasi `X-Client-Version` sarlavhasida keladi; eski frontendga `426 CLIENT_OUTDATED` qaytadi.
  - NixOS'da Prisma engine'ini `scripts/prisma-engine-nixos.mjs` yuklab beradi.
  - TZ'ga kiritilishi kerak: `audit.retentionDays` sozlamasi; `USER_ROLE_NOT_ALLOWED` = 400; `LAST_ADMIN` tekshiruvi `SELF_PROTECTION`dan oldin.
- 14.12: 4 ta commit qilinib, `miraziz` branchiga push qilindi (SSH).
- 14.12: 8 ta Tahrirchi va Quruvchi-1 ishga tushirildi.
- 14.12: hamma Tahrirchi tugadi: shartnomaning S.9 ro'yxatidagi 224 ta o'zgarishning hammasi TZ fayllariga kiritildi.
- 14.12: Shartnomachi tugatdi. Asosiy qarorlar:
  - modul faqat o'zidan oldin qurilgan modullarni chaqiradi; keyingi modullar bilan registr yoki hodisa orqali bog'lanadi;
  - webhook'lar 9-modulning `WebhookIntake`i orqali kiradi;
  - SMS: qachon yuborishni 6-modul, pul limitlarini 9-modul hal qiladi;
  - kurs `fx`ga 4-modul, fayl saqlash `lib/storage`ga (`File` jadvali 2-modulda), vazifa va bildirishnomalar 3-modulga tegishli;
  - yangi ruxsat `clients.block`; mobil do'kon 8-modulda qoladi, standart o'chiq.
