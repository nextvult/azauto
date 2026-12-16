# HOLAT — ish jurnali

## >>> KEYINGI CLAUDE UCHUN (15.12.2026) <<<
1. `CLAUDE.md` ni o'qing (qoidalar, stack, muhit, git va portfolio tartibi).
2. **Tayyor:** 0-modul (asos), 1-modul (mijozlar va lidlar) va 2-modul (suhbatlar) 3-modul (vazifalar, bildirishnomalar) va 4-modul (sotuv). 429 ta test o'tadi. TZ to'liq: `tz/00`–`tz/13`. `tz/13-shartnomalar.md` ustun turadi.
3. **16.12 ~16:00 — ishlayotgan agentlar (hammasi lokal worktree, push yo'q):**
   - Quruvchi-6 (6-modul) — 5-modul `c6a1201` ustida, `m6.env`.
   - Tuzatuvchi-5 — 5-modul worktree'sida (`agent-ac2ec…`), Tekshiruvchi-5 topilmalari (jiddiy yo'q; flush yo'qotishi o'rta + 14 mayda).
   - Tekshiruvchi-tuzatuvchi-7 — `agent-ab4b…` (Quruvchi-7 `41011d1`; 487 test; import xotirasi +399 MB → `WORKER_MAX_OLD_SPACE_MB`).
   - Tekshiruvchi-tuzatuvchi-8 — `agent-a643…` (Quruvchi-8 `33715dc`; 548 test; `BOT_PERMISSIONS` ga 5-modul `attendance.self`/`payroll.readOwn`).
   - Birlashtiruvchi (Sonnet) — yangi worktree, branch `integ-578` = miraziz + c6a1201 + 41011d1 + 33715dc; `int.env` (baza `azauto_int_*`, Redis 1).
   - Keyin: tuzatish commitlarini `integ-578` ga merge → 9-modul `integ-578` ustida → 6 ni qo'shish → to'liq test → `miraziz` → `abdulloh` bilan → `main` dan oldin to'xtab hisobot.
