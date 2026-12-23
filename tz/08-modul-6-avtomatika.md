# 6-modul. Avtomatika: vaqt va shart qoidalari, fon ishlari

Modullararo nomlar va imzolar: [13-shartnomalar.md](13-shartnomalar.md). Zid kelsa, shartnoma ustun.

Manba: `../02-lidlar-mijozlar.md` 7-bo'lim (to'liq) va 3.7; `../03-xabarlar-kanallar.md` 3.8, 3.9, 4, 6; `../06-telefoniya-va-boshqalar.md` 4-bo'lim va 2.2; `../05-xodimlar-oylik-vazifalar.md` 6.7, 7.2, 7.3; `../01-umumiy-rollar-sozlamalar.md` 4.3, 4.5.
Umumiy qoidalar: [01-arxitektura.md](01-arxitektura.md). Rollar, ruxsatlar, sozlamalar: [02-modul-0-asos.md](02-modul-0-asos.md). Mijoz, murojaat, bosqich: [03-modul-1-mijozlar-lidlar.md](03-modul-1-mijozlar-lidlar.md).

---

## 6.1. Maqsad va chegara

**Kiradi:**
- qoida dvigateli: qoidalar registri, BullMQ navbatlari va rejalari, qulflar, idempotentlik, `RuleRun` va `RuleFiring` jurnali, batch limitlari, kompaniya vaqt zonasi va ish vaqti, sinov rejimi;
- mijoz yozishmasi holatining proyeksiyasi (`AutomationClientState`): qoidalar xabarlar jadvaliga bormasdan tez tekshirilishi uchun;
- 6.6 dagi hamma qoidalar: AI bosqich o'tkazishi, 15 daqiqa qoidasi, «Qayta aloqa» zanjiri, eski lidlarni yopish (7+2), javob kutayotgan mijoz (vazifa, 15 daqiqalik Telegram, 30 daqiqalik jamlanma), muddatidan o'tgan vazifalar haqida adminga xabar, forma signali, forma SMS, javobsiz qo'ng'iroq, «mijoz raqamini berdi», AI ma'lumot ajratishning vaqt qismi, bosqich avtoxabarlari (`AutoMessageRule` CRUD bilan), kechki avtojavob, eslatma SMS, «buyurtma yetkazildi» SMS (`order_delivered_sms`), davomat eslatmasini ishga tushirish (`attendance_staff_not_started`; shartni 5-modul hisoblaydi);
- 19:30 kun yakuni, ertalabki reja va 10:30 jamoa jamlanmasining **ma'lumot qismi** (nima yig'iladi, qachon, kimga);
- admin uchun qoidalar holati paneli;
- boshqa modullar o'z fon ishlarini shu dvigatelga ulashi uchun `registerRule` (panel va jurnal hammaga bitta).