3. **16.12, foydalanuvchi: «hammasini parallel, limitni tejab».** 6-modul ham boshlandi: **Quruvchi-6** worktree'da 5-modul commiti (`c6a1201`) ustida, muhit `scratchpad/m6.env` (baza `azauto_m6_*`, Redis 3/4/2). 9-modul 7 va 8 commitlari tayyor bo'lgach, 5+7+8 birlashtirilgan branch ustida boshlanadi. Limitni tejash: 6/7/8 uchun tekshiruv va tuzatish **bitta agentda** (tekshiruvchi-tuzatuvchi), alohida ikkita emas.
3. **HOZIR ISHLAYAPTI (16.12): Quruvchi-5, Quruvchi-7, Quruvchi-8 (Opus/high) uchta alohida git worktree'da parallel yozyapti** (`git worktree list`). Sessiya uzilgan bo'lsa: worktree'lardagi commit qilinmagan kodni o'chirmang; har birini tekshirib, asosiy papkaga ketma-ket ko'chiring (5 → 7 → 8). Bog'lanish nuqtalari: `lib/staff.ts` (5-modul servislari va `WORKS` oylik manbasi) va `lib/registries.ts` (`registerHealthCheck`, `registerReportSection`).
   - **5/7/8 birlashtirilgach (foydalanuvchi 16.12 da so'radi): `miraziz` + `origin/abdulloh` → `main`.** Yangi modul boshlanmaydi. Tartib: ikkalasini birlashtirish → backend va frontend testlari, `pnpm --filter @azauto/web build` → API va web'ni ishga tushirib brauzerda kirish va asosiy sahifalarni tekshirish → toza bo'lsa `main` ga push → `FRONTEND.md` dagi «Abdullohga xabar» bandini yangilash (F7–F10 ochildi). Abdulloh javob sxemalarini backenddan ko'chirib yozgan — nomuvofiqlik chiqishi mumkin.
   - **Abdullohning so'rovlari** (`origin/abdulloh:apps/web/BACKENDGA-SOROVLAR.md`, 38 band) hali ko'rilmagan: 5/7/8 birlashtirilgach alohida bosqich. Eng muhimi №1 (shared'ga javob sxemalari) va №5 (`/auth/refresh`, `/auth/logout` 426 dan ozod).
   - Tartib: Har modulda uch qadam: quruvchi agent (Opus/high) → tekshiruvchi agent (Opus/high, faqat o'qiydi) → tuzatuvchi agent yoki asosiy sessiya. 4-modulda tekshiruvchi 1 ta jiddiy va 5 ta o'rta xato topdi.
   - Keyingi modullar 4-modul servislarini `apps/api/src/modules/sales/sales.contract.ts` dan oladi.
   - **Kuzatish kerak (beqaror test):** `notifications.test.ts` «bir mijozdan 5 ta xabar → count = 5» 16.12 da to'liq to'plamda bir marta yiqildi; alohida 8 marta va to'liq to'plamda yana 1 marta o'tdi. Xato matni saqlanmagan. Taxmin: sekin mashinada `waitFor` 8 s chegarasi yoki tz/05 dagi `once()` atomar emasligi. Yana yiqilsa, xato matnini saqlab sababini toping.
   - To'liq to'plam endi ~6 daqiqa oladi: `timeout` ni kamida 560 s qo'ying.
   - **Foydalanuvchidan so'rash kerak:** solishtirma dalolatnoma (`getReconciliation`) dona va berilmagan buyurtmalarni ham qarzga qo'shsinmi (tz/06, «Ochiq qolgan narsalar»).
4. **Keyin 5, 7 va 8-modullar PARALLEL** (foydalanuvchi 15.12 da so'radi), keyin 6. Integratsiyalar (9) eng oxirida.
   - 5/7/8 ning uchalasi 4-modul servislariga tayanadi, shuning uchun 4-modul commit qilingandan keyin boshlanadi.
   - Har quruvchi agent alohida git worktree'da ishlaydi (Agent `isolation: worktree`), o'z bazalari bilan: `TEST_DATABASE_URL` (`azauto_m5_test`, `azauto_m7_test`, `azauto_m8_test` — nom `_test` bilan tugashi shart), `TEST_REDIS_URL` (Redis 11/13/14-baza; 12 perf, 15 asosiy test), `TEST_FILES_DIR`, va `apps/api/.env` da alohida dev baza. Aks holda testlar bir-birining bazasini tozalab yuboradi.
   - Asosiy sessiya worktree'larni ketma-ket birlashtiradi (5 → 7 → 8): `schema.prisma`, migratsiyalar tartibi, `shared/permissions.ts`, `settings.ts`, `listeners.ts`, `app.ts`, `worker.ts` da to'qnashuv bo'ladi — qo'lda hal qilinadi, har birlashtirishdan keyin to'liq test.
5. **Har bosqich oxirida to'xtab, foydalanuvchiga hisobot bering.** Foydalanuvchi bilan o'zbekcha, qisqa gaplashing.
6. Lokal xizmatlar: `scripts/dev-services.sh start` (PostgreSQL parol `1`, Redis).

7. **Frontendni Abdulloh parallel quradi** (branch `abdulloh`, faqat `apps/web/`, yo'riqnoma `FRONTEND.md`). Backend sessiyasi `apps/web/` ga tegmaydi. Har bosqich boshida uning so'rovlarini o'qing: `git fetch origin abdulloh && git show origin/abdulloh:apps/web/BACKENDGA-SOROVLAR.md`.

### Nima qilyapmiz
KALODKA CRM'ga o'xshash CRM'ni noldan quryapmiz. Bu qayta ishlatiladigan shablon: keyingi mijoz uchun kod o'zgarmaydi, faqat sozlamalar o'zgaradi. Avval backend, keyin frontend (dizaynni boshqa dasturchi beradi). Loyiha foydalanuvchining portfoliosi, shuning uchun commitlar batafsil yoziladi.

### Qancha qoldi (10 ta moduldan 5 tasi tayyor)
| Modul | TZ fayli | Holati | Taxminiy vaqt |
|---|---|---|---|
| 0 Asos | 02 | ✅ | — |
| 1 Mijozlar va lidlar | 03 | ✅ | — |
| 2 Suhbatlar (inbox, xabarlar, fayllar) | 04 | ✅ | — |
| 3 Vazifalar va bildirishnomalar | 05 | ✅ | — |
| 4 Sotuv (buyurtma, to'lov, qoldiq, fx) | 06 | ✅ | — |
| 5 Xodimlar (davomat, oylik) | 07 | ⏭ keyingi (parallel) | 50–70 daq |
| 6 Avtomatika (qoidalar, fon ishlari) | 08 | ⏳ | 60–90 daq |
| 7 Analitika, zaxira, import | 09 | ⏭ keyingi (parallel) | 40–60 daq |
| 8 Kuryer, usta, katalog | 10 | ⏭ keyingi (parallel) | 60–80 daq |
| 9 Integratsiyalar | 11 | ⏳ eng oxirida | 5–8 soat |
| Frontend | 12 | Abdulloh, parallel (`FRONTEND.md`) | dizaynga bog'liq |

Yadro (2–8) taxminan 5–7 soat. Meta ilova tekshiruviga (Instagram, WhatsApp) arizani erta topshirish tavsiya qilingan: u 1–4 hafta oladi.

### Har modulda nima qilinadi
1. Quruvchi agentga modul TZ'si, shartnoma (S.3, S.4, S.5, S.6, S.9) va mavjud kod naqshlari beriladi. Agent commit qilmaydi, `tz/` fayllariga tegmaydi.
2. Asosiy sessiya natijani tekshiradi: `pnpm typecheck`, `lint`, `test`, `format:check`. **Test to'plamini kamida 2 marta ishga tushiring:** 2-modulda beqaror test faqat takroriy ishga tushirishda ko'rindi.
   - **Testdan keyin `~/.local/share/azauto/pg.log` dan `deadlock detected` ni qidiring.** Testlar o'tsa ham jurnalda deadlock bo'lishi mumkin (15.12 da shunday topildi).
   - **Qulf qoidasi (tz/04, 33–34-qarorlar):** bitta mijoz qatorlariga yozadigan tranzaksiya avval `lockClient` (`FOR NO KEY UPDATE`) oladi; tartib `Client` → `Deal` → `Conversation`. Keyingi modullar (vazifa, buyurtma) ham shunga amal qiladi.
3. Mazmun bo'yicha alohida commitlar qilinadi: shared → infra → sxema → kod → testlar. Keyin push.
4. Agent kodda TZ'dan chetga chiqqan bo'lsa, modul TZ'si kodga moslashtiriladi.
5. `HOLAT.md` va `docs/sessiyalar/YYYY-MM-DD.md` yangilanadi.
6. Foydalanuvchiga qisqa hisobot beriladi. Keyingi modul u aytgandan keyin boshlanadi.

Oxirgi yangilanish: 14.12.2026

## Hozirgi bosqich
**1-modul kodi tayyor** (188 test, typecheck va lint toza; tezlik: doska p95 42–56 ms, qidiruv 30–43 ms). Kod commit qilinib push bo'ldi.
- Tahrirchi-1 `tz/03-modul-1`ni shartnoma va kodga moslashtirdi (tayyor).
- `recordClientEvent` ochiq servisi qo'shildi: shartnomada bor edi, kodda yo'q edi. Jami 189 test.
- Foydalanuvchiga hisobot berildi. **2-modul kodi foydalanuvchi aytgandan keyin boshlanadi.**

Kod yozishdagi qarorlar (TZ'ga kiritilyapti):
- `ingestLead` qidirishdan oldin advisory lock oladi;
- doska sanoqlari faqat 30 kunlik faol murojaatlar bo'yicha;
- taqsimlashda faqat `UNSORTED` murojaat 1-bosqichga o'tadi;
- `Client.ownerId` bazada FK emas.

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
- 15.12: sherik (Fedora) `dev-services.sh`ga podman yo'lini qo'shdi (`485f4ab`).
- 15.12: 2-modul kodi yozildi (Quruvchi-2). Asosiy sessiya tekshiruvida beqaror test topildi (TRUNCATE va worker deadlock); `pauseWorkers` bilan tuzatildi. 5 ta commit, 256 ta test.
- 15.12: sessiya ko'rib chiqildi. 2-modulda haqiqiy deadlock topildi va tuzatildi (yuborish worker'i ↔ kiruvchi xabar; xabar ikki marta ketishi mumkin edi). `dev-services.sh` `~/.psqlrc` bor kompyuterda Redis'ni yoqmay to'xtab qolardi, tuzatildi. 257 ta test.
- 15.12: 3-modul kodi boshlandi (Quruvchi-3). Foydalanuvchi noutbukni o'chirgani uchun agent to'xtatildi; kod commit qilinmagan holda diskda qoldi.
- 15.12: 3-modul yakunlandi. Tekshiruvchi-3 topgan xatolar tuzatildi (yopiq murojaatda aloqa vazifasi 500 berardi; push `failCount`). 317 ta test 3 marta o'tdi, deadlock yo'q. Tezlik: doska p95 19–29 ms.
- 15.12: frontend Abdullohga ajratildi (`FRONTEND.md`, branch `abdulloh`, faqat `apps/web/`).
- 15.12: 4-modul (Sotuv) yakunlandi: Quruvchi-4 → Tekshiruvchi-4 → Tuzatuvchi-4 (17 ta tuzatish). 429 ta test, deadlock yo'q.
- 14.12: 1-modul bosqichi yopildi: TZ kodga moslashtirildi, `recordClientEvent` qo'shildi, foydalanuvchiga hisobot berildi.
- 14.12: Tozalovchi yakuniy tuzatishlarni qildi (commit `5d3322c`).
- 14.12: Quruvchi-1 1-modul kodini yozdi. U 5 ta commitga bo'linib push qilindi (`54861dd`..`8cc670f`).
- 14.12: hamma Tahrirchi tugadi: shartnomaning S.9 ro'yxatidagi 224 ta o'zgarishning hammasi TZ fayllariga kiritildi.
- 14.12: Shartnomachi tugatdi. Asosiy qarorlar:
  - modul faqat o'zidan oldin qurilgan modullarni chaqiradi; keyingi modullar bilan registr yoki hodisa orqali bog'lanadi;
  - webhook'lar 9-modulning `WebhookIntake`i orqali kiradi;
  - SMS: qachon yuborishni 6-modul, pul limitlarini 9-modul hal qiladi;
  - kurs `fx`ga 4-modul, fayl saqlash `lib/storage`ga (`File` jadvali 2-modulda), vazifa va bildirishnomalar 3-modulga tegishli;
  - yangi ruxsat `clients.block`; mobil do'kon 8-modulda qoladi, standart o'chiq.