**Kirmaydi:**
| Narsa | Qayerda |
|---|---|
| Xabar, SMS va Telegram'ni haqiqatda yuborish, kanal tanlash, Meta 24 soat oynasini majburlash, qayta yuborish | 2-modul (`sendSystemMessage`), 9-modul (`sms.sendAutomated` — `lib/sms`; adapterlar), 3-modul (`notify`, `notifyUserExternal`) |
| Vazifa jadvali, birlashtirish («bir mijozga bitta avto vazifa»), kontaktda o'zi yopilishi, 30 kunlik tozalash, «vazifa vaqti keldi» push | 3-modul. Bu modul faqat `upsertAutoTask` va `closeAutoTask`ni chaqiradi |
| Bosqichni o'zgartirish va murojaatni yopishning o'zi | 1-modul servislari (`actor = AI` yoki `SYSTEM`) |
| AI chaqiruvi (ma'lumot ajratish, strategiya matni), ovoz→matn, murabbiy bahosi, cheklarni o'qish | 9-modul (`lib/ai`: `getAiProvider()`) |
| Telegram xabar matnini chizish (render) va botga yuborish | 9-modul. Bu modul faqat kod va ma'lumot (`params`) beradi |
| Javob tezligi statistikasi, kunlik reja raqamlari, jarimalar | 7-modul (analitika), 5-modul (oylik) |
| Davomat va ish boshlash eslatmasining **shartlari** | 5-modul (`attendanceReminders.*`, 5.11). Ularni vaqtida ishga tushiruvchi qoidalar 6-modulda (6.6.20) |
| «Kelmagan xodim» qoidasi | Manbada o'chirilgan. Qilinmaydi (6.16) |

## 6.2. Manbadagi 42 ta fon ishi: qaysi modulga tegishli

Manba: `06-telefoniya-va-boshqalar.md` 4-bo'lim. «Usul» ustunidagi atamalar 6.4.2 da.

| № | Ish | Modul | Bizda qanday |
|---|---|---|---|
| 1 | Javobsiz qo'ng'iroq vazifasi va xabari | **6** | `missed_call` (6.6.11), EVENT |
| 2 | Kutayotgan mijoz eslatmasi (30 daq) | **6** | `awaiting_reply_digest` (6.6.7), SWEEP 2 daq |
| 3 | Avto-vazifa tozalash va birlashtirish | 3 | `upsertAutoTask` ichida birlashtirish; kontaktda yopish `message.sent`/`call.completed` orqali darhol; 30 kunlik tozalash 3-modul ishi |
| 4 | Bosqichni AI o'zi o'tkazishi | **6** | `ai_stage_advance` (6.6.1) |
| 5 | Navbatdan olish («Yangi kelganlar») | 1 | 1.9.3: javob berilganda darhol. Fon ishi kerak emas |
| 6 | Mas'ulsizlarni taqsimlash | 1 | 1.9.5. Bir martalik qism kerak emas (yangi baza) |
| 7 | Ikki marta ochilgan mijozni birlashtirish | — | Kerak emas: dublikat noyob indeks tufayli paydo bo'lmaydi (1.15.3) |
| 8 | AI avto-vazifalar | **6** | `awaiting_reply_task` (6.6.5) va `phone_given` (6.6.12) |
| 9 | AI avtojavob va ma'lumot olish | **6** + 9 | `night_autoreply` (6.6.15), `ai_extract` (6.6.13); AI chaqiruvi 9-modulda |
| 10 | Bosqich avtoxabarlari | **6** | `stage_auto_message` (6.6.14) |
| 11 | Ish nazorati | **6** | `silence_15min`, `awaiting_reply_owner_alert`, `overdue_task_alert`, `stale_lead_close`, `daily_summary` |
| 12 | Forma signali va lid zanjiri | **6** | `form_signal` (6.6.9), `follow_up_chain` (6.6.3) |
| 13 | Forma avtomatik SMS | **6** | `form_sms` (6.6.10) |
| 14 | Facebook lid formalarini tekshirish | 9 | Webhook + zaxira so'rov; natijada `ingestLead` va `form.submitted` |
| 15 | Tasdiqlanmagan xabarlarni qayta yuborish | 2 | Chiquvchi xabarlar navbati (outbox) |
| 16 | Facebook yuborilmaganlarni belgilash | 2 | Kanal adapteri xatosi bilan darhol |
| 17 | «Javob kerak» belgisini o'chirish | 2 | Xodim yozganda darhol. Fon ishi kerak emas |
| 18 | Cheklarni o'qish | 9 | AI |
| 19 | Ovozni matnga o'girish | 9 | |
| 20 | Murabbiy: qo'ng'iroq bahosi | 9 | |
| 21 | Kunlik suhbat hisoboti (har xodimga 19:30) | 9 | Murabbiy hisoboti: 9-modul `registerRule('coach_daily')` bilan ulanadi, vaqtni shu dvigatel beradi |
| 22 | Ertalabki reja | **6** + 7 + 9 | `morning_plan` faqat 6-modulda (6.6.17): ma'lumot 6/7/3-modullardan; 9 faqat `strategy` bo'limini beradi, matnni chizish 9-modulda |
| 23 | Adminga jamoa jamlanmasi | **6** + 5 | `team_digest` (6.6.17): ma'lumot 5-moduldan |
| 24 | Usta/kuryer ishga kelish eslatmasi | — | Loyihaga kirmaydi (6.16, 28-qaror) |
| 25 | Xodimga ish boshlash eslatmasi | **6** + 5 | `attendance_staff_not_started` (6.6.20): 6-modul qoidasi 5-modul shartini chaqiradi |
| 26 | Davomatni avtomatik yopish | 5 | |
| 27 | Vazifa vaqti eslatmasi (push) | 3 | Shu ish `task.due` hodisasini ham chiqaradi (6.6.16 unga tayanadi) |
| 28 | Eslatma SMS (kolodka) | **6** | `reminder_sms` (6.6.16) |
| 29 | Tizim holati tekshiruvi | 9 | |
| 30 | Meta ruxsatlarini tekshirish | 9 | |
| 31 | Instagram tokenini yangilash | 9 | |
| 32 | Ma'lumot tozalash | har modul o'zi | 3: bildirishnomalar; 6: `RuleRun`/`RuleFiring` (6.6.18, `registerCleanupJob({ key: '6.housekeeping', module: 6, everyHours: 24, description })`). Savat 1-modul qoidasi bo'yicha (1.13.5) |
| 33 | Bir martalik tozalashlar | — | Kerak emas: eski ma'lumot yo'q. Import bo'lsa, import skriptida |
| 34 | Brauzerga tarixni kesish | — | Kerak emas: server sahifalaydi (A.5.2) |
| 35 | Zaxira (soatlik) | infratuzilma | `pg_dump` + tashqi saqlash, A.8 |
| 36 | Stansiya jiringlash ro'yxati | 9 | So'rovga javob, fon ishi emas |
| 37 | Telefon ilovasi buyruqlari | 9 | |
| 38 | Katalog mashina nomlarini o'girish | — | Loyihaga kirmaydi (6.16, 28-qaror) |
| 39 | 1C almashinuvi | 9 | Manbada o'chiq |
| 40 | Kanal xabarlari | 2 + 9 | Webhook, darhol |
| 41 | Brauzer yangilanishlari (4 soniya) | — | Kerak emas: Socket.IO (A.1.6) |
| 42 | Sessiya muddati | 0 | 0.6 |

Manbadagi 02-fayl 7.13 dagi bir martalik ishlar va «Kelmagan xodim» qoidasi qilinmaydi (6.16).

## 6.3. Jadvallar va maydonlar

### 6.3.1. `AutomationRule` — qoida holati (har qoidaga bitta qator)
| Maydon | Tur | Ma'nosi |
|---|---|---|
| `key` | string, PK | Qoida kaliti (`silence_15min`…). Registrda bo'lishi shart |
| `enabled` | bool | Yoqilgan. Seed registrdagi standart qiymat bilan to'ldiradi |
| `enabledAt` | timestamptz? | Oxirgi marta o'chiqdan yoqiqqa o'tgan payt. «Faqat yoqilgandan keyingi …» shartlari shunga tayanadi |
| `dryRun` | bool | Quruq rejim: qoida baholaydi va yozadi, lekin hech narsa qilmaydi (6.4.9) |
| `lastRunAt`, `lastRunStatus`, `lastSuccessAt`, `lastAffected` | | Panel uchun (6.7) |
| `lastError`, `lastErrorAt`, `consecutiveFailures` | | Oxirgi xato va ketma-ket xatolar soni |
| `suspendedUntil`, `suspendReason` | | Avtomatik to'xtatish (6.4.10) |
| `updatedById`, `updatedAt`, `version` | | A.5.4 |

Qoidaning **parametrlari** (daqiqalar, oynalar, matnlar) bu jadvalda emas, sozlamalar registrida (6.12). `enabled` alohida jadvalda, chunki u `enabledAt`ni atomik yozishi va dvigatel rejasini darhol o'zgartirishi kerak.

### 6.3.2. `RuleRun` — rejali o'tishlar jurnali
`id`, `ruleKey`, `trigger` (`SCHEDULE` | `MANUAL` | `RECONCILE`), `dryRun`, `startedAt`, `finishedAt`, `status` (`OK` | `PARTIAL` | `FAILED` | `SKIPPED`), `scanned`, `affected`, `skipped`, `failed`, `skipReasons` (Json: `{ reasonCode: soni }`), `error?`, `actorId?` (qo'lda ishga tushirgan admin).
- Faqat SWEEP, DUE_SCAN va CRON o'tishlari yoziladi. Hodisa va kechiktirilgan ishlar har biri alohida `RuleRun` emas: ular `RuleFiring` va `AutomationRule.last*` maydonlariga yoziladi, aks holda jurnal millionlab bo'sh qatorga to'ladi.
- Hech narsa topmagan va xatosiz o'tish (`scanned = 0`) yozilmaydi, faqat `AutomationRule.lastRunAt` yangilanadi.

### 6.3.3. `RuleFiring` — har bir harakat va «allaqachon qilindi» belgisi
| Maydon | Ma'nosi |
|---|---|
| `ruleKey`, `dedupeKey` | **Noyob juftlik.** `dedupeKey` aynan qaysi hodisaga javob berilganini bildiradi (6.4.5) |
| `status` | `DONE` (bajarildi), `SKIPPED` (shu hodisa uchun qat'iy rad), `FAILED`, `DRY_RUN`, `BUFFERED` (jamlanmaga yig'ilmoqda, 6.5.5) |
| `action` | `TASK` / `STAGE` / `CLOSE` / `MESSAGE` / `SMS` / `NOTIFY` / `REPORT` / `EXTRACT` |
| `reason` | `SKIPPED`/`FAILED` sababi kodi (6.14.2) |
| `clientId?`, `dealId?`, `taskId?`, `messageId?`, `step?` | Bog'liq yozuvlar. `step` — jimlik raqami, zanjir qadami |
| `recipientIds` | uuid[]. Kimga xabar ketdi |
| `data` | Json. Qaror uchun kerak bo'lgan qiymatlar (masalan `submittedAt`, `calledWithin5m`) |
| `attempts`, `runId?`, `firedAt`, `updatedAt` | |

### 6.3.4. `AutomationClientState` — mijoz yozishmasi proyeksiyasi (1:1 `Client`)
Qoidalar «oxirgi xabar kimniki», «mijoz qachondan beri kutyapti» kabi savollarni xabarlar jadvalini skanerlamasdan, bitta indeksli so'rov bilan bilishi uchun. 6-modul uni 2-modul va telefoniya hodisalaridan o'zi yangilaydi (6.4.11).

| Maydon | Ma'nosi |
|---|---|
| `clientId` (PK), `segment` | |
| `lastMessageAt`, `lastMessageId`, `lastMessageDirection` (`IN`/`OUT`), `lastMessageAuthor`, `lastMessageFailed` | Eng oxirgi xabar (ichki izohlar hisobga olinmaydi) |
| `lastOutboundAt`, `lastOutboundMessageId` | Bizdan muvaffaqiyatli ketgan oxirgi xabar (xodim, AI, avtoxabar) |
| `lastManualOutboundAt`, `lastManualOutboundMessageId`, `lastManualOutboundUserId` | Xodim **qo'lda** yozgan oxirgi xabar (`author = USER`) |
| `lastInboundAt`, `lastInboundMessageId`, `lastInboundChannel`, `lastInboundAccountId`, `lastInboundKind` (`MESSAGE`/`COMMENT`/`FORM`), `lastInboundCyrillic`, `lastInboundPreview` (120 belgi) | Mijozdan oxirgi xabar |
| `metaInboundAt` | Json `{ INSTAGRAM?, MESSENGER?, WHATSAPP? }`: har Meta kanalida mijoz oxirgi yozgan vaqt (23 soat qoidasi uchun) |
| `awaitingSince`, `awaitingMessageId` | Xodim kontaktidan keyingi **birinchi** javobsiz kiruvchi xabar. Xodim yozsa yoki gaplashsa `null` bo'ladi |
| `lastCallTalkAt` | Oxirgi gaplashilgan qo'ng'iroq (`talkSec > 0`, istalgan yo'nalish) |
| `lastCallAttemptAt` | Xodimning oxirgi chiquvchi qo'ng'iroq urinishi (javob bo'lmasa ham) yoki gaplashilgan kiruvchi |
| `lastStaffContactAt` | `max(lastManualOutboundAt, lastCallTalkAt)` |

`lastMessageAuthor` qiymatlari 2-modul bilan kelishiladi: `CLIENT`, `USER` (xodim qo'lda), `AI` (AI nomidan: avtojavob, yakuniy xabar), `AUTO` (bosqich avtoxabari, forma SMS, eslatma SMS), `PLATFORM` (Instagram'ning o'z avtojavobi), `SYSTEM`.

### 6.3.5. `FollowUpChain` — «Qayta aloqa» zanjiri holati
`id`, `dealId`, `clientId`, `status` (`ACTIVE` | `WAITING` | `STOPPED` | `DONE`), `enteredAt` (bosqichga kirgan payt), `anchorAt` (2 kun hisobi boshlangan payt), `step` (bajarilgan oxirgi qadam 0–2), `nextStepAt`, `waitUntil?`, `currentTaskId?`, `stopReason?`, `createdAt`, `updatedAt`.
- Bir murojaatda bittadan ortiq faol zanjir bo'lmaydi: `UNIQUE (dealId) WHERE status IN ('ACTIVE','WAITING')`.

### 6.3.6. `AutoMessageRule` — bosqich avtoxabari (6.6.14)
| Maydon | Tur | Qoida |
|---|---|---|
| `segment` | `Segment` | |
| `stageId?` | uuid | Voronka bosqichi. `dealStatus` bilan **faqat bittasi** to'ldiriladi |
| `dealStatus?` | `WON` \| `LOST` | «Sotildi» va «Olmadi» uchun |
| `enabled` | bool | Standart `false` |
| `delayHours` | int 0–720 | «Necha soatdan keyin», standart 12; 0 = darhol |
| `maxPerDeal` | int 1–100 | «Bir mijozga necha marta», standart 1 |
| `sendFrom`, `sendTo` | `HH:mm` | Yuborish oralig'i, standart 09:00–19:00. Teng bo'lishi mumkin emas; `sendFrom > sendTo` bo'lsa yarim tundan o'tadi |
| `textUz`, `textRu` | string 0–4096 | Yoqilgan qoidada matnlardan kamida bittasi yoki fayl bo'lishi shart |
| `attachmentFileId?` | uuid | 2-modul fayl xizmatidagi fayl, 2 MB gacha |
| `updatedById`, `createdAt`, `updatedAt`, `version` | | |

Noyoblik: `UNIQUE (segment, stageId) WHERE stageId IS NOT NULL`, `UNIQUE (segment, dealStatus) WHERE dealStatus IS NOT NULL`, `CHECK ((stageId IS NULL) <> (dealStatus IS NULL))`.

## 6.4. Qoida dvigateli

### 6.4.1. Tushunchalar
- **Qoida** (`RuleDefinition`) — kodda yozilgan biznes qoida: shart, harakat, qachon ishga tushishi. Kompaniyaga xos raqam va matnlar sozlamada (A.1.2).
- **Ishga tushish** — qoida biror mijoz yoki murojaat uchun shartni tekshiradi.
- **Harakat** (`RuleFiring`) — shart bajarilganda qilingan bitta ish: vazifa, bosqich, yopish, xabar, SMS, Telegram. Har harakatning `dedupeKey`i bor; bir hodisaga ikkinchi marta harakat qilinmaydi.

### 6.4.2. Ishga tushirish usullari
| Usul | Qanday ishlaydi | Qachon tanlanadi |
|---|---|---|
| `EVENT` | Hodisa tinglovchisi (commit'dan keyin, A.1.8) qoidaga darhol job qo'shadi (kechikish 0) | Sabab bitta aniq hodisa: ariza keldi, qo'ng'iroq o'tkazib yuborildi, raqam qo'shildi |
| `DELAYED` | Hodisa kelganda «N daqiqadan keyin tekshir» job'i qo'yiladi. Job ishga tushganda **shart qaytadan tekshiriladi** (o'sha paytdagi holat bo'yicha) | «X bo'ldi va Y vaqt ichida Z bo'lmadi» turidagi qoidalar, ufq ≤ 24 soat (yoki aniq vaqt belgilangan avtoxabar) |
| `DUE_SCAN` | Holat jadvalida `nextStepAt` bor; har 1 daqiqada indeks bo'yicha faqat vaqti kelgan qatorlar olinadi | Ko'p qadamli, kun bo'yicha, pauza bilan o'zgaradigan jarayonlar (zanjir). Vaqt Redis'da emas, bazada turadi |
| `SWEEP` | Rejali o'tish: indeksli so'rov bilan nomzodlar topiladi | Jamlanmalar (ko'p mijozni bitta xabarga yig'ish), ko'p kunlik ufq, hamda DELAYED qoidalar uchun **zaxira tekshiruv** (`RECONCILE`) |
| `CRON` | Kompaniya vaqt zonasida aniq soatda yoki oynada bir marta | Kunlik hisobotlar, soatlik 7+2 |

**Qaysi qoida qaysi usulda va nega:**
| Qoida | Usul | Asos |
|---|---|---|
| `ai_stage_advance` (narx, mashina) | EVENT | Sabab — aniq xabar yoki mashina qo'shilishi. 2 daqiqa kutish shart emas |
| `ai_stage_advance` (3 kun jim) | SWEEP 10 daq | 3 kunlik ufq. Har xabarga 3 kunlik job Redis'da ortiqcha turadi; indeksli so'rov arzon, 10 daqiqalik aniqlik yetarli |
| `silence_15min` | DELAYED 15 daq + RECONCILE 15 daq | Manbadagi 2 daqiqalik so'rash o'rniga aniq 15-daqiqada ishlaydi |
| `follow_up_chain` | DUE_SCAN 1 daq | Kutish va pauza bilan vaqti o'zgaradi; holat bazada bo'lishi shart |
| `stale_lead_close` | CRON soatlik 10:00–18:00 | Manba: soatda bir marta, oynada. 9 kunlik ufq |
| `awaiting_reply_task` | DELAYED 15 daq + RECONCILE 15 daq + qo'lda | |
| `awaiting_reply_owner_alert` | DELAYED 15 daq | |
| `awaiting_reply_digest` | SWEEP 2 daq (ish vaqtida) | Jamlanma: bir xodimga bir nechta mijoz bitta xabarda |
| `overdue_task_alert` | DELAYED (muddat + 15 daq) + bufer | Har vazifa vaqti aniq ma'lum |
| `form_signal` | EVENT + DELAYED 5/15 daq + CRON 09:00/10:00 | |
| `form_sms` | EVENT | |
| `missed_call` | EVENT (`call.missed`) | RECONCILE yo'q: hodisa BullMQ'da saqlanadi va qayta uriniladi (S.10, 19-qaror) |
| `phone_given` | EVENT | |
| `ai_extract` | DELAYED (chastota cheklovi bilan) | Bir nechta xabar ketma-ket kelsa, bitta AI chaqiruvi |
| `stage_auto_message` | DELAYED (`anchor + delayHours`) + RECONCILE 30 daq | Har murojaatning vaqti aniq hisoblanadi |
| `night_autoreply` | DELAYED (1/2/15 daq) | |
| `reminder_sms` | EVENT (`task.due`) + DELAYED (oynaga) + RECONCILE 10 daq | 3-modul muddat kelganini o'zi aytadi; `task.due` faqat 10 daqiqalik push oynasida chiqadi, worker to'xtasa `listDueAutoTasks` bilan zaxira tekshiriladi (S.10, 21-qaror) |
| `order_delivered_sms` | EVENT (`order.delivered`) | Sabab — bitta aniq hodisa |
| `attendance_staff_not_started` | CRON har 5 daq | Shartni 5-modul hisoblaydi, takrorlamaslik shu dvigatelda (6.6.20) |
| `daily_summary`, `morning_plan`, `team_digest` | CRON oyna | 6.6.17 |
| `housekeeping` | CRON 03:30 | |

**RECONCILE nima uchun:** DELAYED job Redis'da turadi. Redis qayta tiklansa yoki hodisa yo'qolsa, zaxira tekshiruv o'tkazib yuborilgan holatlarni topadi va ularga **o'sha job'ni** qo'yadi. Idempotentlik (6.4.5) tufayli ikki marta ishlamaydi.

### 6.4.3. Navbatlar (BullMQ)
1. **Har qoidaga alohida navbat**: `auto.{ruleKey}`. Sabab: bitta qoidaning to'planib qolgan ishi yoki xatosi boshqasini to'xtatmaydi; har qoidaga o'z tezlik chegarasi (6.4.7) qo'yiladi. Hamma navbatlar `worker` jarayonida (A.1.5).
2. **Rejalar:** har qoidaga bitta `queue.upsertJobScheduler('sched.{ruleKey}', { every } | { pattern, tz })`. `tz` = `company.timezone`. Worker ishga tushganda registrdagi hamma qoida uchun reja yangilanadi; o'chiq qoidaning rejasi olib tashlanadi. `company.timezone` yoki qoida parametri o'zgarsa (`settings.updated`), rejalar qayta yoziladi.
3. **Kechiktirilgan job:** `queue.add(name, data, { jobId, delay })`. `jobId` deterministik: `{ruleKey}.{dedupeKey}` (BullMQ maxsus `jobId` ichida `:` ishlatilmaydi, ajratgich `.`). Bir xil `jobId` hali navbatda bo'lsa, ikkinchisi qo'shilmaydi.
4. **Qayta rejalash:** job ishga tushdi, lekin hozir oyna tashqarisi (masalan ish vaqti emas) → `job.moveToDelayed(keyingiOchilish)` va `DelayedError`. Yangi job yaratilmaydi.
5. **Sozlamalar:** `removeOnComplete: { age: 3600 }`, `removeOnFail: { age: 7 kun }`, `attempts: 5`, `backoff: { type: 'exponential', delay: 10_000 }` (EVENT va DELAYED). Rejali o'tishlarga `attempts: 1`: keyingi o'tish baribir keladi.
6. Redis `appendonly yes` bilan ishlashi shart (kechiktirilgan job'lar yo'qolmasligi uchun). Bu infratuzilma talabi.

### 6.4.4. Qulflar
- **O'tish qulfi (Redis):** SWEEP, DUE_SCAN, CRON va qo'lda ishga tushirish `lock:auto:{ruleKey}` qulfini oladi (`SET NX PX`, qiymat = `runId`, TTL = `max(60 s, 2 × interval)`, har TTL/3 da uzaytiriladi, bo'shatish Lua bilan «faqat o'zimniki bo'lsa»). Band bo'lsa o'tish yozilmaydi; qo'lda ishga tushirishda `409 AUTOMATION_RUN_IN_PROGRESS`.
- **Mijoz qulfi (PostgreSQL):** har harakat tranzaksiyasi boshida `pg_advisory_xact_lock(hashtextextended('auto:' || clientId, 0))`. Shu tufayli ikki qoida (masalan 15 daqiqa va AI bosqich) yoki ikki worker bitta mijozga bir vaqtda tegmaydi. Qulf tranzaksiya bilan birga yechiladi, Redis qulfidagi «TTL tugab qoldi» muammosi yo'q.
- Bir nechta worker nusxasi yonma-yon ishlashi mumkin: navbat ishni taqsimlaydi, qulf va idempotentlik takrorni yo'q qiladi.

### 6.4.5. Idempotentlik: «shu hodisa uchun allaqachon qilindi» qanday saqlanadi
Har harakat `RuleFiring`ga `(ruleKey, dedupeKey)` noyob juftligi bilan yoziladi. **Yozuv harakat bilan bitta tranzaksiyada** bo'ladi (6.4.6), shuning uchun «harakat bo'ldi, yozuv yo'q» yoki teskarisi bo'lmaydi.

`dedupeKey` aynan hodisani bildiradi:
| Qoida | `dedupeKey` | Natija |
|---|---|---|
| `silence_15min` | `{clientId}.{xodimXabariId}` | **Bitta jimlik = xodimning bitta qo'lda yozgan xabaridan keyingi sukunat.** Xodim yana yozsa, yangi xabar → yangi jimlik |
| `awaiting_reply_task` | `{clientId}.{awaitingMessageId}` | Kutish epizodi = birinchi javobsiz kiruvchi xabar. Xodim vazifani qo'lda yopsa ham shu epizodga qayta qo'yilmaydi |
| `awaiting_reply_owner_alert` | `{clientId}.{mahalliySana}` | Har mijoz uchun kuniga bir marta |
| `awaiting_reply_digest` | `{clientId}.{awaitingMessageId}` | Har kutish (xabar) uchun bir marta |
| `ai_stage_advance` | `{dealId}.{maqsadBosqichId}.{stageChangedAt}` | Bir bosqich holatidan bir marta |
| `follow_up_chain` | `{chainId}.{qadam}` | Har qadam bir marta |
| `stale_lead_close` | xabar: `final.{dealId}.{lastInboundMessageId}`; yopish: `close.{dealId}.{finalFiringId}` | Bir jimlik epizodiga bitta yakuniy xabar |
| `form_signal` | `{submissionId}`, `{submissionId}.5m`, `{submissionId}.15m`; kechki: `night.{sana}`, `nightAdmin.{sana}` | |
| `form_sms` | `deal.{dealId}` | **Bir murojaatga bitta SMS** |
| `missed_call` | `{callId}` | |
| `phone_given` | `{clientId}.{e164}` | |
| `overdue_task_alert` | `{taskId}.{dueAt}` | Muddat o'zgarsa, yangi hodisa |
| `stage_auto_message` | `{dealId}.{ruleId}.{anchorAt}` | Bir taymerga bitta xabar |
| `night_autoreply` | `{clientId}.{inboundMessageId}` | 14 soatlik cheklov alohida tekshiriladi |
| `reminder_sms` | `task.{taskId}` | Avtomatik va qo'lda yuborish umumiy |
| `order_delivered_sms` | `order.{orderId}` | Bir buyurtmaga bitta SMS |
| `attendance_staff_not_started` | `{userId}.{mahalliySana}` | Kuniga bir marta |
| `daily_summary`, `team_digest` | `{mahalliySana}` | Kuniga bir marta |
| `morning_plan` | `{userId}.{mahalliySana}` | |

**Sanoq ham shu jadvaldan olinadi.** Masalan 15 daqiqa qoidasidagi «nechanchi jimlik» = shu murojaat bo'yicha `max(lastInboundAt, lastCallTalkAt)` dan keyingi `DONE` harakatlar soni + 1 (6.6.2). Alohida hisoblagich ustuni yo'q, shuning uchun u buzilmaydi.

**`SKIPPED` qachon yoziladi:** faqat shu hodisa uchun qat'iy rad bo'lsa (mijoz javob berdi, bloklangan, limit). Vaqtinchalik sabab (oyna tashqarisi) yozilmaydi, job qayta rejalanadi. SWEEP o'tishlaridagi rad sabablari qator sifatida emas, `RuleRun.skipReasons` sanog'i sifatida yoziladi.

### 6.4.6. Harakat tartibi (`ctx.fire`)
```ts
await ctx.fire(
  { dedupeKey: `${clientId}.${messageId}`, clientId, dealId, action: 'TASK', step },
  async (tx) => {
    const task = await tasks.upsertAutoTask({ ... }, { tx });
    return { taskId: task.id };
  },
);
```
Ichida, bitta tranzaksiyada:
1. Mijoz qulfi (6.4.4).
2. `INSERT INTO "RuleFiring" … ON CONFLICT ("ruleKey","dedupeKey") DO NOTHING RETURNING id`. Qator qaytmasa → allaqachon qilingan, harakat bajarilmaydi (`ALREADY_DONE`).
3. Shart **qulf ichida** yana bir marta tekshiriladi (`guard`): qulf kutilguncha holat o'zgargan bo'lishi mumkin.
4. Harakat: 1-modul va 3-modul servislari, xabar 2-modulning navbatiga (outbox, `sendSystemMessage`), SMS 9-modul `sms.sendAutomated` orqali, Telegram 3-modul navbatiga — hammasi `{ tx }` bilan shu tranzaksiyada.
5. `RuleFiring` natija bilan yangilanadi (`DONE`, `taskId`, `messageId`, `recipientIds`).

**Tashqi yuborish tranzaksiya ichida bo'lmaydi.** 2-modul `sendSystemMessage(…, { tx })` xabarni `QUEUED` holatda yozadi va commit'dan keyin o'zi yuboradi; `idempotencyKey = firing.id`. Provayder rad etsa, `message.failed` hodisasi keladi va 6-modul firing'ni `FAILED` qiladi (sabab bilan). Natija: tranzaksiya bekor bo'lsa, xabar ham ketmaydi; commit bo'lsa, xabar albatta bir marta ketadi.

### 6.4.7. Batch limitlari
Manbadagi biznes limitlari qoida parametrlarida (6.12) turadi va quyidagicha ishlaydi:
| Qoida | Manbada | Bizda |
|---|---|---|
| `awaiting_reply_task` | bir o'tishda 15 ta | Navbat tezligi: `limiter { max: 15, duration: 2 daq }`. Ortgani navbatda kutadi, yo'qolmaydi. Qo'lda ishga tushirishda limit yo'q (manba) |
| `follow_up_chain` | bir o'tishda 25 ta | DUE_SCAN: `LIMIT 25 ORDER BY nextStepAt`. Qolgani keyingi daqiqada |
| `stale_lead_close` | bir o'tishda 30 ta | Bir soatlik o'tishda ko'pi bilan 30 ta yakuniy xabar. Yopish (2 kundan keyin) bu limitga kirmaydi |
| `reminder_sms` | bir yo'la 30 ta | `limiter { max: 30, duration: 10 daq }`. 9-modulning `sms.limits.padReminderPerTick` himoyasi `PER_TICK_LIMIT` qaytarsa — vaqtinchalik sabab, job keyingi oynaga suriladi |
| `form_sms` | kuniga 150 ta | Pul himoyasi limiti 9-modulda (`sms.limits.formLeadDaily`); 6-modul sanamaydi (6.6.10) |
| jamlanmalar | 10 ta mijoz, 2 kishi; adminga xodim bo'yicha 8 ta | Xabar ichidagi qatorlar soni |
| `missed_call` | 3 kishigacha | Qabul qiluvchilar soni |

Texnik sahifa hajmi (biznes limiti emas): SWEEP bir so'rovda 500 tadan oladi, ko'p bo'lsa davom etadi.

### 6.4.8. Vaqt zonasi va ish vaqti
- Hamma hisob `company.timezone`da (A.4.6). Kodda `new Date().getHours()` ishlatilmaydi; faqat 0-modul `lib/time` yordamchilari (S.2.5; `@date-fns/tz` asosida):
  - `isWithin(window, at)` — `window = { start: 'HH:mm', end: 'HH:mm' }`, yarim ochiq `[start, end)`. `start > end` bo'lsa yarim tundan o'tadi (20:00–09:00);
  - `nextOpenAt(window, at)` — oyna ichida bo'lsa `at`, aks holda keyingi ochilish;
  - `nextLocalTime('10:00', at)` — bugungi 10:00 hali kelmagan bo'lsa bugun, aks holda ertaga;
  - `tomorrowAt('10:00', at)`, `localDate(at)` (`YYYY-MM-DD`).
- **Ish vaqti** = `company.workHours` (standart 09:00–20:00; manba: «ish vaqti eslatmalar uchun 09:00–20:00»). Boshqa oynalar (10:00–18:00, 10:00–19:00, 20:00–09:00) har qoidaning o'z parametri.
- «Kechasi → ertasi 10:00» = `nextLocalTime(automation.nextDayDueTime)`. Masalan 02:00 dagi hodisa uchun bugungi 10:00.
- Yozgi vaqtga o'tadigan zonada mavjud bo'lmagan soat oldinga suriladi (kutubxona qoidasi). `Asia/Tashkent`da bu yo'q, lekin shablon boshqa zonaga ham to'g'ri ishlaydi.
- Vaqt manbai `clock.now()` (testda almashtiriladi).

### 6.4.9. Sinov rejimi va quruq ishga tushirish
Ikki daraja:
1. **Tashqariga yuborish rejimi** — `.env`dagi `INTEGRATIONS_MODE=live|sandbox|off` (S.7, egasi 9-modul). Standart: `production`da `live`, boshqa muhitlarda `sandbox`. `sandbox`da kanal adapterlari provayderga bormaydi, xabar `SENT` holatida va `payload.sandbox = true` bilan saqlanadi (`MOCK` holati yo'q; «Maketda yuborildi»), SMS ham shunday (sandbox SMS transporti), `notifyUserExternal` faqat jurnalga yozadi, `getAiProvider()` `FakeAiProvider` qaytaradi (`off`da `null`). Bu tekshiruv **bitta joyda** — yuborish chegarasida, har qoidada emas. Shuning uchun yangi qoida qo'shilsa ham sinov nusxasidan mijozga hech narsa chiqmaydi. Qoidalar sinov nusxasida ham ishlaydi (vazifa, bosqich), `RuleFiring.data.externalMode = 'SANDBOX'` yoziladi.
2. **Qoidaning quruq rejimi** (`AutomationRule.dryRun`) — admin yangi qoidani yoqishdan oldin nima qilishini ko'radi. Shart baholanadi, `RuleFiring` `DRY_RUN` holatida (`dedupeKey` oldiga `dry.` qo'shilib) yoziladi, hech qanday harakat (vazifa, bosqich, xabar) bo'lmaydi. `dry.` prefiksi tufayli keyin yoqilganda haqiqiy harakat to'silmaydi.
3. **Oldindan ko'rish** — `POST /automation/rules/:key/preview`: hozir ishga tushsa kimga nima qilinishini (100 tagacha) qaytaradi, hech narsa yozmaydi.

### 6.4.10. Xatolar, qayta urinish, avtomatik to'xtatish
- Bitta mijozdagi xato butun o'tishni to'xtatmaydi: firing `FAILED` (xato kodi bilan), o'tish `PARTIAL`.
- EVENT/DELAYED job: 5 urinish (6.4.3). Oxirgi urinishdan keyin firing `FAILED`, `reason = GAVE_UP`. Bitta `dedupeKey` cheksiz takrorlanmaydi.
- `AutomationRule.consecutiveFailures` — ketma-ket `FAILED` o'tishlar (yoki 10 daqiqada 20+ muvaffaqiyatsiz job). 3 ga yetsa, holat `ERROR` va `automation.adminAlerts` egalariga CRM bildirishnomasi: `notify({ type: 'AUTOMATION_RULE_FAILING', userIds, data })` (S.4.3; bir qoida uchun 12 soatda bir marta).
- Tashqi bog'liqlik ishlamasa (`AI_PROVIDER_UNAVAILABLE`, `AI_QUOTA_EXHAUSTED`, `SMS_PROVIDER_UNAVAILABLE`) ketma-ket 5 marta — qoida `suspendedUntil = now + 15 daq` bilan to'xtatiladi; keyin o'zi qayta uriniladi. Panelda sababi ko'rinadi.
- Worker `SIGTERM`da `worker.close()` bilan faol ishlarni tugatadi; tugatilmagan job BullMQ tomonidan qaytariladi, idempotentlik takrorni yo'q qiladi.

### 6.4.11. Proyeksiyani yangilash (`AutomationClientState`)
- Tinglovchilar: `message.received`, `message.sent`, `message.failed`, `call.completed`, `conversation.replied`, `client.created`, `client.segment_moved`, `client.merged` (hook). `lastInboundKind` — `message.received.kind` dan; `awaitingSince` `conversation.replied` (`via = MESSAGE | CALL`) bilan ham tozalanadi.
- Yangilash bitta `INSERT … ON CONFLICT (clientId) DO UPDATE`, har maydon faqat **yangiroq vaqt** bilan almashtiriladi (`WHERE excluded.at >= current`). Hodisalar tartibsiz kelsa ham natija to'g'ri.
- `awaitingSince`: kiruvchi xabar kelganda bo'sh bo'lsa shu xabar bilan to'ldiriladi; xodim qo'lda yozsa yoki gaplashsa `null`. AI, avtoxabar va platforma avtojavobi uni **tozalamaydi** (6.16).
- Ichki izohlar va hodisa qatorlari (shikoyat, so'rov) e'tiborga olinmaydi.
- Kechasi har kuni 04:00 da `state_reconcile`: oxirgi 30 kunda faol mijozlar uchun 2-modul `getConversationState(clientIds)` bilan solishtiriladi va farq tuzatiladi (1000 tadan). Yangi o'rnatishda `pnpm automation:rebuild-state` hammasini quradi.
- Redis'da `auto:lastStaffOutbound:{segment}` — segmentda xodim oxirgi marta qo'lda yozgan vaqt (kechki avtojavob uchun, 6.6.15).

### 6.4.12. Qoida ta'rifi (kod)
```ts
export interface RuleDefinition<P> {
  key: RuleKey;
  group: 'LEADS' | 'WORK_CONTROL' | 'LEAD_CONTROL' | 'CLIENT_MESSAGES' | 'SMS' | 'REPORTS' | 'AI' | 'SYSTEM';
  segments: Segment[];                       // qoida qaysi segment mijozlariga tegadi
  defaultEnabled: boolean;
  canDisable?: boolean;                      // housekeeping uchun false
  requires?: ('AI' | 'SMS' | 'MESSAGING_CHANNEL' | 'TELEGRAM_BOT')[];
  params: SettingKey;                        // 6.12 dagi kalit
  listens?: { event: DomainEventName; on(e, ctx: RuleContext<P>): Promise<void> }[];
  schedule?: { every?: number; cron?: string; window?: WindowRef; trigger: 'SCHEDULE' | 'RECONCILE' };
  run?(ctx: RunContext<P>): Promise<void>;           // rejali o'tish
  onJob?(job: RuleJob, ctx: RuleContext<P>): Promise<void>; // EVENT / DELAYED job
  limiter?: { max: number; durationMs: number };
  manualRun?: { unlimited: boolean };
  preview?(ctx: RunContext<P>): Promise<PreviewItem[]>;
}
```
`RuleContext`: `now`, `tz`, `params`, `rule` (`enabled`, `enabledAt`, `dryRun`), `fire()`, `skip(reason)`, `schedule(dedupeKey, at, data)`, `log`. Fayllar: `modules/automation/engine/*` (registr, rejalovchi, runner, qulflar, firing, proyeksiya, bufer) va `modules/automation/rules/{key}.rule.ts` — har qoida alohida faylda, o'z testi bilan.

Boshqa modul o'z fon ishini `registerRule()` bilan qo'shadi (masalan 9-modul `coach_daily`; 5-modul davomat eslatmalari esa 6-modulning o'z qoidalari, 6.6.20). U ham panelda ko'rinadi va shu jurnalga yoziladi.

## 6.5. Umumiy qoidalar

### 6.5.1. Hamma qoidaga tegishli istisnolar
1. **O'chirilgan mijoz** (`deletedAt`) va **yashirin raqamlar kartasi** (`isHiddenNumberBucket`) — hech bir qoida tegmaydi (manba: «avtomatik qoidalar unga tegmaydi»). Hisobotlarda ham sanalmaydi.
2. **Bloklangan mijoz** (`isBlocked`) — hech bir qoida tegmaydi (1.4.1: «avtomatik xabarlar va qoidalar tegmaydi»). Hisobotdagi «javobsizlar» sonida ham yo'q.
3. **Spam murojaat** (`status = SPAM`) — murojaatga bog'liq hech bir qoida tegmaydi.
4. **Pauza** — `Client.pausedUntil > now` **yoki** mijozda muddati kelajakda bo'lgan qo'lda qo'yilgan ochiq vazifa bor (`getClientTaskState(clientId).hasFutureManualTask`). Ikkalasi bitta tushuncha: «kelishilgan aloqa sanasi». Pauza **mijozni bezovta qiladigan** va **lidni oldinga suradigan** qoidalarni to'xtatadi; mijozning o'zi yozganiga javob berishni talab qiladigan qoidalarni to'xtatmaydi.
5. **Segment** — har qoidada aniq (manbada «faqat dona» deyilganlari `RETAIL`).
6. Shartlar har doim **harakat paytidagi holat** bo'yicha tekshiriladi (DELAYED job qo'yilgan paytdagi emas).

### 6.5.2. Istisnolar matritsasi
«yo'q» = qoida qo'llanmaydi; «ha» = qo'llanadi; «kutadi» = pauza tugagach davom etadi.

| Qoida | Optom (`WHOLESALE`) | Bloklangan | Pauza | Yashirin karta | O'chirilgan |
|---|---|---|---|---|---|
| `ai_stage_advance` | yo'q | yo'q | ha (manbada istisno yo'q) | yo'q | yo'q |
| `silence_15min` | yo'q | yo'q | yo'q | yo'q | yo'q |
| `follow_up_chain` | yo'q | yo'q (zanjir to'xtaydi) | kutadi | yo'q | yo'q (to'xtaydi) |
| `stale_lead_close` | yo'q | yo'q | yo'q | yo'q | yo'q |
| `awaiting_reply_task` | yo'q | yo'q | ha | yo'q | yo'q |
| `awaiting_reply_owner_alert` | yo'q | yo'q | ha | yo'q | yo'q |
| `awaiting_reply_digest` | ha (mas'ulsiz → adminlarga) | yo'q | ha | yo'q | yo'q |
| `overdue_task_alert` | — (faqat dona vazifalari) | — | — | — | — |
| `form_signal` | yo'q | yo'q | ha | yo'q | yo'q |
| `form_sms` | yo'q | yo'q | ha | yo'q | yo'q |
| `missed_call` | ha (mas'ulsiz → adminlarga) | yo'q | ha | yo'q | yo'q |
| `phone_given` | ha | yo'q | ha | yo'q | yo'q |
| `ai_extract` | yo'q | yo'q | ha | yo'q | yo'q |
| `stage_auto_message` | ha (o'z qoidalari) | yo'q | yo'q | yo'q | yo'q |
| `night_autoreply` | yo'q | yo'q | ha | yo'q | yo'q |
| `reminder_sms` | ha | yo'q | kutadi | yo'q | yo'q |
| `order_delivered_sms` | ha | yo'q | ha | yo'q | yo'q |
| `attendance_staff_not_started` | — (xodimlar uchun) | — | — | — | — |
| hisobotlar | alohida qator | sanalmaydi | sanaladi | sanalmaydi | sanalmaydi |

### 6.5.3. Qabul qiluvchilarni aniqlash
Kod rolni tekshirmaydi (0.2), faqat ruxsat va ro'yxatlar:
| Nom | Kimlar |
|---|---|
| `OWNER` | `Client.ownerId`, faol bo'lsa |
| `DISTRIBUTION` | 1-modul `getDistributionMembers(segment)` (`receivesLeads = true`, faol), ro'yxat tartibida |
| `DISTRIBUTION_ON_SHIFT` | `DISTRIBUTION` ichidan `shift.filterOnShift(userIds, now)` bo'yicha smenadagilar |
| `SEGMENT_STAFF` | `users.listSegmentStaff(segment)`: segmentga mos roldagi hamma faol xodimlar (0.2.1) |
| `ADMINS` | `users.listActiveWithPermission('automation.adminAlerts')`, `createdAt` tartibida |

Vazifa egasi yo'qotilmasligi uchun «qo'ng'iroq qilish kerak» vazifalarida (javobsiz qo'ng'iroq, raqam berdi, forma) `ownerId` **berilmaydi**: 3-modul `upsertAutoTask` egani `resolveAutoTaskOwner` bilan aniqlaydi — `OWNER` → `RETAIL`: taqsimot a'zolaridan smenadagisi (`shift.filterOnShift`), bo'lmasa birinchi a'zo → `notifications.allClients` egasi (admin; `WHOLESALE` ham shunday). `ADMINS` ro'yxati faqat xabar qabul qiluvchilari uchun, vazifa egasi uchun emas.

### 6.5.4. Ishlatiladigan servislar (chaqiruv shakli)
Nomlar va imzolar S.3 bo'yicha.
- Vazifa: `upsertAutoTask({ clientId, dealId?, kind, dueAt, line: { code, params? }, text?, actorType: 'AI' | 'SYSTEM', dedupeKey?, closeOnlyByCall?, meta?, source: { ruleKey, firingId } }, { tx })` → `{ task, action, skipReason? }`. `kind` — 3-modul registri (S.4.4). `ownerId` faqat «xabar muallifi» kabi aniq holatda beriladi, aks holda 3-modul `resolveAutoTaskOwner`ni chaqiradi (6.5.3). Yopilish (`ANY_CONTACT` / `CALL_ONLY`) va jarima (`penaltyEligible`) xususiyatlari `kind` registrida, chaqiruvda emas; `closeOnlyByCall` faqat `CHAIN_STEP` uchun. 3-modul bir mijozda bitta avto vazifa qoldiradi (qo'ng'iroq vazifasi ustun, keyin eng erta muddat, matnlar qo'shiladi).
- Vazifa yopish: `closeAutoTask({ taskId } | { clientId, kind }, reason, { tx })`.
- Bosqich: `changeDealStage(dealId, { stageId, expectedFromStageId }, actor, { tx })`. `actor = { type: 'AI' | 'SYSTEM', ruleKey, reasonCode, params }`. Natija `STATE_CHANGED` (bosqichni kimdir o'zgartirgan) → harakat `SKIPPED STATE_CHANGED`.
- Yopish: `loseDeal(dealId, { reasonCode: 'NO_ANSWER', commentCode }, actor = SYSTEM, { tx })`.
- Mijozga xabar: `sendSystemMessage({ clientId, authorType: 'AI' | 'AUTO', purpose, target: 'DEFAULT', allowedChannels, windowSafetyHours: 23, text: <mijoz tilidagi matn>, fileId?, idempotencyKey }, { tx })` → `{ status: 'QUEUED', message }` yoki `{ status: 'SKIPPED', reason: 'CLIENT_BLOCKED' | 'CLIENT_DELETED' | 'NO_TARGET' | 'WINDOW_CLOSED' }`. Matn tilini (`Client.locale`) 6-modul tanlaydi.
- SMS: `sms.sendAutomated(kind: 'FORM_LEAD' | 'ORDER_DELIVERED' | 'PAD_REMINDER', { refId, clientId?, phone?, text, purpose }, { tx })` → `{ status: 'QUEUED' | 'SKIPPED', reason?, dispatchId?, messageId? }`. Pul himoyasi limitlari 9-modulda (`sms.limits`), 6-modul faqat «qachon yuborish» shartlarini tekshiradi (S.10, 8-qaror).
- Chatga ichki izoh: `saveSystemMessage(…)` (2.16.2 imzosi, S.3.3).
- Xodimga: `notify({ type, clientId?, dealId?, taskId?, userIds, data, actorId? }, { tx })` — CRM ichida va push (3-modul; turlar S.4.3); `notifyUsersExternal(userIds, { code, params }, { dedupeKey, tx })` (bitta xodimga `notifyUserExternal`) — Telegram bot (3-modul navbati, 9-modul adapter). Matnni 9-modul `code` va `params` bo'yicha xodim tilida chizadi (A.4.10).

### 6.5.5. Jamlanma buferi
Adminlarga «bir nechta hodisa — bitta xabar» kerak bo'lgan joylarda (forma 15 daqiqa, muddatidan o'tgan vazifalar) har hodisa `RuleFiring`ga `BUFFERED` holatda, `recipientIds` bilan yoziladi va `{ruleKey}.flush` job'i 60 soniyaga qo'yiladi (`jobId` daqiqa bo'yicha, takror qo'shilmaydi). Flush: shu qoidaning `BUFFERED` yozuvlarini oladi, qabul qiluvchi bo'yicha guruhlaydi, bitta `notifyUserExternal` yuboradi va yozuvlarni `DONE` qiladi. Bufer bazada bo'lgani uchun worker qayta ishga tushsa ham yo'qolmaydi.

### 6.5.6. AI'ga bog'liqlik
Manbada «AI» deb atalgan qoidalarning ko'pi aslida aniq qoida (regex, vaqt). Ular AI'siz (`getAiProvider()`siz) ishlaydi:
| Qoida | AI kerakmi | AI ulanmagan bo'lsa |
|---|---|---|
| `ai_stage_advance` | Yo'q (regex va kartadagi mashina) | To'liq ishlaydi. Tarixda muallif «AI» (manbadagidek) |
| `awaiting_reply_task` | Yo'q | To'liq ishlaydi |
| `night_autoreply` | Yo'q (tayyor matn, manba 4.2) | To'liq ishlaydi. Chatda muallif «AI» |
| `stale_lead_close` | Yo'q (tayyor matn) | To'liq ishlaydi. Muallif «AI» |
| `ai_extract` | **Ha** (`getAiProvider()?.run('EXTRACT_CLIENT_INFO', …)`) | `getAiProvider()` `null` → holat `INACTIVE`, sabab `AI_NOT_CONNECTED`. Job qo'yilmaydi, xato yozilmaydi |
| `phone_given` | Bilvosita: trigger AI ajratgan raqam | Qoida yoqiq qoladi, lekin trigger kelmaydi. Panelda ogohlantirish |
| `morning_plan` | Strategiya qismi uchun (9-modul, `COACH_MORNING_STRATEGY`) | Strategiya o'rniga sozlamadagi standart maslahatlar (manba 7.3) |

AI chaqiruvi `getAiProvider()?.run('EXTRACT_CLIENT_INFO' | 'STAGE_SIGNALS' | 'COACH_MORNING_STRATEGY', …)` orqali (S.2.10); `null` (ulanmagan yoki `INTEGRATIONS_MODE=off`) → `INACTIVE AI_NOT_CONNECTED`. `isEnabled(task)` natijasi 60 soniya keshlanadi. AI chaqiruvi kvota yoki ulanish xatosi bersa 6.4.10 dagi avtomatik to'xtatish ishlaydi.

## 6.6. Qoidalar

Har qoida: manba, usul, segment va standart holat, shart, harakat, to'xtash, chegaralar, sozlamalar. Istisnolar 6.5.2 da; bu yerda faqat qo'shimchalari.

### 6.6.1. `ai_stage_advance` — AI bosqichni o'zi o'tkazadi
**Manba:** 02 7.1, 03 6.4. **Segment:** `RETAIL`. **Standart:** yoqiq. **Usul:** EVENT (`message.sent` (`authorType = USER`), `client.vehicle_added`, `deal.created`, `deal.accepted`, `deal.stage_changed`, `deal.reopened`) → kechikishsiz job `ai_stage_advance.{dealId}` (bir vaqtda kelgan hodisalar bitta job'ga birlashadi); 3 kunlik qoida uchun SWEEP 10 daq.

**Bosqichlar `StageRole` bo'yicha** (1.3.2), nom bo'yicha emas. Segmentda kerakli `role` bo'lmasa, o'sha kichik qoida ishlamaydi va panelda `STAGE_ROLE_MISSING` ogohlantirishi chiqadi (manbadagi «nomda so'z bo'lmasa jimgina o'chadi» o'rniga).

**Umumiy shartlar:**
1. Murojaat `OPEN` (Saralanmagan, Sotildi, Olmadi, Spam emas).
2. Joriy bosqich `role ≠ FOLLOW_UP` («Qayta aloqa»dagilarga tegilmaydi).
3. `Deal.stageChangedManuallyAt` oxirgi `manualCooldownDays` (3) kun ichida bo'lmasin.
4. **Faqat oldinga:** maqsad bosqich `position` > joriy bosqich `position`.
5. Faqat `deal.createdAt`dan keyingi xabarlar hisobga olinadi.

**Kichik qoidalar (tartib bilan, birinchi mosi qo'llanadi):**
| № | Shart | Maqsad `role` | Sabab kodi (tarixda) |
|---|---|---|---|
| 1 | Oxirgi xabar bizniki (`lastMessageDirection = OUT`, xato emas), `silentDays` (3) kundan eski, undan keyin mijoz yozmagan | `FOLLOW_UP` | `ai.no_reply_3d` «3 kundan beri mijoz javob bermadi» |
| 2 | Xodim (`author = USER`, avtomatik emas) `deal.createdAt`dan keyin narx yozgan | `PRICE_GIVEN` | `ai.price_given` |
| 3 | Mijoz kartasida kamida bitta mashina modeli bor | `INTERESTED` | `ai.vehicle_detected { model }` «mashina aniqlandi: model» |

**Narxni aniqlash** (`packages/shared/automation/price.ts`, unit testlar bilan):
```ts
const NUM = String.raw`\d{1,3}(?:[  .,]\d{3})+|\d{3,}`;   // kamida 3 raqam, ming ajratgichlari bilan
const CUR = currencyWords.map(escapeRegExp).join('|');           // sozlamadan
export const PRICE_RE = new RegExp(
  String.raw`(?<![\d])(?:${NUM})\s*(?:${CUR})(?![\p{L}])` +      // 450 000 so'm, 1.200.000 сум, 250 ming, 120$
  String.raw`|\bnarx\p{L}*\s*:\s*\d` +                            // narxi: 350 000
  String.raw`|(?:цена|стоимость)\p{L}*\s*:\s*\d`,                 // цена: 400
  'iu');
```
`currencyWords` standarti: `so'm, soʻm, so‘m, so’m, som, сум, ming, минг, тыс, $, у.е.` (manbadagi ro'yxat va apostrof turlari). «45 so'm» (2 raqam), «2019 yil», telefon raqami narx emas.

**Harakat:** `changeDealStage(… , actor = { type: 'AI', reasonCode })`. 1-modul `stageChangedManuallyAt`ni o'zgartirmaydi. Yangi bosqichning avtoxabar hisobi o'zi noldan boshlanadi (6.6.14 `stageChangedAt` bo'yicha sanaydi).
**Dedupe:** `{dealId}.{maqsadStageId}.{stageChangedAt}`.

### 6.6.2. `silence_15min` — 15 daqiqa qoidasi
**Manba:** 02 7.2, 03 6.3, 05 6.7. **Segment:** `RETAIL`. **Standart:** yoqiq. **Usul:** DELAYED + RECONCILE 15 daq.

**Rejalash:** `message.sent` — `authorType = USER`, mijoz `RETAIL` (`message.sent` birinchi `SENT`da chiqadi, xato holati kirmaydi). Job `silence_15min.{messageId}`, vaqti `message.at + minutes` (15).

**Shart (job ishga tushganda):**
1. Hozir ish vaqti (`company.workHours`). Aks holda job keyingi ish boshlanishiga suriladi.
2. Xabar `lookbackDays` (3) kundan eski emas va `message.at ≥ rule.enabledAt` («funksiya yoqilgan paytdan keyin»).
3. Bu xabar hali mijozga xodimning **oxirgi qo'lda yozgan** xabari (`lastManualOutboundMessageId = messageId`). Yangiroq xabar bo'lsa, unga o'z job'i bor → `SKIPPED SUPERSEDED`.
4. Xabardan keyin mijoz yozmagan (`lastInboundAt < message.at`) va gaplashilmagan (`lastCallTalkAt < message.at`) → aks holda `SKIPPED REPLIED`. Oradagi avtoxabar yoki AI xabari ahamiyatsiz.
5. Mijozning eng yangi faol murojaati `OPEN` (Saralanmagan emas).
6. Pauza yo'q (6.5.1-4) → aks holda `SKIPPED PAUSED`.

**Jimlik raqami** `n` = shu murojaatda `firedAt > max(lastInboundAt, lastCallTalkAt, deal.createdAt)` bo'lgan `DONE` harakatlar soni + 1. Mijoz yozsa yoki gaplashilsa hisob o'zi noldan boshlanadi.

**Tartib** murojaat bo'yicha tanlanadi: `follow_up_chain` yoqiq va `deal.createdAt ≥ follow_up_chain.enabledAt` bo'lsa **yangi**, aks holda **eski** (manba: «faqat yoqilgan kundan keyingi lidlarga»).

| `n` | Eski tartib (standart) | Yangi tartib (lid zanjiri) |
|---|---|---|
| 1 | Vazifa `task.auto.silence_1` «⏰ Mijoz 15 daqiqa javob bermadi — taklif bilan yana yozing», muddat — hozir | Vazifa `task.auto.silence_1_chain` «… taklif bilan yana yozing (2/3)», muddat — hozir |
| 2 | Murojaat `FOLLOW_UP` bosqichiga (`actor SYSTEM`, `silence.second`) + vazifa `task.auto.silence_2` «🔁 Qayta aloqa — mijoz 2 marta javob bermadi. 3-marta yozing», muddat — `tomorrowAt(nextDayDueTime)` | Vazifa `task.auto.silence_2_chain` «⏰ Mijoz yana javob bermadi — 3-marta yozing (3/3)», muddat — hozir |
| 3 | Vazifa `task.auto.silence_3` «❌ Mijoz 3 marta javob bermadi — «Sotilmadi»ga o'tkazing (sababini tanlang)», muddat — hozir, `action: 'MARK_LOST'` (vazifa kartasida «❌ Sotilmadi» tugmasi) | Murojaat `FOLLOW_UP`ga, vazifasiz → zanjir boshlanadi (6.6.3). Allaqachon `FOLLOW_UP`da bo'lsa, zanjir to'g'ridan qayta boshlanadi |
| ≥ 4 | `n = 3` bilan bir xil | `SKIPPED CHAIN_ACTIVE` |

- Vazifa turi (S.4.4): `n = 1` → `SILENCE_1`, `n = 2` → `SILENCE_2`, `n = 3` → `SILENCE_3` (jadvaldagi `task.auto.*` — `line.code`; ikkala tartibda ham shu `kind`lar). Egasi: `ownerId` — `OWNER`, bo'lmasa xabar muallifi (`lastManualOutboundUserId`). Yopilish (`ANY_CONTACT`) va jarimasizlik (`penaltyEligible = false`) registrda (05 5.3).
- `FOLLOW_UP` roli segmentda yo'q bo'lsa: bosqich o'zgarmaydi, faqat vazifa qo'yiladi, panelda `STAGE_ROLE_MISSING`.
- Yaratilgan vazifa uchun `overdue_task_alert` job'i qo'yiladi (6.6.8).

**RECONCILE (15 daq):** `segment = RETAIL`, `lastManualOutboundAt` `[now − 3 kun, now − 15 daq]` oralig'ida, undan keyin kiruvchi va suhbat yo'q, shu xabar uchun firing yo'q → job qo'yiladi.
**Dedupe:** `{clientId}.{messageId}`.

### 6.6.3. `follow_up_chain` — «Qayta aloqa» zanjiri (2 kun) — «Lid zanjiri»
**Manba:** 02 7.3, 06 2.2, 01 4.19. **Segment:** `RETAIL`. **Standart:** o'chiq. Bu qoidaning `enabled`i Sozlamalardagi «Lid zanjiri» almashtirgichi; u 15 daqiqa qoidasining tartibini ham tanlaydi. **Usul:** DUE_SCAN 1 daq (`FollowUpChain.nextStepAt`).

**Boshlanishi:** `deal.stage_changed`da yangi bosqich `role = FOLLOW_UP` (kim o'tkazgani muhim emas: xodim, AI, 15 daqiqa qoidasi), qoida yoqiq va `deal.createdAt ≥ enabledAt`. `FollowUpChain` yaratiladi: `enteredAt = stageChangedAt`, `anchorAt = enteredAt`, `step = 0`, `nextStepAt = birinchiQadam(anchorAt)`. Oldingi faol zanjir bo'lsa `STOPPED (REENTERED)`.
- `birinchiQadam(t)`: `t` mahalliy `stepTime` (10:00) dan oldin bo'lsa — o'sha kuni 10:00, aks holda ertasi 10:00. Keyingi qadamlar: oldingi qadam kunining ertasi `stepTime`.

**Qadamlar** (DUE_SCAN: `status = ACTIVE AND nextStepAt ≤ now`, `LIMIT batchSize (25)`):
| Qadam | Harakat |
|---|---|
| 1 | Vazifa `task.auto.follow_up_1` «🔁 Qayta aloqa 1/2 — mijozga yozing». Mijozda telefon bo'lsa `task.auto.follow_up_1_call` «… yozing va qo'ng'iroq qiling» va `closeOnlyByCall: true` (faqat suhbat yopadi), aks holda registrdagi `ANY_CONTACT`. Vazifa turi `CHAIN_STEP`. Muddat — hozir |
| 2 | Oldingi qadam vazifasi `closeAutoTask({ taskId }, 'CHAIN_NEXT_STEP')`, yangi vazifa `follow_up_2` / `follow_up_2_call` «🔁 Qayta aloqa 2/2 …» |
| 3 | Murojaat hali `OPEN` va `FOLLOW_UP`da bo'lsa → `loseDeal(NO_ANSWER, commentCode: 'auto_follow_up_2d')` «Javob bermadi (avto, Qayta aloqa 2 kun)», tarix «Sotilmadi (avto: Qayta aloqa 2 kun javobsiz)». Vazifa yopiladi, zanjir `DONE` |

Har qadamdan oldin **kutish** tekshiriladi: mijozda kelajak muddatli qo'lda vazifa, `pausedUntil > now`, yoki xodim zanjir vazifasining sanasini o'zgartirgan (`task.updated`, `changes.dueAt`, `byUser = true`). Bo'lsa: `status = WAITING`, `waitUntil` = shulardan eng kechi, `nextStepAt = waitUntil`. Kutish tugagach: `step = 0`, `anchorAt = waitUntil`, `nextStepAt = birinchiQadam(anchorAt)`, `status = ACTIVE` (manba: «kelishuv tugagach — 2 kun o'sha paytdan qaytadan»).

**To'xtash** (`STOPPED`, ochiq qadam vazifasi `closeAutoTask({ taskId }, 'CHAIN_STOPPED')`, murojaat yopilgan bo'lsa `'DEAL_CLOSED'`; sabab `FollowUpChain.stopReason`da):
- mijoz yozdi (`message.received`) yoki gaplashildi (`call.completed`, `talkSec > 0`) → `CLIENT_RESPONDED`;
- murojaat `FOLLOW_UP`dan chiqdi yoki yopildi (`deal.stage_changed`, `deal.closed`) → `LEFT_STAGE`;
- mijoz bloklandi, o'chirildi, Optomga o'tdi → `CLIENT_EXCLUDED`;
- qoida o'chirildi → faol zanjirlar `RULE_DISABLED`.
Qayta kirsa — yangi zanjir.

**Chegaralar:** bir kunda bitta qadam (jadvaldan kelib chiqadi), bir o'tishda 25 ta. Vazifalar jarimasiz (`CHAIN_STEP`: `penaltyEligible = false`).
**Dedupe:** `{chainId}.{qadam}`.

### 6.6.4. `stale_lead_close` — eski lidlarni yopish (7 + 2 kun)
**Manba:** 02 7.4, 03 3.9. **Segment:** `RETAIL`. **Standart:** yoqiq. **Usul:** CRON har soat `window` (10:00–18:00) ichida.

**A. Yakuniy xabar** (bir o'tishda ko'pi bilan `batchSize` 30 ta, eng eskisidan):
1. Murojaat `OPEN` (Saralanmagan emas).
2. Mijoz bilan oxirgi xabar bizniki (`lastMessageDirection = OUT`) va `lastMessageAt < now − silentDays (7)`.
3. Suhbat kanali (`lastInboundChannel`) `channels` ichida (standart Telegram, Telegram Business, Instagram, WhatsApp, Messenger) va `lastInboundKind ≠ COMMENT`.
4. Shu jimlik epizodiga yakuniy xabar hali yo'q (dedupe).
5. Pauza yo'q (6.5.1-4).

Harakat: `sendSystemMessage({ authorType: 'AI', purpose: 'STALE_LEAD_FINAL', target: 'DEFAULT', allowedChannels: channels, windowSafetyHours: 23, text: finalMessage, idempotencyKey })`. Til: `lastInboundCyrillic = true` bo'lsa ruscha, aks holda o'zbekcha (manba: «mijozning oxirgi xabari kirillchada bo'lsa — ruscha»). Standart matn: «Assalomu alaykum! Siz so'ragan ehtiyot qism hali kerakmi? Kerak bo'lsa, shu yerga yozing — darhol yordam beramiz. 🙂».
- Meta kanalida mijoz 23 soatdan beri yozmagan bo'lsa (`windowSafetyHours: 23`), 2-modul `{ status: 'SKIPPED', reason: 'WINDOW_CLOSED' }` qaytaradi. Firing `DONE`, `data.notice = 'WINDOW_CLOSED'` bilan yoziladi va B-qadam baribir ishlaydi: maqsad — eski lidni yopish, xabar esa xushmuomalalik (manbada ham xabar xato bilan qoladi va 2 kun hisobi davom etadi).

**B. Yopish:** A-qadam firing'i `firedAt < now − closeAfterDays (2)`, undan keyin mijoz yozmagan va gaplashilmagan, murojaat hali o'sha va `OPEN` → `loseDeal(NO_ANSWER, commentCode: 'auto_9d')` «Javob bermadi (avto, 9 kun)». B uchun limit yo'q (texnik sahifa 500).

**Dedupe:** A — `final.{dealId}.{lastInboundMessageId | 'none'}`, B — `close.{dealId}.{finalFiringId}`.

### 6.6.5. `awaiting_reply_task` — «Mijoz javob kutyapti» vazifasi (AI vazifa)
**Manba:** 02 7.5, 03 6.1, 05 6.7. **Segment:** `RETAIL`. **Standart:** yoqiq (Sozlamalardagi «AI vazifa qo'yishni yoqish»). **Usul:** DELAYED `awaitingSince + taskAfterMinutes (15)` + RECONCILE 15 daq + qo'lda.

**Rejalash:** `message.received`, va bu xabar `awaitingMessageId` bo'ldi (ya'ni kutish epizodining birinchi xabari). Job `awaiting_reply_task.{clientId}.{awaitingMessageId}`.

**Shart:**
1. `awaitingMessageId` hali shu (xodim yozmagan va gaplashmagan) → aks holda `SKIPPED REPLIED`.
2. Mijozning faol murojaati `OPEN` yoki `UNSORTED`, mijozda mas'ul bor (mas'ulsizlar «Yangi kelganlar» navbatida; ular 30 daqiqalik jamlanmada).
3. Mijozda boshqa ochiq vazifa yo'q (`getClientTaskState(clientId).hasOpenTask`, istalgan tur) → aks holda `SKIPPED HAS_OPEN_TASK`.
4. Shu epizod uchun vazifa hali qo'yilmagan (dedupe) — xodim vazifani qo'lda yopgan bo'lsa ham qayta qo'yilmaydi.

**Harakat:** vazifa `kind = AWAITING_REPLY`, `line.code = task.auto.awaiting_reply` «💬 Mijoz yozgan va javob kutyapti — javob bering», egasi `OWNER`, muddat: ish vaqtida — hozir, aks holda `nextLocalTime(nextDayDueTime)` (10:00). Yopilish (`ANY_CONTACT`) va jarimasizlik registrda. `overdue_task_alert` job'i qo'yiladi. Vazifa bilan birga `notify({ type: 'NO_REPLY', userIds: [owner], clientId, taskId, data })` (S.4.3).

**Javob nima:** faqat xodimning qo'lda yozgan xabari yoki gaplashilgan qo'ng'iroq. Kechki avtojavob va avtoxabar javob hisoblanmaydi (6.16).
**Chegaralar:** `limiter 15 / 2 daq`. Admin «AI hozir vazifa qo'ysin» bosganda (`POST /automation/rules/awaiting_reply_task/run`) — RECONCILE so'rovi limitsiz, darhol bajariladi.

### 6.6.6. `awaiting_reply_owner_alert` — mas'ulga 15 daqiqalik Telegram
**Manba:** 02 7.5, 05 7.2. **Segment:** `RETAIL`. **Standart:** yoqiq. **Usul:** DELAYED `awaitingSince + ownerAlertAfterMinutes (15)`.

**Shart:** hozir ish vaqti (aks holda ish boshlanishiga suriladi); kutish davom etmoqda va `awaitingSince ≥ now − ownerAlertMaxAgeHours (24)` (aks holda `SKIPPED EXPIRED`); mas'ul bor; murojaat `OPEN`/`UNSORTED`; bugun shu mijoz uchun hali yuborilmagan.
**Harakat:** `notifyUserExternal(owner, { code: 'automation.awaiting_reply_owner', params: { clientId, clientName, minutes, channel, preview } }, { dedupeKey })` — «⏰ Ism N daqiqadan beri javob kutyapti (kanal): «xabar…» Iltimos, hoziroq javob bering.»
**Dedupe:** `{clientId}.{mahalliySana}` — har mijoz uchun kuniga bir marta.

### 6.6.7. `awaiting_reply_digest` — 30 daqiqalik jamlanma
**Manba:** 02 7.5, 05 7.2, 06 №2. **Segment:** ikkalasi. **Standart:** yoqiq. **Usul:** SWEEP har 2 daq, faqat ish vaqtida.

**Nomzodlar:** `awaitingSince` `[now − digestMaxAgeHours (12), now − digestAfterMinutes (30)]` oralig'ida, murojaat `OPEN`/`UNSORTED`, shu `awaitingMessageId` uchun hali xabar berilmagan.
**Qabul qiluvchilar:** `OWNER`; mas'ulsiz `RETAIL` → `DISTRIBUTION_ON_SHIFT`dan birinchi `digestMaxRecipients` (2) kishi, smenada hech kim bo'lmasa `DISTRIBUTION`ning birinchi 2 tasi; mas'ulsiz `WHOLESALE` → `ADMINS`ning birinchi 2 tasi.
**Harakat:** har nomzodga firing (`DONE`, `recipientIds`), keyin har qabul qiluvchiga bitta `notifyUserExternal(userId, { code: 'automation.awaiting_reply_digest', params: { items: [{ clientId, name, waitingMinutes, channel }] (≤ 10), more } })` — «⏳ Javob kutayotgan mijozlar: • ism — N daqiqa/soat (kanal)… yana N ta».
**Dedupe:** `{clientId}.{awaitingMessageId}` — har kutish uchun bir marta.

### 6.6.8. `overdue_task_alert` — adminga «15 daqiqada bajarilmagan vazifalar»
**Manba:** 02 7.2, 03 6.3, 05 6.7. **Segment:** `RETAIL`. **Standart:** yoqiq. **Usul:** DELAYED + bufer (6.5.5).

**Rejalash:** 6-modul `silence_15min` yoki `awaiting_reply_task` vazifasini yaratganda job `overdue_task_alert.{taskId}.{dueAt}` `dueAt + afterMinutes (15)` ga qo'yiladi. `task.updated` (`changes.dueAt`) kelsa, yangi muddat uchun yangi job.
**Shart:** vazifa hali ochiq va muddati o'zgarmagan (`getTask`); hozir ish vaqti (aks holda ish boshlanishiga suriladi).
**Harakat:** firing `BUFFERED`, `recipientIds = ADMINS`, `data: { ownerId, ownerName, clientId, clientName, titleCode, dueAt }`. Flush adminga bitta xabar: `automation.overdue_tasks_admin` «⚠️ 15 daqiqada bajarilmagan vazifalar», xodim bo'yicha guruhlangan, har xodimdan `perEmployeeMax` (8) tagacha.
**Dedupe:** `{taskId}.{dueAt}` — har vazifa (muddat) uchun bir marta.

### 6.6.9. `form_signal` — forma arizasi signali
**Manba:** 02 7.6, 06 2.2, 03 6.5, 01 4.19. **Segment:** `RETAIL`. **Standart:** o'chiq. **Usul:** EVENT `form.submitted` + DELAYED 5 va 15 daq + CRON.

**Shart** (birinchi buzilgani — `SKIPPED` sababi):
`submittedAt < enabledAt` → `BEFORE_ENABLED`; `form.submitted.leadSourceType = MOBILE_APP` → `MOBILE_APP`; mijoz optom → `WHOLESALE`; bloklangan → `CLIENT_BLOCKED`; telefon yo'q → `NO_PHONE`; `now − submittedAt > staleMinutes (30)` → `STALE_SUBMISSION` (kechikkan reklama lidi); shu mijozga `cooldownHours` (24) ichida signal ketgan → `COOLDOWN`.

**Darhol:**
1. Vazifa `kind = FORM_SIGNAL`, `line.code = task.auto.form_call` «📞 Forma arizasi — 5 daqiqa ichida qo'ng'iroq qiling». `ownerId` berilmaydi (`resolveAutoTaskOwner`, 6.5.3). Muddat: ish vaqtida `now + callWithinMinutes (5)`, kechasi `nextOpenAt(company.workHours)` (ertasi 09:00). Yopilish (faqat qo'ng'iroq) va jarimasizlik registrda.
2. CRM ichidagi bildirishnoma va kuchli ovoz bu qoidadan **chiqmaydi**: 3-modul `form.submitted` ga `FORM_SUBMITTED` (ovoz `form`) beradi (S.10, 17-qaror).
3. Ish vaqtida: `notifyUsersExternal(recipients, { code: 'automation.form_signal', params })` «📝 Yangi forma arizasi: ism · mashina 👉 5 daqiqa ichida qo'ng'iroq qiling». `recipients` = `OWNER`; mas'ulsiz → `SEGMENT_STAFF` ichidan smenadagilar, hech kim bo'lmasa hamma `SEGMENT_STAFF`.
4. Kechasi: Telegram yo'q; firing `data.night = true`.

**+5 daqiqa** (faqat kunduzgi ariza): `submittedAt`dan keyin qo'ng'iroq urinishi yo'q (`lastCallAttemptAt` va `lastCallTalkAt` `< submittedAt`) → o'sha qabul qiluvchilarga bir marta `automation.form_signal_5min` «⏰ 5 daqiqa o'tdi — hali qo'ng'iroq qilinmadi». Firing `data.calledWithin5m` (hisobot uchun) har holda yoziladi.
**+15 daqiqa:** hali urinish yo'q → bufer (6.5.5) orqali `ADMINS`ga jamlangan `automation.form_signal_admin_15` «⚠️ Forma arizasiga qo'ng'iroq qilinmadi (15 daqiqa)».
**CRON ish boshlanishida (09:00):** kechasi kelgan arizalar → har qabul qiluvchiga bitta `automation.form_night_digest` «🌅 Kechki forma arizalari: N ta — birinchi ish qo'ng'iroq».
**CRON `nightAdminAlertTime` (10:00):** kechki arizalardan hali urinish bo'lmaganlari → `ADMINS`ga `automation.form_night_admin`.
**Hisobot:** 19:30 ga forma arizalari soni, qo'ng'iroq qilingani, 5 daqiqada qilingani (6.6.17).
Telegram'ni ulamagan xodimlar ro'yxati (Sozlamalarda ko'rsatiladi) 9-modulda; ular faqat CRM ichidagi signalni oladi.

### 6.6.10. `form_sms` — forma arizasiga avtomatik SMS
**Manba:** 02 3.7, 03 3.6-3. **Segment:** `RETAIL`. **Standart:** o'chiq. **Usul:** EVENT `form.submitted`.

Qaror ikkiga bo'lingan (S.10, 8-qaror): «qachon yuborish» biznes shartlari shu qoidada (6-modul), pul himoyasi limitlari (bir murojaatga bitta, bir telefonga 24 soat, kunlik 150) 9-modul `sms.sendAutomated` ichida.

**6-modul tekshiradi** (tartib bilan; har sabab `SKIPPED` firing bo'lib yoziladi va kunlik sanoqda ko'rinadi):
| Kod | Holat |
|---|---|
| `BEFORE_ENABLED` | `submittedAt < enabledAt` |
| `CLIENT_BLOCKED`, `CLIENT_DELETED` | |
| `WHOLESALE` | Optom mijoz |
| `MOBILE_APP` | `form.submitted.leadSourceType = MOBILE_APP` |
| `STALE_SUBMISSION` | Ariza `staleMinutes` (30) daqiqadan eski |
| `NO_PHONE`, `INVALID_PHONE` | Telefon yo'q yoki O'zbekiston mobil raqami emas (`+998` + 9 raqam) |

**Harakat:** `sms.sendAutomated('FORM_LEAD', { refId: dealId, clientId, phone, purpose: 'FORM_SMS', text })`. Matn: `submittedAt` `nightAutoReply.window` (standart 20:00–09:00) ichida bo'lsa `sms.templates.formNight`, aks holda `sms.templates.formDay`. Matnlar SMS xizmatida tasdiqlangan shablonga aynan teng bo'lishi kerak, shuning uchun sozlamada saqlanadi va 9-modul tasdiqlangan shablonlar ro'yxati bilan solishtiradi. Chatda «SMS (forma)» belgisi bilan chiqadi (2-modul, `purpose = 'FORM_SMS'`). Bu SMS javob kechikishi jarimasida **javob hisoblanmaydi** (05 5.2), 5-modul `purpose` bo'yicha ajratadi.

**9-modul natijasi** (`SKIPPED` bo'lsa, sabab firing'ga shunday yoziladi):
| Kod | `sms.sendAutomated` sababi |
|---|---|
| `SMS_NOT_CONNECTED` | `NOT_CONNECTED` — SMS xizmati ulanmagan |
| `ALREADY_SENT_DEAL` | `ALREADY_SENT` — shu murojaatga allaqachon yuborilgan |
| `PHONE_COOLDOWN` | `PHONE_24H` — shu telefonga `sms.limits.formLeadPerPhoneHours` (24) soat ichida forma SMS ketgan |
| `DAILY_LIMIT` | `DAILY_LIMIT` — kunlik limit (`sms.limits.formLeadDaily`, 150) tugagan. Bunda chatga ichki izoh `automation.form_sms_limit` «Forma SMS yuborilmadi: limit tugadi» ni **6-modul** yozadi (`saveSystemMessage`); 9-modul yozmaydi (S.10, 10-qaror) |
| `PROVIDER_REJECTED` | Xizmat rad etdi (`message.failed` orqali keyin yoziladi) |

6-modul limitlarni o'zi sanamaydi (`pg_advisory_xact_lock` sanog'i yo'q). Provayder rad etsa firing `FAILED` bo'ladi.
**Statistika:** `GET /automation/rules/form_sms/stats?date=` — sabab bo'yicha bugungi sonlar (Sozlamalarda), `RuleFiring`dan.
**Dedupe:** `deal.{dealId}`.

### 6.6.11. `missed_call` — javobsiz qo'ng'iroq
**Manba:** 02 7.7, 06 1.4, 03 6.6, 05 6.7. **Segment:** ikkalasi. **Standart:** yoqiq. **Usul:** EVENT `call.missed` (9-modul; payload `{ callId, clientId, segment, phone, line, at }`). Zaxira tekshiruv (RECONCILE) va `lookbackHours` yo'q: hodisa BullMQ'da saqlanadi va qayta uriniladi, 6-modul 9-modul jadvalini o'qimaydi (S.10, 19-qaror).

**Shart:** qo'ng'iroqdan keyin shu mijoz bilan gaplashilmagan (`lastCallTalkAt < at`) → aks holda `SKIPPED CALLED_BACK`; optom liniyasiga qo'ng'iroq qilgan dona mijoz bo'lsa (`line` mijoz `segment`iga mos emas) — `SKIPPED OTHER_SEGMENT_LINE` (manba: «faqat tarixga yoziladi»).
**Harakat:**
1. Vazifa `kind = CALL_MISSED`, `line.code = task.auto.missed_call` «Javobsiz qo'ng'iroq — qayta qo'ng'iroq qiling», muddat — hozir, `ownerId` berilmaydi (`resolveAutoTaskOwner`, 6.5.3: `RETAIL` mas'ulsiz — smenadagi taqsimot a'zosi, `WHOLESALE` — admin). Registrda: faqat gaplashilgan qo'ng'iroq yopadi (`CALL_ONLY`), **`penaltyEligible = true`** (manba 05 5.3: bu vazifaga jarima bor).
2. Telegram `automation.missed_call` «📞❗ Javobsiz qo'ng'iroq: ism (raqam) — vaqt. Iltimos, qayta qo'ng'iroq qiling. Vazifa qo'yildi, gaplashsangiz o'zi yopiladi.» — `notifyUsersExternal(recipients, …)`: `OWNER`; mas'ulsiz `RETAIL` → `DISTRIBUTION`; `WHOLESALE` → `ADMINS`; ko'pi bilan `maxRecipients` (3) kishi.
- «Javob kerak» belgisi va «Javobsiz qo'ng'iroq — qayta telefon qiling» bildirishnomasi (`MISSED_CALL`, sanog'i bilan) 3-modul ishi (`call.missed` tinglovchisi), bu qoida emas.
- Har javobsiz qo'ng'iroq uchun Telegram alohida (manba: «har javobsiz kiruvchi qo'ng'iroq»), vazifa esa mijozga bitta (3-modul birlashtiradi).
**Dedupe:** `{callId}`.

### 6.6.12. `phone_given` — «Mijoz raqamini berdi»
**Manba:** 02 7.8, 06 1.4, 03 4.3, 05 6.7. **Segment:** ikkalasi (amalda dona: AI ajratish faqat donada). **Standart:** yoqiq. **Usul:** EVENT `client.phone_added` (`source = AI_EXTRACT`).

**Shart:** oxirgi `noTalkDays` (7) kunda gaplashilmagan (`lastCallTalkAt`); mijozda ochiq `PHONE_GIVEN` vazifasi yo'q.
**Harakat:** vazifa «📞 Mijoz raqamini berdi — qo'ng'iroq qiling (15 daqiqa ichida)», `kind = PHONE_GIVEN`, `line.code = task.auto.phone_given`, `ownerId` berilmaydi (`resolveAutoTaskOwner`, 6.5.3), muddat: ish vaqtida `now + dueMinutes (15)`, aks holda `nextLocalTime(nextDayDueTime)`; yopilish (faqat qo'ng'iroq) va jarimasizlik registrda. Ish vaqtida mas'ulga Telegram `automation.phone_given`.
**Dedupe:** `{clientId}.{e164}`.

### 6.6.13. `ai_extract` — AI ma'lumot ajratishning vaqt qismi
**Manba:** 02 7.9, 03 4.3, 03 5.1. **Segment:** `RETAIL`. **Standart:** yoqiq («Ma'lumot olishni yoqish»), AI ulanmaguncha `INACTIVE`. **Usul:** DELAYED, chastota cheklovi bilan.

**Rejalash:** `message.received`. Job `ai_extract.{clientId}` qo'yiladi: oxirgi ajratishdan beri `intervalMinutes` o'tgan bo'lsa darhol, aks holda o'sha muddat tugashiga. Bir xil `jobId` tufayli ketma-ket xabarlar bitta chaqiruvga birlashadi.
- `intervalMinutes`: kartada mashina yo'q — 10, bor — 60.

**Shart:** kartada mashina, telefon yoki viloyatdan biri bo'sh; mijoz mazmunli yozgan (`deal.createdAt`dan keyingi kiruvchi matn jami `minChars` (12) belgidan ko'p yoki `minMessages` (2) va undan ko'p xabar); `getAiProvider()?.isEnabled('EXTRACT_CLIENT_INFO')`.
**Harakat:** 2-modul `getConversationContext(clientId, { limit: 30 })` → `getAiProvider()?.run('EXTRACT_CLIENT_INFO', …)` → `applyExtractedClientInfo(clientId, result, actor AI)` (ichida 1-modul `updateClient`, `addClientPhone`, `addClientVehicle`):
- ism: karta ismi bo'sh yoki faqat raqamdan iborat bo'lsa;
- mashina (model, yil, yoqilg'i): kartada shunga o'xshash mashina yo'q bo'lsa (modelni normallashtirib solishtirish);
- viloyat: bo'sh bo'lsa va `clients.regions` ro'yxatida bo'lsa;
- telefon: yangi va to'g'ri bo'lsa, 1-modul `addClientPhone` orqali. Raqam boshqa kartada bo'lsa (`CLIENT_PHONE_TAKEN`) qo'shilmaydi, avtomatik birlashtirilmaydi.
AI taxmin qilmaydi (9-modul promptida). `automation.aiExtract.chatNote = true` bo'lsa chatga «✨ AI: …» ichki izohi (standart o'chiq).
**Dedupe:** `{clientId}.{oxirgiKiruvchiXabarId}`.

### 6.6.14. `stage_auto_message` — bosqich avtoxabarlari
**Manba:** 02 7.11, 03 3.8, 01 4.3. **Segment:** ikkalasi (har segment o'z `AutoMessageRule`lari). **Standart:** dvigatel yoqiq, har `AutoMessageRule` o'chiq. **Usul:** DELAYED + RECONCILE 30 daq.

**Taymer boshi (`anchorAt`)** = `max(lastOutboundAt, bosqichga kirgan payt)`; `WON`/`LOST` uchun `max(lastOutboundAt, closedAt)`. Bosqichga kirgan payt = `Deal.stageChangedAt`. Shunda Sozlamalardagi va'da bajariladi: «Javob yoki bosqich o'zgarishi eski taymerni bekor qiladi».
**Rejalash:** `message.sent` (istalgan `authorType`), `deal.stage_changed`, `deal.closed` (`WON`/`LOST`). Job `stage_auto_message.{dealId}.{ruleId}.{anchorAt}` vaqti `dueAt = anchorAt + delayHours`.

**Shart (job ishga tushganda):**
1. Murojaat `UNSORTED` yoki `SPAM` emas. `OPEN` bo'lsa qoida `(segment, stageId)` bo'yicha; `WON`/`LOST` bo'lsa `(segment, dealStatus)` bo'yicha, va bu mijozning eng oxirgi murojaati, mijozda faol murojaat yo'q (ochiq murojaatga yopiq bosqich xabari ketmaydi).
2. Qoida `enabled`.
3. Hisoblangan `anchorAt` hali shu (oradan yangi xabar yoki bosqich o'zgarishi bo'lsa → `SKIPPED SUPERSEDED`).
4. `now − dueAt ≤ 24 soat` → aks holda `SKIPPED EXPIRED` (yangi qoida eski suhbatlarga birdan yog'ilmasligi uchun).
5. Hozir `[sendFrom, sendTo)` ichida. Aks holda keyingi ochilish 4-shartni buzmasa job o'sha paytga suriladi, buzsa `EXPIRED`.
6. Mijoz bilan oxirgi xabar bizniki (`lastMessageDirection = OUT`) va xato bilan ketmagan (`lastMessageFailed = false`).
7. Mijoz bloklanmagan, o'chirilmagan, pauzada emas va kelajak muddatli qo'lda vazifasi yo'q (01 4.3).
8. Shu murojaatga shu bosqichda (`firedAt > stageChangedAt`; yopiqlar uchun `> closedAt`) `DONE` harakatlar soni `< maxPerDeal`.
9. Suhbat kanali `TELEGRAM`, `TELEGRAM_BUSINESS`, `INSTAGRAM`, `MESSENGER` yoki `WHATSAPP` va `lastInboundKind ≠ COMMENT`. Instagram/Messenger/WhatsApp'da `metaInboundAt[kanal] < now − 23 soat` bo'lsa → `SKIPPED META_WINDOW` (24 soat qoidasi).

**Harakat:** `sendSystemMessage({ authorType: 'AUTO', purpose: 'STAGE_AUTO_MESSAGE', target: 'DEFAULT', allowedChannels, windowSafetyHours: 23, text: <mijoz tilidagi matn>, fileId: attachmentFileId, idempotencyKey })`. Til: `Client.locale = ru` → `textRu` (bo'sh bo'lsa `textUz`), aks holda `textUz` (bo'sh bo'lsa `textRu`). Chatda muallif «Avtoxabar», 🤖 belgisi (2-modul). Avtoxabar vazifani **yopmaydi** va «javob kutyapti» holatiga ta'sir qilmaydi. Yuborilgan xabarning o'z `message.sent` hodisasi keyingi taymerni qo'yadi (`maxPerDeal > 1` bo'lsa).
**Hisoblagich:** `RuleFiring`dan (yuqoridagi 8-shart). 1-modulning `Deal.autoMessageCounter` ustuni olib tashlandi (S.8).
**RECONCILE:** har yoqilgan qoida uchun `dueAt` oxirgi 24 soat ichida bo'lgan, firing'i yo'q murojaatlarga job qo'yiladi.
**Manbadagi «javob kelsa to'xtash» va «bosqich o'zgarsa to'xtash» belgilari** saqlanmaydi: ular manbada ham o'qilmaydi, xatti-harakat esa doim shunday (6-shart va `anchorAt`).

**API** (`automation.manage`; joriy segment, 0.4.2):
| Yo'l | Vazifasi |
|---|---|
| `GET /api/v1/automation/auto-messages` | Hamma nishonlar: o'chirilmagan bosqichlar (`position` tartibida) + `WON` + `LOST`, har biriga qoida yoki `null` |
| `POST /api/v1/automation/auto-messages` | Tana: `{ stageId? \| dealStatus?, enabled, delayHours, maxPerDeal, sendFrom, sendTo, textUz, textRu, attachmentFileId? }` → `201`. Bor bo'lsa `409 AUTO_MESSAGE_EXISTS` |
| `PATCH /api/v1/automation/auto-messages/:id` | Shu maydonlar + `version` |
| `DELETE /api/v1/automation/auto-messages/:id` | O'chirish → `204` |
Fayl avval 2-modulning fayl yo'li bilan yuklanadi (`createFileFromStream({ purpose: 'AUTO_MESSAGE', maxBytes: 2 MB })`, S.2.4), bu yerga `attachmentFileId` beriladi. Fayl topilmasa yoki 2 MB dan katta bo'lsa → `400 AUTO_MESSAGE_FILE_INVALID`. Bosqich boshqa segmentniki yoki o'chirilgan → `400 AUTO_MESSAGE_TARGET_INVALID`. Yoqilgan qoidada matn ham, fayl ham yo'q → `400 AUTO_MESSAGE_TEXT_REQUIRED`. Har o'zgarish `AuditLog`ga (`auto_message.create/update/delete`).

### 6.6.15. `night_autoreply` — kechki avtojavob
**Manba:** 02 7.12, 03 4, 01 4.19. **Segment:** `RETAIL`. **Standart:** o'chiq. **Usul:** DELAYED.

**Rejalash:** `message.received` (`kind = MESSAGE`), kanal `channels` ichida (standart WhatsApp, Telegram, Telegram Business, Instagram, Messenger), hozir `window` (20:00–09:00) ichida. Kutish:
- oynaning birinchi `graceMinutes` (60) daqiqasida (20:00–21:00): `auto:lastStaffOutbound:{segment}` oxirgi `staffActiveWindowMinutes` (30) daqiqa ichida bo'lsa (xodim hali ishlayapti) — `waitActiveMinutes` (15), aks holda `waitIdleMinutes` (2);
- keyin — `waitMinMinutes` (1) (Instagram'ning o'z avtojavobi bilan ikki javob bo'lmasligi uchun).
Job `night_autoreply.{clientId}.{inboundMessageId}`.

**Shart:** hozir hali oyna ichida; kiruvchi xabardan keyin bizdan (xodim, AI, avtoxabar, platforma avtojavobi) hech qanday xabar ketmagan → aks holda `SKIPPED REPLIED`; oxirgi `cooldownHours` (14) soatda shu mijozga avtojavob ketmagan → aks holda `SKIPPED COOLDOWN`.
**Harakat:** `sendSystemMessage({ authorType: 'AI', purpose: 'NIGHT_AUTOREPLY', target: 'DEFAULT', allowedChannels: channels, windowSafetyHours: 23, text, idempotencyKey })` — Telegram'da mijoz yozgan kompaniya akkauntidan. Matn bitta xabarda o'zbekcha va ruscha (manba 4.2): kartada mashina yo'q → `text.vehicleUnknown`, bor → `text.vehicleKnown`. O'zgaruvchilar: `{company}` (`company.name`), `{morningTime}` (`window.end`), `{phone}` (`automation.nightAutoReply.phone`). Narx, chegirma va kafolat va'da qilinmaydi (matn sozlamada, AI yozmaydi).
**Dedupe:** `{clientId}.{inboundMessageId}` va 14 soatlik cheklov.

### 6.6.16. `reminder_sms` — eslatma SMS (kolodka almashtirish)
**Manba:** 03 3.6-4, 01 4.5, 05 6.7. **Segment:** ikkalasi. **Standart:** o'chiq. **Usul:** EVENT `task.due` (3-modul muddat kelganda chiqaradi) + DELAYED (oynaga surish), `limiter 30 / 10 daq`. **Zaxira:** har 10 daqiqada RECONCILE (`listDueAutoTasks`).

«Xariddan keyingi aloqa» vazifasini buyurtma berilganda 4-modul to'g'ridan-to'g'ri `upsertAutoTask` bilan qo'yadi: `kind = PURCHASE_REMINDER`, `meta: { categoryIds, vehicleModel?, orderId }`. Bu qoida faqat SMS qismini bajaradi.

**Shart:**
1. `task.due.autoKind = PURCHASE_REMINDER` va `meta.categoryIds ∩ automation.reminderSms.categoryIds ≠ ∅` (manbadagi «faqat kolodka/tormoz vazifalari» — tovar turlari ro'yxati sozlamada, kodda so'z qidirilmaydi; S.10, 11-qaror).
2. `task.createdAt ≥ enabledAt` («yoqilgan sanadan keyingi vazifalarga»).
3. Vazifa hali ochiq.
4. Hozir `window` (10:00–19:00) ichida; aks holda job keyingi ochilishga suriladi. Pauza bo'lsa — `pausedUntil`dan keyingi ochilishga.
5. SMS ulangan (`sms.isConnected()`), mijozda to'g'ri mobil raqam bor.
**Harakat:** `sms.sendAutomated('PAD_REMINDER', { refId: taskId, clientId, purpose: 'REMINDER_SMS', text })`, matn `sms.templates.padReminder`, o'zgaruvchilar `{vehicle}`, `{client}`. Standart matn: «{vehicle} uchun tormoz kolodkasini almashtirish vaqti keldi». Vazifa yopilmaydi; mijoz oynasida «📨 SMS yuborilgan» belgisi (frontend `GET /automation/reminder-sms/:taskId` dan oladi, 3-modul 6-modulni chaqirmaydi).
**Zaxira (RECONCILE, har 10 daq):** `task.due` faqat 3-modulning 10 daqiqalik push oynasida chiqadi, worker to'xtasa yo'qolishi mumkin (S.10, 21-qaror). Shuning uchun `listDueAutoTasks({ kind: 'PURCHASE_REMINDER', dueFrom: max(lastSuccessAt, now − 24 soat), dueTo: now, limit })` bilan muddati kelgan, firing'i yo'q vazifalarga o'sha job qo'yiladi (idempotentlik ikki marta yubormaydi).
**Qo'lda:** `POST /api/v1/automation/reminder-sms/:taskId` (`automation.reminderSms` + vazifani ko'ra olish). Qoida o'chiq bo'lsa ham ishlaydi (manba: SMS kanali yoqilgan bo'lsa tugma bor), oyna tekshirilmaydi. Dedupe avtomatik bilan umumiy: ikkinchi marta → `409 REMINDER_SMS_ALREADY_SENT`.
**Dedupe:** `task.{taskId}`.

### 6.6.17. Kunlik hisobotlar: ma'lumot qismi
Bu modul **ma'lumot yig'adi** va `notifyUserExternal` orqali `code + params` beradi; matnni 9-modul chizadi. 7 va 9-modullar bo'limni `registerReportSection(reportKey, sectionKey, provider)` bilan o'zi ro'yxatdan o'tkazadi; 1, 3, 4, 5-modullar 6-moduldan oldin quriladi, shuning uchun ularning bo'limlarini 6-modul o'zi ularning servislarini chaqirib yozadi (S.3.7, S.10, 40-qaror). Modul hali yo'q bo'lsa, uning bo'limi chiqmaydi. Har payload Zod sxemasi `packages/shared/automation/reports.ts`da.

**Ishga tushish:** CRON oyna — oyna boshidan har 5 daqiqada, kuniga bir marta (dedupe). Server oyna boshida o'chiq bo'lsa ham, oyna ichida yoqilsa hisobot ketadi (manba: «19:30 dan keyin (bir marta)», «09:00–11:00 oralig'ida (bir marta)»).

**a) `daily_summary` — «📋 Kun yakuni»** (manba 02 7.13, 05 7.2, 02 7.6). Vaqt: `reports.dailySummaryAt` (19:30) — 23:59. Kimga: `ADMINS`. Standart: yoqiq.
| Bo'lim | Beradi | Mazmuni |
|---|---|---|
| `leads` (har segment) | 6 (1-modul `getLeadsDayStats`) | Bugun yangi murojaatlar, sotildi (`WON`, bugun yopilgan), «Yangi kelganlar»da olinmaganlar (`UNSORTED` soni) |
| `unanswered` (har segment) | 6 | Bugun yozib javob olmaganlar (`awaitingSince` bugun), jami javobsizlar (faol murojaatli, `awaitingSince` bor) |
| `leadControl` | 6 | Forma arizalari, qo'ng'iroq qilingani, 5 daqiqada qilingani; Qayta aloqa vazifalari soni va bajarilmagani. Faqat `form_signal` yoki `follow_up_chain` yoqiq bo'lsa |
| `employees` | 7 + 6 | Har xodim: javoblar soni, o'rtacha javob vaqti, 15+ daqiqalilar (7 beradi: `daily_summary.employees`); sotuv soni va summasi, qo'shib sotish X/Y (6-modul 4-modul `orders.salesDayStats` va `crossSell.dailyStats` dan oladi; mahsulot guruhi 4-modul sozlamasida) |

**b) `morning_plan` — «☀️ Xayrli tong»** (manba 05 7.3, 03 3.5). Oyna: `reports.morningPlanWindow` (09:00–11:00). Kimga: `automation.personalReports` ruxsati bor faol xodimlar, har biriga alohida. Standart: yoqiq.
| Bo'lim | Beradi | Mazmuni |
|---|---|---|
| `plan` | 7 (`getStaffPlan`, `analytics.dailyPlan`) | Bugungi reja: javob berilgan mijozlar va gaplashilgan qo'ng'iroqlar maqsadi, o'rtacha natija |
| `weekCompare` | 7 | Faqat dushanba: o'tgan hafta va undan oldingi hafta (%) |
| `tasks` | 6 (3-modul `listTasksForDigest`) | Bugungi vazifalar (8 tagacha), muddati o'tganlar (5 tagacha) |
| `awaiting` | 6 | Javob kutayotgan mijozlari (5 tagacha): ism, necha daqiqa, kanal |
| `strategy` | 9 | AI 2–3 harakat + tayyor gap; AI yo'q bo'lsa `reports.fallbackTips` |

**c) `team_digest` — «🌅 Jamoa»** (manba 05 4.10, 06 №23). Oyna: `reports.teamDigestWindow` (10:30–12:00). Kimga: `ADMINS`. Standart: yoqiq.
| Bo'lim | Beradi | Mazmuni |
|---|---|---|
| `attendance` | 6 (5-modul `attendanceReminders.teamDigest`) | Kim keldi (vaqti, 10 daqiqadan ko'p kechiksa necha daqiqa, ketgan bo'lsa vaqti), kim hali kelmadi (jadval vaqti bilan), kim dam olyapti |

Payload `RuleFiring.data`da 90 kun saqlanadi (botdagi «📅 Kecha» tugmasi uchun ham ishlatsa bo'ladi).

### 6.6.18. Texnik ishlar
| Kalit | Vaqt | Ish |
|---|---|---|
| `housekeeping` | Har kuni 03:30 | `RuleRun` > `retention.runsDays` (30), `RuleFiring` > `retention.firingsDays` (90), `STOPPED`/`DONE` zanjirlar > 90 kun — 5000 tadan o'chiriladi. O'chirib bo'lmaydi. 7-modul jurnaliga `registerCleanupJob({ key: '6.housekeeping', module: 6, everyHours: 24, description })` bilan ulanadi |
| `state_reconcile` | Har kuni 04:00 | 6.4.11 |
| `{rule}.flush` | Bufer bo'lganda 60 s | 6.5.5 |

### 6.6.19. `order_delivered_sms` — «buyurtma berildi» avtomatik SMS
**Manba:** 03 3.6. **Segment:** ikkalasi. **Standart:** o'chiq. **Usul:** EVENT `order.delivered` (4-modul; faqat `isTest = false`).

**Shart** (birinchi buzilgani — `SKIPPED` sababi): qoida yoqiq va `order.createdAt ≥ enabledAt` → aks holda `BEFORE_ENABLED`; mijoz bloklangan → `CLIENT_BLOCKED`; o'chirilgan → `CLIENT_DELETED`; telefon yo'q → `NO_PHONE`; to'g'ri mobil raqam emas → `INVALID_PHONE`.
**Harakat:** `sms.sendAutomated('ORDER_DELIVERED', { refId: orderId, clientId, phone, purpose: 'ORDER_DELIVERED', text: sms.templates.orderDelivered })`; matn o'zgaruvchilari `{ism}`, `{buyurtma}`, `{summa}`. Pul himoyasi limitlari va `SKIPPED` sabablari 9-modulda (`NOT_CONNECTED` → `SMS_NOT_CONNECTED`, `ALREADY_SENT` → `ALREADY_SENT_DEAL` kabi 6.6.10 dagi moslashtirish). Qaror 6-modulda, transport 9-modulda (S.10, 9-qaror).
**Dedupe:** `order.{orderId}`.

### 6.6.20. Davomat eslatmasi: `attendance_staff_not_started`
**Manba:** 05 4.10 (5-modul 5.11). **Segment:** — (xodimlar). **Standart:** yoqiq. **Usul:** CRON har 5 daqiqada. `requires: ['TELEGRAM_BOT']`.

Shartni 5-modul hisoblaydi (`attendance.reminders.*`, 5.11), 6-modul esa vaqtida ishga tushiradi, takrorlamaslikni ta'minlaydi (`RuleFiring`) va yuboradi (S.10, 38-qaror). Shartlar har o'tishda joriy holat bo'yicha qaytadan hisoblanadi, shuning uchun `attendance.marked`, `schedule.changed`, `dayoff.changed` kelsa, navbatdagi o'tish eslatma kerak bo'lmay qolgan xodimga yubormaydi.
| Qoida | Shart (5-modul) | Harakat | Dedupe |
|---|---|---|---|
| `attendance_staff_not_started` | `attendanceReminders.staffNotStarted(now)` → `{ userId, scheduleStart }[]` | `notifyUserExternal(userId, { code: 'attendance.not_started', params: { scheduleStart } }, { dedupeKey })` | `{userId}.{mahalliySana}` |
Matnni 9-modul `code + params` bo'yicha chizadi. Tanlangan xodim yo'q bo'lsa o'tish `scanned = 0` bilan yozilmaydi (6.3.2).

## 6.7. Admin paneli: qoidalar holati

Sozlamalar → «Avtomatika» (yoki Ish stolidagi yig'ma blok). Qoidalar guruh bo'yicha: Lidlar, Ish nazorati, Lid nazorati, Mijozga xabarlar, SMS, Hisobotlar, AI, Texnik.

Har qoida qatori (`GET /api/v1/automation/rules`):
| Maydon | Ma'nosi |
|---|---|
| `key`, `group`, `segments`, `mechanism` | Nomi va tavsifi frontendda kod bo'yicha (A.4.10) |
| `enabled`, `enabledAt`, `dryRun`, `canDisable` | |
| `health` | `OK` / `WARN` / `ERROR` / `INACTIVE` (quyida) |
| `blockedBy` | `AI_NOT_CONNECTED`, `SMS_NOT_CONNECTED`, `NO_MESSAGING_CHANNEL`, `TELEGRAM_NOT_CONNECTED`, `SUSPENDED` |
| `warnings` | `STAGE_ROLE_MISSING { segment, role }`, `QUEUE_BACKLOG { waiting }`, `SCHEDULE_STALE` |
| `lastRunAt`, `lastRunStatus`, `lastSuccessAt`, `lastAffected` | Oxirgi ishga tushish va nechta ta'sir |
| `lastError`, `lastErrorAt`, `consecutiveFailures`, `suspendedUntil` | Oxirgi xato |
| `last24h` | `{ done, skipped, failed, dryRun, skipReasons: { kod: soni } }` |
| `queue` | `{ waiting, delayed, active, failed }` (BullMQ `getJobCounts`) |
| `nextRunAt` | Rejali qoidalar uchun |

**Holat qoidasi:**
- `INACTIVE` — o'chiq yoki `requires` bajarilmagan (masalan AI ulanmagan).
- `ERROR` — `consecutiveFailures ≥ 3` yoki `suspendedUntil > now`.
- `WARN` — ogohlantirish bor: kerakli `StageRole` yo'q; navbatda 10 daqiqadan beri 100 dan ortiq kutayotgan ish; rejali qoida oxirgi marta `3 × interval`dan oldin ishlagan (rejalovchi to'xtab qolgan).
- `OK` — qolgan holat.

Ro'yxat javobi 30 soniya Redis'da keshlanadi; `last24h` `RuleFiring (ruleKey, status, firedAt)` indeksi bilan bitta `GROUP BY` so'rovi. Qoida holati o'zgarganda `admins` xonasiga `automation.rule_status` socket hodisasi (har qoida uchun 5 soniyada ko'pi bilan bitta).

Qator ochilganda: parametrlar (sozlama kalitlari bilan, tahrirlash 0.7.4 orqali), oxirgi 50 o'tish (`RuleRun`), oxirgi harakatlar (`RuleFiring`, mijoz havolasi bilan), «Hozir ishga tushirish», «Oldindan ko'rish», «Quruq rejim» tugmalari. Mijoz kartasida (admin) «Avtomatika» bloki: shu mijozga qaysi qoida qachon nima qildi va nima uchun o'tkazib yubordi.

Yoqish/o'chirish va quruq rejim `AuditLog`ga yoziladi (`automation.rule_update`).

## 6.8. API yo'llari

| Metod va yo'l | Ruxsat | Javob |
|---|---|---|
| `GET /api/v1/automation/rules` | `automation.read` | `{ items, integrationsMode }` (6.7) |
| `GET /api/v1/automation/rules/:key` | `automation.read` | Qator + parametrlar + ogohlantirish tafsilotlari / `404 AUTOMATION_RULE_NOT_FOUND` |
| `PATCH /api/v1/automation/rules/:key` | `automation.manage` | Tana `{ enabled?, dryRun?, version }`. `200` / `409 CONFLICT` / `409 AUTOMATION_RULE_LOCKED` (`canDisable = false`) |
| `POST /api/v1/automation/rules/:key/run` | `automation.manage` | Qo'lda o'tish (SWEEP/DUE_SCAN/CRON va `awaiting_reply_task`). `202 { runId }` / `409 AUTOMATION_RUN_IN_PROGRESS` / `400 AUTOMATION_RULE_NOT_RUNNABLE` |
| `POST /api/v1/automation/rules/:key/preview` | `automation.manage` | `200 { items: [{ clientId, dealId?, action, step?, detail }] (≤ 100), total }`. Hech narsa yozmaydi |
| `GET /api/v1/automation/rules/:key/stats?date=` | `automation.read` | Mahalliy sana bo'yicha `{ done, skipped, failed, byReason }` (forma SMS kunlik hisobi) |
| `GET /api/v1/automation/runs?ruleKey=&status=&from=&to=&cursor=&limit=` | `automation.read` | Kursorli ro'yxat |
| `GET /api/v1/automation/firings?ruleKey=&clientId=&dealId=&status=&from=&to=&cursor=&limit=` | `automation.read` | Kursorli ro'yxat |
| `GET /api/v1/clients/:id/automation` | `automation.read` | Mijoz bo'yicha harakatlar (oxirgi 50) va faol zanjir holati |
| `GET /api/v1/automation/auto-messages` | `automation.manage` | 6.6.14 |
| `POST /api/v1/automation/auto-messages` | `automation.manage` | `201` / `400` / `409 AUTO_MESSAGE_EXISTS` |
| `PATCH /api/v1/automation/auto-messages/:id` | `automation.manage` | `200` / `404` / `409 CONFLICT` |
| `DELETE /api/v1/automation/auto-messages/:id` | `automation.manage` | `204` / `404` |
| `GET /api/v1/automation/follow-up-chains?dealIds=` | murojaatni ko'ra olish huquqi (1-modul qoidasi; `automation.read` kerak emas) | `{ items: [{ dealId, status, step, nextStepAt }] }` (doska kartochkasidagi zanjir qadami; 1-modul 6-modulni chaqirmaydi) |
| `GET /api/v1/automation/reminder-sms/:taskId` | `automation.reminderSms` | `{ status: 'NONE' \| 'SENT' \| 'FAILED', sentAt? }` |
| `POST /api/v1/automation/reminder-sms/:taskId` | `automation.reminderSms` | `201` / `409 REMINDER_SMS_ALREADY_SENT` / `409 REMINDER_SMS_NOT_ALLOWED { reason }` |

Sozlamalar (parametrlar) alohida yo'l emas: 0.7.4 dagi `GET/PATCH /api/v1/settings` orqali, `automation.*` kalitlari.

## 6.9. Hodisalar

### 6.9.1. Bu modul chiqaradigan hodisalar
| Hodisa | Payload | Kim tinglaydi |
|---|---|---|
| `automation.rule_changed` | `{ key, enabled, dryRun, actorId }` | Rejalovchi (rejani yangilash), socket `admins` |
| `automation.rule_status` | `{ key, health, lastRunAt, lastAffected, lastError? }` | Socket `admins` (cheklangan chastota) |
| `automation.fired` | `{ ruleKey, firingId, action, clientId?, dealId?, taskId? }` | 7 (avtomatika ta'siri statistikasi), socket (admin mijoz kartasida «Avtomatika» blokini yangilash) |
| `follow_up_chain.changed` | `{ dealId, clientId, status, step, nextStepAt }` | Socket (doskadagi kartochkada zanjir qadami) |

Bosqich, yopish, vazifa va xabar hodisalarini 6-modul o'zi chiqarmaydi: ularni chaqirilgan servislar chiqaradi (`deal.stage_changed` `actorType: AI/SYSTEM` bilan va h.k.).

### 6.9.2. Bu modul tinglaydigan hodisalar
| Hodisa | Kimdan | Nima uchun |
|---|---|---|
| `message.received` | 2 | Proyeksiya (`lastInboundKind` shu hodisaning `kind`idan); `awaiting_reply_*`, `ai_extract`, `night_autoreply`, zanjirni to'xtatish |
| `message.sent` | 2 | Proyeksiya; `silence_15min`, `ai_stage_advance` (xodim xabari), `stage_auto_message` |
| `message.failed` | 2 | Proyeksiya (`lastMessageFailed`); firing'ni `FAILED` qilish |
| `conversation.replied` | 2 | Proyeksiya va taymerlar (`awaitingSince` tozalanadi) |
| `call.completed` | 9 | Proyeksiya (`lastCallTalkAt`, `lastCallAttemptAt`); zanjir va hisobni to'xtatish |
| `call.missed` | 9 | `missed_call` |
| `client.created`, `client.segment_moved`, `client.trashed`, `client.restored`, `client.updated` (`isBlocked`, `pausedUntil`) | 1 | Proyeksiya; zanjirni to'xtatish |
| `client.vehicle_added` | 1 | `ai_stage_advance` |
| `client.phone_added` | 1 | `phone_given` |
| `deal.created`, `deal.accepted`, `deal.stage_changed`, `deal.closed`, `deal.reopened` | 1 | `ai_stage_advance`, `follow_up_chain`, `stage_auto_message` |
| `form.submitted` | 1 | `form_signal`, `form_sms` (Lead Ads arizalarini ham 1-modul chiqaradi: `recordExternalFormSubmission`) |
| `task.due` | 3 | `reminder_sms` |
| `task.updated` (`changes.dueAt`, `byUser`), `task.completed`, `task.cancelled` | 3 | `overdue_task_alert` (yangi muddat), zanjir kutishi |
| `order.delivered` | 4 | `order_delivered_sms` |
| `attendance.marked`, `schedule.changed`, `dayoff.changed` | 5 | Davomat eslatmalari (6.6.20) |
| `settings.updated` | 0 | Vaqt zonasi va parametrlar o'zgarsa rejalar qayta yoziladi |

Merge: `registerClientMergeHook('6.automation', ctx)` (S.2.3, `ctx.tx` bilan) — ikkinchi kartaning `RuleFiring.clientId` va `FollowUpChain.clientId` asosiyga o'tkaziladi (`FollowUpChain.dealId` — `ctx.dealMoves` bo'yicha); proyeksiyalar har maydonda eng yangi qiymat bilan birlashtiriladi, ikkinchisi o'chiriladi; commit'dan keyin asosiy karta uchun `rebuildClientState` job'i qo'yiladi.

## 6.10. Modullararo interfeyslar

### 6.10.1. Bu modul boshqalarga beradi
Nomlar va imzolar S.3.7 bo'yicha.
| Interfeys | Kim ishlatadi |
|---|---|
| `registerRule(def: RuleDefinition)` (S.2.11) | 7, 9 (`coach_daily`) — o'z fon ishlarini panel va jurnal bilan ulash |
| `registerReportSection(reportKey, sectionKey, provider)` (S.2.11) | 7, 9. 1, 3, 4, 5 bo'limlarini 6-modul o'zi yozadi (6.6.17) |
| `getAutomationClientStates(clientIds)` → `AutomationClientState[]` | 7 (javobsizlar) |
| `applyExtractedClientInfo(clientId, extracted, actor, opts)` → `{ applied }` | 9 — chatdagi «🔎 Ma'lumot olish» tugmasi va AI ham shu qoidalar bilan yozadi |
| Hodisalar 6.9.1 | |

`getFollowUpChains`, `sendReminderSms`, `getReminderSmsStatus` servis sifatida eksport qilinmaydi: ular faqat API (frontend uchun, 6.8): `GET /api/v1/automation/follow-up-chains?dealIds=`, `GET|POST /api/v1/automation/reminder-sms/:taskId`. 1 va 3-modul 6-modulni chaqirmaydi. `lib/time` 0-modulniki (S.2.5), 6-modul faqat chaqiradi.

### 6.10.2. Bu modul boshqalardan kutadi
Hamma nomlar S.3 dagi kanonik nomlar; yozuvchi servislar `opts?: { tx? }` oladi (S.1.4).

**0-modul:** `getSetting`, `settings.updated`; `users.listActiveWithPermission(permission)`, `users.listSegmentStaff(segment)`, `users.getBasic`; `audit.write`; `lib/time` (S.2.5); `shift` (S.2.6, `shift.isOnShift`, `shift.filterOnShift`); `registerCleanupJob` (7-modul registri, S.2.9).

**1-modul:**
- `changeDealStage(dealId, { stageId, expectedFromStageId }, actor, opts)` → `{ result: 'CHANGED' | 'STATE_CHANGED' }`, `loseDeal(dealId, { reasonCode, commentCode }, actor, opts)`, `addClientPhone(clientId, phone, { source: 'AI_EXTRACT' }, actor, opts)`, `addClientVehicle`, `updateClient(clientId, patch, actor, opts)` (`actor = AI`), `getClientBrief`, `recordClientEvent`;
- `getStageByRole(segment, role)`, `getActiveDeal(clientId, opts)`, `getDistributionMembers(segment)`, `getLeadsDayStats({ segment, date })`;
- `actorType = AI/SYSTEM` bo'lsa `stageChangedManuallyAt` o'zgarmaydi; `stageChangedAt` har o'zgarishda yangilanadi;
- hodisalar (S.4.1): `client.vehicle_added { clientId, vehicleId, model }`, `client.phone_added { clientId, e164, source }`, `deal.reopened { dealId, clientId }`, `deal.stage_changed { dealId, clientId, segment, from, to, toRole, actorType, at }`, `client.updated { clientId, fields }` (`isBlocked`, `pausedUntil`), `form.submitted { submissionId, leadSourceId, leadSourceName, leadSourceType, kind, clientId, dealId, submittedAt, fields }`;
- `loseDeal` uchun izoh kodlari: `auto_9d` «Javob bermadi (avto, 9 kun)», `auto_follow_up_2d` «Javob bermadi (avto, Qayta aloqa 2 kun)» (1.7.3 dagi matnlar kod sifatida);
- `Deal.autoMessageCounter` ustuni **olib tashlandi** (hisob `RuleFiring`dan; S.8).

**2-modul:**
- hodisalar (S.4.1): `message.received { messageId, clientId, dealId, segment, channel, accountId, identityId, type, kind: MESSAGE|COMMENT|FORM, textPreview, occurredAt, ownerIdAtReceive, isNewClient, isNewDeal }`; `message.sent { messageId, clientId, dealId, segment, authorType, userId?, channel, accountId, purpose?, at }`; `message.failed { messageId, clientId, userId?, authorType, channel, accountId, reason, purpose?, idempotencyKey? }`; `conversation.replied { clientId, dealId, userId, via, at }`. `message.created` — faqat socket nomi, domen hodisasi emas. Ichki izohlar hodisa chiqarmaydi;
- `sendSystemMessage(input, opts)` — outbox, `idempotencyKey` bo'yicha takrorlanmaydi, Meta oynasini `windowSafetyHours` bilan tekshiradi (`WINDOW_CLOSED`), `INTEGRATIONS_MODE=sandbox`da provayderga bormaydi;
- `saveSystemMessage` (2.16.2), `getConversationContext(clientId, { limit })`, `getConversationState(clientIds)`, `isChannelConnected(channel, segment?)`;
- fayl: `createFileFromStream({ purpose: 'AUTO_MESSAGE', maxBytes })`, `getFile(id)` (S.2.4).

**3-modul:**
- `upsertAutoTask`, `closeAutoTask`, `getClientTaskState`, `getTask`, `updateTaskMeta`, `markEscalated`, `listTasksForDigest`, `listDueAutoTasks`, `registerAutoTaskKind` (S.3.4);
- avto-vazifa turlari S.4.4 (`AWAITING_REPLY`, `PHONE_GIVEN`, `CALL_MISSED`, `FORM_SIGNAL`, `SILENCE_1`–`SILENCE_3`, `CHAIN_STEP`, `FOLLOW_UP_AUTO`, `PURCHASE_REMINDER`); yopilish (`ANY_CONTACT` / `CALL_ONLY`) va jarima (`penaltyEligible`) registrda; egasi `resolveAutoTaskOwner`;
- hodisalar (S.4.1): `task.due { taskId, clientId, ownerId, autoKind, dueAt, createdAt, meta }`, `task.updated { taskId, clientId, changes, byUser }`, `task.completed`, `task.cancelled`;
- `notify`, `registerNotificationType`, `notifyUserExternal`, `notifyUsersExternal` (S.2.8).

**4-modul:** `PURCHASE_REMINDER` vazifasini `upsertAutoTask` bilan `meta.categoryIds`, `meta.vehicleModel`, `meta.orderId` bilan qo'yish; hodisa `order.delivered` (`isTest`); `orders.salesDayStats({ segment, date, sellerIds? })`, `crossSell.dailyStats`.

**5-modul:** `shift` provayderining haqiqiy amalga oshirilishi (jadval va dam olish kunlari); `attendanceReminders.staffNotStarted`, `teamDigest` (5.11); jarimada `purpose = FORM_SMS` xabarini javob deb hisoblamaslik va faqat `penaltyEligible` vazifalarni hisoblash.

**7-modul:** bo'limlar `daily_summary.employees` (javob qismi), `morning_plan.plan`, `morning_plan.weekCompare` (`getStaffPlan`).

**9-modul:**
- `lib/ai`: `getAiProvider()?.run('EXTRACT_CLIENT_INFO' | 'STAGE_SIGNALS' | 'COACH_MORNING_STRATEGY', input, ctx)`, `isEnabled(task)` (S.2.10);
- `lib/sms`: `sms.sendAutomated(kind, input, opts)`, `sms.isConnected()`; pul himoyasi limitlari `sms.limits`, matnlar `sms.templates`, tasdiqlangan shablonlar ro'yxati (S.2.10);
- hodisalar (S.4.1): `call.completed { callId, clientId, segment, userId, direction, result, talkSec, startedAt, answeredAt?, endedAt, isNewClient, isWholesaleLine, isHidden, affectsDeal }`, `call.missed { callId, clientId, segment, phone, line, at }`;
- Telegram adapteri (`registerExternalNotifier`) va 6.11.2 dagi kodlar matni (uz/ru); `registerRule('coach_daily')`, `registerReportSection('morning_plan', 'strategy')`;
- `INTEGRATIONS_MODE` env kaliti (S.7).

## 6.11. Ruxsatlar va kodlar

### 6.11.1. 0.3 jadvaliga qo'shiladigan ruxsatlar
| Kalit | ADMIN | OPERATOR | WHOLESALE_MANAGER | Izoh |
|---|---|---|---|---|
| `automation.read` | ✓ | — | — | Qoidalar paneli, jurnal, mijoz kartasidagi «Avtomatika» bloki |
| `automation.manage` | ✓ | — | — | Yoqish/o'chirish, quruq rejim, qo'lda ishga tushirish, avtoxabarlar |
| `automation.adminAlerts` | ✓ | — | — | Adminga boradigan avtomatik xabarlar va hisobotlarni oladi |
| `automation.personalReports` | — | ✓ | ✓ | Ertalabki rejani oladi |
| `automation.reminderSms` | ✓ | ✓ | ✓ | Vazifadan qo'lda eslatma SMS |

### 6.11.2. Xabar va vazifa kodlari (matni frontend/9-modulda, uz/ru)
- Telegram/bildirishnoma: `automation.awaiting_reply_owner`, `automation.awaiting_reply_digest`, `automation.overdue_tasks_admin`, `automation.form_signal`, `automation.form_signal_5min`, `automation.form_signal_admin_15`, `automation.form_night_digest`, `automation.form_night_admin`, `automation.missed_call`, `automation.phone_given`, `automation.daily_summary`, `automation.morning_plan`, `automation.team_digest`, `automation.rule_failing`, `attendance.not_started`.
- Vazifa: `task.auto.awaiting_reply`, `task.auto.silence_1`, `task.auto.silence_2`, `task.auto.silence_3`, `task.auto.silence_1_chain`, `task.auto.silence_2_chain`, `task.auto.follow_up_1`, `task.auto.follow_up_1_call`, `task.auto.follow_up_2`, `task.auto.follow_up_2_call`, `task.auto.missed_call`, `task.auto.phone_given`, `task.auto.form_call`. Ular `line.code` sifatida beriladi; avto-vazifa `kind`lari (`AWAITING_REPLY`, `SILENCE_1`–`SILENCE_3`, `CHAIN_STEP`, `CALL_MISSED`, `PHONE_GIVEN`, `FORM_SIGNAL`) S.4.4 da.
- Tarix sabablari (`ClientEvent.data.reason`): `ai.no_reply_3d`, `ai.price_given`, `ai.vehicle_detected`, `silence.second`, `chain.third_silence`.
- Ichki izoh: `automation.form_sms_limit`.
- Bildirishnoma turlari (3-modul registri, S.4.3): `NO_REPLY`, `AUTOMATION_RULE_FAILING`.

## 6.12. Sozlamalar registriga qo'shiladi
Hammasi `GLOBAL`, `public: false`, bo'lim «Avtomatika». `window` = `{ start: 'HH:mm', end: 'HH:mm' }`, `start ≠ end`.

| Kalit | Standart | Sxema |
|---|---|---|
| `automation.nextDayDueTime` | `"10:00"` | `HH:mm` |
| `automation.aiStage` | `{ silentDays: 3, manualCooldownDays: 3, currencyWords: ["so'm","soʻm","so‘m","so’m","som","сум","ming","минг","тыс","$","у.е."] }` | kunlar 1–30; so'zlar 1–30 ta, har biri 1–10 belgi |
| `automation.silence` | `{ minutes: 15, lookbackDays: 3 }` | 1–240; 1–30 |
| `automation.followUpChain` | `{ stepTime: "10:00", days: 2, batchSize: 25 }` | `days` 1–10; `batchSize` 1–500 |
| `automation.staleLead` | `{ silentDays: 7, closeAfterDays: 2, window: {start:"10:00",end:"18:00"}, batchSize: 30, channels: ["TELEGRAM","TELEGRAM_BUSINESS","INSTAGRAM","WHATSAPP","MESSENGER"], finalMessage: { uz: "Assalomu alaykum! Siz so'ragan ehtiyot qism hali kerakmi? Kerak bo'lsa, shu yerga yozing — darhol yordam beramiz. 🙂", ru: "Здравствуйте! Вам ещё нужна запчасть, которую вы спрашивали? Если да, напишите сюда — сразу поможем. 🙂" } }` | matn 1–1000 |
| `automation.awaitingReply` | `{ taskAfterMinutes: 15, taskBatch: { max: 15, perMinutes: 2 }, ownerAlertAfterMinutes: 15, ownerAlertMaxAgeHours: 24, digestAfterMinutes: 30, digestMaxAgeHours: 12, digestMaxRecipients: 2, digestMaxItems: 10 }` | musbat butun sonlar |
| `automation.overdueAlert` | `{ afterMinutes: 15, perEmployeeMax: 8 }` | |
| `automation.formSignal` | `{ callWithinMinutes: 5, adminAfterMinutes: 15, cooldownHours: 24, staleMinutes: 30, nightAdminAlertTime: "10:00" }` | |
| `automation.formSms` | `{ staleMinutes: 30 }` | daqiqa 1–1440. `dailyLimit`, `phoneCooldownHours` → `sms.limits` (`formLeadDaily`, `formLeadPerPhoneHours`); `dayText`, `nightText` → `sms.templates.formDay` / `formNight` (9-modul; yoqishda ikkalasi bo'sh bo'lmasligi shart) |
| `automation.missedCall` | `{ maxRecipients: 3 }` | `lookbackHours` olib tashlandi (RECONCILE yo'q, S.10, 19-qaror) |
| `automation.phoneGiven` | `{ dueMinutes: 15, noTalkDays: 7 }` | |
| `automation.aiExtract` | `{ minChars: 12, minMessages: 2, intervalUnknownVehicleMinutes: 10, intervalMinutes: 60, chatNote: false }` | |
| `automation.nightAutoReply` | `{ window: {start:"20:00",end:"09:00"}, channels: ["WHATSAPP","TELEGRAM","TELEGRAM_BUSINESS","INSTAGRAM","MESSENGER"], cooldownHours: 14, graceMinutes: 60, waitActiveMinutes: 15, waitIdleMinutes: 2, waitMinMinutes: 1, staffActiveWindowMinutes: 30, phone: "", text: { vehicleUnknown: {uz, ru}, vehicleKnown: {uz, ru} } }` | matnlar 1–1000; `{company}`, `{morningTime}`, `{phone}` |
| `automation.reminderSms` | `{ window: {start:"10:00",end:"19:00"}, batch: { max: 30, perMinutes: 10 }, categoryIds: [] }` | `categoryIds` — 4-modul tovar turlari (`ProductCategory`) id'lari. `productCodes` → `categoryIds`; `text` → `sms.templates.padReminder` (`{vehicle}`, `{client}`) |
| `automation.reports` | `{ dailySummaryAt: "19:30", morningPlanWindow: {start:"09:00",end:"11:00"}, teamDigestWindow: {start:"10:30",end:"12:00"}, fallbackTips: { uz: [], ru: [] } }` | `fallbackTips` — 9-moduldagi `coach.defaultTips` shu yerga qo'shildi; `morningPlanWindow` — `coach.morningWindow` o'rniga |
| `automation.retention` | `{ runsDays: 30, firingsDays: 90 }` | 7–365 |

`nightAutoReply.text` standarti (seed): uz «Assalomu alaykum! {company}ga yozganingiz uchun rahmat. Avtomobilingiz markasi, modeli va yilini yozib qoldiring. Ertalab soat {morningTime} da narx va mavjudligini aytamiz. Tel: {phone}» (mashina ma'lum bo'lsa: «Qaysi mahsulot kerakligini yozib qoldiring.»), ru — shu mazmunda. Forma SMS matnlari (`sms.templates.formDay`, `formNight`, 9-modul sozlamasi) bo'sh: ular SMS xizmatida tasdiqlangan shablonga aynan teng bo'lishi kerak, shuning uchun har kompaniya o'zi kiritadi. Pul himoyasi limitlari (`sms.limits`) ham 9-modulda.

Davomat eslatmalarining vaqt sharti 5-modul sozlamasida (`attendance.reminders`, 5.21); yoqish/o'chirish shu yerda, `AutomationRule`da. Qoida yoqilganligi sozlamada emas, `AutomationRule.enabled`da (6.3.1). «AI yordamchi → Lid nazorati» sahifasidagi «Forma signali» va «Lid zanjiri» almashtirgichlari `PATCH /automation/rules/form_signal` va `…/follow_up_chain`ni chaqiradi.

**Seed — qoidalar va standart holati:**
| Kalit | Segment | Standart |
|---|---|---|
| `ai_stage_advance` | RETAIL | yoqiq |
| `silence_15min` | RETAIL | yoqiq |
| `follow_up_chain` («Lid zanjiri») | RETAIL | o'chiq |
| `stale_lead_close` | RETAIL | yoqiq |
| `awaiting_reply_task` | RETAIL | yoqiq |
| `awaiting_reply_owner_alert` | RETAIL | yoqiq |
| `awaiting_reply_digest` | ikkalasi | yoqiq |
| `overdue_task_alert` | RETAIL | yoqiq |
| `form_signal` | RETAIL | o'chiq |
| `form_sms` | RETAIL | o'chiq |
| `missed_call` | ikkalasi | yoqiq |
| `phone_given` | ikkalasi | yoqiq |
| `ai_extract` | RETAIL | yoqiq (AI ulanmaguncha `INACTIVE`) |
| `stage_auto_message` | ikkalasi | yoqiq (har `AutoMessageRule` o'chiq) |
| `night_autoreply` | RETAIL | o'chiq |
| `reminder_sms` | ikkalasi | o'chiq |
| `order_delivered_sms` | ikkalasi | o'chiq |
| `attendance_staff_not_started` | — | yoqiq |
| `daily_summary`, `morning_plan`, `team_digest` | — | yoqiq |
| `housekeeping`, `state_reconcile` | — | yoqiq, o'chirib bo'lmaydi |

## 6.13. Prisma sxema (6-modul)

```prisma
enum RuleRunTrigger      { SCHEDULE MANUAL RECONCILE }
enum RuleRunStatus       { OK PARTIAL FAILED SKIPPED }
enum FiringStatus        { DONE SKIPPED FAILED DRY_RUN BUFFERED }
enum FiringAction        { TASK STAGE CLOSE MESSAGE SMS NOTIFY REPORT EXTRACT }
enum FollowUpChainStatus { ACTIVE WAITING STOPPED DONE }
enum MsgDirection        { IN OUT }
enum MsgAuthor           { CLIENT USER AI AUTO PLATFORM SYSTEM } // 2-modul bilan umumiy (packages/shared)
enum InboundKind         { MESSAGE COMMENT FORM }

model AutomationRule {
  key                 String         @id
  enabled             Boolean
  enabledAt           DateTime?      @db.Timestamptz
  dryRun              Boolean        @default(false)
  lastRunAt           DateTime?      @db.Timestamptz
  lastRunStatus       RuleRunStatus?
  lastSuccessAt       DateTime?      @db.Timestamptz
  lastAffected        Int            @default(0)
  lastError           String?
  lastErrorAt         DateTime?      @db.Timestamptz
  consecutiveFailures Int            @default(0)
  suspendedUntil      DateTime?      @db.Timestamptz
  suspendReason       String?
  updatedById         String?        @db.Uuid
  updatedAt           DateTime       @updatedAt @db.Timestamptz
  version             Int            @default(0)
}

model RuleRun {
  id          String         @id @default(uuid(7)) @db.Uuid
  ruleKey     String
  trigger     RuleRunTrigger
  dryRun      Boolean        @default(false)
  startedAt   DateTime       @db.Timestamptz
  finishedAt  DateTime?      @db.Timestamptz
  status      RuleRunStatus?
  scanned     Int            @default(0)
  affected    Int            @default(0)
  skipped     Int            @default(0)
  failed      Int            @default(0)
  skipReasons Json           @default("{}")
  error       String?
  actorId     String?        @db.Uuid
  @@index([ruleKey, startedAt(sort: Desc)])
  @@index([startedAt])
}

model RuleFiring {
  id           String        @id @default(uuid(7)) @db.Uuid
  ruleKey      String
  dedupeKey    String
  status       FiringStatus
  action       FiringAction?
  reason       String?
  clientId     String?       @db.Uuid
  dealId       String?       @db.Uuid
  taskId       String?       @db.Uuid
  messageId    String?       @db.Uuid
  recipientIds String[]      @db.Uuid
  step         Int?
  data         Json          @default("{}")
  attempts     Int           @default(1)
  runId        String?       @db.Uuid
  firedAt      DateTime      @default(now()) @db.Timestamptz
  updatedAt    DateTime      @updatedAt @db.Timestamptz
  @@unique([ruleKey, dedupeKey])
  @@index([ruleKey, clientId, firedAt(sort: Desc)])
  @@index([ruleKey, dealId, firedAt(sort: Desc)])
  @@index([ruleKey, status, firedAt])
  @@index([clientId, firedAt(sort: Desc)])
  @@index([firedAt])
}

model AutomationClientState {
  clientId                    String        @id @db.Uuid
  segment                     Segment
  lastMessageAt               DateTime?     @db.Timestamptz
  lastMessageId               String?       @db.Uuid
  lastMessageDirection        MsgDirection?
  lastMessageAuthor           MsgAuthor?
  lastMessageFailed           Boolean       @default(false)
  lastOutboundAt              DateTime?     @db.Timestamptz
  lastOutboundMessageId       String?       @db.Uuid
  lastManualOutboundAt        DateTime?     @db.Timestamptz
  lastManualOutboundMessageId String?       @db.Uuid
  lastManualOutboundUserId    String?       @db.Uuid
  lastInboundAt               DateTime?     @db.Timestamptz
  lastInboundMessageId        String?       @db.Uuid
  lastInboundChannel          Channel?
  lastInboundAccountId        String?
  lastInboundKind             InboundKind?
  lastInboundCyrillic         Boolean       @default(false)
  lastInboundPreview          String?
  metaInboundAt               Json          @default("{}")
  awaitingSince               DateTime?     @db.Timestamptz
  awaitingMessageId           String?       @db.Uuid
  lastCallTalkAt              DateTime?     @db.Timestamptz
  lastCallAttemptAt           DateTime?     @db.Timestamptz
  lastStaffContactAt          DateTime?     @db.Timestamptz
  updatedAt                   DateTime      @updatedAt @db.Timestamptz
  @@index([segment, awaitingSince])
  @@index([segment, lastManualOutboundAt])
  @@index([segment, lastMessageDirection, lastMessageAt])
}

model FollowUpChain {
  id            String              @id @default(uuid(7)) @db.Uuid
  dealId        String              @db.Uuid
  clientId      String              @db.Uuid
  status        FollowUpChainStatus
  enteredAt     DateTime            @db.Timestamptz
  anchorAt      DateTime            @db.Timestamptz
  step          Int                 @default(0)
  nextStepAt    DateTime            @db.Timestamptz
  waitUntil     DateTime?           @db.Timestamptz
  currentTaskId String?             @db.Uuid
  stopReason    String?
  createdAt     DateTime            @default(now()) @db.Timestamptz
  updatedAt     DateTime            @updatedAt @db.Timestamptz
  @@index([status, nextStepAt])
  @@index([clientId])
  @@index([dealId])
  // UNIQUE (dealId) WHERE status IN ('ACTIVE','WAITING') — migratsiyada SQL
}

model AutoMessageRule {
  id               String      @id @default(uuid(7)) @db.Uuid
  segment          Segment
  stageId          String?     @db.Uuid
  dealStatus       DealStatus? // faqat WON yoki LOST (Zod + CHECK)
  enabled          Boolean     @default(false)
  delayHours       Int         @default(12)
  maxPerDeal       Int         @default(1)
  sendFrom         String      @default("09:00")
  sendTo           String      @default("19:00")
  textUz           String      @default("")
  textRu           String      @default("")
  attachmentFileId String?     @db.Uuid
  updatedById      String?     @db.Uuid
  createdAt        DateTime    @default(now()) @db.Timestamptz
  updatedAt        DateTime    @updatedAt @db.Timestamptz
  version          Int         @default(0)
  @@index([segment])
  // UNIQUE (segment, stageId) WHERE stageId IS NOT NULL
  // UNIQUE (segment, dealStatus) WHERE dealStatus IS NOT NULL
  // CHECK ((stageId IS NULL) <> (dealStatus IS NULL)); CHECK (dealStatus IN ('WON','LOST'))
  // CHECK (delayHours BETWEEN 0 AND 720 AND maxPerDeal BETWEEN 1 AND 100) — migratsiyada SQL
}
```

Izohlar:
- `AutomationClientState.clientId`, `FollowUpChain.dealId` boshqa modul jadvaliga tashqi kalit **qo'ymaydi** (A.1.3: modul chegarasi; o'chirish 1-modul hodisalari bilan sinxronlanadi). O'qish uchun 1-modul jadvallari bilan `JOIN` ruxsat etiladi (faqat o'qish).
- Sweep so'rovlari uchun asosiy indekslar: `awaiting_reply_digest` → `(segment, awaitingSince)`; `silence_15min` RECONCILE → `(segment, lastManualOutboundAt)`; `stale_lead_close` va AI 3 kun → `(segment, lastMessageDirection, lastMessageAt)`; zanjir → `(status, nextStepAt)`.

## 6.14. Xato kodlari

### 6.14.1. API xatolari
`AUTOMATION_RULE_NOT_FOUND` (404), `AUTOMATION_RULE_LOCKED` (409, o'chirib bo'lmaydigan qoida), `AUTOMATION_RULE_NOT_RUNNABLE` (400, qo'lda ishga tushirib bo'lmaydi), `AUTOMATION_RUN_IN_PROGRESS` (409), `AUTO_MESSAGE_NOT_FOUND` (404), `AUTO_MESSAGE_EXISTS` (409), `AUTO_MESSAGE_TARGET_INVALID` (400), `AUTO_MESSAGE_TEXT_REQUIRED` (400), `AUTO_MESSAGE_FILE_INVALID` (400), `REMINDER_SMS_ALREADY_SENT` (409), `REMINDER_SMS_NOT_ALLOWED` (409, `details.reason`: `NOT_REMINDER_TASK` | `NO_PHONE` | `SMS_NOT_CONNECTED` | `CLIENT_BLOCKED`), umumiylari `VALIDATION_ERROR`, `FORBIDDEN`, `CONFLICT`.

### 6.14.2. Harakat sabablari (`RuleFiring.reason`, `RuleRun.skipReasons`)
`ALREADY_DONE`, `CLIENT_DELETED`, `CLIENT_BLOCKED`, `HIDDEN_BUCKET`, `WHOLESALE`, `PAUSED`, `FUTURE_TASK`, `DEAL_NOT_OPEN`, `DEAL_UNSORTED`, `STATE_CHANGED`, `SUPERSEDED`, `REPLIED`, `CALLED_BACK`, `EXPIRED`, `BEFORE_ENABLED`, `NOT_FORWARD`, `MANUAL_STAGE_RECENT`, `STAGE_ROLE_MISSING`, `NO_OWNER`, `NO_RECIPIENTS`, `HAS_OPEN_TASK`, `COOLDOWN`, `PHONE_COOLDOWN`, `ALREADY_SENT_DEAL`, `DAILY_LIMIT`, `LIMIT_REACHED`, `NO_PHONE`, `INVALID_PHONE`, `STALE_SUBMISSION`, `MOBILE_APP`, `OTHER_SEGMENT_LINE`, `META_WINDOW`, `CHANNEL_NOT_ALLOWED`, `SMS_NOT_CONNECTED`, `AI_NOT_CONNECTED`, `CHAIN_ACTIVE`, `PROVIDER_REJECTED`, `WINDOW_CLOSED`, `NO_TARGET`, `PER_TICK_LIMIT`, `AI_PROVIDER_UNAVAILABLE`, `AI_QUOTA_EXHAUSTED`, `GAVE_UP`.

## 6.15. Qabul qilish mezonlari (testlar)

Testlar soxta soat (`clock`) bilan, server `TZ=UTC`, kompaniya `Asia/Tashkent`. Tashqi yuborish `INTEGRATIONS_MODE=sandbox`. Har API yo'li uchun A.4.11 dagi uchta holat (muvaffaqiyat, ruxsat yo'q, noto'g'ri ma'lumot) qo'shimcha.

**Dvigatel**
- [ ] Bir job'ni ikki marta bajarish (yoki ikki worker parallel) → bitta `RuleFiring`, bitta vazifa
- [ ] Worker harakat o'rtasida o'ldirilsa (tranzaksiya commit bo'lmagan) → qayta urinishda harakat bir marta bajariladi
- [ ] Rejali o'tish uzoq davom etsa, keyingi o'tish qulf tufayli parallel boshlanmaydi
- [ ] Bitta mijozdagi xato o'tishni to'xtatmaydi: o'tish `PARTIAL`, qolganlar bajariladi
- [ ] Ketma-ket 3 ta `FAILED` o'tish → panelda `ERROR`, admin bildirishnoma oladi (12 soatda bir marta)
- [ ] Redis'dagi kechiktirilgan job'lar o'chirib yuborilsa, RECONCILE 15 daqiqa ichida o'tkazib yuborilgan jimliklarni topadi va bir marta bajaradi
- [ ] Quruq rejimda vazifa, bosqich va xabar yo'q, `DRY_RUN` yozuvlar bor; keyin yoqilsa haqiqiy harakat to'silmaydi
- [ ] `INTEGRATIONS_MODE=sandbox`da hech bir qoida provayderga so'rov yubormaydi (adapter soxtasi chaqirilmaganini tekshirish), xabarlar `SENT` va `payload.sandbox = true`
- [ ] `isWithin({20:00, 09:00})`: 23:00 va 08:59 ichida, 09:00 tashqarida; `nextLocalTime('10:00')` 02:00 da bugungi, 11:00 da ertangi 10:00 ni beradi; `Europe/Berlin` zonasida yozgi vaqt kunida ham to'g'ri
- [ ] `company.timezone` o'zgarsa, cron rejalar yangi zonada ishlaydi

**AI bosqich**
- [ ] Xodim «450 000 so'm» yozdi → `INTERESTED`dagi murojaat `PRICE_GIVEN`ga, tarixda `actorType = AI`; «2019 yil» va «+998 90 123 45 67» narx emas
- [ ] Mashina qo'shilganda `NEW`dagi murojaat `INTERESTED`ga; `PRICE_GIVEN`dagi murojaat orqaga qaytmaydi
- [ ] Xodim 2 kun oldin bosqichni qo'lda o'zgartirgan → AI tegmaydi; 4 kun oldin → tegadi
- [ ] `FOLLOW_UP` roli yo'q segmentda 3 kunlik qoida ishlamaydi va panelda `STAGE_ROLE_MISSING`
- [ ] Bosqich nomini o'zgartirish qoidalarga ta'sir qilmaydi
- [ ] Optom va `UNSORTED` murojaatlarga tegilmaydi

**15 daqiqa qoidasi va zanjir**
- [ ] Eski tartib: xodim yozdi, 15 daqiqa jim → `silence_1`; yana yozdi, jim → `FOLLOW_UP` + `silence_2` (ertaga 10:00); yana → `silence_3`
- [ ] Mijoz yozsa yoki gaplashilsa, keyingi jimlik yana 1-dan boshlanadi
- [ ] 19:50 dagi xabar → tekshiruv ertasi 09:00 da; 3 kundan eski xabar → hech narsa
- [ ] Kelajak muddatli qo'lda vazifa yoki pauza bor mijozga vazifa qo'yilmaydi
- [ ] Yangi tartib faqat lid zanjiri yoqilgandan keyin ochilgan murojaatlarga; 3-jimlikda `FOLLOW_UP`, vazifasiz
- [ ] Zanjir: 09:30 da kirgan → 1-qadam bugun 10:00; 11:00 da kirgan → ertaga 10:00; 3-qadamda `LOST`, izoh kodi `auto_follow_up_2d`
- [ ] Zanjir davomida mijoz yozsa → `STOPPED`, ochiq qadam vazifasi yopiladi
- [ ] Xodim zanjir vazifasi sanasini 5 kunga surdi → `WAITING`; 5 kundan keyin 2 kun hisobi qaytadan
- [ ] Bir o'tishda 25 tadan ortiq qadam bajarilmaydi, qolgani keyingi daqiqada

**Eski lidlar (7+2)**
- [ ] Oxirgi xabar bizniki va 7 kundan eski → bitta yakuniy xabar, faqat 10:00–18:00 da, o'tishda 30 tagacha; mijoz kirillcha yozgan bo'lsa ruscha
- [ ] Yakuniy xabardan keyin 2 kun jim → `LOST` (`auto_9d`); mijoz yozsa yopilmaydi
- [ ] Bir jimlik epizodiga ikkinchi yakuniy xabar ketmaydi

**Javob kutayotgan mijoz**
- [ ] Mijoz yozdi, 15 daqiqa javob yo'q → bitta vazifa; xodim vazifani qo'lda yopsa shu epizodga qayta qo'yilmaydi
- [ ] Kechasi yozgan mijozga vazifa muddati 10:00; kechki avtojavob ketgan bo'lsa ham vazifa qo'yiladi
- [ ] Boshqa ochiq vazifasi bor mijozga qo'yilmaydi; 2 daqiqada 15 tadan ortiq qo'yilmaydi; «AI hozir vazifa qo'ysin» limitsiz
- [ ] Mas'ulga 15 daqiqalik Telegram kuniga bir marta; 25 soat kutgan mijoz uchun yuborilmaydi
- [ ] 30 daqiqalik jamlanma: bitta xodimga 12 ta mijoz → bitta xabar, 10 ta qator + «yana 2 ta»; ikkinchi o'tishda takrorlanmaydi; mas'ulsiz optom → adminlarga (2 tagacha)
- [ ] 15 daqiqa qoidasi vazifasi muddatidan 15 daqiqa o'tib bajarilmasa → adminlarga xodim bo'yicha jamlangan bitta xabar

**Forma, SMS, qo'ng'iroq**
- [ ] Forma signali: kunduzgi ariza → vazifa (+5 daq), Telegram (CRM bildirishnomasi va ovoz — 3-modul `FORM_SUBMITTED`, bu qoida ikkinchi bildirishnoma yaratmaydi); 5 daqiqada qo'ng'iroq urinishi bo'lmasa bitta eslatma; 15 daqiqada adminga
- [ ] Kechki ariza → Telegram yo'q; 09:00 da jamlanma; 10:00 gacha urinish bo'lmasa adminga
- [ ] Forma signali: optom, mobil ilova, telefonsiz, 30 daqiqadan eski, 24 soatda ikkinchi — o'tkazib yuboriladi, sababi yoziladi
- [ ] Forma SMS: bir murojaatga bitta; bir telefonga 24 soatda bitta; 151-SMS (`sms.sendAutomated` → `SKIPPED DAILY_LIMIT`) va chatga ichki izohni 6-modul yozadi; kechki ariza → `sms.templates.formNight`; 6-modul limitni o'zi sanamaydi
- [ ] `call.missed` → vazifa (`CALL_MISSED`, `penaltyEligible = true`) va Telegram 3 kishigacha; RECONCILE yo'q; keyin gaplashilsa vazifa yopiladi (3-modul); mas'ulsiz optom → admin
- [ ] AI ajratgan raqam → «raqamini berdi» vazifasi; oxirgi 7 kunda gaplashilgan bo'lsa yo'q
- [ ] AI ulanmagan → `ai_extract` `INACTIVE`, xato yozilmaydi; qolgan qoidalar ishlaydi

**Avtoxabar, avtojavob, eslatma SMS**
- [ ] Avtoxabar: 12 soat, 09:00–19:00, limit 1 — xodim 20:00 da yozdi → muddat 08:00, oyna yopiq → 09:00 da ketadi; 24 soatdan eski taymer → ketmaydi
- [ ] Bosqich o'zgarsa taymer yangi bosqich qoidasi bo'yicha qaytadan; hisob nolga tushadi
- [ ] Instagram'da mijoz 23 soatdan oldin yozgan → `META_WINDOW`; Telegram'da ketadi
- [ ] Pauzadagi, bloklangan, oxirgi xabari xato bilan ketgan mijozga ketmaydi
- [ ] CRUD: bir bosqichga ikkinchi qoida → `409`; 3 MB fayl → `400`; operator → `403`
- [ ] Kechki avtojavob: 20:30 da, xodim 10 daqiqa oldin yozgan → 15 daqiqa kutadi; 23:00 da → 1 daqiqa; 14 soatda ikkinchisi yo'q; optom va Instagram izohiga yo'q
- [ ] Eslatma SMS: faqat `meta.categoryIds` sozlamadagi `categoryIds` bilan kesishgan `PURCHASE_REMINDER` vazifalariga; `task.due` yo'qolsa 10 daqiqada zaxira (`listDueAutoTasks`) topadi; 08:00 da muddati kelgan vazifa → 10:00 da; 10 daqiqada 30 tadan ortiq emas; qo'lda yuborilgan vazifaga avtomatik ketmaydi va aksincha
- [ ] «Buyurtma yetkazildi» SMS: `order.delivered` (`isTest = false`) → bitta SMS (`order.{orderId}`); `order.createdAt < enabledAt`, bloklangan mijoz, telefonsiz → o'tkazib yuboriladi; `isTest = true` → hech narsa
- [ ] Davomat eslatmasi: 5-modul shartidagi xodimga bir marta (`{userId}.{sana}`); xodim «keldi» belgilangach keyingi o'tishda yuborilmaydi

**Hisobotlar**
- [ ] 19:30 hisobot kuniga bir marta; worker 19:30–20:10 o'chiq bo'lsa ham 20:15 da ketadi
- [ ] 7-modul bo'limi ro'yxatdan o'tmagan bo'lsa hisobot shu bo'limsiz ketadi
- [ ] Ertalabki reja har xodimga bitta, dushanba kuni `weekCompare` bilan; AI yo'q bo'lsa standart maslahatlar

**Tezlik**
- [ ] Proyeksiyani yangilash (`message.received` / `message.sent` tinglovchisi) p95 < 20 ms
- [ ] 100 000 mijoz va 50 000 murojaatli bazada har SWEEP so'rovi < 100 ms (`EXPLAIN`da indeks ishlatiladi)
- [ ] DELAYED job vaqti kelgandan harakatgacha p95 < 5 s
- [ ] 50 000 kutayotgan kechiktirilgan job bilan Redis xotirasi < 100 MB
- [ ] `GET /automation/rules` < 150 ms

## 6.16. Qarorlar (14.12.2026)
Umumiy qoida: **manbada qanday bo'lsa, shunday; mo'rt joylar to'g'ri loyihalanadi.**
1. **Bosqichlar `StageRole` bo'yicha** topiladi, nom bo'yicha emas: nom o'zgarsa qoida jimgina o'chib qolmasligi uchun. Rol yo'q bo'lsa panel ogohlantiradi.
2. **So'rash (polling) o'rniga hodisa + kechiktirilgan job.** Uzoq ufqli (3–9 kun) va jamlanma qoidalari indeksli SWEEP/DUE_SCAN bilan; har DELAYED qoidaga zaxira RECONCILE. Sabab: aniq vaqtda ishlaydi va bazaga yuk kam, Redis yo'qolsa ham holat tiklanadi.
3. **«Allaqachon qilindi» belgisi `RuleFiring (ruleKey, dedupeKey)` noyob juftligida**, harakat bilan bitta tranzaksiyada. Jimlik raqami va avtoxabar hisobi ham shu jadvaldan sanaladi; `Deal.autoMessageCounter` olib tashlandi (S.8).
4. **Har qoidaga alohida BullMQ navbati**: biri to'xtasa boshqasiga ta'sir qilmaydi, manbadagi «bir o'tishda N ta» limiti navbat tezligi sifatida ishlaydi va ortgani yo'qolmaydi.
5. **Yozishma proyeksiyasi** (`AutomationClientState`) 6-modulda: qoidalar xabarlar jadvalini skanerlamaydi. Har kuni 2-modul bilan solishtiriladi.
6. **«Javob» = xodimning qo'lda yozgan xabari yoki gaplashilgan qo'ng'iroq.** AI avtojavob, avtoxabar va platforma avtojavobi kutish holatini tozalamaydi: aks holda kechki avtojavob ertalab kutayotgan mijozni xodimdan yashirib qo'yadi.
7. **Avtoxabar taymeri** `max(oxirgi bizning xabar, bosqichga kirish)`dan hisoblanadi — Sozlamalardagi «bosqich o'zgarishi eski taymerni bekor qiladi» va'dasiga mos. Manbadagi o'qilmaydigan «to'xtash» belgilari saqlanmaydi.
8. **«Sotildi»/«Olmadi» avtoxabari** faqat mijozning eng oxirgi murojaati bo'lsa va faol murojaat bo'lmasa ketadi (01 4.3 dagi «yopilgan bitimga yuborilmaydi» bosqich qoidalariga tegishli deb olindi).
9. **Forma SMS bir murojaatga bir marta.** Manbadagi «14 kun» sharti alohida tekshirilmaydi: «bir lidga 1 marta» undan qattiqroq va uni o'z ichiga oladi.
10. **Kechki avtojavobdagi kutish 15 daqiqa** (02 va 03 fayllari); 06 jadvalidagi «10 daqiqa» eskirgan deb olindi.
11. **Mas'ulsiz mijozga «javob kutyapti» vazifasi qo'yilmaydi**: u «Yangi kelganlar» navbatida va 30 daqiqalik jamlanmada taqsimot ro'yxatiga ko'rinadi. «Qo'ng'iroq qilish kerak» vazifalari (javobsiz qo'ng'iroq, raqam berdi, forma) esa egasiz qolmaydi: egani 3-modul `resolveAutoTaskOwner` aniqlaydi (6.5.3).
12. **7+2 da Meta oynasi yopiq bo'lsa** yakuniy xabar ketmaydi, lekin 2 kundan keyin yopish baribir bo'ladi (manbada ham xabar «Yuborilmadi» bo'lib, hisob davom etadi).
13. **Eslatma SMS tovar turi bo'yicha** (`meta.categoryIds` ∩ `automation.reminderSms.categoryIds`), «kolodka/tormoz» so'zini qidirish kodga yozilmaydi; mahsulot kodi vazifada saqlanmaydi (S.10, 11-qaror).
14. **Sinov rejimi = `INTEGRATIONS_MODE=sandbox`** (S.10, 7-qaror), yuborish chegarasida bitta joyda. Qoidalar sinov nusxasida ham ishlaydi (vazifa, bosqich), faqat tashqariga hech narsa chiqmaydi — manbadagi «ish nazorati sinovda o'chiq» o'rniga, chunki qoidalarni sinab ko'rish mumkin bo'ladi. Qo'shimcha: qoidaning quruq rejimi va oldindan ko'rish.
15. **Qoidalarning yoqilganligi `AutomationRule`da**, parametrlari sozlamada: `enabledAt` atomik yoziladi va «faqat yoqilgandan keyin» shartlari aniq ishlaydi.
16. **Bloklangan mijozga hech bir qoida tegmaydi** (1.4.1). Pauza faqat mijozni bezovta qiladigan va lidni suradigan qoidalarni to'xtatadi; mijoz o'zi yozganiga javob talab qiladigan qoidalar ishlaydi.
17. **AI bosqich, AI vazifa, kechki avtojavob va 7+2 yakuniy xabari AI'siz ishlaydi** (aniq qoida va tayyor matn); muallif belgisi manbadagidek «AI». AI (`getAiProvider()`) faqat ma'lumot ajratish va ertalabki strategiya uchun.
18. **30 daqiqalik jamlanma ikkala segmentda** (02 7.5 batafsilroq: «optom — adminlarga»); 15 daqiqalik Telegram faqat donada (05 7.2).
19. **«Kelmagan xodim» qoidasi, bir martalik ishlar, 2 daqiqalik dublikat birlashtirish, «javob kerak»ni tozalash fon ishi va 4 soniyalik brauzer so'rovi qilinmaydi** (manbada o'chiq yoki yangi arxitekturada kerak emas, 6.2).
20. **Hisobotlar «oyna» bilan** (masalan 19:30–23:59 har 5 daqiqada, kuniga bir marta): worker aynan 19:30 da o'chiq bo'lsa ham hisobot yo'qolmaydi. Bo'limlarni egasi bo'lgan modul beradi.
21. **Standart holatlar:** manbada «standart o'chiq» deyilganlar (forma signali, lid zanjiri, forma SMS) va mijozga yangi turdagi xabar yuboradigan, kompaniya matni kerak bo'lgan qoidalar (kechki avtojavob, eslatma SMS, har avtoxabar) o'chiq; qolgan ish nazorati qoidalari yoqiq.
22. **SMS limitlari faqat 9-modulda** (`sms.limits`, `sms.sendAutomated`); 6-modul faqat «qachon yuborish» biznes shartlarini tekshiradi va `DAILY_LIMIT` da chatga izoh yozadi (S.10, 8 va 10-qarorlar).
23. **«Buyurtma berildi» avto-SMS 6-modulda** — `order_delivered_sms` (standart o'chiq): qaror 6-modulda, transport 9-modulda (S.10, 9-qaror).
24. **Javobsiz qo'ng'iroq `call.missed` hodisasi bilan**, RECONCILE yo'q: 6-modul 9-modul jadvalini o'qimaydi (S.10, 19-qaror).
25. **Davomat eslatmalarini 6-modul ishga tushiradi**, shartlarni 5-modul beradi; ertalabki reja faqat 6-modulda, 9 faqat `strategy` bo'limini beradi; 1, 3, 4, 5 hisobot bo'limlarini 6-modul o'zi yozadi (S.10, 37, 38, 40-qarorlar).
26. **Avto-vazifa nomlari, yopilishi va jarima xususiyati 3-modul registrida** (`kind`, `closeOn`, `penaltyEligible`), egasi `resolveAutoTaskOwner` (S.10, 13–15-qarorlar). Forma arizasiga CRM ichida faqat 3-modul `FORM_SUBMITTED` (S.10, 17-qaror).
27. **Eslatma SMS zaxirasi:** `task.due` yo'qolsa har 10 daqiqada `listDueAutoTasks` bilan topiladi (S.10, 21-qaror).

### Loyiha egasi qarori (16.12.2026)
28. **16.12.2026, loyiha egasi qarori:** kuryer va usta (rollar, oylik, davomat, botlar) hamda Katalog (FMSI) loyihadan olib tashlandi; manbada bor, lekin bu mijozga kerak emas. Shu sababli 6-modulda: `attendance_field_not_checked_in` qoidasi (usta/kuryer «Keldim» eslatmasi, Telegram kodlari `attendance.field_not_checked_in_self|admins`), hisobot bo'limlari `daily_summary.couriers`, `daily_summary.masters`, `team_digest.couriersOnRoad` va manba ish jadvalidagi 24 (usta/kuryer eslatmasi), 38 (katalog mashina nomlarini o'girish) bandlari olib tashlandi.

### Kod yozishda qabul qilingan qarorlar (23.12.2026)
29. **Qoidalar paneli yo'li `/settings/automation`** (6.7 da yo'l berilmagan edi).
30. **Qoida parametrlari** umumiy sozlama muharriri bilan tahrirlanadi: qiymat sozlama sxemasi bo'yicha tekshirilib `PATCH /settings` ga ketadi (alohida endpoint yo'q).
31. **Qoida yoqilishi/o'chirilishi hodisasi `admins` xonasiga ham ketadi** (6.9.1). Ilgari ketmasdi, shuning uchun boshqa adminning ochiq paneli yangilanmasdi; tuzatildi.
32. **`blockedBy` kodi `TELEGRAM_NOT_CONNECTED`** (Telegram bot ulanmagan, qoida `TELEGRAM_BOT` talab qilganda). TZ'dagi `TELEGRAM_NOT_LINKED` ogohlantirishi kodda yo'q edi: jadvaldan olib tashlandi, `blockedBy` ro'yxatiga kodga mos `TELEGRAM_NOT_CONNECTED` qo'shildi.
