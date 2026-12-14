# 9-modul. Integratsiyalar

Modullararo nomlar va imzolar: [13-shartnomalar.md](13-shartnomalar.md). Zid kelsa, shartnoma ustun.

Manba: `../03-xabarlar-kanallar.md` (3, 4, 5, 7, 8-bo'limlar), `../06-telefoniya-va-boshqalar.md` (1, 2-bo'limlar va 4-jadvaldagi integratsiya qatorlari), `../04-sotuv-katalog-yetkazish.md` (4, 5.4, 6.2, 8.1), `../01-umumiy-rollar-sozlamalar.md` (4.12–4.23, 5-bo'lim), `../05-xodimlar-oylik-vazifalar.md` (7.3).
Umumiy qoidalar: [01-arxitektura.md](01-arxitektura.md). Rollar, ruxsatlar, sozlamalar: [02-modul-0-asos.md](02-modul-0-asos.md). Mijoz, murojaat, `ingestLead`: [03-modul-1-mijozlar-lidlar.md](03-modul-1-mijozlar-lidlar.md).

Bu modul **eng oxirida** quriladi. Yadro modullari (0–8) tashqi xizmatlarni faqat interfeys va registr orqali biladi: `ChannelAdapter` va `processInboundEvent` (2-modul), `registerExternalNotifier` (3-modul), `PaymentProviderAdapter` (4-modul), `lib/ai` va `lib/sms` registrlari (S.2.10), holat registri (7-modul). Bu modul shu interfeyslarni **amalga oshiradi** (S.3.10). Integratsiya o'chiq bo'lsa ham CRM to'liq ishlaydi, faqat tegishli kanal yoki tugma bo'lmaydi.

---

## 9.1. Maqsad va chegara

**Kiradi:**
- integratsiyalar karkasi: ulanishlar jadvali, maxfiy kalitlarni shifrlash, kiruvchi webhook qabul qilish, chiquvchi navbat, rate limit, qayta urinish, holat tekshiruvi, test rejimi;
- kanal adapterlari: Telegram Business (bot), Telegram akkauntlari (MTProto), Instagram (Direct va izohlar), Facebook Messenger, WhatsApp Cloud API, SMS (Eskiz);
- telefoniya: ofis stansiyasi (PBX agent), Android SIM ilovasi, CRM'dan qo'ng'iroq, qo'ng'iroq → lid, qo'ng'iroqlar jurnali va yozuvlar;
- ovoz → matn (Aisha);
- AI provayder (Claude): javob taklifi, xulosa, ma'lumot ajratish, cheklarni o'qish, optom ro'yxatini ajratish, katalog kiritish, mashina nomlarini o'girish, murabbiy tahlillari; limitlar va xarajat hisobi;
- suhbat murabbiyi: qo'ng'iroq bahosi, kunlik hisobot, ertalabki reja, oylik jamlanma;
- kompaniya Telegram boti (xodimlar uchun): bildirishnoma transporti, menyular, Keldim/Ketdim, dam olish kuni, kuryer va usta oqimlari;
- Meta Lead Ads (webhook + har daqiqalik sinxron), Conversions API (reja), Meta ruxsatlari tekshiruvi, reklama akkauntlari holati;
- Payme va Click (to'lov havolasi, callback, imzo, bekor qilish va qaytarish);
- 1C (o'chiq holatda yetkaziladi): tovar, narx, qoldiq, kurs, mashina daraxti;
- push transporti: Android CRM qobig'i (FCM); Web Push va obunalar 3-modulda;
- Sinov rejimi (sandbox) va simulyatsiya yo'llari.

**Kirmaydi:**
| Narsa | Qaysi modulda |
|---|---|
| Xabarlar jadvali, chat, yuborish holatlari, «javob kerak», sabab oynasi, aralashuvlar jurnali, kanal tanlash qoidasi | 2-modul. Bu modul faqat adapter (transport) |
| Bildirishnoma kimga va qachon borishi, bildirishnomalar ro'yxati | 3-modul. Bu modul faqat Telegram va push **transporti** |
| Vazifalar (javobsiz qo'ng'iroq vazifasi, forma signali vazifasi) | 3 va 6-modul. Bu modul hodisa beradi |
| Avtojavob, avtoxabar, forma SMS'ini **qachon** yuborish qarori, 15 daqiqa qoidasi, AI bosqich o'tkazishi | 6-modul. Bu modul matnni yuboradi va SMS pul himoyasi limitlarini majburlaydi (`sms.limits`) |
| Buyurtma, `Invoice` (hisob), to'lov yozuvlari, katalog va tovar jadvallari | 4 va 8-modul. Bu modul provayder protokolini yozadi va ularning servisini chaqiradi |
| Davomat, dam olish kuni, smena | 5-modul. Bot faqat servisini chaqiradi |
| Kunlik ko'rsatkichlarni hisoblash (xabarlar, sotuv, vazifa), «Tizim holati» sahifasi va registri | 7-modul. Bu modul tekshiruvlarni registrga qo'shadi |
| Yetkazish, usta ishi, kuryer naqdi mantiqi | 8-modul. Bot faqat servisini chaqiradi |
| Server zaxirasi, disk tekshiruvi | Infratuzilma (7-modul registri) |
| Mijozlar mobil do'koni | 8-modulda (o'chiq, `shop.enabled = false`). 9-modul faqat `SHOP_OTP` SMS'ini beradi |
| Uzum integratsiyasi | Manbada yo'q yoki to'xtatilgan; qilinmaydi |

## 9.2. Integratsiya karkasi (hamma integratsiya uchun umumiy)

### 9.2.1. Ulanish — `Integration`
Har tashqi ulanish (bitta bot, bitta Telegram raqam, bitta Instagram akkaunt, bitta sahifa, Eskiz hisobi, Payme kassasi…) bitta qator.
| Maydon | Ma'nosi |
|---|---|
| `kind` | `IntegrationKind` (9.27-band) |
| `name` | Ko'rinadigan nom: «@kompaniya_dona», «Sahifa: X», «Eskiz» |
| `externalId?` | Tashqi ID: Telegram user ID, IG account ID, page ID, phone number ID, merchant ID. `UNIQUE (kind, externalId) WHERE deletedAt IS NULL` |
| `parentId?` | Bog'liqlik: Instagram akkaunt va sahifa → Meta ilovasi (`META_APP`) |
| `status` | `CONNECTING` / `CONNECTED` / `ERROR` / `LOGGED_OUT` / `DISABLED` |
| `config` | Json, maxfiy bo'lmagan qiymatlar (Zod sxema `kind` bo'yicha) |
| `secretsEnc?` | Shifrlangan maxfiy qiymatlar (9.2.2) |
| `testMode` | Provayderning sinov muhiti (Payme test, Eskiz test) |
| `lastEventAt`, `lastInboundAt` | Oxirgi har qanday hodisa va oxirgi mijoz xabari vaqti |
| `lastErrorAt`, `lastErrorCode`, `lastErrorText` | Oxirgi xato (maxfiy qiymatsiz) |
| `connectedAt`, `createdById`, `createdAt`, `updatedAt`, `deletedAt?`, `version` | |

- **Segment va standart akkaunt `Integration`da saqlanmaydi** (S.10, 5-qaror). Kanal ulanganda 9-modul 2-modul `ChannelAccount`ni ham yaratadi (`integrationId`, `leadSourceId`, `isDefault`; 2.10.1): shu akkauntga yozgan **yangi** mijoz `leadSourceId` orqali segmentga tushadi, `isDefault` — segmentdagi asosiy yuboruvchi akkaunt. `leadSourceId` — avtomatik yaratilgan `LeadSource` (`type = CHANNEL`), analitikada «Instagram @akkaunt» bo'lib ko'rinadi. Keyin segment, nom va standartlikni admin 2-modul `PATCH /api/v1/channel-accounts/:id` bilan o'zgartiradi. «Kuzatmaslik» ham bu yerda emas: `Setting monitor.ignored` (7-modul, 9.2.6).
- O'chirish yumshoq. O'chirilgan akkaunt orqali kelgan eski `ClientIdentity` yozuvlari qoladi; bu akkauntdan yuborish → `409 INTEGRATION_DISABLED`.
- Har ulash, uzish, kalit almashtirish va sozlama o'zgarishi `AuditLog`ga yoziladi (`integration.connect`, `integration.disconnect`, `integration.secrets_updated`, `integration.update`). Maxfiy qiymat auditga **yozilmaydi**, faqat `"[o'zgardi]"` (0.8.2).
- `status` o'zgarganda `integration.status_changed` hodisasi va `admins` xonasiga socket hodisasi yuboriladi.

### 9.2.2. Maxfiy kalitlar (A.6)
- Hamma maxfiy qiymatlar (tokenlar, parollar, API kalitlar, MTProto sessiyasi, App Secret) **faqat** `Integration.secretsEnc` ustunida saqlanadi. `Setting` jadvaliga maxfiy qiymat yozilmaydi, chunki sozlamalar keshlanadi va admin API'da to'liq qaytadi.
- Shifr: AES-256-GCM. Kalit `.env`dagi `ENCRYPTION_KEY` (base64, 32 bayt; Zod bilan ishga tushishda tekshiriladi). Har yozishda yangi tasodifiy 12 baytli IV.
- Saqlash formati: `v1.{keyId}.{iv}.{authTag}.{ciphertext}` (base64url). Ichida `kind` bo'yicha Zod sxemali JSON obyekt.
- AAD (qo'shimcha autentifikatsiya ma'lumoti) = `"{integrationId}:{kind}"`. Shunda bir qatordagi shifrlangan qiymatni boshqa qatorga ko'chirib qo'yib bo'lmaydi.
- Kalit almashtirish: `.env`da `ENCRYPTION_KEY` (yangi, `ENCRYPTION_KEY_ID`) va `ENCRYPTION_KEYS_OLD` (eski kalitlar ro'yxati). O'qishda `keyId` bo'yicha kalit tanlanadi. `pnpm secrets:rotate` buyrug'i hamma qatorni yangi kalit bilan qayta shifrlaydi.
- API maxfiy qiymatni **hech qachon** qaytarmaydi. Javobda faqat `secrets: { botToken: { isSet: true, last4: "x9Kq", updatedAt } }` ko'rinishi bor. AI kaliti uchun `last4` ham ko'rsatilmaydi (manba: «brauzerga hech qachon qaytarilmaydi»).
- Kalitni almashtirish uchun yangi qiymat yuboriladi. Bo'sh qiymat «o'zgartirmaslik» degani; o'chirish alohida `DELETE …/secrets/:name`.
- Pino `redact` ro'yxatiga `*.token`, `*.secret`, `*.password`, `*.apiKey`, `*.session`, `authorization`, `x-hub-signature-256`, `x-telegram-bot-api-secret-token` qo'shiladi.
- Shifrlangan qiymat ochilgandan keyin worker xotirasida ko'pi bilan 5 daqiqa saqlanadi (Redis'ga ochiq holda yozilmaydi).

### 9.2.3. Kiruvchi webhook oqimi
Hamma tashqi chaqiruvlar alohida yo'l ostida: `/api/hooks/{provider}/{integrationId}/…`. Bu yo'llarda JWT yo'q, CORS yopiq, tana xom holda o'qiladi (`express.raw`, limit 5 MB), chunki imzo xom baytlar bo'yicha hisoblanadi.

Ketma-ketlik (umumiy `WebhookIntake`):
1. `integrationId` bo'yicha ulanish topiladi (Redis keshi, 60 s). Topilmasa yoki o'chirilgan bo'lsa → `404` (tanasiz).
2. **Imzo tekshiruvi** provayderga qarab (jadval pastda). Kanal provayderlari (Telegram, Meta, WhatsApp) uchun tekshiruvni `adapter.verifyWebhook` bajaradi (2.10.2, xom tana bilan); qolganlarida (Eskiz, PBX, Payme, Click) shu bandning o'z ishlovchisi. Taqqoslash faqat `crypto.timingSafeEqual` bilan. Imzo xato → `401`, `integration.webhook_rejected` hisoblagichi oshadi, so'rov tanasi saqlanmaydi.
3. Tana bo'laklarga ajratiladi (Meta bitta POST'da bir nechta `entry` yuboradi) va har bo'lak uchun **dedup kaliti** olinadi (Telegram `update_id`, Meta `mid`/`leadgen_id`/comment `id`, WhatsApp `message.id` yoki `status.id+status`, Eskiz `id+status`).
4. Hammasi bitta `INSERT … ON CONFLICT (provider, dedupeKey) DO NOTHING` bilan `WebhookInbox`ga yoziladi. Takror kelgan bo'lak jimgina tashlanadi.
5. Yangi qatorlar uchun ish qo'yiladi, `jobId = inbox.id` (ikki marta qo'yilmaydi): kanal provayderlari uchun 2-modul `inbound` navbatiga `{ accountId, raw }` (2.10.4), qolganlari uchun BullMQ `integrations.inbound` navbatiga.
6. Darhol `200` qaytadi. Maqsad: p95 < 100 ms. Biznes mantiq webhook so'rovi ichida bajarilmaydi.

Istisno: Payme va Click to'lov protokoli javobni **sinxron** kutadi (9.17). Ular navbatga qo'yilmaydi, lekin baribir xom so'rov `WebhookInbox`ga yoziladi (tekshiruv uchun).

| Provayder | Imzo / himoya |
|---|---|
| Telegram Bot API | `X-Telegram-Bot-Api-Secret-Token` sarlavhasi = `setWebhook`da berilgan tasodifiy 32 baytli sir |
| Meta (Instagram, Messenger, WhatsApp, Lead Ads) | `X-Hub-Signature-256: sha256=HMAC(appSecret, rawBody)`. `GET` tekshiruvi: `hub.verify_token` = ulanishdagi tasodifiy token |
| Eskiz (yetkazish holati) | Yo'l ichidagi tasodifiy sir: `/api/hooks/eskiz/{id}/{secret}` (manba: «faqat maxfiy kalit bilan kelgan holat qabul qilinadi») |
| PBX agent | `X-Agent-Key` (bazada SHA-256 xeshi) + IP ruxsat ro'yxati |
| Android SIM ilova | `Authorization: Device <token>` (9.10.4) |
| Payme | `Authorization: Basic base64("Paycom:{key}")` |
| Click | `sign_string` MD5 (9.17.3) |

**Qayta ishlash:** kanal provayderlari uchun ishlovchi = `adapter.verifyWebhook` / `parseWebhook` → 2-modul `inbound` navbati → `processInboundEvent(accountId, event)` (9.3.2); 9-modul bu yerda biznes mantiq yozmaydi. Kanal bo'lmagan provayderlarda (Eskiz holat callback'i, PBX, Payme, Click) worker inbox qatorini oladi → shu provayderning ishlovchisi (Eskiz holati `processInboundEvent` ga `status` hodisasi bo'lib boradi) → `status = DONE`. Xato bo'lsa BullMQ qayta urinadi: 5 marta, eksponensial (5 s, 30 s, 2 daq, 10 daq, 30 daq), keyin `FAILED` va `integration.inbound_failed` hodisasi. Admin `POST /api/v1/integrations/inbox/:id/retry` bilan qayta yuboradi.
**Yo'qolishdan himoya:** har daqiqada `PENDING` holatda 2 daqiqadan ortiq turgan qatorlar qayta navbatga qo'yiladi (baza yozildi-yu Redis'ga ish tushmay qolgan holat uchun).
**Tartib:** bitta suhbatdagi xabarlar tartibi buzilmasligi uchun navbat guruhlanadi: BullMQ `group = {integrationId}:{chatExternalId}`, guruh ichida bittadan.
**Saqlash:** `DONE` qatorlar 14 kun, `FAILED` 30 kun saqlanadi, keyin tozalash ishi o'chiradi (`9.webhookInbox`, 9.21).
**Akkaunt:** yo'ldagi `integrationId` bo'yicha `ChannelAccount` (`integrationId` bog'lanishi) topiladi; Telegram Business'da bitta `integrationId` ostida bir nechta akkaunt (`connectionId`) bo'ladi va akkaunt tana ichidagi `business_connection_id` bo'yicha aniqlanadi.

### 9.2.4. Chiquvchi oqim (navbat, rate limit, retry)
- Mijozga xabarni 2-modul yaratadi (`QUEUED` holatda) va o'zining `messages.send` navbati orqali adapterning `send()` funksiyasini chaqiradi (9.3.1). Adapter tarmoq chaqiruvini bajaradi va natijani **tasniflab** `SendResult` (2.10.2) ko'rinishida qaytaradi: `{ ok: true, externalIds }` yoki `{ ok: false, reason, retryable, ambiguous? }`. Adapter xato **tashlamaydi**.
- **Rate limit** Redis'da (token bucket, Lua skript bilan atomar), kalit `rl:{kind}:{integrationId}[:{chatId}]`. Limit qiymatlari provayderning rasmiy chegaralari (har bo'limda ko'rsatilgan) va `Setting integrations.rateLimits`dan olinadi. Limit band bo'lsa ish kechiktiriladi (`DelayedError`), xato hisoblanmaydi.
- Provayder `429` yoki «flood» kodini qaytarsa, `Retry-After` yoki provayder bergan soniya bo'yicha shu akkauntning butun navbati to'xtatib turiladi (`rl:pause:{integrationId}`).
- **Xato turlari** (`SendResult { ok: false, reason, retryable, ambiguous? }`; `ChannelSendError` yo'q). `reason` — 2.3.5 `failReason` kodlaridan biri (`WINDOW_EXPIRED`, `NO_ADDRESS`, `RECIPIENT_NOT_FOUND`, `CHANNEL_DISCONNECTED`, `CONTENT_UNSUPPORTED`, `TEXT_NOT_APPROVED`, `INSUFFICIENT_BALANCE`, `QUIET_HOURS`, `RATE_LIMITED`, `NETWORK_ERROR`, `PROVIDER_ERROR`). Kanalga xos kod (9.28: `IG_WINDOW_CLOSED`, `TG_NOT_FOUND`…) `detail`da yoki adapter qo'shgan yangi `reason` sifatida qoladi:

| Tur | `SendResult` | Misol | Nima qilinadi |
|---|---|---|---|
| Qayta uriniladigan | `retryable: true` | Tarmoq/DNS uzilishi, `5xx`, `429` | Qayta urinish: 3 marta, 45 s oralig'ida, faqat yaratilganiga 20 daqiqa bo'lmagan xabarlar (manba 3.6). Keyin `FAILED` |
| Noaniq | `ambiguous: true` | So'rov ketdi, javob kelmadi (timeout) | Takror yuborish xavfli. Faqat idempotent kanalda qayta yuboriladi (Telegram MTProto `random_id`). Boshqalarida 2-modul xabarni `FAILED UNCONFIRMED` qiladi (alohida «tasdiqlanmagan» holati yo'q), xodim o'zi «Qayta yuborish»ni bosadi |
| Doimiy | `retryable: false` | 24 soat oynasi yopiq, raqam yo'q, shablon tasdiqlanmagan | Darhol `FAILED`, sabab kodi bilan |
| Avtorizatsiya | `reason: CHANNEL_DISCONNECTED`, `retryable: false` | Token yaroqsiz, sessiya chiqib ketgan | `FAILED` + `Integration.status = ERROR` (yoki `LOGGED_OUT`) + holat registrida 🔴 |

- **Idempotentlik:** har chiquvchi so'rov `OutboundSendRequest.messageId`ni idempotentlik kaliti sifatida oladi (2.10.2). Yuborilgandan keyin tashqi ID (`externalId`) 2-modul xabariga yoziladi. Navbat ishi qayta ishga tushsa va xabarda `externalId` allaqachon bo'lsa, qayta yuborilmaydi.
- **SMS** faqat ulanish bosqichidagi xatoda (`ECONNREFUSED`, `ENOTFOUND`, TLS xatosi — so'rov hali yetib bormagan) qayta yuboriladi. Javob kutish paytidagi timeout `ambiguous: true` hisoblanadi, chunki mijozga ikki marta SMS ketmasligi kerak (manba 3.6).

### 9.2.5. Fayllar
- Kiruvchi media (rasm, video, ovoz, hujjat, stiker) worker'da yuklab olinadi va 2-modul `files` servisi orqali saqlanadi (`createFileFromStream`, `purpose = INBOUND_MEDIA`; drayver `lib/storage`, `.env STORAGE_DRIVER` — S.2.4). Yuklashni 2-modul `media` navbati `adapter.fetchMedia` bilan bajaradi; adapter faqat `RemoteMediaRef` beradi.
- Yuklab olish (2-modul `media` navbati, 2.11.5) 6 martagacha qayta uriniladi, 1,5 s dan 9 s gacha oraliq bilan (manba 2.2: «buzilgan rasm qolib ketmasin»). Hammasi muvaffaqiyatsiz bo'lsa, fayl `status = FAILED` bilan qoladi, UI «fayl yuklanmadi» ko'rsatadi.
- Chiquvchi fayl provayderga **vaqtinchalik imzolangan havola** (15 daqiqa, `signFileUrl`, S.2.4) orqali beriladi yoki provayder talab qilsa yuklanadi.
- Ovoz formatlari worker'da `ffmpeg` bilan o'giriladi: Telegram ovozli xabari → OGG/Opus; Instagram/Messenger/WhatsApp → M4A (AAC). Manbada webm audio Instagram'da ishlamay «ovozni qayta yozing» xatosi chiqadi. Bizda server o'zi o'giradi, xodim qayta yozmaydi. O'girib bo'lmasa → `CHANNEL_MEDIA_UNSUPPORTED`.
- Chiquvchi fayl chegarasi 2-modulniki (8 MB). Provayder chegarasi kichikroq bo'lsa (masalan Bot API'da yuklab olish 20 MB), adapter `capabilities()` orqali bildiradi.

### 9.2.6. Holat tekshiruvi
- 7-modulning registriga har integratsiya o'z tekshiruvini qo'shadi (`registerHealthCheck`, imzo 7.7.2, S.2.9). Hamma tekshiruvlar ro'yxati 9.21-bandda.
- Tekshiruv natijasi `CheckResult { subject?, status: OK | WARN | CRIT | OFF, code, params? }` (matn kodi A.4.10). «Kuzatmaslik» — `Setting monitor.ignored` (7.7.7): ro'yxatdagi (`ignorable: true`) tekshiruv `OFF` bo'lib ko'rinadi va ogohlantirmaydi; buni 7-modul hal qiladi, bu modul `Integration.isMonitored` saqlamaydi.
- Adapter ish paytida aniqlagan xatolar (`AUTH`, ketma-ket 5 ta `RETRYABLE`) ham `Integration.lastError*`ga yoziladi va registrga darhol xabar beriladi, 20 daqiqalik tekshiruvni kutmasdan.

### 9.2.7. Test rejimi (sandbox)
Manbada «Sinov nusxasi» bor: tepada «SINOV NUSXASI — bu yerda mijozlarga hech narsa yuborilmaydi» yozuvi, xabar «Maketda yuborildi» bo'ladi, tashqi tekshiruvlar o'chiq.
- `.env`: `INTEGRATIONS_MODE = live | sandbox | off`. `production`da standart `live`, `development` va `test`da standart `sandbox`.
- `sandbox`da hamma adapterning `send()` funksiyasi `SandboxTransport`ga yo'naltiriladi: tarmoqqa chiqmaydi, `SandboxOutbox` jadvaliga yozadi va `{ ok: true, externalIds: ["sandbox:{uuid}"] }` qaytaradi. Xabar `SENT` holatida, `payload.sandbox = true` bilan saqlanadi (yangi `MOCK` holati yo'q, S.10, 7-qaror); 2-modul «Maketda yuborildi» belgisini `payload.sandbox` bo'yicha ko'rsatadi.
- `sandbox`da: tashqi holat tekshiruvlari, 1C sinxroni, Meta Lead Ads so'rovi, Meta ruxsat tekshiruvi, AI va STT chaqiruvlari o'chiq (AI va STT o'rniga soxta javob qaytaradigan `FakeAiProvider`, `FakeSttProvider`; 9-modul `FakeAiProvider`ni `registerAiProvider` bilan, sandbox SMS transportini `registerSmsService` bilan ro'yxatdan o'tkazadi, S.2.10). Public sozlama `system.sandbox = true` frontendga banner uchun beriladi.
- `off`: hamma adapterlar ro'yxatdan o'tmaydi, faqat `TEST` kanali (2-modul) ishlaydi; `getAiProvider()` `null`, `sms.isConnected()` `false` qaytaradi.
- Har ulanishda alohida `testMode` (Payme test kassasi, Eskiz test hisobi) — bu provayderning o'z sinov muhiti, sandbox'dan farqli.
- **Simulyatsiya yo'llari** (manba 3.10 «Sinov rejimi» paneli), faqat `sandbox`da va `channels.simulate` ruxsati bilan (2-modul TEST kanali yo'llari bilan bir xil ruxsat, S.5.2):
  - `POST /api/v1/dev/simulate/inbound-message` `{ channel, accountId, externalUserId, text, attachments? }`;
  - `POST /api/v1/dev/simulate/call` `{ direction, phone, userId?, answered, talkSec }`;
  - `POST /api/v1/dev/simulate/lead-ads` `{ formId, fields }`;
  - `POST /api/v1/dev/simulate/ringing` `{ phone, extensions }`.
  Ular haqiqiy webhook bilan bir xil ishlovchiga tushadi (`WebhookInbox` orqali), shuning uchun butun zanjir sinaladi.

## 9.3. Kanal adapterlari: umumiy shartnoma

### 9.3.1. `ChannelAdapter` (2-modul interfeysi, bu modul amalga oshiradi)
Interfeys **2.10.2 da kanonik** (S.3.3, S.10, 4-qaror) va bu yerda takrorlanmaydi. Bu modul har kanal uchun shu interfeysni amalga oshiradi va `registerChannelAdapter(adapter)` bilan ro'yxatdan o'tkazadi (ilova ishga tushganda, api va worker'da; bir kanalga bitta adapter): `capabilities`, `send`, `preflight?`, `verifyWebhook`, `parseWebhook`, `fetchMedia`, `transcode?`, `listStickers?`. Kanallar: `TELEGRAM`, `TELEGRAM_BUSINESS`, `INSTAGRAM`, `MESSENGER`, `WHATSAPP`, `SMS`. Adapter ulanmagan bo'lsa (`ChannelAccount` yo'q) 2-modul kanalni «Qayerga yuboriladi» ro'yxatida ko'rsatmaydi.

Avvalgi nomlar kanoniklarga almashtirilgan:
| Avval (bu fayl) | Endi (2.10.2) |
|---|---|
| `checkSendable(input)` | Ixtiyoriy `preflight(req: OutboundSendRequest)` → `{ ok: true; warnings; mode? } \| { ok: false; reason }`. Rejim (`STANDARD`, `HUMAN_AGENT`, `COMMENT_PUBLIC_AND_PRIVATE`, `COMMENT_PRIVATE_FIRST`, `BY_PHONE`) `mode`da, ogohlantirish (`SMS_NIGHT_WARNING`) `warnings`da. 24 soat oynasini yadro hisoblaydi (2.10.3), `preflight` faqat kanalga xos qoidalarni tekshiradi |
| `listAccounts(segment?)` | `ChannelAccount` jadvali (2.10.1, `GET /api/v1/channel-accounts`); akkauntni ulanganda 9-modul yaratadi (9.2.1) |
| `send(OutboundMessage)` | `send(OutboundSendRequest)`: `messageId`, `account`, `to`, `type`, `text?`, `file?`, `location?`, `sticker?`, `replyToExternalId?`, `humanAgent`, `lastInbound?`, `authorType` |
| `SendResult { status, externalIds, sentAt, note }`, `ChannelSendError` | `SendResult = { ok: true, externalIds, status?, at?, warnings? } \| { ok: false, reason, retryable, ambiguous?, detail? }` (9.2.4); `note` → `warnings` (masalan `IG_COMMENT_ONLY`) |
| `capabilities(accountId)`: `partKinds`, `chunkTextAt`, `firstContactByPhone`, `readReceipts`, `deliveryReceipts` | `capabilities(account)`: `supports`, `splitLongText` + `maxTextLength`, `canInitiateByPhone`, `receipts { delivered, read }`, `replyWindow`, `voiceMimeTypes`, `deletedContentPolicy` |
| `channelRegistry.register(adapter)` | `registerChannelAdapter(adapter)` |

- Matn bo'laklash adapter ichida (`splitLongText`), 2-modul bitta xabar yaratadi, `externalIds` esa bir nechta bo'ladi.
- `IdentityChannelState` o'qiydigan qoidalar (Instagram izoh va Direct, 9.6.6) `send` ichida bajariladi; `preflight` bazaga tegmaydigan qismini (kontent turi, telefon formati, SMS tungi ogohlantirishi) tekshiradi.

### 9.3.2. Kiruvchi oqim: adapter → 2-modul
Adapter mijozni o'zi yaratmaydi (A.1.3). `WebhookIntake` (9.2.3) xom tanani 2-modul `inbound` navbatiga qo'yadi; worker `adapter.parseWebhook(raw, account)` (sof funksiya, bazaga tegmaydi) bilan `InboundEvent[]` oladi va har hodisani alohida tranzaksiyada 2-modul servisiga beradi. `ingestLead()` (1.8) 2-modul ichida chaqiriladi. Webhooksiz oqim (MTProto, 9.5.4) hodisani `tg-worker`da o'zi `InboundEvent`ga aylantirib shu servisni chaqiradi.
```ts
// 2-modul beradigan servis (S.3.3, 2.10.4)
processInboundEvent(accountId: string, event: InboundEvent, opts?: Opts)
  : Promise<{ messageId?: string; clientId?: string; isNewClient?: boolean; duplicate: boolean }>;
// InboundEvent = { kind: 'message' | 'status' | 'readUpTo' | 'edited' | 'deleted', … } (2.10.2)
```
Avvalgi `conversations.*` chaqiruvlari `InboundEvent` turlariga almashtirilgan:
| Avval | Endi |
|---|---|
| `conversations.receiveInbound(InboundMessage)` | `{ kind: 'message', externalId, at, from: IdentityRef, type, text?, media?, location?, contact?, payload?, replyToExternalId?, albumId?, phones?, echo?, platformAuto? }` |
| `conversations.applyStatus(...)` | `{ kind: 'status', externalId, status: 'DELIVERED' \| 'READ' \| 'FAILED', at, reason?, detail? }` |
| `conversations.applyReadUpTo(...)` | `{ kind: 'readUpTo', from: IdentityRef, at }` |
| `conversations.applyClientEdit(...)` | `{ kind: 'edited', externalId, text, at }` |
| `conversations.applyClientDelete(...)` | `{ kind: 'deleted', externalId, at }` (har `externalId` uchun alohida hodisa) |

`message` maydonlarining moslik jadvali:
| `InboundMessage` (avval) | `InboundEvent` (endi) |
|---|---|
| `direction: 'OUT_DEVICE'` | `echo: {}` (kompaniya akkauntidan telefon orqali yozilgan; CRM yuborgan bo'lsa `echo.crmMessageId`) |
| `origin: 'IG_AUTOREPLY'` | `platformAuto: true` |
| `kind: 'COMMENT'` / `'STORY_REPLY'` / `'AD_REFERRAL'` | `type: 'TEXT'` + `payload.igComment { commentId, mediaId, permalink }` / `payload.storyReply { storyUrl }` / `payload.adCard { adTitle, adImageUrl }` |
| `kind: 'TEXT'` / `'MEDIA'` / `'LOCATION'` / `'STICKER'` / `'CONTACT'` | `type: MessageType` (`TEXT`, `IMAGE`, `VIDEO`, `AUDIO`, `VOICE`, `FILE`, `LOCATION`, `STICKER`, `CONTACT`) |
| `attachments: [{ fileId, status, mime, bytes, kind }]` | `media: RemoteMediaRef`. Yuklab olishni 2-modul `media` navbati `adapter.fetchMedia` bilan bajaradi (9.2.5); adapter yuklamaydi |
| `identity { externalId, username?, displayName?, avatarFileId?, phone? }` | `from: IdentityRef { externalId, username?, displayName?, avatarUrl?, phone? }`; rasmni 2-modul faylga aylantiradi |
| `channel`, `accountId`, `segment`, `leadSourceId` | `processInboundEvent` ning `accountId` argumenti; kanal, segment va manba `ChannelAccount` (`leadSourceId`) dan olinadi, adapter bermaydi |

- `duplicate = true` bo'lsa (shu `accountId + externalId` allaqachon bor, `MessageExternalRef`), 2-modul hech narsa qilmaydi. Bu ikkinchi himoya qatlami (birinchisi `WebhookInbox`).
- `from.phone` (`phones`) faqat kanal raqamni aniq bersa (WhatsApp `wa_id`, Telegram kontakt). Shunda `ingestLead` telefon bo'yicha mavjud kartani topadi va WhatsApp yozishmasi qo'ng'iroqlar bilan bitta kartada birlashadi (manba 4.14).
- Kompaniyaning o'z boti, o'z akkauntlari va o'z sahifalari hech qachon mijoz bo'lmaydi: adapter ularni `Setting company.ownChannelIds` va ulangan `Integration.externalId` ro'yxati bo'yicha tashlab yuboradi.

### 9.3.3. Instagram izoh holati — `IdentityChannelState`
24 soatlik oyna hisobini **yadro** bajaradi (2.10.3, `Message` indeksi bo'yicha, har profil — `identityId` — bo'yicha; S.8.1). `IdentityChannelState` oynani hisoblash uchun ishlatilmaydi: u faqat Instagram adapterining ichki holati (Direct ochilganmi, izohga javob berilganmi).
| Maydon | Ma'nosi |
|---|---|
| `identityId` (PK) | `ClientIdentity.id` |
| `dmOpenedAt?` | Instagram: Direct suhbat ochilgan vaqt (mijoz Direct'ga yozgan yoki shaxsiy javob o'tgan) |
| `lastCommentId?`, `lastCommentAt?` | Instagram: mijozning oxirgi izohi |
| `commentReplyDoneId?` | Shu izohga javob (ommaviy + shaxsiy) berilgan bo'lsa, izoh ID |
| `updatedAt` | |

Adapter Instagram'ning har kiruvchi Direct xabari va izohida shu qatorni `UPSERT` qiladi. Izoh va Direct qoidalari (9.6.6) faqat shu qatorni o'qiydi (bitta PK so'rov).

## 9.4. Telegram Business (kompaniya akkauntiga ulangan bot)

### 9.4.1. Maqsad
Mijoz kompaniyaning shaxsiy Telegram raqamiga yozadi. Raqamga Telegram Business → «Chat-botlar» orqali CRM boti ulangan. Xabar CRM'ga tushadi, xodim javobi kompaniya akkauntidan ketadi (manba 3.4.1, 4.12). Shu bot xodimlar boti ham (9.14), alohida bot kerak emas.

### 9.4.2. Ulanish
- `Integration kind = TELEGRAM_BOT`. Maxfiy: `botToken`, `webhookSecret` (tizim yaratadi). Config: `username`, `botId`.
- `POST /api/v1/integrations/telegram-bot` `{ botToken }`:
  1. `getMe` — token tekshiriladi (xato → `400 TG_BOT_TOKEN_INVALID`).
  2. `setWebhook(url = {PUBLIC_BASE_URL}/api/hooks/telegram/{id}, secret_token, allowed_updates = [message, edited_message, callback_query, business_connection, business_message, edited_business_message, deleted_business_messages], drop_pending_updates = false)`.
  3. `PUBLIC_BASE_URL` HTTPS bo'lmasa → `400 TG_WEBHOOK_URL_INVALID` (manbadagi «CRM domen orqali ochilmagan» xatosi).
- Bot tokeni almashtirilsa, webhook qayta o'rnatiladi. Uzishda `deleteWebhook`.
- Botni kompaniya akkauntiga ulash bo'yicha 3 qadamli ko'rsatma matni frontendda, backend faqat holatni beradi.

### 9.4.3. Biznes ulanishlari — `TelegramBusinessConnection`
`business_connection` hodisasi kelganda yoziladi yoki yangilanadi: `connectionId` (PK), `integrationId`, `tgUserId` (kompaniya akkaunti), `username?`, `displayName`, `isEnabled`, `canReply` (`rights.can_reply`), `connectedAt`, `updatedAt`.
- Bitta biznes ulanish = bitta 2-modul `ChannelAccount` (`integrationId`, `externalAccountId = connectionId`): 9-modul uni ulanish paytida yaratadi. Segment `ChannelAccount.leadSourceId` orqali: yangi akkaunt standart `RETAIL` segmentning «Telegram» `CHANNEL` manbasiga bog'lanadi. Admin 2-modul `PATCH /api/v1/channel-accounts/:id { leadSourceId }` bilan «Optom» manbasiga o'tkazadi (manba 4.12: optom raqamiga yozgan yangi mijoz Optomga tushadi).
- `isEnabled = false` yoki `canReply = false` bo'lsa, `preflight` → `{ ok: false, reason: CHANNEL_DISCONNECTED }`, `detail = TG_BUSINESS_NO_RIGHTS`.

### 9.4.4. Kiruvchi
| Hodisa | Ishlov |
|---|---|
| `business_message`, `from.id ≠ kompaniya akkaunti` | `{ kind: 'message' }` (`processInboundEvent`, `TELEGRAM_BUSINESS` akkaunti). Media `media: RemoteMediaRef`, `fetchMedia` `getFile` orqali yuklaydi |
| `business_message`, `from.id = kompaniya akkaunti` | Xodim telefondagi Telegram'dan yozgan: `echo: {}` → chatda «Telefon (Telegram)». CRM o'zi yuborgan xabar aks-sadosi kelmaydi (Bot API o'z xabarini qaytarmaydi) |
| `edited_business_message` | `{ kind: 'edited' }` → yangi matn «✎» bilan |
| `deleted_business_messages` | har xabar uchun `{ kind: 'deleted' }` → matn oxiriga «(mijoz o'chirdi)» (asl matn saqlanadi) |
| `message` (botning o'ziga shaxsiy yozish) | Xodimlar boti (9.14). Bog'lanmagan odam yozsa: «Bu bot faqat kompaniya xodimlari uchun» javobi; mijoz **yaratilmaydi** |

- Mijoz profil rasmi bir marta (`getUserProfilePhotos`, birinchi rasm) yuklanadi va `from.avatarUrl` bo'ladi, rasmni 2-modul yuklab oladi (manba 3.4).
- Bot API orqali 20 MB dan katta faylni yuklab bo'lmaydi. Bunday faylda `fetchMedia` aniq xato beradi, fayl `FAILED` bo'ladi, xabarda «Fayl juda katta — Telegram'da oching» belgisi.

### 9.4.5. «Telegram'da yozish» havolasi (mijozni bog'lash)
Manba: mijoz CRM'dagi «Telegram'da yozish» havolasi orqali o'tsa, 20 daqiqa ichida yozgan chat shu mijozga bog'lanadi.
- `POST /api/v1/clients/:id/telegram-handoff` `{ accountId? }` → `TelegramHandoff { code (6 belgi, A–Z2–9), clientId, integrationId/connectionId, expiresAt = +20 daq }` va havola: `https://t.me/{username}?text={encode("Salom! Kod: " + code)}`. Matn prefiksi `Setting telegram.handoffText`dan.
- Noma'lum profildan birinchi xabar kelganda:
  1. Matnda faol kod bo'lsa → shu mijozga bog'lanadi (1-modul `attachIdentity(clientId, identity)`), kod ishlatilgan bo'ladi;
  2. Kod bo'lmasa-yu, shu akkaunt uchun oxirgi 20 daqiqada **faqat bitta** faol havola bo'lsa → shunga bog'lanadi (manbadagi xatti-harakat);
  3. Aks holda oddiy yangi lid.
- Bog'langanda mijoz tarixiga `identity.linked_by_handoff` yoziladi, admin noto'g'ri bog'lanishni ko'radi va 1-modulda ajratadi.
- Shu havola «Telegram topilmasa» SMS'ida ham ishlatiladi (9.5.6).

### 9.4.6. Chiquvchi
- `sendMessage` / `sendPhoto` / `sendVideo` / `sendVoice` / `sendAudio` / `sendDocument` / `sendLocation` / `sendSticker`, har birida `business_connection_id`.
- Matndagi markdown yulduzchalari va pastki chiziqlari olib tashlanadi (manba 2.5), `parse_mode` ishlatilmaydi. Matn 4096 belgidan bo'linadi, sarlavha 1024 gacha.
- Javob (iqtibos): `reply_parameters.message_id`.
- Rate limit: bot bo'yicha 30 xabar/s, bitta chatga 1 xabar/s. `429` dagi `retry_after` hurmat qilinadi.
- Bot API javobi sinxron, shuning uchun bu kanalda «tasdiqlanmagan» holat yo'q: `200` → `{ ok: true }`, timeout → `{ ok: false, ambiguous: true }`.
- Xodim javob tayyorlayotganda bot `sendChatAction(typing)` yuboradi faqat xodimlar botida (manba 3.12). Mijozga «yozmoqda» yuborilmaydi.

## 9.5. Telegram akkauntlari (MTProto, raqam bo'yicha birinchi yozish)

### 9.5.1. Maqsad
Kompaniya raqamlari to'g'ridan-to'g'ri ulanadi. Business botdan farqi: mijoz hali yozmagan bo'lsa ham telefon raqami bo'yicha birinchi bo'lib yozish mumkin; o'qildi ✓✓ keladi; stiker, golosovoy, fayl, lokatsiya yuboriladi. Har raqam bitta segmentga biriktiriladi (manba 3.4.2, 4.13). Ommaviy tarqatma uchun ishlatilmaydi.

### 9.5.2. Texnik asos
- Kutubxona: **GramJS** (`telegram` npm paketi, TypeScript, ESM bilan ishlaydi). Sessiya `StringSession` sifatida `secretsEnc`da saqlanadi.
- Ulangan har raqam uchun **doimiy ulanish** kerak. U alohida jarayonda ishlaydi: `apps/api/src/tg-worker.ts` (A.1.5 dagi worker'dan alohida, chunki uzoq yashaydigan ulanishlar oddiy ish navbatiga mos emas).
- Bitta raqam bir vaqtda faqat bitta jarayonda ochiladi: Redis lock `lock:tgacc:{integrationId}` (TTL 30 s, har 10 s yangilanadi). Bir nechta `tg-worker` nusxasi bo'lsa, raqamlar ular orasida taqsimlanadi; nusxa o'lsa, 30 s ichida boshqasi oladi.
- Chiquvchi xabarlar `tg.out:{integrationId}` navbatiga tushadi, uni faqat lock egasi bo'lgan jarayon o'qiydi.
- `API ID` va `API hash` bitta marta kiritiladi va global `Integration kind = TELEGRAM_API_APP` qatorida shifrlangan saqlanadi.

### 9.5.3. Ulash oqimi
| Qadam | Yo'l | Ishlov |
|---|---|---|
| 1 | `PUT /api/v1/integrations/telegram-api-app` `{ apiId, apiHash }` | Saqlanadi (bir marta) |
| 2 | `POST /api/v1/integrations/telegram-accounts` `{ phone, segment }` | `segment` — akkaunt ulangach bog'lanadigan `CHANNEL` manbasini tanlaydi (`ChannelAccount.leadSourceId`). `auth.sendCode`. Qator `CONNECTING`. `phoneCodeHash` va vaqtinchalik sessiya Redis'da 10 daqiqa (shifrlangan) |
| 3 | `POST /api/v1/integrations/telegram-accounts/:id/code` `{ code }` | `auth.signIn`. Agar `SESSION_PASSWORD_NEEDED` → javob `{ needPassword: true, hint }` |
| 4 | `POST /api/v1/integrations/telegram-accounts/:id/password` `{ password }` | SRP bilan `auth.checkPassword`. Parol **saqlanmaydi** va logga tushmaydi |
| 5 | — | Sessiya shifrlanib saqlanadi, `status = CONNECTED`, `externalId = tg user id`, 2-modul `ChannelAccount` yaratiladi, `tg-worker` ulanishni ochadi |

- Xato kodlari: `PHONE_NUMBER_INVALID` → `TG_PHONE_INVALID`; `PHONE_CODE_INVALID`/`EXPIRED` → `TG_CODE_INVALID`; `PASSWORD_HASH_INVALID` → `TG_PASSWORD_INVALID`; `FLOOD_WAIT_X` → `429 TG_FLOOD_WAIT` (`Retry-After = X`).
- Uzish: `DELETE /api/v1/integrations/telegram-accounts/:id` → `auth.logOut`, sessiya o'chiriladi, yumshoq o'chirish.
- `PATCH …/:id { name?, config? }`. Segment va asosiy yuboruvchi raqam (`isDefault`, segment ichida bitta) 2-modul `PATCH /api/v1/channel-accounts/:id` bilan o'zgaradi.

### 9.5.4. Kiruvchi
- Faqat **shaxsiy chatlar** (guruh, kanal va botlar e'tiborga olinmaydi).
- `UpdateNewMessage` (kirish) → `{ kind: 'message' }`. `out = true` va CRM yubormagan xabar (bizning `random_id` ro'yxatida yo'q) → `echo: {}` («Telefon (Telegram)»).
- `UpdateReadHistoryOutbox` → `{ kind: 'readUpTo' }` (✓✓ «o'qildi»).
- `UpdateEditMessage` → `{ kind: 'edited' }`; `UpdateDeleteMessages` → har xabar uchun `{ kind: 'deleted' }`.
- Hodisani `tg-worker` o'zi `InboundEvent`ga aylantirib `processInboundEvent` ni chaqiradi (webhook yo'q, 9.3.2).
- **Tushib qolgan xabarlar:** ulanish uzilib qayta tiklanganda GramJS `catchUp()` (`updates.getDifference`) bilan oraliq olinadi. Qo'shimcha ravishda admin `POST /api/v1/integrations/telegram-accounts/:id/resync` `{ clientId }` bilan shu mijoz chatining oxirgi 100 xabarini `messages.getHistory` orqali qayta oladi (manba 3.4: «suhbatni Telegram'dan qayta tekshirish»). Takrorlar `externalId` bo'yicha tashlanadi.
- `externalId` = `{peerId}:{messageId}` (MTProto'da xabar ID chat ichida noyob).

### 9.5.5. Chiquvchi
- Yuboruvchi raqamni tanlash tartibi:
  1. xodim tanlagan `accountId` (2.3: «Qaysi raqamdan»);
  2. mijoz oxirgi marta yozgan raqam (`ClientIdentity.accountId` bo'yicha eng yangi `lastInboundAt`);
  3. mijoz segmentining `isDefault` akkaunti (`ChannelAccount`).
  AI va avtoxabarlar uchun 1-qadam yo'q (manba: dona → dona raqami, optom → optom raqami; mijoz boshqa raqamga yozgan bo'lsa — o'sha).
- **Idempotentlik:** `messages.sendMessage` ning `random_id` qiymati `messageId`dan hosil qilinadi (64 bit xesh). Telegram bir xil `random_id`ni ikki marta qabul qilmaydi. Shuning uchun timeout yoki tasdiqlanmagan holatda qayta yuborish **xavfsiz**: mijozga ikki nusxa ketmaydi.
- **Tasdiqlanmagan xabarlar** (manba 3.6): javobda yangi xabar ID kelmasa adapter `{ ok: false, ambiguous: true }` qaytaradi va 2-modul xabarni `FAILED UNCONFIRMED` qiladi (alohida `UNCONFIRMED` holati yo'q). Har daqiqada 1–20 daqiqa oldin yuborilgan shunday xabarlar shu `random_id` bilan 3 martagacha qayta yuboriladi; uchinchidan keyin `FAILED` qoladi, sabab «Yuborilmadi — Qayta yuborishni bosing».
- Stikerlar: 2-modul `GET /api/v1/channel-accounts/:id/stickers` adapterning `listStickers` ini chaqiradi (2.10.1) → sevimlilar, oxirgilar, o'rnatilgan paketlar va kompaniya paketi (`Setting telegram.companyStickerSet`). Natija Redis'da 1 soat keshlanadi.
- Ovozli xabar: OGG/Opus, `DocumentAttributeAudio(voice = true)` bilan.
- Rate limit: raqam bo'yicha 1 xabar/s, bitta chatga 1 xabar/s. `FLOOD_WAIT_X` bo'lsa raqam navbati X soniya to'xtaydi.

### 9.5.6. Raqam bo'yicha birinchi yozish va «Telegram topilmasa»
- Mijozda shu raqamdagi Telegram profili yo'q bo'lsa, `recipient.phone` bo'yicha: `contacts.resolvePhone`, bo'lmasa `contacts.importContacts` → Telegram user. Topilgach `ClientIdentity` yaratiladi (1-modul `attachIdentity`), keyingi xabarlar ID bo'yicha ketadi.
- Topilmasa yoki maxfiylik sozlamasi yozishga yo'l qo'ymasa → `{ ok: false, reason: 'RECIPIENT_NOT_FOUND', retryable: false, detail: 'TG_NOT_FOUND' }`. Keyin:
  1. 2-modul xabarni «Telegram'da topilmadi» bilan `FAILED` qiladi;
  2. bu modul `message.failed { reason: RECIPIENT_NOT_FOUND, channel: TELEGRAM }` hodisasini tinglab, `sms.tgNotFoundEnabled` yoqiq va SMS ulangan bo'lsa `sms.sendAutomated('TG_NOT_FOUND_LINK', { refId, clientId, phone, text, purpose })` chaqiradi (9.9.3): matn `Setting sms.templates.tgNotFound` (bo'sh bo'lsa standart), ichida `{link}` = 9.4.5 havolasi. Limit: **bir mijozga kuniga 1 marta** (`sms.limits.tgNotFoundPerClientPerDay`);
  3. xodim xabar ostida «Telegram'da topilmadi — SMS yuborildi. Qo'ng'iroq qiling yoki mijozdan @username so'rang» izohini ko'radi (9-modul `saveSystemMessage({ code: 'TG_NOT_FOUND_SMS_SENT' })` bilan yozadi).
- «📩 TG» tugmasi uchun `GET /api/v1/clients/:id/telegram-link-sms-draft` → tayyor SMS matni (havola bilan). Xodim o'zi yuboradi.

### 9.5.7. Holat
- Ulanish uzilsa (`AUTH_KEY_UNREGISTERED`, `SESSION_REVOKED`, `USER_DEACTIVATED`) → `LOGGED_OUT`, registrda 🔴 «Telegram akkaunt'da qayta ulang».
- Tarmoq uzilishi 2 daqiqadan oshsa 🟡, 10 daqiqadan oshsa 🔴.

## 9.6. Meta umumiy qismi va Instagram (Direct va izohlar)

### 9.6.1. Meta ilovasi — `Integration kind = META_APP`
Instagram, Messenger, WhatsApp va Lead Ads bitta Meta ilovasidan foydalanadi (manba 4.16: «App Secret WhatsApp'dagi bilan bir xil»).
- Config: `appId`, `graphVersion` (masalan `v23.0`; `Setting meta.graphVersion`dan, kodga qotirilmaydi), `loginConfigId`. Maxfiy: `appSecret`, `verifyToken` (tizim yaratadi).
- Webhook manzili bitta: `{PUBLIC_BASE_URL}/api/hooks/meta/{metaAppId}`. `GET` — obuna tekshiruvi (`hub.mode = subscribe`, `hub.verify_token` mos bo'lsa `hub.challenge` qaytadi). `POST` — `object` (`instagram` / `page` / `whatsapp_business_account`) bo'yicha ishlovchiga taqsimlanadi.
- Graph API chaqiruvlari umumiy `MetaGraphClient` orqali: `appsecret_proof` (HMAC-SHA256 token bilan) har so'rovga qo'shiladi; xato kodlari tasniflanadi: `190` → `AUTH`; `4`, `17`, `32`, `613`, `80007` → `RETRYABLE` (rate limit); `10`, `200` → `PERMANENT` (ruxsat yo'q).
- Javob sarlavhalaridagi `X-App-Usage` / `X-Business-Use-Case-Usage` o'qiladi: 90% dan oshsa shu akkaunt navbati 5 daqiqa sekinlashtiriladi.

### 9.6.2. Instagram akkauntini ulash
- **«Facebook bilan ulash»** (asosiy yo'l): frontend Meta oynasini `config_id` bilan ochadi → `code` → `POST /api/v1/integrations/meta/oauth/callback { code }`:
  1. `code` → qisqa token → uzoq muddatli foydalanuvchi tokeni;
  2. `/me/accounts` → sahifalar va ularning uzoq muddatli **sahifa tokenlari** (muddatsiz);
  3. har sahifaning `instagram_business_account` → Instagram akkauntlari;
  4. javobda topilganlar ro'yxati; admin qaysilarini ulashni belgilaydi → `POST /api/v1/integrations/meta/connect { pageIds, instagramIds }`;
  5. har tanlangan sahifa va akkaunt uchun `Integration` (`FACEBOOK_PAGE`, `INSTAGRAM_ACCOUNT`) va `POST /{page-id}/subscribed_apps` (maydonlar: `messages, messaging_postbacks, message_echoes, message_reads, message_edits, leadgen`; Instagram uchun `messages, messaging_seen, message_edit, comments`).
- **Qo'lda** (manba 4.15): `{ accessToken }` (va App Secret Meta ilovasida). Token turiga qarab: sahifa tokeni yoki Instagram Login tokeni (60 kunlik, yangilanadigan).
- «Messenger sahifasidan ulash»: sahifa allaqachon ulangan bo'lsa, uning tokeni bilan bog'langan Instagram akkaunt ulanadi.
- Har ulangan akkaunt uchun 2-modul `ChannelAccount` yaratiladi; `leadSourceId` (`type = CHANNEL`) avtomatik yaratiladi, segment shu manbadan (standart `RETAIL`; keyin admin 2-modul `PATCH /api/v1/channel-accounts/:id` bilan o'zgartiradi).
- Jadvalda: `@nom`, token sanasi (`tokenIssuedAt`, `tokenExpiresAt?`), holat, «O'chirish».

### 9.6.3. Tokenni yangilash (har 6 soatda, manba 2.4)
- Instagram Login tokeni (muddatli): yoshi 24 soatdan katta va muddati tugamagan bo'lsa `GET graph.instagram.com/refresh_access_token`. Yangi token shifrlanib saqlanadi, `tokenExpiresAt` yangilanadi.
- Sahifa tokeni (muddatsiz): `debug_token` bilan tekshiriladi (`is_valid`, `scopes`). Yaroqsiz → `AUTH`, 🔴 «Facebook bilan qayta ulang».
- Muddat tugashiga 7 kundan kam qolsa 🟡.

### 9.6.4. Instagram Direct — kiruvchi
| Hodisa | Ishlov |
|---|---|
| `messages` (oddiy) | `{ kind: 'message' }` (`INSTAGRAM` akkaunti). `externalId = mid`. Rasm, video, audio, fayl `media: RemoteMediaRef` (`attachments[].payload.url`); havola vaqtinchalik, shuning uchun 2-modul `media` navbati darhol yuklaydi |
| `message.reply_to.story` | `type: TEXT` + `payload.storyReply { storyUrl }`, «💬 Storyga javob» |
| `message.referral` yoki `ad`/`product` ma'lumoti | `type: TEXT` + `payload.adCard { adTitle, adImageUrl }`, «Reklama/tovar kartochkasi» (sarlavha va rasm) |
| `message.reply_to.mid` | `replyToExternalId` (iqtibos) |
| `message.is_deleted` | `{ kind: 'deleted' }`: matn «🗑 Mijoz bu xabarni o'chirdi» bilan almashtiriladi, fayllar yashiriladi, AI o'qimaydi, asl matn saqlanadi |
| `message_edit` | `{ kind: 'edited' }` |
| `messaging_seen` / `read` | `{ kind: 'readUpTo' }` (✓✓) |
| `message.is_echo` va `app_id` = bizning ilova | `echo: { crmMessageId? }`: CRM o'zi yuborgan, 2-modul uni takror deb tashlaydi (2.10.4) |
| `message.is_echo`, boshqa ilova yoki telefon | `echo: {}`, chatda «Instagram @akkaunt (telefon)» |

- **Instagram avtojavobini aniqlash** (manba 3.1): echo matni normallashtiriladi (bo'shliqlar, kichik harf) va SHA-256 xeshi `InstagramEchoStat (integrationId, textHash, count, lastAt)` jadvalida sanaladi. `count > 3` bo'lsa shu matn «Instagram avtojavob» hisoblanadi: echo `platformAuto: true` bilan keladi va 2-modul uni xodim javobi deb sanamaydi («javob kerak» o'chmaydi, birinchi javob tezligiga kirmaydi). Hisob oxirgi 30 kun bo'yicha.

### 9.6.5. Instagram izohlari — kiruvchi
- `comments` hodisasi: `id`, `text`, `from { id, username }`, `media { id, media_product_type }`, `parent_id?`.
- O'z akkauntimiz yozgan izoh (`from.id = externalId`) tashlanadi.
- `{ kind: 'message', type: 'TEXT', payload: { igComment: { commentId, mediaId, permalink } } }`. `permalink` `GET /{media-id}?fields=permalink` bilan olinadi va 24 soat keshlanadi. Chatda «💬 Izoh (post/reels ostida): matn» + post havolasi.
- Yangi odam bo'lsa 2-modul `ingestLead`ni shu akkauntning «Instagram izoh» manbasi bilan chaqiradi (har akkauntga ikkinchi `LeadSource` avtomatik yaratiladi, `kind = INSTAGRAM_COMMENT`; `payload.igComment` bor hodisada shu manba tanlanadi). Ism = `@username`. Mas'ul yo'q bo'lsa «Yangi kelganlar»ga tushadi (1.8 qoidasi).
- `IdentityChannelState.lastCommentId/At` yangilanadi.
- Izoh `message.received { kind: 'COMMENT' }` hodisasi bilan keladi (alohida `instagram.comment_received` yo'q, S.10, 33-qaror); 3-modul `NEW_MESSAGE` bildirishnomasini yaratadi.
- Direct va izoh bir xil Instagram ID'dan kelsa, ular bitta `ClientIdentity` (bitta karta). Direct ochilganini `dmOpenedAt` bildiradi.

### 9.6.6. Instagram — chiquvchi
`POST /{ig-id}/messages` (sahifa tokeni bilan `graph.facebook.com`, Instagram Login tokeni bilan `graph.instagram.com`).

**Rejim va tekshiruv qoidalari** (`send` va `preflight`). Oynani yadro hisoblaydi (2.10.3): oyna yopiq bo'lsa adapter chaqirilmaydi va xabar `FAILED WINDOW_EXPIRED`. Kanalga xos kodlar (`IG_WINDOW_CLOSED`, `IG_COMMENT_EXPIRED`, …, 9.28) `detail`da yoki 2.3.5 dagi mos `reason` bilan (`WINDOW_EXPIRED`, `COMMENT_REPLY_EXPIRED`) qaytadi. Izoh holati `IdentityChannelState` dan o'qiladi:
| Holat | Natija |
|---|---|
| Mijozning oxirgi xabari Direct, yadro oynasi ochiq (≤ 24 soat) | `STANDARD` (`messaging_type: RESPONSE`) |
| 24 soat o'tgan, ≤ 7 kun, `authorType = USER`, akkauntda `humanAgentEnabled = true` | yadro `humanAgent = true` beradi → `HUMAN_AGENT` (`messaging_type: MESSAGE_TAG`, `tag: HUMAN_AGENT`) |
| 24 soat o'tgan, `authorType` = `AI` yoki `AUTO`/`SYSTEM` | yadro `FAILED WINDOW_EXPIRED` (`detail: IG_WINDOW_CLOSED`) |
| 7 kun o'tgan yoki `humanAgentEnabled = false` | yadro `FAILED WINDOW_EXPIRED` (`IG_WINDOW_CLOSED`): «24 soatlik muddat o'tgan — mijoz yana yozishi kerak» |
| Oxirgi xabar **izoh**, `commentReplyDoneId ≠ lastCommentId`, Direct ochilgan | `COMMENT_PUBLIC_AND_PRIVATE`: izohga ommaviy javob + Direct'ga oddiy xabar (Direct oynasi qoidalari bilan) |
| Oxirgi xabar izoh, Direct **ochilmagan**, izohdan ≤ 7 kun, faqat matn | `COMMENT_PRIVATE_FIRST`: ommaviy javob + izohga shaxsiy javob (`recipient: { comment_id }`) |
| Direct ochilmagan va fayl/ovoz bor | `{ ok: false, reason: CONTENT_UNSUPPORTED, detail: IG_PRIVATE_REPLY_TEXT_ONLY }` |
| Direct ochilmagan, izohdan > 7 kun | `{ ok: false, reason: COMMENT_REPLY_EXPIRED, detail: IG_COMMENT_EXPIRED }` |

- `humanAgentEnabled` akkaunt config'ida (Meta «Human Agent» ruxsati berilganini admin belgilaydi; manba: «bu ruxsat berilgan bo'lsa»). Yoqiq bo'lsa `capabilities().replyWindow.humanAgentHours = 168` (2.10.3).
- **Izoh javobi natijasi:** ommaviy javob `POST /{comment-id}/replies`. Ikkala qism muvaffaqiyatli → `{ ok: true }`. Ommaviy o'tdi, Direct/shaxsiy o'tmadi → `{ ok: true, warnings: ['IG_COMMENT_ONLY'] }` («Izoh ostiga yozildi (Direct'ga ketmadi: sabab)»). Ommaviy o'tmadi (izoh o'chirilgan yoki yashirilgan) → `{ ok: false, reason: COMMENT_REPLY_EXPIRED, retryable: false, detail: IG_COMMENT_UNAVAILABLE }`. Muvaffaqiyatdan keyin `commentReplyDoneId = lastCommentId`: keyingi xabarlar faqat Direct'ga ketadi.
- **AI izohlarga hech qachon yozmaydi** (manba 14.11 qarori): `authorType ≠ USER` va oxirgi xabar izoh bo'lsa → `{ ok: false, reason: IG_COMMENT_AI_FORBIDDEN, retryable: false }` (adapter qo'shgan yangi `reason`).
- Matn 900 belgidan bo'linadi (manba 2.5). Fayllar: `image`, `video`, `audio` (M4A), `file` — imzolangan havola bilan. Lokatsiya Instagram'da yo'q → xarita havolasi matn sifatida.
- Javob (iqtibos): `reply_to.mid`.
- Rate limit: akkaunt bo'yicha 100 so'rov/s (Meta Send API), bitta chatga 1 xabar/s.
- Javob akkaunti: mijoz qaysi akkauntga yozgan bo'lsa, o'sha (`ClientIdentity.accountId`). Boshqa akkauntdan yozib bo'lmaydi.

## 9.7. Facebook Messenger
- Ulanish 9.6.2 dagi kabi (`FACEBOOK_PAGE`), bir nechta sahifa mumkin. Qo'lda: sahifa tokeni (manba 4.16).
- **Kiruvchi:** `messages` (matn, rasm, video, audio, fayl, lokatsiya), `message_reads` (✓✓), `message_edits`. `is_echo`: `app_id` bizniki bo'lsa `echo: { crmMessageId? }` (2-modul takror deb tashlaydi; manba: «sahifaning o'zi yuborgan xabar ikki marta yozilmaydi»), boshqa ilovadan (Meta Business Suite, telefon) bo'lsa `echo: {}`. Hodisalar `{ kind: 'message' | 'readUpTo' | 'edited' }` (9.3.2).
- **Chiquvchi:** `POST /{page-id}/messages`, Instagram'dagi 24 soat / 7 kun `HUMAN_AGENT` qoidalari bilan (yadro oynasi, 2.10.3; yopiq bo'lsa `WINDOW_EXPIRED`, `detail: MSG_WINDOW_CLOSED`). Matn 900 belgidan bo'linadi. Lokatsiya xarita havolasi bo'lib ketadi.
- **Messenger profili yo'q mijoz** (masalan Lead Ads orqali kelgan, faqat telefoni bor): `preflight` darhol `{ ok: false, reason: NO_ADDRESS, detail: MSG_NO_IDENTITY }` qaytaradi: «Bu mijozga Messenger orqali yozib bo'lmaydi — Telegram yoki SMS tanlang». Manbadagi «2 daqiqadan keyin Yuborilmadi qilish» fon ishi (4-jadval №16) kerak emas: xato yuborish paytida darhol aniqlanadi.
- Rate limit: sahifa bo'yicha Meta Send API chegarasi, chatga 1 xabar/s.
- Lead Ads shu sahifa ulanishi orqali olinadi (9.15).

## 9.8. WhatsApp Cloud API

### 9.8.1. Ulanish (manba 4.14)
- `Integration kind = WHATSAPP`, `parentId` = Meta ilovasi. Config: `phoneNumberId`, `wabaId`, `displayPhone`. Maxfiy: `systemUserToken` (doimiy), `pin` (6 raqam).
- Ulash tugmasi:
  1. `GET /{phone-number-id}?fields=display_phone_number,verified_name,status,quality_rating` — token va raqam tekshiriladi;
  2. «Ro'yxatdan o'tkazish»: `POST /{phone-number-id}/register { messaging_product: whatsapp, pin }`;
  3. `POST /{waba-id}/subscribed_apps` — ilova WABA'ga obuna; natija «akkaunt ilovaga obuna qilingan» belgisi;
  4. Meta'ga kiritiladigan webhook manzili va `verifyToken` ko'rsatiladi (9.6.1 dagi umumiy manzil).
- Bitta kompaniya raqami (manba: «WhatsApp va SMS uchun raqam bitta, o'zgartirib bo'lmaydi»). Ikkinchi raqam qo'shish texnik jihatdan mumkin, lekin UI bittasini ko'rsatadi.

### 9.8.2. Kiruvchi
- `messages[]`: `text`, `image`, `video`, `audio` (ovozli `voice: true`), `document`, `sticker`, `location`, `contacts`, `button`, `interactive`. **`reaction` chatga yozilmaydi** (manba 3.3).
- `from.externalId = wa_id`, `from.phone = "+" + wa_id`. Shunda telefon bo'yicha mavjud karta topiladi.
- Media: `GET /{media-id}` → vaqtinchalik `url` (5 daqiqa) → token bilan yuklab olinadi.
- `context.id` → `replyToExternalId`.
- `statuses[]` → `{ kind: 'status' }`: `delivered` → `DELIVERED` (✓✓), `read` → `READ`, `failed` → `FAILED` (`errors[0].code`; `131047` → `reason: WINDOW_EXPIRED`, `detail: WA_WINDOW_CLOSED`; `131026` → `reason: RECIPIENT_NOT_FOUND`, `detail: WA_NOT_ON_WHATSAPP`). `sent` e'tiborga olinmaydi: `SENT` yuborish natijasi (`SendResult`) bilan allaqachon qo'yilgan.

### 9.8.3. Chiquvchi
- `POST /{phone-number-id}/messages`. Qabul qiluvchi: WhatsApp profili bo'lsa `wa_id`, bo'lmasa mijozning asosiy telefoni yoki xodim tanlagan raqam (manba: «yangi raqamga WhatsApp», `canInitiateByPhone = true`).
- **24 soatlik qoida:** yadro hisobi (`replyWindow { hours: 24 }`, 2.10.3): shu profil bo'yicha oxirgi kiruvchi xabar 24 soatdan eski yoki yo'q bo'lsa → `FAILED WINDOW_EXPIRED` (`detail: WA_WINDOW_CLOSED`; «24 soatlik muddat o'tgan — mijoz yana yozishi kerak»). Manbada WhatsApp shablon xabarlari yo'q, shuning uchun shablon bilan oyna ochish qilinmaydi (9.30-band, 7-qaror).
- Matn 4096 belgigacha. Birinchi rasm bilan yuborilganda matn ≤ 1000 belgi bo'lsa rasm sarlavhasi (`caption`) bo'ladi (manba 2.6), aks holda alohida xabar.
- Rasm, video, audio (ovozli: OGG/Opus), hujjat, stiker (WebP), lokatsiya, `context.message_id` bilan javob.
- Yuborilgan xabar `{ ok: true, externalIds: [messages[0].id] }` → `SENT` (API `200`), keyin holatlar webhook'dan keladi. 3 daqiqadan beri `SENT` ham kelmagan bo'lsa 2-modul «⚠ yetib bormagan bo'lishi mumkin» ko'rsatadi (2-modul qoidasi).
- Rate limit: raqam bo'yicha 80 xabar/s (Cloud API standarti), bir foydalanuvchiga ketma-ket xabarlar `131056` (juftlik limiti) bo'lsa 6 s kutib qayta uriniladi.
- WhatsApp ulanmagan bo'lsa `WHATSAPP` `ChannelAccount` yo'q. Frontend `https://wa.me/{raqam}` havolasini ochadi (manba: «kompyuterdagi WhatsApp'ni ochadi»).

## 9.9. SMS (Eskiz)

### 9.9.1. Ulanish (manba 3.6, 4.17)
- `Integration kind = SMS_ESKIZ`. Config: `from` (jo'natuvchi nomi, masalan `4546` yoki tasdiqlangan nik). Maxfiy: `email`, `password`, `apiToken` (avtomatik olinadi).
- Token: `POST /api/auth/login` → JWT (30 kun). Har so'rovda `401` bo'lsa bir marta `PATCH /api/auth/refresh`, bo'lmasa qayta login. Token shifrlangan saqlanadi.
- «Ulanishni tekshirish»: login + `GET /api/user/get-limit` (balans).
- Sozlamalar sahifasi uchun `GET /api/v1/integrations/sms/status` → `{ balanceUzs, sentThisMonth, from, lastError, templates: [{ id, text, status }] }`. Shablonlar `GET /api/user/templates` dan olinadi va 1 soat keshlanadi. Eskiz yo'llarining aniq nomlari ulash paytida Eskiz hujjati bo'yicha tekshiriladi; adapter ichida bir joyda saqlanadi.

### 9.9.2. Yuborish
- `POST /api/message/sms/send { mobile_phone (998XXXXXXXXX), message, from, callback_url }`. `callback_url` = `{PUBLIC_BASE_URL}/api/hooks/eskiz/{id}/{secret}`.
- Faqat matn. Fayl yoki lokatsiya bo'lsa 2-modul capability bo'yicha rad etadi (`MESSAGE_CONTENT_UNSUPPORTED`), adapterning `preflight`i `{ ok: false, reason: CONTENT_UNSUPPORTED, detail: SMS_TEXT_ONLY }` qaytaradi («Lokatsiya SMS orqali yuborilmaydi — Telegram yoki WhatsApp tanlang»).
- Telefon yo'q → `reason: NO_ADDRESS` (`detail: SMS_NO_PHONE`). O'zbekiston raqami bo'lmasa (`+998` emas) → `NO_ADDRESS` (`detail: SMS_PHONE_UNSUPPORTED`).
- Har SMS `SmsDispatch` qatoriga yoziladi: `messageId?`, `kind` (`FORM_LEAD`, `ORDER_DELIVERED`, `PAD_REMINDER`, `TG_NOT_FOUND_LINK`, `SHOP_OTP`, `TEST`), `refId?`, `clientId?`, `phone`, `text`, `parts` (GSM-7: 160/153, UCS-2: 70/67 belgi), `eskizId?`, `status` (`QUEUED`/`SENT`/`DELIVERED`/`FAILED`/`SKIPPED`), `skipReason?`, `errorCode?`, `createdAt`.
- **Yetkazish holati:** Eskiz callback'i (`DELIVRD` → `DELIVERED`; `REJECTD`, `UNDELIV`, `EXPIRED` → `FAILED`) → `processInboundEvent(accountId, { kind: 'status', externalId: eskizId, status, at, reason? })` (9.3.2).
- **Xatolarni tarjima qilish:** Eskiz matnni rad etsa (shablon tasdiqlanmagan) → `reason: TEXT_NOT_APPROVED` (`detail: SMS_TEMPLATE_NOT_APPROVED`, «Matn tasdiqlanmagan (shablon kerak)»); balans yetmasa → `INSUFFICIENT_BALANCE` (`SMS_BALANCE_LOW`); reklama vaqti cheklovi bo'lsa → `QUIET_HOURS` (`SMS_NIGHT_AD_BLOCKED`).
- **18:00–09:00 cheklovi** (manba 3.6): bu cheklovni Eskiz o'zi qo'yadi va faqat reklama deb hisoblagan matnga. Shuning uchun CRM o'zi bloklamaydi (aks holda tunda yuboriladigan tasdiqlangan forma SMS'i ham to'xtab qoladi). Qilinadigani:
  - `preflight` hozirgi vaqt `Setting sms.adQuietHours` (`{ start: "18:00", end: "09:00" }`) ichida bo'lsa va `authorType = USER` bo'lsa, `warnings: ["SMS_NIGHT_WARNING"]` qaytaradi. Frontend «09:00 dan keyin yuboring yoki Telegram/WhatsApp'ni tanlang» tushuntirishini oldindan ko'rsatadi;
  - Eskiz rad etsa, sabab `QUIET_HOURS` (`detail: SMS_NIGHT_AD_BLOCKED`) bilan aniq yoziladi.
- Rate limit: hisob bo'yicha 5 SMS/s (`Setting integrations.rateLimits.sms`).
- Retry: faqat ulanish bosqichi xatosida (9.2.4).

### 9.9.3. Avtomatik SMS turlari va limitlar (pul himoyasi)
**Qachon** yuborishni 6-modul hal qiladi (forma SMS, «buyurtma berildi» SMS'i, kolodka eslatmasi): yoqilganlik, ariza yoshi, optom, mobil ilova arizasi va ish vaqti kabi biznes shartlari shu yerda (S.10, 8-qaror). Bu modul faqat **pul himoyasi limitlarini** (`sms.limits`) majburlaydi va har o'tkazib yuborilgan holatni sababi bilan qaytaradi. Servis `lib/sms.ts` registrida (S.2.10): 9-modul uni `registerSmsService(s)` bilan amalga oshiradi, boshqa modullar `sms.sendAutomated` ni chaqiradi; amalga oshirish yo'q bo'lsa standart `sms` `SKIPPED` / `NOT_CONNECTED` qaytaradi.
```ts
type SmsKind = 'FORM_LEAD' | 'ORDER_DELIVERED' | 'PAD_REMINDER' | 'TG_NOT_FOUND_LINK' | 'SHOP_OTP' | 'TEST';
sms.isConnected(): Promise<boolean>;
sms.sendAutomated(kind: SmsKind, input: {
  refId: string;                             // lid (dealId), buyurtma, vazifa, xabar ID
  clientId?: string; phone?: string; text: string;
  purpose?: string; authorType?: 'AUTO' | 'AI';
}, opts?: Opts): Promise<{ status: 'QUEUED' | 'SKIPPED'; reason?: SmsSkipReason; dispatchId?: string; messageId?: string }>;
```
| `kind` | Kim chaqiradi | Pul himoyasi limitlari (`sms.limits`) | Bazadagi kafolat |
|---|---|---|---|
| `FORM_LEAD` | 6 (`form_sms`) | Bir lidga 1 (`ALREADY_SENT`); bir telefonga 24 soatda 1 (`formLeadPerPhoneHours`, `PHONE_24H`); kuniga ≤ 150 (`formLeadDaily`, `DAILY_LIMIT`); telefon yo'q/noto'g'ri, mijoz bloklangan/o'chirilgan (`NO_PHONE`, `INVALID_PHONE`, `CLIENT_BLOCKED`, `CLIENT_DELETED`) | `UNIQUE (kind, refId)`; telefon kaliti Redis `sms:form:phone:{key}` (TTL 24 soat, `SET NX`); kunlik hisoblagich `sms:form:day:{sana}` (`INCR`, chegaradan oshsa `DECR` va `SKIPPED DAILY_LIMIT`) |
| `ORDER_DELIVERED` | 6 (`order_delivered_sms`) | Bitta buyurtmaga 1 (`ALREADY_SENT`) | `UNIQUE (kind, refId)` |
| `PAD_REMINDER` | 6 (`reminder_sms`) | Bir vazifaga 1 (`ALREADY_SENT`); bir tickda ≤ 30 (`padReminderPerTick`, `PER_TICK_LIMIT`) | `UNIQUE (kind, refId)`; tick hisoblagichi Redis `sms:pad:tick:{10 daqiqalik oyna}` |
| `TG_NOT_FOUND_LINK` | 9 (9.5.6) | Bir mijozga kuniga ≤ 1 (`tgNotFoundPerClientPerDay`, `DAILY_LIMIT`); yoqish `sms.tgNotFoundEnabled` | `UNIQUE (kind, clientId, dayKey)` |
| `SHOP_OTP` | 8 (`shop.otp`) | Limitlar 8-modulniki (`shop.otp`); bu yerda faqat `NOT_CONNECTED`, `INVALID_PHONE`, `PROVIDER_ERROR` | — |
| `TEST` | 9.9.4 | — | — |

- Sabablar (`SmsSkipReason`, S.2.10): `NOT_CONNECTED`, `ALREADY_SENT`, `PHONE_24H`, `DAILY_LIMIT`, `PER_TICK_LIMIT`, `NO_PHONE`, `INVALID_PHONE`, `CLIENT_BLOCKED`, `CLIENT_DELETED`, `PROVIDER_ERROR`. Biznes sabablari (`DISABLED`, `TOO_OLD`, `WHOLESALE`, `MOBILE_APP`, `OUT_OF_HOURS`) 6-modulga o'tgan: chaqiruvchi o'zi tekshiradi va shart bajarilmasa `sendAutomated` ni chaqirmaydi.
- `SKIPPED` bo'lsa natija chaqiruvchiga qaytadi; chatga ichki izohni («Forma SMS yuborilmadi: limit tugadi») faqat chaqiruvchi yozadi. `sms.dispatch_skipped` hodisasi yo'q (S.10, 10-qaror). Bugungi sonlar sabab bo'yicha `GET /api/v1/integrations/sms/stats?date=` (manba: «bugungi sanoq sabab bo'yicha admin sozlamasida ko'rinadi»).
- **Yuborish:** `clientId` bor bo'lsa 2-modul `sendSystemMessage({ clientId, authorType: input.authorType ?? 'AUTO', purpose, target: { channel: 'SMS', address: phone }, text, idempotencyKey })` chaqiriladi; xabar chatda «SMS (forma)», «SMS (avto)» muallifi bilan chiqadi (`recordOutboundSystemMessage` yo'q). `sendSystemMessage` `SKIPPED` qaytarsa (`CLIENT_BLOCKED`, `CLIENT_DELETED`, `NO_TARGET` → `NO_PHONE`) shu sabab bilan qaytariladi. `SHOP_OTP` chatga yozilmaydi (mehmon mijoz): SMS adapteriga to'g'ridan-to'g'ri beriladi.
- Forma SMS matnlari (kunduzgi va kechki) Eskiz'da tasdiqlangan shablonga **aynan teng** bo'lishi kerak, shuning uchun ular `Setting sms.templates.formDay/formNight`da saqlanadi va UI'da faqat yoqish/o'chirish bor (manba 3.6; yoqish `AutomationRule`da, 6-modul). Qaysi matn yuborilishini 6-modul tanlaydi (kechki oraliq = avtojavob soatlari, `automation.nightAutoReply.window`) va `text` sifatida beradi.

### 9.9.4. Sinov SMS
`POST /api/v1/integrations/sms/test { phone, text }` (`integrations.manage`). Eskiz test hisobida faqat «Bu Eskiz dan test» matniga ruxsat; boshqasi Eskiz xatosi bilan qaytadi. `SmsDispatch.kind = TEST`.

### 9.9.5. Holat
Balans `Setting sms.balanceWarnUzs` (standart 30 000 so'm) dan kam → 🟡, ≤ 0 → 🔴, olib bo'lmasa → 🟡.

## 9.10. Telefoniya

Ikki manba bir xil natija beradi: qo'ng'iroq mijoz suhbatiga yoziladi, kerak bo'lsa lid ochiladi (manba 06, 1-bo'lim).
| | Ofis stansiyasi (PBX) | Android SIM ilova |
|---|---|---|
| `Call.source` | `PBX` | `SIM_APP` |
| Xodimni aniqlash | `User.extension` (ichki raqam) | Ulangan qurilma egasi |
| Jiringlash oynasi | Bor (socket) | Yo'q |
| Yozuv | Agent yuklaydi | Ilova yuklaydi (≤ 80 MB) |

### 9.10.1. Qo'ng'iroq yozuvi — `Call`
| Maydon | Ma'nosi |
|---|---|
| `source`, `externalId` | `UNIQUE (source, externalId)` — takrorni tekshirish (manba 1.3.1). PBX: stansiya qo'ng'iroq ID; SIM: `{deviceId}:{deviceCallId}` |
| `direction` | `IN` / `OUT` |
| `result` | `ANSWERED` / `MISSED` / `REJECTED` / `NO_ANSWER` (chiquvchi javobsiz) |
| `phoneRaw`, `phoneE164?`, `isHidden` | Xom raqam; yashirin yoki 9 raqamdan qisqa bo'lsa `isHidden = true` |
| `clientId?`, `segment` | |
| `userId?`, `extension?`, `deviceId?`, `line?` | Kim gaplashgan / qaysi liniya |
| `startedAt`, `answeredAt?`, `endedAt`, `talkSec` | `talkSec > 0` = gaplashildi |
| `recordingFileId?`, `recordingStatus` | `NONE` / `EXPECTED` / `READY` / `MISSING` |
| `transcriptId?` | 9.11 |
| `isWholesaleLine` | Optom liniyasi (PBX liniya sozlamasi yoki SIM qurilma segmenti `WHOLESALE`) |
| `createdAt` | |

Indekslar: `(clientId, startedAt desc)`, `(userId, startedAt desc)`, `(startedAt)`, `(result, startedAt) WHERE direction = 'IN'`.
`Call` jadvali bu modulga tegishli. Chatdagi qo'ng'iroq qatori 2-modul xabari (`type = CALL`, `payload.callId` bilan; S.8.1). Birlashtirishda bu modul `registerClientMergeHook('9.merge', fn)` orqali `Call.clientId`ni ko'chiradi (S.2.3).

### 9.10.2. Tugagan qo'ng'iroqni qayta ishlash — `processCompletedCall(report)`
Ikkala manba shu bitta servisga keladi. Bitta tranzaksiyada (hodisalar commit'dan keyin):
1. **Takror:** `INSERT … ON CONFLICT (source, externalId) DO NOTHING`. Takror bo'lsa tugaydi.
2. **Raqam tahlili:** 1-modul normallashtiruvi (1.4.2). Yashirin yoki < 9 raqam:
   - chiquvchi bo'lsa → yozilmaydi (ichki qo'ng'iroq, manba 1.3.2);
   - kiruvchi bo'lsa → 1-modul `getHiddenNumberBucket(segment)` kartasiga yoziladi, **lid ochilmaydi**, bildirishnoma va vazifa yo'q (avtomatika bu kartaga tegmaydi, 1.4.1).
3. **Segment:** PBX liniya sozlamasidan yoki SIM qurilma segmentidan.
4. **Optom liniyasi + dona mijoz** (raqam faqat `RETAIL` kartada topilsa): qo'ng'iroq shu kartaga faqat tarix sifatida yoziladi, murojaat, mas'ul va bildirishnomaga tegilmaydi (manba 1.3.5). 9-qadamga o'tiladi.
5. **Kiruvchi qo'ng'iroq** → `ingestLead({ segment, channel: PHONE, phones: [raqam], name: raqam, leadSourceId: «Qo'ng'iroq» manbasi, forceStage: 'FIRST', defaultOwnerId })`:
   - yangi mijoz bo'lsa ism = raqam, manba «Qo'ng'iroq», til `uz`, aloqa vaqti 09:00–19:00 (1-modul standartlari);
   - `forceStage = FIRST` mavjud `UNSORTED` murojaatni ham 1-bosqichga o'tkazadi (1.8, 3-qadam) — manba 1.3.5;
   - `defaultOwnerId`: optom liniyasi bo'lsa — javob bergan xodim; aks holda «Telefon» manbasining standart mas'uli.
6. **Chiquvchi qo'ng'iroq**, mijoz topilmasa → `ingestLead({ …, leadSourceId: «Chiquvchi qo'ng'iroq», noDeal: true, defaultOwnerId: qo'ng'iroq qilgan xodim })`. Chiquvchi qo'ng'iroq yangi murojaat **ochmaydi** (manba 1.3.5). `noDeal` 1-modul `ingestLead`ga qo'shiladigan parametr (9.24.4).
7. **Mas'ul** (manba 1.3.4), xodim admin emas va mijoz segmentiga mos rolda bo'lsa → `claimOnFirstReply(clientId, userId)` (1.9.3):
   - kiruvchi qo'ng'iroq: faqat xodim javob bergan bo'lsa (`talkSec > 0`);
   - chiquvchi qo'ng'iroq: gaplashilmagan bo'lsa ham (qo'ng'iroq qilgan xodim mas'ulsiz mijozga mas'ul bo'ladi). Optom mijozda mas'ul qilinmaydi — bu 1.9.3 qoidasi.
8. **Javobsiz kiruvchi** (`MISSED`/`REJECTED`): `ingestLead` allaqachon `needsReply = true` qo'ygan. Javob berilgan bo'lsa «javob kerak» 9-qadamdagi `markConversationReplied` bilan o'chiriladi.
9. **Chat qatori va «javob kerak»:**
   - 2-modul `upsertCallMessage({ callId, accountId, clientId, dealId?, direction, result, durationSec?, userId?, recordingFileId?, at }, { tx })` (S.3.3; `MessageExternalRef (accountId, callId)` bo'yicha yangilanadi; `accountId` — qo'ng'iroq kanali `PHONE` akkaunti): «📲 Kiruvchi qo'ng'iroq» / «📞 Chiquvchi qo'ng'iroq» / «📲 O'tkazib yuborilgan qo'ng'iroq», davomiylik `m:ss`, chiquvchi javobsiz bo'lsa «javob bermadi», xodim ismi, «Ichki 101», raqam, liniya;
   - `talkSec > 0` yoki qo'ng'iroq chiquvchi bo'lsa 2-modul `markConversationReplied({ clientId, userId, via: 'CALL', at })` hamma murojaatlardan «javob kerak»ni o'chiradi va `conversation.replied` chiqaradi (S.10, 24-qaror).
10. **Hodisalar:**
   - `call.completed { callId, clientId, segment, userId, direction, result, talkSec, startedAt, answeredAt?, endedAt, isNewClient, isWholesaleLine, isHidden, affectsDeal }` (S.4.1; `affectsDeal = false` — optom liniyasidagi dona mijoz va yashirin raqam, ya'ni faqat tarix) — 3-modul: tegishli «kiruvchi xabar» va «javobsiz qo'ng'iroq» bildirishnomalarini o'qilgan qiladi, `talkSec > 0` bo'lsa avto-vazifalarni yopadi («Avto: qayta qo'ng'iroq qilindi»); 5-modul: faollik (qo'ng'iroq boshi va oxiri, 2 nuqta); 6-modul: proyeksiya; 7-modul: statistika.
   - `call.missed { callId, clientId, segment, phone, line, at }` (faqat kiruvchi javobsiz, yashirin emas, optom liniyasidagi dona mijoz emas) — 3-modul `MISSED_CALL`: «Javobsiz qo'ng'iroq — qayta telefon qiling» bildirishnomasi (mijozga bitta, takror bo'lsa sanog'i oshadi), push; 6-modul `missed_call`: `CALL_MISSED` avto-vazifasi va Telegram xabari (manba 1.4). Qo'shimcha tekshiruv ishi (RECONCILE) yo'q (S.10, 19-qaror).

Manbadagi «har 2 daqiqada javobsiz qo'ng'iroqlarni tekshirish» (4-jadval №1) hodisa bilan almashtiriladi: vazifa darhol ochiladi, kechikish yo'q.

### 9.10.3. Ofis stansiyasi — PBX agent
Stansiya (masalan Asterisk) yonida kichik **agent** dasturi ishlaydi. Ofis tarmog'i odatda NAT ortida, shuning uchun hamma ulanishni **agent boshlaydi** (CRM agentga ulanmaydi). Agent `Integration kind = PBX` (maxfiy: `agentKeyHash`; config: `allowedIps`, `lines: [{ number, segment, isWholesale }]`, `neverRingExtensions` (standart `["100"]`)).
Himoya: `X-Agent-Key` (SHA-256 bilan solishtiriladi) va manba IP `allowedIps`da bo'lishi shart (manba 1.7: «faqat ruxsat etilgan manzildan»). Aks holda `401`.

| Yo'l (`/api/hooks/pbx/{id}/…`) | Vazifasi |
|---|---|
| `POST ringing` `{ callId, phone, extensions[], line }` | Jiringlash boshlandi. Redis `pbx:ring:{callId}` (TTL **120 s**, manba 1.2). Raqam bo'yicha mijoz topiladi (ism yoki «Yangi mijoz»). Har ichki raqam egasiga socket `telephony.ringing { callId, phone, clientId?, clientName? }` (`user:{id}` xonasi). Ichki raqami yo'q xodimga hech narsa bormaydi |
| `POST ring-ended` `{ callId }` | Redis'dan o'chiriladi, `telephony.ring_ended` |
| `POST route` `{ callId, phone, line }` | **Mas'ul avval jiringlaydi** (manba 1.7, 11.11): mijozning mas'uli admin emas, faol, bugun dam olmayapti va ichki raqami bor bo'lsa → `{ preferExtension, preferSeconds: 10 }`, aks holda `{}`. Javob p95 < 300 ms; agent javob kelmasa odatdagi guruhga jiringlatadi |
| `POST ring-list` `{ extensions[] }` (har daqiqada) | Faqat ishdagi xodimlarni qoldirib qaytaradi (9.10.3.1) |
| `POST completed` `{ callId, direction, phone, extension?, line, answered, talkSec, startedAt, endedAt, hasRecording }` | `processCompletedCall`ga navbat orqali. `hasRecording` bo'lsa `recordingStatus = EXPECTED` |
| `PUT recordings/{callId}` (multipart, ≤ 80 MB; mp3, wav, m4a, aac, ogg, opus, amr, 3gp) | Yozuv 2-modul `files` servisi orqali saqlanadi (`createFileFromStream`, `purpose = CALL_RECORDING`), `READY`, hodisa `call.recording_attached` |
| `GET commands?wait=25` | Uzun so'rov (long-poll): CRM'dan «qo'ng'iroq qil» buyrug'i (9.10.5, 3-yo'l). Redis `BLPOP pbx:cmd:{id}` 25 s |
| `POST commands/{cmdId}/result` `{ status, error? }` | Buyruq natijasi |

- Manbadagi «brauzer har 4 soniyada jiringlayotganlarni so'raydi» o'rniga socket hodisasi ishlatiladi (A.1.6): oyna darhol chiqadi.
- Bir vaqtda bir nechta jiringlash bo'lsa, frontend birinchisini ko'rsatadi; xodim «✕» bossa shu `callId` qayta ko'rsatilmaydi (frontend holati).
- Agent 5 daqiqadan beri hech qanday so'rov yubormasa (`ring-list` har daqiqada keladi) 🔴 «Stansiya agenti aloqada emas».

#### 9.10.3.1. Jiringlash ro'yxati (manba 1.7)
Kirish: stansiyaning hozirgi `extensions[]`. Har ichki raqam uchun:
- CRM'da hech kimga tegishli bo'lmasa (ofis umumiy raqami) → o'zgarmaydi;
- `neverRingExtensions`da bo'lsa → olib tashlanadi;
- xodimga tegishli bo'lsa → faqat xodim `isActive` va 5-modul `getWorkDay(userId, bugun).isDayOff = false` bo'lsa qoladi (dam olish kuni: jadval, haftalik, botda belgilangan);
- natijada birorta ham xodim raqami qolmasa → stansiyaning asl ro'yxati qaytadi.
Natija o'zgarsa (oldingi javobdan farq qilsa) `AuditLog`ga `pbx.ring_list_changed { before, after }` yoziladi.

### 9.10.4. Android SIM ilovasi
#### Ulash (manba 1.6, 5.2)
- `POST /api/v1/telephony/devices/pairing-codes` (`telephony.devices.manage`) `{ userId, line, segment }` → `{ code: "6 xonali", expiresAt }`. Faqat faol, o'chirilmagan xodim uchun (`400 TEL_USER_INACTIVE`). Kod 15 daqiqa amal qiladi, bir marta ishlatiladi. Bazada faqat xeshi (`PhonePairingCode`).
- Ilova: `POST /api/device/v1/pair` `{ code, deviceModel, appVersion, simInfo? }` → `{ deviceToken, user: { name }, line, segment }`. `deviceToken` = tasodifiy 32 bayt; bazada SHA-256.
- **Kod tanlab topishdan himoya:** bitta IP'dan 10 ta xato → shu IP 15 daqiqa blok (`429 TEL_PAIRING_BLOCKED`); hamma IP'lardan jami 100 ta xato (15 daqiqalik oyna) → hamma amaldagi kodlar bekor qilinadi va ulash 15 daqiqa yopiladi (`503 TEL_PAIRING_LOCKED`). Xatoliklar Redis hisoblagichlarida.
- `PhoneDevice`: `id`, `userId`, `line`, `segment`, `model`, `appVersion`, `tokenHash` (noyob), `pairedAt`, `pairedById`, `lastSeenAt`, `revokedAt?`.

#### Ilova yo'llari (`Authorization: Device <token>`)
Har so'rovda: qurilma `revokedAt IS NULL`, egasi faol va o'chirilmagan (Redis keshi 60 s; `user.updated`/`user.deleted` hodisasida bekor qilinadi). Aks holda `401 DEVICE_REVOKED` (manba: «xodim o'chirilsa telefon ham ishlamay qoladi»).
| Yo'l | Vazifasi |
|---|---|
| `POST /api/device/v1/calls` `{ items: [{ deviceCallId, phone, type: IN\|OUT\|MISSED\|REJECTED, startedAt, durationSec }] }` (≤ 100 ta) | Har biri `processCompletedCall`. Gaplashilgan = `durationSec > 0` va `IN`/`OUT`; `MISSED` va `REJECTED` → `MISSED` (manba). Javob: har element uchun `accepted` / `duplicate` |
| `PUT /api/device/v1/calls/{deviceCallId}/recording` (≤ 80 MB) | Faqat **shu qurilmaning** qo'ng'irog'iga (`403 DEVICE_CALL_FOREIGN`). Format 9.10.3 dagidek |
| `GET /api/device/v1/commands?wait=25` | Uzun so'rov: «raqam ter» buyrug'i |
| `POST /api/device/v1/commands/{id}/ack` `{ status: DIALING\|FAILED, error? }` | Natija → socket `telephony.dial_status` xodimga |
| `POST /api/device/v1/heartbeat` `{ pendingCalls, pendingRecordings, missingRecordings }` | Holat. `lastSeenAt` har daqiqada ko'pi bilan 1 marta yoziladi (Redis `SET NX EX 60` bilan) |
| `DELETE /api/device/v1/self` | «Telefonni CRM'dan ajratish» (ilovadan) |

- Buyruqlar navbati: Redis ro'yxati `dev:cmd:{deviceId}`. Buyruq 45 s ichida olinmasa eskiradi (`EXPIRED`), 60 s dan keyin o'chiriladi (manba 1.6). Manbadagi «telefon har necha soniyada so'raydi» o'rniga uzun so'rov: buyruq telefonga 1 s ichida yetadi va trafik kam.
- Admin: `GET /api/v1/telephony/devices` (xodim, liniya, model, «oxirgi aloqa»), `DELETE /api/v1/telephony/devices/:id` («Ajratish», tasdiq frontendda; `revokedAt`, audit).
- APK: `GET /api/v1/telephony/app/apk` → `files` servisidagi oxirgi APK (`purpose = APK`; ochiq havola emas, `telephony.devices.manage` bilan). Fayl yo'q bo'lsa `404 TEL_APK_NOT_BUILT` (manba: «fayl serverda yig'ilmagan bo'lsa ogohlantirish»).
- Holat: ish vaqtida (`Setting telephony.deviceMonitorHours`, standart 09:30–19:00) qurilma 30 daqiqadan beri aloqa qilmasa 🟡 «Telefonda ilovani oching… aks holda qo'ng'iroqlar CRM'ga tushmaydi».

### 9.10.5. CRM'dan qo'ng'iroq — `POST /api/v1/telephony/dial`
Ruxsat `telephony.dial`. Tana: `{ clientId?, phone, via?: 'AUTO' | 'DEVICE' | 'SOFTPHONE' | 'PBX', interventionReason? }`.
- Sabab kerakmi, buni 2-modul `checkIntervention(actor, clientId)` hal qiladi (sozlama va ruxsat bo'yicha, 2.8; rol nomi bu yerda tekshirilmaydi, S.10, 30-qaror). `required = true` bo'lsa `interventionReason` majburiy (`400 INTERVENTION_REASON_REQUIRED`), keyin 2-modul `recordIntervention({ actor, clientId, kind: 'CALL', reason })` chaqiriladi (manba 3.10).
- `AUTO` tanlash tartibi (manba 1.5):
  1. Xodimning faol `PhoneDevice`i bor **va** (so'rov `MOBILE` sessiyadan **yoki** xodimda ichki raqam yo'q) → buyruq qurilmaga → `{ mode: 'DEVICE' }` («📱 Telefoningiz raqam termoqda — telefonni oling»). Qurilma 2 daqiqadan beri aloqada bo'lmasa va ichki raqam yo'q → `409 TEL_DEVICE_OFFLINE` («Telefon ilovasiga ulanib bo'lmadi — telefonda ilova ochiqligini tekshiring»).
  2. Ichki raqami bor → `{ mode: 'SOFTPHONE', uri: 'sip:{e164}' }`. Frontend kompyuterdagi dasturni (MicroSIP) havola bilan ochadi: «📞 MicroSIP raqam termoqda: +raqam». Serverda faqat audit.
  3. `via = 'PBX'` (zaxira yo'l) → agent buyruq navbatiga `{ extension, phone }` (30 s amal qiladi). Ichki raqam yo'q → `400 TEL_NO_EXTENSION`; raqam 9 xonali (milliy) bo'lmasa → `400 TEL_PHONE_INVALID`.
- Natija qo'ng'iroq tugagach 9.10.2 bo'yicha avtomatik yoziladi.

### 9.10.6. Qo'lda qo'ng'iroq natijasi
`POST /api/v1/clients/:id/call-result` `{ outcome: 'TALKED' | 'NO_ANSWER' | 'BUSY' | 'OTHER', comment?, nextContactAt? }` (manba 1.5: «kartadagi chiquvchi qo'ng'iroq oynasi»).
- `TALKED` → 2-modul `markConversationReplied({ clientId, userId, via: 'CALL', at })` («javob kerak»ni o'chiradi, `conversation.replied` chiqadi: 3-modul javob kutish vazifasini yopadi, 6-modul taymerlarni to'xtatadi) va 1-modul `recordClientEvent` («Qo'ng'iroq orqali gaplashildi»); `claimOnFirstReply` shu servis ichida. `call.manual_talked` hodisasi yo'q (S.10, 24-qaror).
- Boshqasi → 3-modul `createTask(input, actor, opts)` («Keyingi aloqa», `nextContactAt`). `nextContactAt` majburiy (`400 VALIDATION_ERROR`).

### 9.10.7. Qo'ng'iroqlar jurnali
`GET /api/v1/calls?clientId=&userId=&direction=&result=&from=&to=&cursor=` — admin (`calls.readAll`) hammasini; boshqalar o'zi gaplashgan va mas'uli o'zi bo'lgan mijozlar qo'ng'iroqlarini. `GET /api/v1/calls/:id/recording` → 15 daqiqalik imzolangan havola (`signFileUrl`, `Range` qo'llab-quvvatlanadi, pleyer uchun).

## 9.11. Ovoz → matn (Aisha)

### 9.11.1. Interfeys
```ts
interface SpeechToTextProvider {
  transcribe(input: { fileId: string; mime: string; durationSec: number; language: 'uz' | 'ru' | 'en'; diarize: boolean })
    : Promise<{ text: string; segments: Array<{ speaker: 1 | 2; startSec: number; endSec: number; text: string }>; billedSec: number }>;
  verify(): Promise<{ ok: boolean; code?: 'STT_KEY_INVALID' | 'STT_NO_PERMISSION' }>;
}
```
Amalga oshiruvchi: `AishaSttProvider` (Aisha API; aniq yo'llar adapter ichida). `Integration kind = STT_AISHA`, maxfiy `apiKey`. 2-modulga `registerTranscriber(impl)` (2.15.4) bilan ulanadi: `Transcriber.request({ messageId, userId, manual })` ishni `Transcript` qatori va navbatga aylantiradi; natijani 9-modul `setMessageTranscript(messageId, { status, text?, analysis?, error? })` bilan 2-modulga yozadi (S.8.1).

### 9.11.2. Natija — `Transcript`
`Transcript` — ish, hisob-kitob va segmentlar jadvali (9-modul); chatda ko'rsatiladigan matn va tahlil 2-modul `MessageTranscript`ida (S.8.1).
`id`, `subjectType` (`CALL` | `MESSAGE`), `subjectId`, `clientId`, `userId?` (qo'ng'iroq egasi), `mode` (`AUTO` | `MANUAL`), `status` (`QUEUED`/`RUNNING`/`DONE`/`NO_SPEECH`/`FAILED`), `attempts`, `errorCode?`, `text?`, `segments` (Json, «1-ovoz / 2-ovoz»), `summary` (Json: `{ wants, agreed, nextStep, vehicle?, region? }`), `audioSec`, `billedSec`, `credits` (Decimal), `createdAt`, `completedAt?`.
`UNIQUE (subjectType, subjectId)`. Indeks `(status, createdAt)`, `(userId, createdAt)`.

### 9.11.3. Avtomatik rejim (manba 1.8, 7.1)
Ish `stt.auto` (har 30 s, Redis lock) va yozuv kelganda darhol (`call.recording_attached`). Shartlar:
- `stt.auto.enabled` va `stt.auto.calls` yoqiq (ovozli xabarlar uchun `stt.auto.voiceMessages`, standart **o'chiq**);
- faqat **bugungi** (kompaniya vaqt zonasida) qo'ng'iroqlar, `talkSec ≥ stt.minCallSec` (standart **90**);
- kunlik umumiy limit `stt.dailyLimitMinutes` (standart **12**; `0` = limitsiz), tugasa ertaga davom etadi;
- har xodimga kuniga `stt.perUserDaily` (standart **4**) ta;
- navbat: bugun eng kam o'girilgan xodimning qo'ng'irog'i birinchi, keyin eskisi birinchi;
- bir tickda ko'pi bilan 8 ta.
Limit poygaga chidamli: ishdan oldin Redis'da atomar **band qilinadi** (`INCRBY stt:day:{sana}:sec`, `INCR stt:day:{sana}:user:{id}`; Lua skript chegarani tekshiradi). Xato bo'lsa band qilingan qism qaytariladi. Shunda bir nechta worker limitdan oshmaydi.
Xato: 2 martagacha qayta uriniladi; `STT_KEY_INVALID`, `STT_NO_PERMISSION`, `STT_BALANCE_EMPTY` da urinilmaydi.

### 9.11.4. Qo'lda
Yo'l 2-modulda: `POST /api/v1/messages/:id/transcribe` (ruxsat `stt.transcribe`; 2.15.4). `POST /api/v1/stt/transcribe` olib tashlangan (S.10, 31-qaror): qo'ng'iroq uchun ham shu yo'l, uning `CALL` xabari bo'yicha. 2-modul `Transcriber.request({ messageId, userId, manual: true })` ni chaqiradi, 9-modul `Transcript`ni (`mode = MANUAL`) yaratadi. Limitlar qo'llanmaydi (manba: «qo'lda bosish ishlayveradi»). Ovozli xabarlar: Telegram, WhatsApp, Instagram, Messenger. Natija socket `transcript.completed` bilan keladi, 2-modul `message.updated` yuboradi.
Suhbat xulosasi (9.12) uchun 2-modul oxirgi 3 tagacha qo'ng'iroqni (kamida 15 s, jami ~10 daqiqa) `manual: true` bilan so'raydi.

### 9.11.5. Tahlil va kartaga yozish
`DONE` bo'lgach AI `CALL_SUMMARY` vazifasi (9.12) 3 qatorli xulosa va mashina/viloyatni ajratadi. Nutq topilmasa `NO_SPEECH` («nutq topilmadi»). Natija 2-modulga `setMessageTranscript(messageId, { status: 'DONE', text, analysis })` bilan yoziladi: xabar ostida «🤖 AI tahlil» va «📝 Matni» bloklarini 2-modul `MessageTranscript`dan ko'rsatadi. Hodisa `transcript.completed { transcriptId, subjectType, subjectId, clientId, summary }`: 6-modul ma'lumot ajratish qoidasi bilan mashina/viloyatni kartaga yozadi; 9.13 murabbiy baholashga oladi.

### 9.11.6. Balans va xarajat
Aisha balansni API orqali bermaydi. Admin `PUT /api/v1/integrations/stt/balance { credits }` bilan kiritadi (`balanceSetAt`). Har o'girish `billedSec / 60 × stt.pricePerMinute` kredit sarflaydi. Qoldiq = kiritilgan − `SUM(credits) WHERE completedAt ≥ balanceSetAt`. Qoldiq `stt.balanceWarnMinutes` dan kam → 🟡, ≤ 0 → 🔴 va avtomatik rejim to'xtaydi (`STT_BALANCE_EMPTY`). Holat sahifasi: ulanish, shu oy o'girilgan soni va daqiqasi, bugungi daqiqa, qoldiq kredit va daqiqa.

## 9.12. AI provayder (Claude)

### 9.12.1. Interfeys (`lib/ai` registri, bu modul amalga oshiradi)
`AiProvider` va `AiTask` `lib/ai.ts` da (S.2.10); 9-modul `registerAiProvider(p)` bilan amalga oshiradi, iste'molchilar (2, 4, 6, 8) `getAiProvider()` oladi (`null` — ulanmagan yoki `INTEGRATIONS_MODE = off`; shunda tugma yoki qoida jim o'chadi). Avvalgi «6-modul `AiProvider`» va 8-modul `registerCatalogAiExtractor` / `registerCatalogTranslator` hook'lari shu registrga almashtirilgan.
```ts
interface AiProvider {
  isEnabled(task: AiTask): Promise<boolean>;
  run<T extends AiTask>(task: T, input: AiTaskInput[T], ctx: {
    actor: Actor;                         // S.2.1: USER, AI yoki SYSTEM
    clientId?: string; segment?: Segment;
    priority?: 'INTERACTIVE' | 'BACKGROUND';
  }): Promise<{ data: AiTaskOutput[T]; usageId: string; model: string }>;   // xato: AiError(code)
}
type AiTask =
  | 'REPLY_SUGGEST' | 'CHAT_SUMMARY' | 'EXTRACT_CLIENT_INFO' | 'RECEIPT_READ'
  | 'WHOLESALE_LIST_PARSE' | 'CATALOG_IMPORT' | 'CAR_NAME_TRANSLATE' | 'STAGE_SIGNALS'
  | 'TASK_SUGGEST' | 'CALL_SUMMARY' | 'CALL_COACH' | 'COACH_DAILY_ADVICE'
  | 'COACH_MORNING_STRATEGY' | 'COACH_TIPS' | 'COACH_MONTHLY_MISTAKES';
registerAiProvider(p: AiProvider): void;
getAiProvider(): AiProvider | null;
```
Har vazifaning kirish va chiqish sxemasi Zod bilan `packages/shared/ai-tasks.ts`da. Chiqish **har doim** sxema bo'yicha tekshiriladi.

| Vazifa | Kim chaqiradi | Model (standart) | Natija |
|---|---|---|---|
| `REPLY_SUGGEST` | ✨ tugma (2-modul) | `main` | 1–4 gaplik javob matni. **Hech narsa yubormaydi** |
| `CHAT_SUMMARY` | 📝 tugma (2-modul) | `main` | 3 qator: istak / kelishuv-bosqich / keyingi qadam |
| `EXTRACT_CLIENT_INFO` | 🔎 tugma va avtomatik (6-modul) | `fast` | `{ name?, vehicle?: { make, model, year?, fuel? }, region?, phones[], partNeeded? }` — faqat aniq aytilgani |
| `RECEIPT_READ` | Chek o'qish (9.12.7) | `fast` | `{ isReceipt, amount, currency, date, from, to, cardLast4, service, success }` |
| `WHOLESALE_LIST_PARSE` | Optom ro'yxati (4-modul) | `fast` | ≤ 200 qator `{ raw, catalogNo, vehicle, position, quality, qty }` |
| `CATALOG_IMPORT` | Katalog «✨ AI bilan to'ldirish» (8-modul) | `main` | `{ fmsi, otherFmsi[], oe[], makers[], brandCodes[] }` |
| `CAR_NAME_TRANSLATE` | Katalog fon ishi (8-modul) | `fast`, Batch | Xitoycha nom → lotin |
| `STAGE_SIGNALS` | AI bosqich o'tkazishi (6-modul) | `fast` | `{ vehicleIdentified, priceGiven }` |
| `TASK_SUGGEST` | «AI hozir vazifa qo'ysin» (6-modul) | `fast` | `{ needed, text, dueAt? }` |
| `CALL_SUMMARY` | 9.11.5 | `fast` | 3 qator + mashina/viloyat |
| `CALL_COACH` | 9.13.2 | `fast` | Baho (9.13.2) |
| `COACH_DAILY_ADVICE`, `COACH_MORNING_STRATEGY`, `COACH_TIPS` | 9.13 | `main` | Maslahat matni |
| `COACH_MONTHLY_MISTAKES` | 9.13.5 | `main`, Batch | Har xodimga 3 kamchilik `×soni` |

Avtojavob matni va 7 kunlik yakuniy xabar AI yozmaydi — ular tayyor matn (manba 4.2, 3.9), 6-modul shablondan oladi. Shuning uchun `AiProvider`da avtojavob vazifasi yo'q.

### 9.12.2. Modellar va ulanish
- Rasmiy SDK `@anthropic-ai/sdk`. `Integration kind = AI_CLAUDE`, maxfiy `apiKey` (`sk-ant-` bilan boshlanishi shart, aks holda `400 AI_KEY_FORMAT`).
- Model ID'lari kodga yozilmaydi, `Setting ai.models`da saqlanadi. Standart (14.12.2026 holatiga eng so'nggi modellar):

| Rol | Model ID | Narx (1M token, kiritish / chiqarish) |
|---|---|---|
| `main` — asosiy javob, xulosa, maslahat | `claude-opus-5-5` | $4 / $20 |
| `fast` — oddiy va ommaviy vazifalar | `claude-haiku-5-5` | $0.10 / $0.50 |

  Manba 5.4: «oddiy vazifalar arzon model bilan, asosiy javob/xulosa asosiy model bilan». Admin xohlasa `ai.models.main`ni `claude-sonnet-5-5` ($2 / $10) qiladi. Har vazifa uchun model va `effort` `Setting ai.tasks`da o'zgaradi.
- So'rov qoidalari (joriy API bo'yicha):
  - javob formati `output_config.format` (JSON sxema) bilan; `tool_choice` majburlash va assistant prefill ishlatilmaydi (yangi modellarda `400`);
  - `temperature`/`top_p` yuborilmaydi;
  - `output_config.effort`: `REPLY_SUGGEST`, `CHAT_SUMMARY` — `low`; `CATALOG_IMPORT`, `COACH_*` — `medium`; `fast` vazifalar — `low`. Opus 5.5 da fikrlash doim adaptiv, uni faqat `effort` boshqaradi;
  - `stop_reason = refusal` tekshiriladi → `AI_REFUSED`. `main` model uchun server tomonidagi zaxira (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`) yoqiq;
  - `stop_reason = max_tokens` → `AI_BAD_RESPONSE`;
  - rasm (chek, optom ro'yxati skrinshoti, katalog skrinshoti) `image` bloki, PDF chek `document` bloki bilan.
- **Kesh** (manba: «doimiy ko'rsatmalar keshlanadi»): `system` = (1) vazifa qoidalari, (2) kompaniya ma'lumoti bloki (`ai.companyInfo`). Ikkalasidan keyin `cache_control: ephemeral`. O'zgaruvchan qism (yozishma, karta) `messages`da. `system`ga vaqt yoki ID yozilmaydi. `usage.cache_read_input_tokens` `AiUsage`ga yoziladi.
- **Batch:** `CAR_NAME_TRANSLATE` va `COACH_MONTHLY_MISTAKES` shoshilinch emas — Message Batches API orqali (50% arzon). Natija kelguncha 9.13.5 da eski kesh ko'rsatiladi.
- Timeout: `INTERACTIVE` 30 s, `BACKGROUND` 120 s. SDK o'zi 2 marta qayta urinadi (`429`, `5xx`); bundan keyin `AI_UNAVAILABLE`.

### 9.12.3. Kontekst (manba 5.1, 5.2)
`REPLY_SUGGEST` va `CHAT_SUMMARY` uchun 2-modul `getConversationContext(clientId, { limit: 30 })` beradi:
- oxirgi 30 xabar (ichki izohlarsiz; mijoz o'chirgan Instagram xabarlarisiz; fayllar «[rasm: chek emas]» yoki tasdiqlangan bo'lsa «[to'lov cheki: summa…]» ko'rinishida; ovoz va qo'ng'iroqlar matni va qisqa tahlili bilan);
- karta: ism, telefon, mashinalar, viloyat, segment, til;
- kanal va Telegram'da qaysi raqamdan ketayotgani;
- xodim yozgan **istak/ishora** (yozish maydonidagi matn).
Qoidalar matni (`ai.prompts.*`, seed bilan to'ldiriladi, admin tahrirlay oladi): narx/mavjudlik/muddatni o'ylab topmaydi («menejer aniqlab beradi»), emoji yo'q, aytilgan mashina/detalni qayta so'ramaydi, «to'lov qabul qilindi» faqat tasdiqlangan chekda, til — o'zbek lotin, mijoz ruscha yozsa ruscha. Optom uchun alohida ohang matni `ai.prompts.wholesaleTone` (manba 5.2; kompaniyaga xos so'zlar kodga yozilmaydi).
Kodda faqat tuzilish va JSON sxema bor; matnlar sozlamada.

### 9.12.4. Limitlar (soatlik)
- Xodim bo'yicha: Redis oynasi `ai:u:{userId}:{task}:{soat}`. Standart `ai.limits.perUserHourly = { REPLY_SUGGEST: 60, CHAT_SUMMARY: 30, EXTRACT_CLIENT_INFO: 30, CATALOG_IMPORT: 20, WHOLESALE_LIST_PARSE: 20 }`. Oshsa → `429 AI_RATE_LIMITED` (`Retry-After` soat oxirigacha). Manba katalog AI uchun xodim limitini aytadi (7.5): `ai.limits.catalog { textPerHour: 60, imagePerHour: 150 }` (8-moduldagi `limits.catalogAi` o'rniga); qolganlari xarajatni boshqarish uchun, `0` = limitsiz. Hammasi bitta `ai.limits` kaliti ostida (`perUserHourly`, `systemHourly`, `catalog`).
- Tizim bo'yicha (fon vazifalari): `ai.limits.systemHourly = { EXTRACT_CLIENT_INFO: 300, RECEIPT_READ: 120, CALL_COACH: 60, STAGE_SIGNALS: 300, TASK_SUGGEST: 100 }`. Oshsa ish keyingi soatga qoldiriladi (xato emas).
- Oylik byudjet `ai.monthlyBudgetUsd` (standart `null` = cheklanmagan). Belgilangan bo'lsa, 100% ga yetganda fon vazifalari to'xtaydi (`AI_BUDGET_EXCEEDED`), xodim tugmalari ishlayveradi; 80% da 🟡.

### 9.12.5. Xarajat hisobi — `AiUsage`
Har chaqiruv: `task`, `model`, `userId?`, `clientId?`, `inputTokens`, `outputTokens`, `cacheReadTokens`, `cacheWriteTokens`, `costUsd` (Decimal(12,6)), `durationMs`, `status` (`OK`/`ERROR`/`REFUSED`), `errorCode?`, `batchId?`, `createdAt`. Indeks `(createdAt)`, `(task, createdAt)`.
- Narx `Setting ai.pricing` (1M token uchun $; kiritish / chiqarish / kesh o'qish / kesh yozish) bo'yicha hisoblanadi. Standart: `claude-opus-5-5` 4 / 20 / 0.20 / 5; `claude-sonnet-5-5` 2 / 10 / 0.10 / 2.5; `claude-haiku-5-5` 0.10 / 0.50 / 0.01 / 0.125. Batch chaqiruvlar 50%.
- `GET /api/v1/integrations/ai/status` → ulanish holati, shu oy so'rovlar soni, taxminiy xarajat ($) vazifa bo'yicha, model, oxirgi xato (manba 4.19).
- `POST /api/v1/integrations/ai/test` → `models.retrieve(main)` va 1 tokenli so'rov. Natija: `ok` / `AI_KEY_INVALID` / `AI_NO_CREDIT`.
- Anthropic «kredit yetarli emas» javobi → 🔴 «AI hisobida mablag' tugagan» (manba 7, 8-band).

### 9.12.6. Xodim tugmalari
Yo'llar 2-modulda: `POST /api/v1/conversations/:clientId/ai/suggest`, `…/ai/summarize`, `…/ai/extract` (ruxsat `ai.use`, mijozni ko'ra olishi shart; 2.15.1). 9-modul `registerMessageAssistant(impl)` bilan `MessageAssistant` (`suggestReply`, `summarize`, `extractClientData`) ni amalga oshiradi va ichida `lib/ai` ga murojaat qiladi. Xato kodlari: `AI_NOT_CONNECTED`, `AI_NO_CONVERSATION`, `AI_BAD_RESPONSE`, `AI_RATE_LIMITED`, `AI_UNAVAILABLE`. `extractClientData` natijasini kartaga 6-modul `applyExtractedClientInfo(clientId, extracted, actor, opts)` bilan yozadi (2-modul «✨ mashina: …» xabari).
Bir xil `clientId` uchun bir vaqtda bitta tugma ishlaydi (Redis lock 60 s): ikkinchi bosish `409 AI_BUSY` (manba: «tugmalar band holatida turadi»).

### 9.12.7. Cheklarni o'qish (manba 06, 3.4)
- Sozlama `ai.receipts { enabled }` (standart yoqiq, AI ulangan bo'lsa).
- Manbadagi «har 30 s da oxirgi 3 kundagi rasmlarni tekshirish» o'rniga hodisa: 2-modul `message.received` (kiruvchi, rasm yoki PDF, ≤ 4,5 MB, mijoz optom/dona farqsiz) → `ai.receipts` navbati. Yoqilgan paytda oxirgi 3 kundagi o'qilmagan fayllar bir marta navbatga qo'yiladi.
- `RECEIPT_READ` natijasi `isReceipt = false` bo'lsa jim o'tkaziladi (mashina/detal rasmi). `true` bo'lsa (`receipt.detected` hodisasi yo'q, S.10, 32-qaror):
  1. 4-modul `receipts.ingest({ clientId, messageId, fileId, data: { amount, currency, paidAt?, payerName?, payeeName?, cardLast4?, service?, isSuccessful }, raw })` (4.11.2) → `{ receiptId, matchStatus, orderId? }`: «To'lovlar» qatori va buyurtmaga moslash 4-modulda;
  2. 2-modul `saveSystemMessage({ clientId, type: 'EVENT', code: 'RECEIPT_READ', params, idempotencyKey: messageId })`: ichki izoh «💳 Chek: summa · sana · kimdan → kimga (*karta) · xizmat» (yoki «⚠ to'lov o'tmagan»);
  3. 2-modul `setFileMeta(fileId, { receipt: { confirmed, amount, … } })`: keyingi AI kontekstida fayl «[to'lov cheki: summa…]» ko'rinishida chiqadi (9.12.3).
- Natija `ReceiptScan (messageId PK, isReceipt, data, usageId, createdAt)` ga yoziladi — bir fayl bir marta o'qiladi.

## 9.13. Suhbat murabbiyi

### 9.13.1. Sozlamalar
`coach.enabled` (standart yoqiq, AI ulangan bo'lsa), `coach.minTalkSec` (25), `coach.minTextChars` (80), `coach.lookbackDays` (3), `coach.batchSize` (4), `coach.dailyReportAt` ("19:30"), `coach.grade` (9.13.3 dagi chegaralar). `coach.plan`, `coach.morningWindow` va `coach.defaultTips` olib tashlangan (S.6.2): reja `analytics.dailyPlan` (7-modul), ertalabki oyna `automation.reports.morningPlanWindow`, zaxira maslahatlar `automation.reports.fallbackTips` (6-modul).

### 9.13.2. Qo'ng'iroq bahosi (manba 1.9, 7.2, 05-7.3)
- Trigger: `transcript.completed` (`subjectType = CALL`), qo'ng'iroqda `userId` bor, `talkSec ≥ 25`, matn > 80 belgi, qo'ng'iroq oxirgi 3 kunda. Navbat `coach.evaluate`, bir vaqtda 4 ta.
- Qo'lda: `POST /api/v1/coach/calls/:callId/evaluate` — qo'ng'iroq egasi yoki `coach.readAll` (admin). Matn yo'q bo'lsa avval transkripsiya so'raladi.
- Kontekst: transkript (1-/2-ovoz), qo'ng'iroqdan oldingi oxirgi 20 xabar, kartadagi mashina (mashina oldindan ma'lum bo'lsa qayta so'ramagani kamchilik emas).
- Natija `CallEvaluation` (`callId` noyob): `score` (0–100), `tone`, `clarity` (0–100), `talkShareStaff`, `talkShareClient` (%), `outcome` (`SOLD` | `AGREED` | `WILL_THINK` | `REFUSED` | `INFO_GIVEN` | `UNKNOWN`), `strengths[]` (1–3), `improvements[]` (1–3, `{ text, example }`), `summary` (2–3 gap), `usageId`, `createdAt`.
- Baholash mezonlari (salomlashish, ehtiyojni aniqlash, afzalliklar, narxni asoslash, e'tiroz, keyingi qadam, xushmuomalalik) `ai.prompts.coachCriteria`da.
- Hodisa `coach.call_evaluated { callId, userId, clientId, score }`: qo'ng'iroq ostida «🎯 Suhbat bahosi» (80+ yashil, < 60 qizil) frontendda socket hodisasi bilan chiqadi. Xodimga darhol Telegram: `notifyUserExternal(userId, { code: 'COACH_CALL', params }, { dedupeKey })` «🎯 … bilan suhbat tahlili» (matnni Telegram adapteri xodim tilida yasaydi, S.2.8).
- Manbadagi ziddiyat (bahoga 25 s yetadi, avtomatik transkripsiya 90 s talab qiladi) saqlanadi: 90 s dan qisqa qo'ng'iroq faqat qo'lda o'girilsa baholanadi.

### 9.13.3. Kunlik hisobot (19:30)
- Jadval: 9-modul `registerRule('coach_daily')` bilan 6-modul qoidalar mexanizmiga ulanadi (6.4.12; S.2.11). Qoida `coach.dailyReportAt` dan keyin birinchi o'tishda har xodim uchun bir marta ishlaydi (`jobId = coach:daily:{sana}:{userId}`). Faqat CRM'ga kiradigan rollar (`OPERATOR`, `WHOLESALE_MANAGER`, kerak bo'lsa `ADMIN`), dam olish kunida yo'q.
- Ko'rsatkichlar 7-modul `getStaffDailyMetrics({ userIds, date })`dan (`messages`, `repliedClients`, `salesCount`, `salesSumUzs`, `overdueTasks`, `callsOut`, `callsIn`, `callsNotReached`, `talkSec`): yozgan xabarlar; sotuvlar (soni, summa); muddati o'tgan vazifalar; chiquvchi/kiruvchi qo'ng'iroqlar; yetib borilmagan (chiquvchi, `talkSec = 0`); **bog'lanish** = (`callsOut` − `callsNotReached`) ÷ `callsOut` × 100; suhbat vaqti (`talkSec`). O'rtacha ball, ohang, aniqlik, baholangan suhbatlar, tahlilga kirmaganlar va eng yaxshi suhbat 9-modulning o'z `CallEvaluation` jadvalidan.
- **Kun bahosi** (05-7.3, aniqroq manba):
  - `GOOD`: o'rtacha ball ≥ 80; yoki sotuv ≥ 2 va (bog'lanish ≥ 60% yoki noma'lum); yoki qo'ng'iroqlar jamoa o'rtachasidan ≥ 1,2 baravar va muddati o'tgan vazifa ≤ 5;
  - `LOW`: ball < 60; yoki chiquvchi ≥ 5 va bog'lanish < 40%; yoki muddati o'tgan > 20; yoki (xabar + qo'ng'iroq) jamoa o'rtachasining yarmidan kam;
  - ikkalasi ham bo'lsa `GOOD`; faqat `LOW` bo'lsa `LOW`; aks holda `AVERAGE`. Jamoa o'rtachasi 7-modul `getTeamDailyAverages({ segment, date })`.
- **Reja** (ertangi kun) 7-modul `getStaffPlan({ userIds, date })`dan: `{ repliesTarget, callsTarget, avgReplies, avgCalls }` (formula va sozlama `analytics.dailyPlan`: ko'paytiruvchi 1,1, kamida 5 javob va 3 qo'ng'iroq, oxirgi 7 ish kuni; ish kuni = oxirgi 14 kundagi (javob + qo'ng'iroq) ≥ 3 bo'lgan kun). Bajarilish: ✅ 100%, 🟡 ≥ 70%, ⚠️ kam. 9-modul reja hisoblamaydi.
- AI maslahat (`COACH_DAILY_ADVICE`, 3–4 gap; yaxshi bo'lsa maqtov, yomon bo'lsa hurmatli lekin qat'iy, ertangi maqsad). AI ulanmagan bo'lsa maslahat bloki chiqmaydi.
- `CoachDailyReport (userId, date)` noyob: `metrics` Json, `grade`, `plan`, `advice`, `sentAt?`. 60 kun saqlanadi.
- Yuborish: Telegram `notifyUserExternal(userId, { code: 'COACH_DAILY', params, buttons? }, { dedupeKey })` + bildirishnoma `notify({ type: 'COACH_DAILY_REPORT', userIds, data })` (S.4.3, push ✓, xodim va adminlarga qisqa) va `sendPush`; hodisa `coach.daily_report_ready` (socket).

### 9.13.4. Ertalabki reja (09:00–11:00)
- Ertalabki reja yuborishni 6-modul `morning_plan` hisoboti bajaradi (oyna `automation.reports.morningPlanWindow`, dam olish kunida yo'q; reja va dushanba taqqoslashi 7-modul bo'limlari, vazifalar va javob kutayotganlar 3 va 2-modul servislaridan). 9-modul faqat «🧭 Bugungi strategiya» bo'limini beradi: `registerReportSection('morning_plan', 'strategy', provider)`.
- Provayder `COACH_MORNING_STRATEGY` ni ishlatadi: kechagi eng zaif joyga qarab 2–3 harakat va bitta tayyor gap; AI bo'lmasa `automation.reports.fallbackTips` matnlari.

### 9.13.5. Oylik jamlanma va API
- `GET /api/v1/coach/daily?date=&userId=` — xodim faqat o'zini, `coach.readAll` hammani («Suhbatlar tahlili» oynasi).
- `GET /api/v1/coach/monthly?month=YYYY-MM` — jadval: qo'ng'iroq (↗/↙), gaplashildi %, suhbat vaqti, ball, baholangan (🟢 ≥ 80, 🔴 < 60), xabar, sotuv. Xodim faqat o'z qatorini oladi.
- `POST /api/v1/coach/monthly/mistakes { month }` (`coach.readAll`) — `COACH_MONTHLY_MISTAKES`, natija Redis'da **6 soat** keshlanadi.
- `GET /api/v1/coach/calls/:callId` — baho.
- Botdagi «Kecha», «Oxirgi suhbatlar» (7 kun, 5 ta; admin 10 ta, hamma xodim), «Maslahat» (`COACH_TIPS`: 7 kunlik kamchiliklar bo'yicha 3 ta tayyor gap + motivatsiya) shu servislardan foydalanadi.

## 9.14. Kompaniya Telegram boti (xodimlar uchun)

### 9.14.1. Bog'lash
- Bot = 9.4 dagi `TELEGRAM_BOT` (bitta token). Business ulanishi bo'lmasa ham xodimlar boti ishlaydi.
- `POST /api/v1/telegram/link-tokens` `{ userId? }` → `{ url: "https://t.me/{bot}?start={token}", expiresAt }`. Token 32 bayt tasodifiy, **15 daqiqa**, bir martalik (Redis). O'zi uchun — har kirgan xodim; boshqa xodim uchun (`MASTER`, `COURIER` ham) — `telegram.linkOthers` (admin).
- Botda `/start {token}` → `TelegramStaffLink { userId (noyob), chatId (noyob), tgUserId, username?, linkedAt, isBlocked }`. Bir xodim — bitta Telegram; boshqa Telegram'dan qayta bog'lansa eskisi almashtiriladi. Bir Telegram boshqa xodimga bog'langan bo'lsa → «Bu Telegram boshqa xodimga ulangan».
- `DELETE /api/v1/telegram/link` (o'zi) yoki `DELETE /api/v1/users/:id/telegram-link` (admin). Xodim o'chirilsa yoki faolsizlantirilsa, bot unga javob bermaydi va xabar yubormaydi (havola saqlanadi, qayta yoqilsa ishlaydi).
- `GET /api/v1/telegram/links` (admin): ulangan / ulanmagan xodimlar (manba 4.22: «✅/⚪, N/M»).

### 9.14.2. Bildirishnoma transporti
3-modul `notifyUserExternal` / `notifyUsersExternal` / `isUserExternalConnected` ni beradi; bu modul transportni `registerExternalNotifier(adapter)` bilan ro'yxatdan o'tkazadi (S.2.8):
```ts
registerExternalNotifier({
  send(userId: string, msg: ExternalMessage, o: { dedupeKey?: string; silent?: boolean }): Promise<ExternalResult>,
  isConnected(userId: string): Promise<boolean>,    // TelegramStaffLink bor va isBlocked = false
});
type ExternalMessage = { code: string; params?: Record<string, unknown>; url?: string;
  buttons?: Array<Array<{ labelCode: string; action: string; payload: Record<string, string> }>> };
type ExternalResult = 'SENT' | 'QUEUED' | 'NOT_CONNECTED' | 'BLOCKED' | 'USER_INACTIVE' | 'DISABLED' | 'DUPLICATE';
```
- Matnni Telegram adapteri xodim tilida (`User.locale`, `packages/shared/i18n`) `code` + `params` bo'yicha yasaydi; 3-modul matn yubormaydi. `code` misollari: `MISSED_CALL`, `WAITING_CLIENTS`, `COACH_DAILY`, `COACH_CALL`, `DELIVERY_CARD`. Tugma matni `labelCode` bo'yicha.
- `dedupeKey` (Redis 24 soat): bir xabar ikki marta ketmasin; takror → `DUPLICATE`.
- Natijalar: `NOT_CONNECTED` — xodim botga bog'lanmagan (avvalgi `NOT_LINKED`) yoki bot ulanmagan; `BLOCKED` — xodim botni bloklagan; `USER_INACTIVE` — xodim faolsiz; `DISABLED` — `INTEGRATIONS_MODE = off`; `QUEUED` — navbatga qo'yildi (`tx` berilganda commit'dan keyin yuboriladi).
- Navbat `tg.staff.out`, rate limit: bot bo'yicha 30 xabar/s, chatga 1 xabar/s.
- Xodim botni bloklasa (`403 Forbidden: bot was blocked`) → `isBlocked = true`, keyingi yuborishlar `BLOCKED` (3-modul CRM ichidagi bildirishnoma bilan qoladi). Xodim yana `/start` bossa `isBlocked = false`.
- Tugmalar `callback_data` = `{action}:{qisqa id}` (64 bayt chegarasi). Haqiqiy `payload` Redis'da 7 kun (`tg:cb:{qisqa id}`). Tugma bosilganda servis **egalikni qayta tekshiradi** (masalan, yetkazish shu kuryerniki).
- Manba 3.5: «bot xodimdan hech narsa so'ramaydi, o'zi aytadi» — bot faqat menyu tugmasiga yoki o'zi boshlagan muloqotga (kuryer summasi, usta ishi) javob beradi.

### 9.14.3. Menyular va servis chaqiruvlari
Menyu (`ReplyKeyboard`) rol bo'yicha, xodim tilida (`User.locale`). Har tugma boshqa modul servisini chaqiradi; bot o'zi biznes mantiq yozmaydi.
| Rol | Tugma | Chaqiriladigan servis |
|---|---|---|
| Operator / optom | 📋 Vazifalarim | 3: `listTasksForDigest(userId, { today: 8, overdue: 5 })`, 2: `listAwaitingReply({ segment, ownerId: userId, limit: 5 })` |
| | 📊 Bugun / 📅 Kecha | 9.13: `getDailyReport(userId, sana)` (ichki; bugun — hozirgacha hisoblanadi) |
| | 🎧 Oxirgi suhbatlar | 9.13: oxirgi 7 kun, 5 ta |
| | 💡 Maslahat | 9.13: `COACH_TIPS` |
| | 🌙 Dam olish kuni | 5: `listDayOffOptions(userId, actor)`, `setDayOff({ userId, date, source: 'BOT' }, actor)`, `cancelDayOff({ userId, date }, actor)` |
| Admin | 👥 Jamoa bugun | 5: `attendanceReminders.teamDigest` |
| | 🚚 Kuryerlar | 8: `getCouriersOverview` (yo'ldagilar, qo'ldagi pul) |
| | 🔧 Usta | 8: `getMastersOverview` |
| | 📊 Bugungi savdo | 7: `getSalesToday({ segment? })` |
| | 📋 Vazifalar | 3: `listOpenTasksSummary({ segment? })` |
| Usta | 🟢 Keldim / 🔴 Ketdim | 5: `attendanceService.checkIn` / `checkOut({ userId, via: 'BOT', location: { lat, lng, accuracy? } }, actor)` (joylashuv so'raladi; javob matni 5-modul natijasidan: «✅ Keldingiz: 09:03», «❌ Do'kondan uzoqdasiz (N m)», «Bugun allaqachon …») |
| | 🔧 Ish qo'shish | 8: `listServices`, `addListedWork`; «✏️ Boshqa ish» → matn «nom summa» → `parseFreeWorkText` → `addFreeWork` (admin tasdig'ini kutadi); «Bugun» — `getMyWorkToday` |
| Kuryer | 📦 Buyurtmalarim | 8: `listMyDeliveries(actor, …)` — har kartochka ostida ✅ / ❌ (`getCourierCard`) |
| | ✅ Yetkazildi #kod | 8: `prepareClose`; olinadigan pul 0 bo'lsa darhol `completeDelivery(actor, code, { cashCollectedUzs: 0 })`; aks holda «Mijozdan qancha naqd oldingiz?» → «💵 … to'liq oldim» / «💳 Naqd olmadim (o'tkazma)» / «✏️ Boshqa summa» (faqat raqam) → `completeDelivery(actor, code, { cashCollectedUzs })` |
| | ❌ Qaytdi #kod | Sabab tugmalari (`getReturnReasons`: «Mijoz javob bermadi», «Mijoz rad etdi», «Manzil topilmadi», «Tovar mos kelmadi») yoki matn → `returnDelivery(actor, code, { reasonCode, reasonText })` |
| | 💵 Qo'limdagi pul | 8: `getMyCash(actor)` (`getMyToday`) |
| Hammasi | ❓ Yordam | Rolga mos matn (`Setting telegram.helpText`) |

- Muloqot holati Redis `tgbot:state:{chatId}` (TTL 30 daqiqa): masalan `AWAIT_CASH_AMOUNT { deliveryId }`. Yangi menyu tugmasi holatni tozalaydi.
- `actor` = `resolveBotActor(chatId)` (ichki): `{ type: 'USER', userId, role, via: 'BOT', permissions = ROLE_PERMISSIONS[role] ∪ BOT_PERMISSIONS[role] }` (S.2.1, S.5.3: `courier.self`, `master.self`, `attendance.self`); audit va tarixda shunday ko'rinadi.
- 8-modul servisi xato qaytarsa (masalan «allaqachon yopilgan»), bot xato kodining tarjimasini ko'rsatadi.
- Kuryerga yetkazish kartochkasini 8-modul `notifyUserExternal(courierId, { code: 'DELIVERY_CARD', params, buttons })` orqali yuboradi. Kuryer bog'lanmagan bo'lsa natija `NOT_CONNECTED` → 8-modul «Saqlandi, lekin kuryer botga ulanmagan!» ogohlantirishini beradi.
- Avtomatik xabarlar (09:00 reja, 19:30 hisobot, 10:30 jamoa, javobsiz qo'ng'iroq, kutayotgan mijozlar, kelmagan usta/kuryer) **qachon** ketishini 3, 5, 6, 9.13 hal qiladi; bu bot faqat yetkazadi.

## 9.15. Meta Lead Ads (Facebook/Instagram reklama formalari)

### 9.15.1. Ikki yo'l bilan olish (manba 06-2.1)
1. **Webhook:** sahifaning `leadgen` hodisasi (`leadgen_id`, `form_id`, `page_id`, `ad_id`, `created_time`) → `GET /{leadgen_id}?fields=field_data,created_time,ad_id,ad_name,campaign_name,form_id,platform` (sahifa tokeni bilan).
2. **Har daqiqada sinxron** (`leadads.sync`, Redis lock): har ulangan sahifa uchun `GET /{page-id}/leadgen_forms?fields=id,name,status` (15 daqiqa keshlanadi), har `ACTIVE` forma uchun `GET /{form-id}/leads?filtering=[{field:"time_created",operator:"GREATER_THAN",value:<cursor − 300>}]`. `cursor` = formadagi oxirgi lid vaqti (`MetaLeadForm.lastLeadTime`). 5 daqiqalik qoplama kechikib ko'ringan lidlar uchun.
- **Takror yo'q:** `MetaLead.leadgenId` noyob (`INSERT … ON CONFLICT DO NOTHING`). Manbadagi «oxirgi 3000 ta ko'rilgan ID ro'yxati» o'rniga bazadagi noyob kalit: ro'yxatdan chiqib ketgan eski lid qayta tushib qolmaydi.

### 9.15.2. Forma → lid manbasi va maydonlar
- Birinchi marta ko'ringan forma uchun `MetaLeadForm { formId (PK), integrationId (sahifa), name, status, leadSourceId, fieldMap, lastLeadTime }` yaratiladi va 1-modul `createLeadSource({ type: LEAD_ADS, name: forma nomi, segment: sahifa segmenti, targetStage: DEFAULT })` chaqiriladi.
- `fieldMap` avtomatik: maydon nomi (`full_name`, `first_name`+`last_name`, `name`, «ism») → `client.name`; `phone_number`, «telefon», «raqam» → `client.phone` (qo'shimchalari qo'shimcha raqam); `city`, «viloyat», «shahar» → `client.region`; «avto», «mashina», «car», «model» → `client.vehicle`; qolgani → `deal.note`. Qiymatlar 1.11.1 dagi `mapTo` bilan bir xil.
- Admin o'zgartiradi: `GET /api/v1/integrations/meta/lead-forms`, `PATCH /api/v1/integrations/meta/lead-forms/:formId { fieldMap?, leadSourceId? }` (manba: «maydonlar qayerga tushishini Sozlamalarda o'zgartirish mumkin»).

### 9.15.3. Lidni kiritish
1. `MetaLead { leadgenId, formId, pageId, adId?, adName?, campaignName?, platform (fb|ig), createdTime, fields (Json), clientId?, dealId?, status, error? }` yoziladi.
2. **Instagram bilan birlashtirish (to'g'ri yo'nalish):** formadagi telefon kaliti oxirgi **3 soatda** Instagram yoki Messenger xabarida uchragan bo'lsa (2-modul `findClientsByPhoneInMessages(key, since, [INSTAGRAM, MESSENGER])`), telefon o'sha mijozga qo'shiladi (1-modul `addClientPhone(clientId, phone, { source: 'LEAD' }, actor, opts)`) — shunda keyingi qadam o'sha kartani topadi.
3. `ingestLead({ segment, leadSourceId, channel: FORM, phones, name, region, vehicle, customFields, note })`. Mas'ul bo'lsa 1-bosqich, aks holda manba sozlamasi (1.8).
4. 1-modul `recordExternalFormSubmission({ leadSourceId, kind: 'LEAD_ADS', externalId: leadgenId, submittedAt: createdTime, fields, clientId, dealId }, { tx })` → `{ submissionId }`: `FormSubmission` yozuvini yaratadi va `form.submitted` hodisasini **o'zi** chiqaradi (9-modul chiqarmaydi, S.10, 25-qaror); payload S.4.1 (`kind`, `submittedAt`, `leadSourceType`, `leadSourceName`, `fields`). 2-modul chatga «📝 Facebook Lead Ads (reklama nomi): forma nomi» + javoblar; 3-modul «Yangi ariza»; 6-modul forma SMS va signal. **30 daqiqa qoidasi** `submittedAt` (Meta'dagi `created_time`) bo'yicha hisoblanadi, CRM'ga tushgan vaqt bo'yicha emas: sinxron orqali kech kelgan lidga SMS ketmaydi (manba 2.1).
5. **Teskari yo'nalish:** 2-modul `message.received` (Instagram/Messenger) matnida telefon bo'lsa va shu telefonli karta oxirgi 3 soatda Lead Ads orqali yaratilgan, Instagram/Messenger profili yo'q bo'lsa → `mergeClients(primary = Instagram kartasi, secondary = forma kartasi, actor = SYSTEM)` (1.15.2; ikki faol murojaatdan yuqorirog'i qoladi).

### 9.15.4. Holat
Ketma-ket 3 sinxron xato (yoki `leads_retrieval` ruxsati yo'q) → 🟡 «Facebook forma lidlari olinmayapti». Bo'lim: «Tizim holati»da forma lidlari olinayotgani ko'rinadi.

## 9.16. Meta Conversions API (manbada kod yo'q — rejaga qo'shilgan)
Manba 2.3: «Sotildi» signali Meta'ga yuborilmaydi, faqat rejalashtirilgan. Qurish tartibida eng oxirida (9.22).
- `Integration kind = META_CAPI`: config `datasetId` (pixel), `testEventCode?`; maxfiy `accessToken`. `Setting meta.capi.enabled` standart **`false`**.
- Tinglanadi: `deal.won` (va `Setting meta.capi.sendLeads = true` bo'lsa `deal.created`). Faqat manbasi Meta (Lead Ads, Instagram, Messenger) bo'lgan va telefoni yoki `leadgenId`si bor mijozlar uchun.
- `POST /{datasetId}/events`: `event_name` (`Purchase` / `Lead`), `event_time`, `event_id = dealId` (Meta'da takrorni olib tashlash uchun), `action_source: "system_generated"`, `user_data { ph: [sha256(e164 raqamlar)], lead_id? }`, `custom_data { currency: "UZS", value: wonAmount }`. Ochiq telefon yuborilmaydi, faqat SHA-256.
- `CapiEvent (dealId, eventName)` noyob — bir bitim uchun bir marta. Navbat, 5 marta qayta urinish.

## 9.17. Payme va Click

### 9.17.1. 4-modul bilan shartnoma
`Invoice` (hisob, havola) 4-modulga tegishli (4.10): `id`, `number`, `orderId`, `clientId`, `amountUzs` (Decimal), `status` (`NEW` / `PENDING` / `PAID` / `CANCELLED`). Bu modul 4-modul interfeysini amalga oshiradi va `registerPaymentProvider(adapter)` bilan ro'yxatdan o'tkazadi (Payme va Click, har biri alohida adapter; S.3.5):
```ts
interface PaymentProviderAdapter {             // 4.10.4
  code: string;                                // 'PAYME' | 'CLICK'
  name: string;
  isConfigured(): Promise<boolean>;
  createPaymentUrl(invoice: { id: string; number: number; amountUzs: Decimal; orderNumber: string }): Promise<string>;
  cancel?(invoice: { id: string; providerTxId?: string }): Promise<void>;
}
```
va 4-modulning quyidagi servislarini chaqiradi (4.10.5):
`invoices.getForPayment(invoiceId)`, `invoices.markPending(invoiceId, { providerTxId })`, `invoices.markPaid(invoiceId, { providerTxId, amountUzs, paidAt })`, `invoices.markCancelled(invoiceId, { providerTxId?, reason })` (avvalgi `markPaymentCancelled` nomi ishlatilmaydi). 4-modul buyurtmaning qabul qilingan summasini o'zgartiradi, `invoice.paid` / `invoice.refunded` hodisalarini chiqaradi (2-modul: «✅ Payme orqali … so'm to'landi · buyurtma …», «↩ … so'm qaytarildi»). **Buyurtma holati o'zgarmaydi** (manba 4.3). 4-modul qaytargan natija va xato kodlari (`INVOICE_AMOUNT_MISMATCH`, `INVOICE_PENDING_EXISTS`, `INVOICE_ALREADY_PAID`, `INVOICE_CANCELLED`, `ALREADY_PAID`) provayder protokol kodlariga tarjima qilinadi (quyidagi jadvallar).
Hamma callback'lar `invoiceId` bo'yicha `SELECT … FOR UPDATE` bilan bitta tranzaksiyada ishlaydi.

### 9.17.2. Payme (Merchant API, JSON-RPC)
- Sozlama (manba 4.4, 4.18): `merchantId`, maxfiy `key` (va `testKey`), `testMode`. Admin'ga Payme kabinetiga kiritiladigan manzil ko'rsatiladi: `{PUBLIC_BASE_URL}/api/hooks/payme/{integrationId}`.
- Havola: `https://checkout.paycom.uz/{base64("m={merchantId};ac.invoice_id={invoiceId};a={tiyin}")}` (test rejimida `checkout.test.paycom.uz`). Summa tiyinda (so'm × 100).
- Avtorizatsiya: `Basic Paycom:{key}`. Xato → `-32504`. Javob doim HTTP `200` va JSON-RPC.
- `PaymeTransaction`: `paymeId` (noyob), `invoiceId`, `amountTiyin` (BigInt), `state` (`1` yaratildi, `2` bajarildi, `-1` bekor (bajarilmasdan), `-2` bekor (bajarilgandan keyin)), `createTime`, `performTime?`, `cancelTime?` (ms, BigInt), `reason?`.

| Metod | Qoida |
|---|---|
| `CheckPerformTransaction` | Hisob topilmadi yoki `PAID`/`CANCELLED` → `-31050`; summa teng emas → `-31001` («summa havoladagidan farq qilsa rad etiladi»). Aks holda `{ allow: true }` |
| `CreateTransaction` | Shu `paymeId` bor: `state = 1` va yaratilganiga 12 soatdan oshgan → bekor (`reason = 4`) va `-31008`; aks holda mavjudini qaytaradi. Hisobda **boshqa** faol (`state = 1`) tranzaksiya bor → `-31050` («bir hisobga bir vaqtda bitta kutilayotgan to'lov»). Yangi → `state = 1`, `invoices.markPending` |
| `PerformTransaction` | `state = 1`: 12 soat o'tgan → bekor, `-31008`; aks holda `state = 2`, `performTime`, `invoices.markPaid`. `state = 2` → mavjud natija («allaqachon to'langan», takror yozilmaydi). Boshqa → `-31008` |
| `CancelTransaction` | `state = 1` → `-1`; `state = 2` → `-2` va `invoices.markCancelled` (qaytarish); allaqachon bekor → mavjud natija |
| `CheckTransaction` | Holat va vaqtlar |
| `GetStatement` | `from`–`to` oralig'idagi tranzaksiyalar |
| Boshqa metod | `-32601` |

- 12 soatlik muddat: Payme o'zi tekshiradi; qo'shimcha ravishda har soatlik ish 12 soatdan eski `state = 1` tranzaksiyalarni bekor qiladi (hisob qayta `NEW`).

### 9.17.3. Click (SHOP API)
- Sozlama: `serviceId`, `merchantId`, `merchantUserId`, maxfiy `secretKey`. Ikki manzil ko'rsatiladi: `…/api/hooks/click/{id}/prepare` va `…/complete`.
- Havola: `https://my.click.uz/services/pay?service_id=…&merchant_id=…&amount=…&transaction_param={invoiceId}&return_url=…`.
- Imzo: `sign_string = md5(click_trans_id + service_id + secretKey + merchant_trans_id + [merchant_prepare_id] + amount + action + sign_time)` (`merchant_prepare_id` faqat Complete'da). Mos kelmasa `error = -1`.
- `ClickTransaction`: `clickTransId` (noyob), `invoiceId`, `amount`, `status` (`PREPARED` / `COMPLETED` / `CANCELLED`), `prepareId` (bizning ID), vaqtlar.

| Bosqich | Qoida |
|---|---|
| Prepare (`action = 0`) | Hisob yo'q → `-5`; to'langan → `-4`; bekor qilingan → `-9`; summa teng emas → `-2`; aks holda `PREPARED`, `merchant_prepare_id` qaytadi, `invoices.markPending` |
| Complete (`action = 1`) | `prepareId` topilmadi → `-6`; Click `error < 0` yubordi (to'lov o'tmadi) → `CANCELLED`, hisob `NEW`ga qaytadi, javob `-9`; allaqachon `COMPLETED` → `-4` (takror yozilmaydi); aks holda `COMPLETED`, `invoices.markPaid` |

- **Qaytarish** (manba 4.3, «to'lov tizimi tomonidan qaytarilsa»): Click kabinetida qaytarilgan to'lov uchun admin `POST /api/v1/integrations/click/payments/:clickTransId/reversal` bosadi → Click Merchant API orqali bekor qilish (`Auth: merchantUserId:sha1(timestamp + secretKey):timestamp`) → muvaffaqiyatda `invoices.markCancelled`. Payme'da qaytarish Payme'ning `CancelTransaction` chaqiruvi bilan avtomatik keladi.

### 9.17.4. Umumiy
- Ikkalasi ulanmagan bo'lsa 4-modul «Payme/Click ulanmagan — Sozlamalar → Online to'lov» xabarini beradi (`isConfigured = false`).
- Eng kam summa 1 000 so'm — 4-modul tekshiradi; provayder ham `createPaymentUrl`da tekshiradi (`400 PAY_AMOUNT_TOO_SMALL`).
- `GET /api/v1/integrations/payments/recent?limit=15` (`integrations.manage`): buyurtma, summa, provayder, holat, kim yaratgan, to'langan vaqt (manba 4.4).
- Callback'lar tezligi: p95 < 500 ms (Payme timeout'idan ancha past).
- Test: Payme test kassasi (`testKey`, `checkout.test.paycom.uz`) va Payme sandbox'idagi rasmiy test ssenariylari; Click uchun Click bergan test servisi.

## 9.18. 1C (o'chiq holatda yetkaziladi)
Manba 8.1 va 06-3.7: almashinuv **o'chirilgan** (16.11 qaror), mavjud katalog, kurs va mashina daraxti joyida qoladi; qayta yoqish faqat maxsus sozlama bilan. 1C'ga hech narsa yozilmaydi.
- `Integration kind = ONEC`: config `baseUrl`, `endpoints` (tovarlar, narxlar, qoldiq, kurs, mashina daraxti, qarzlar yo'llari — 1C HTTP-servisi kompaniyaga xos bo'lgani uchun sozlamada), `warehouseMap` (1C ombor kodi → CRM ombor nomi; Magazin, Indeks, Sklad, Yunusobod kabi nomlar kompaniyaga xos), `priceTypeMap`. Maxfiy: `login`, `password` (Basic auth).
- `Setting onec.enabled` — standart **`false`**; `onec.productsIntervalMin` (15), `onec.vehiclesIntervalHours` (6).
- O'chiq bo'lsa: taymerlar ishlamaydi; «Sinash», «Hozir yangilash», «Mashinalarni yangilash» → `409 ONEC_DISABLED` («1C ajratilgan»).
- Yoqiq bo'lsa:
  - `onec.products` (15 daq): tovarlar, narxlar (chakana, chegirmali, optom $, boshqa narx turlari), qoldiq (ombor bo'yicha), bron, kurs → 4-modul `products.upsertFromExternal(batch, …)` (4.17.6; ombor kodlari `warehouses.ensure`), kurs `fx.setRate({ rate, source: 'ONE_C' }, actor)`. 500 talik paketlar bilan;
  - `onec.vehicles` (6 soat): marka → model → tovar daraxti → 1-modul `upsertVehicleModels(items: { make, model, imageUrl?, externalId? }[], opts)`;
  - qarzlar (manba 1.4.6 «Qarz (1C)»): `clientBalances.upsertExternal(rows: { clientId, balanceUzs, balanceUsd? }[], opts)` (4-modul `ClientExternalBalance`, S.10, 44-qaror). `clientId` ni 9-modul `phoneKey` / `onecCode` bo'yicha 1-modul `findClientByPhone` bilan topadi, topilmagan qatorlar o'tkazib yuboriladi va `OneCSyncRun.counts`da sanaladi;
  - buyurtmalar (yoqiq bo'lsa): `orders.createExternal({ source: 'ONE_C', externalKey, externalNumber?, clientId, segment, items, isTest: false }, actor, opts)` va tasdiqlanganda `orders.confirmExternal(orderId, actor, opts)` (S.3.5).
- **O'chirish xavfsizligi:** 1C'dan yo'qolgan tovar faqat **to'liq va xatosiz** tugagan sinxrondan keyin 4-modul `products.removeMissingExternal(runId, …)` bilan o'chiriladi. Qisman yoki xato bilan tugagan ishda hech narsa o'chirilmaydi (tarmoq uzilsa butun katalog o'chib ketmasligi uchun). Qo'lda yoki boshqa manbadan qo'shilgan tovarlar tegilmaydi; buyurtmada ishlatilmagan demo tovarlar olib tashlanadi.
- `OneCSyncRun`: `id`, `kind` (`PRODUCTS`/`VEHICLES`), `startedAt`, `finishedAt?`, `status` (`RUNNING`/`OK`/`FAILED`), `counts` (Json), `error?`. Bir vaqtda bitta (`lock:onec:{kind}`).
- Holat (faqat yoqiq bo'lsa): oxirgi muvaffaqiyatli sinxron 2 intervaldan eski → 🟡 «1C katalogi yangilanmayapti». O'chiq bo'lsa qator `MUTED`.
- `GET /api/v1/integrations/onec/status`: holat, tovarlar soni, kurs, oxirgi yangilanish, mashina modellari soni, xato.

## 9.19. Push transporti: PWA va Android CRM qobig'i (qisqa)
- **PWA (Web Push)** 3-modulda (S.10, 39-qaror): VAPID kalitlari `.env` (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`), `PushSubscription` jadvali, `GET /api/v1/push/vapid-public-key`, `POST /api/v1/push/subscriptions`, `DELETE /api/v1/push/subscriptions` (tana `{ endpoint }`) va sessiya yopilganda (`session.revoked`) obunalarni o'chirish. 9-modulda `WEB_PUSH` integratsiyasi va o'z `PushSubscription` jadvali yo'q.
- **Android CRM qobig'i** (manba 5.1): WebView ichida CRM. WebView Web Push'ni qo'llamaydi, shuning uchun qobiq FCM tokenini beradi va u 3-modul `POST /api/v1/push/subscriptions` bilan `type = FCM` obuna bo'ladi. 9-modul faqat transportni beradi: `registerPushSender('FCM', { send(sub: { endpoint }, payload: { title, body, url, tag }): Promise<'OK' | 'GONE' | 'ERROR'> })` (S.2.8); FCM xizmat hisobi JSON'i `Integration kind = FCM`da shifrlangan. `GONE` (FCM `UNREGISTERED`) qaytsa obunani 3-modul o'chiradi (manba 5.4: «yaroqsiz bo'lganlari avtomatik o'chadi»). Manbadagi «har 20 soniyada so'rash» o'rniga FCM: batareya va trafik tejaladi, xabar darhol keladi. FCM sozlanmagan bo'lsa qobiq 3-modul `GET /api/v1/notifications?since=` bilan so'rashi mumkin (zaxira).
- `payload.body` ≤ 180 belgi; `tag` bir xil bo'lsa qurilmada eski bildirishnoma almashtiriladi. Ilova ochiq va ko'rinib turgan bo'lsa ko'rsatmaslik — frontend (service worker) qiladi.
- APK fayllari (CRM qobig'i va SIM ilova) 2-modul `files` servisida (`purpose = APK`), admin yuklaydi: `PUT /api/v1/integrations/apps/:app/apk` (`crm-shell` | `sim-phone`).

## 9.20. Meta ruxsatlari tekshiruvi va reklama akkauntlari

### 9.20.1. Ruxsatlar (App Review dalili, manba 2.4, 4.15)
Kuniga 1 marta (`meta.permissions`, ishga tushgach 60 s) va qo'lda `POST /api/v1/integrations/meta/permission-checks/run`. Har ruxsat uchun bitta haqiqiy sinov so'rovi:
| Ruxsat | Sinov so'rovi |
|---|---|
| `pages_show_list` | `GET /me/accounts` |
| `business_management` | `GET /me/businesses` |
| `pages_read_engagement` | `GET /{page-id}?fields=name,fan_count` |
| `pages_manage_metadata` | `GET /{page-id}/subscribed_apps` |
| `pages_messaging` | `GET /{page-id}/conversations?limit=1` |
| `instagram_basic` | `GET /{ig-id}?fields=username` |
| `instagram_manage_messages` | `GET /{ig-id}/conversations?platform=instagram&limit=1` |
| `instagram_manage_comments` | `GET /{ig-id}/media?limit=1&fields=comments_count` |
| `leads_retrieval` | `GET /{form-id}/leads?limit=1` (forma bo'lsa) |
| `ads_read` | `GET /me/adaccounts?fields=account_status` |
| `whatsapp_business_messaging` | `GET /{phone-number-id}?fields=status` |
Natija `MetaPermissionCheck` (`permission`, `objectId`, `ok`, `httpStatus`, `errorCode?`, `checkedAt`); har ruxsat bo'yicha oxirgi 30 tasi saqlanadi. `GET /api/v1/integrations/meta/permission-checks`.

### 9.20.2. Reklama akkauntlari holati (manba 06-3.2, 7-bo'lim 2-band)
- `GET /me/adaccounts?fields=name,account_status,disable_reason,amount_spent,balance,currency` (20 daqiqada, holat tekshiruvi bilan).
- `account_status` ≠ `1` (to'lov o'tmagan, o'chirilgan, tekshiruvda, yopilish arafasida, yopilgan, to'lov kutilmoqda) → 🔴 «Reklama to'xtagan — lid kelmaydi», qarz summasi va to'lash joyi havolasi (`https://business.facebook.com/billing_hub/accounts/details?asset_id={id}`). Faol → ✅. Ruxsat yo'q → 🟡 «Instagram → Facebook bilan ulash»ni qayta bosing.
- Har akkaunt alohida qator (`CheckResult.subject`), «Kuzatmaslik» bilan (`Setting monitor.ignored`, `"meta.adAccount#{id}"`).

## 9.21. Tizim holati registriga qo'shiladigan tekshiruvlar
Hammasi 7-modul registriga `registerHealthCheck({ key, group, external, ignorable, timeoutMs?, run })` bilan qo'shiladi (imzo 7.7.2, S.2.9; avvalgi `title`, `monitorable`, `level` ishlatilmaydi). Kalit `'modul.nom'` ko'rinishida; bir tekshiruv ko'p ob'ektni qamrasa (akkaunt, qurilma) har biri alohida `CheckResult` (`subject`) bo'ladi. Natija holati `OK` / `WARN` / `CRIT` / `OFF`. Har 20 daqiqada (birinchisi ishga tushgach 1 daqiqada) va «Hozir tekshirish» bilan. `external = true` tekshiruvlar `sandbox` va `EXTERNAL_CHECKS_ENABLED = false` da ishga tushmaydi (7.7.6). Kalit nomlari 7.7.3 dagi kutilayotgan ro'yxat bilan bir xil.
| Kalit | Guruh | Tashqi | Nima | `WARN` | `CRIT` | `ignorable` |
|---|---|---|---|---|---|---|
| `sms.balance` | billing | ha | Eskiz balansi | < `sms.balanceWarnUzs` (30 000) yoki olib bo'lmadi | ≤ 0 | — |
| `meta.adAccount` (subject = akkaunt) | billing | ha | Reklama akkaunti | Ruxsat yo'q | Faol emas | ✓ |
| `channels.telegram` (subject = raqam) | channels | ha | MTProto raqam | Uzilish 2–10 daq | `LOGGED_OUT` yoki > 10 daq | — |
| `channels.telegramBot` | channels | ha | Bot webhook | `getWebhookInfo.last_error_date` < 1 soat | Token yaroqsiz | — |
| `meta.leadForms` | integrations | ha | Forma lidlari | 3 ta ketma-ket xato | — | ✓ |
| `channels.instagram` (subject = akkaunt) | channels | ha | Instagram | 24 soat xabar yo'q, token < 7 kun | Token yaroqsiz | ✓ |
| `channels.whatsapp` (subject = raqam) | channels | ha | WhatsApp | 48 soat xabar yo'q, `quality_rating = RED` | Token yaroqsiz, raqam `status ≠ CONNECTED` | ✓ |
| `catalog.1c` | integrations | ha | 1C | Sinxron 2 intervaldan eski | — | ✓ |
| `ai.credit` | billing | ha | Claude | Oylik byudjet 80% | Kredit tugagan, kalit yaroqsiz | — |
| `stt.balance` | billing | ha | Aisha | Balans kam, kalit/ruxsat xatosi | Balans tugagan | — |
| `phone.apps` (subject = qurilma) | phone | yo'q | SIM ilova | Ish vaqtida 30 daq aloqa yo'q | — | ✓ |
| `phone.pbx` (subject = agent) | phone | yo'q | PBX agent | — | 5 daq aloqa yo'q | ✓ |
| `integrations.inbox` | integrations | yo'q | Webhook navbati | `FAILED` > 0 oxirgi soatda | `PENDING` > 500 yoki eng eskisi > 10 daq | — |
| `hosting.account` | billing | ha | Server hisobi (token kiritilgan bo'lsa, faqat o'qish) | Token yaroqsiz | Hisob faol emas | — |
Server hisobi uchun `Integration kind = DIGITALOCEAN` (maxfiy `apiToken`): `GET /v2/account` (holat) va `GET /v2/customers/my/balance` (shu oy sarfi, to'lanmagan summa).

**Tozalash ishlari** (7-modul `registerCleanupJob({ key, module: 9, everyHours: 24, description })`, natija `cleanupReport`; S.2.9, har 24 soatda):
| Kalit | Nima |
|---|---|
| `9.webhookInbox` | `WebhookInbox`: `DONE` 14 kun, `FAILED` 30 kun (9.2.3) |
| `9.coachReports` | `CoachDailyReport` 60 kun (9.13.3) |
| `9.metaPermissionChecks` | `MetaPermissionCheck`: har ruxsat bo'yicha oxirgi 30 ta (9.20.1) |
| `9.sandboxOutbox` | `SandboxOutbox` 7 kun (9.2.7) |
Chek rasmlari va qo'ng'iroq yozuvlari tozalanmaydi.

## 9.22. Integratsiyalarni qurish tartibi (tavsiya)
Mezon: **qiymat** (lid va ish jarayoniga ta'siri), **murakkablik**, **pul** (ulanish va ishlatish narxi). Bepul va oddiylar oldin. Har bosqich alohida PR va alohida qabul.
| № | Bosqich | Qiymat | Murakkablik | Pul | Izoh |
|---|---|---|---|---|---|
| 0 | Karkas: `Integration`, shifrlash, `WebhookInbox`, chiquvchi navbat, rate limit, holat tekshiruvi, sandbox va simulyatsiya | — | O'rta | Bepul | Hamma keyingilar shunga tayanadi |
| 1 | Kompaniya Telegram boti (9.14) (Web Push 3-modulda, 9.19) | Juda yuqori: kuryer va usta **faqat** bot orqali ishlaydi; hamma Telegram bildirishnomalari | Past–o'rta | Bepul | 3, 5, 8-modul oqimlari darhol jonlanadi |
| 2 | Telegram Business (9.4) | Yuqori: asosiy mijoz kanali | Past | Bepul (kompaniya akkauntida Telegram Premium kerak) | Shu bot, qo'shimcha infratuzilma yo'q |
| 3 | Telefoniya: Android SIM ilova (9.10.4) va qo'ng'iroq → lid (9.10.2), CRM'dan qo'ng'iroq | Juda yuqori: qo'ng'iroqlar — lid manbai | O'rta–yuqori (Android ilova yoziladi) | Bepul | |
| 4 | Ofis stansiyasi agenti (9.10.3) | Yuqori (ofis ishlatsa) | O'rta | Bepul | Faqat stansiya bor mijozda |
| 5 | Meta: Instagram, Messenger, Lead Ads, ruxsat tekshiruvi, reklama holati (9.6, 9.7, 9.15, 9.20) | Juda yuqori: reklama lidlari | Yuqori | API bepul | **Meta App Review uzoq davom etadi — 0-bosqich bilan bir vaqtda arizani boshlash kerak** |
| 6 | SMS Eskiz (9.9) | O'rta: forma SMS, «Telegram topilmasa», eslatma | Past | Pullik (har SMS) | Oddiy, lekin pul sarflaydi |
| 7 | AI Claude (9.12): javob taklifi, xulosa, ma'lumot ajratish, cheklar | Yuqori | O'rta | Pullik (token) | `fast` model bilan arzon boshlanadi |
| 8 | WhatsApp Cloud (9.8) | O'rta | O'rta | Meta tarifi bo'yicha pullik | Meta ilovasi 5-bosqichda tayyor bo'ladi |
| 9 | Aisha STT + suhbat murabbiyi (9.11, 9.13) | O'rta | O'rta | Pullik (daqiqa + token) | 3 va 7-bosqichga bog'liq |
| 10 | Telegram akkauntlari MTProto (9.5) | O'rta: raqam bo'yicha birinchi yozish | Yuqori (doimiy ulanish, bloklanish xavfi) | Bepul | Business bot asosiy ishni qoplaydi |
| 11 | Payme va Click (9.17) | O'rta | O'rta (sertifikatsiya testlari) | Komissiya har to'lovdan | Merchant shartnomasi kerak |
| 12 | Android CRM qobig'i FCM (9.19) | Past (PWA bor) | Past | Bepul | |
| 13 | 1C (9.18) | Past (manbada o'chiq) | O'rta | Bepul | O'chiq holatda yetkaziladi |
| 14 | Meta Conversions API (9.16) | Past–o'rta (reklama optimizatsiyasi) | Past | Bepul | Manbada yo'q, reja |

## 9.23. API yo'llari (jamlanma)

**Admin: ulanishlar** (hammasi `integrations.manage`)
| Metod va yo'l | Vazifasi |
|---|---|
| `GET /api/v1/integrations?kind=` | Ulanishlar ro'yxati: holat, oxirgi hodisa, oxirgi xato, `secrets.*.isSet` |
| `GET /api/v1/integrations/:id` | Bitta ulanish |
| `PATCH /api/v1/integrations/:id` | `{ name?, config?, testMode?, version }` (segment va standart akkaunt — 2-modul `PATCH /api/v1/channel-accounts/:id`) |
| `PUT /api/v1/integrations/:id/secrets` | `{ [nomi]: qiymat }` — faqat berilganlar almashadi |
| `DELETE /api/v1/integrations/:id/secrets/:name` | Kalitni o'chirish |
| `POST /api/v1/integrations/:id/verify` | «Ulanishni tekshirish» |
| `DELETE /api/v1/integrations/:id` | Uzish (provayderda ham: `deleteWebhook`, `logOut`, obunani bekor qilish) |
| `GET /api/v1/integrations/inbox?status=&provider=&cursor=` | Webhook navbati |
| `POST /api/v1/integrations/inbox/:id/retry` | Qayta ishlash |
| `POST /api/v1/integrations/telegram-bot` | 9.4.2 |
| `PUT /api/v1/integrations/telegram-api-app` | API ID/hash |
| `POST /api/v1/integrations/telegram-accounts`, `…/:id/code`, `…/:id/password`, `…/:id/resync`, `DELETE …/:id` | 9.5.3, 9.5.4 |
| `POST /api/v1/integrations/meta/app` | Meta ilovasi (appId, appSecret) |
| `POST /api/v1/integrations/meta/oauth/callback`, `POST /api/v1/integrations/meta/connect` | 9.6.2 |
| `POST /api/v1/integrations/meta/manual` | `{ kind: INSTAGRAM_ACCOUNT\|FACEBOOK_PAGE, accessToken, segment }` |
| `GET /api/v1/integrations/meta/lead-forms`, `PATCH …/:formId` | 9.15.2 |
| `GET /api/v1/integrations/meta/permission-checks`, `POST …/run` | 9.20.1 |
| `POST /api/v1/integrations/whatsapp`, `POST …/:id/register`, `POST …/:id/subscribe` | 9.8.1 |
| `POST /api/v1/integrations/sms`, `GET …/sms/status`, `GET …/sms/stats?date=`, `POST …/sms/test` | 9.9 |
| `POST /api/v1/integrations/pbx` | Agent ulanishi: `{ name, allowedIps, lines }` → bir martalik `agentKey` (faqat shu javobda ko'rinadi) |
| `PUT /api/v1/integrations/stt/balance` | 9.11.6 |
| `GET /api/v1/integrations/ai/status`, `POST …/ai/test` | 9.12.5 |
| `POST /api/v1/integrations/payme`, `POST /api/v1/integrations/click` | To'lov ulanishlari |
| `GET /api/v1/integrations/payments/recent` | Oxirgi 15 to'lov |
| `POST /api/v1/integrations/click/payments/:clickTransId/reversal` | Click qaytarish |
| `GET /api/v1/integrations/onec/status`, `POST …/onec/sync { kind }` | 9.18 (o'chiq bo'lsa `409`) |
| `PUT /api/v1/integrations/apps/:app/apk` | APK yuklash |

**Xodimlar ishlatadigan yo'llar**
| Metod va yo'l | Ruxsat | Vazifasi |
|---|---|---|
| `POST /api/v1/clients/:id/telegram-handoff` | mijozni ko'ra oladigan | 9.4.5 |
| `GET /api/v1/clients/:id/telegram-link-sms-draft` | shu | «📩 TG» |
| `POST /api/v1/telephony/dial` | `telephony.dial` | 9.10.5 |
| `POST /api/v1/clients/:id/call-result` | `telephony.dial` | 9.10.6 |
| `GET /api/v1/calls`, `GET /api/v1/calls/:id/recording` | kirgan (filtr 9.10.7) | |
| `POST /api/v1/telephony/devices/pairing-codes`, `GET /api/v1/telephony/devices`, `DELETE …/:id`, `GET /api/v1/telephony/app/apk` | `telephony.devices.manage` | 9.10.4 |
| `GET /api/v1/coach/daily`, `GET /api/v1/coach/monthly`, `GET /api/v1/coach/calls/:callId`, `POST …/evaluate` | kirgan (o'ziniki) / `coach.readAll` | 9.13 |
| `POST /api/v1/coach/monthly/mistakes` | `coach.readAll` | |
| `POST /api/v1/telegram/link-tokens` | kirgan; `userId` bilan — `telegram.linkOthers` | 9.14.1 |
| `DELETE /api/v1/telegram/link`, `DELETE /api/v1/users/:id/telegram-link`, `GET /api/v1/telegram/links` | kirgan / `telegram.linkOthers` | |
| `POST /api/v1/dev/simulate/*` | `channels.simulate`, faqat sandbox | 9.2.7 |

Bu modulda **yo'q** yo'llar (boshqa modulda): `POST /api/v1/messages/:id/transcribe` (2-modul, `stt.transcribe`, 9.11.4); `POST /api/v1/conversations/:clientId/ai/suggest\|summarize\|extract` (2-modul, `ai.use`, 9.12.6); `GET/PATCH/DELETE /api/v1/channel-accounts`, `…/:id/stickers` (2-modul); `GET /api/v1/push/vapid-public-key`, `POST|DELETE /api/v1/push/subscriptions` (3-modul, 9.19).

**Tashqi yo'llar** (JWT yo'q; himoya 9.2.3)
`/api/hooks/telegram/{id}`, `/api/hooks/meta/{id}` (GET + POST), `/api/hooks/eskiz/{id}/{secret}`, `/api/hooks/pbx/{id}/*`, `/api/hooks/payme/{id}`, `/api/hooks/click/{id}/prepare`, `/api/hooks/click/{id}/complete`, `/api/device/v1/*` (qurilma tokeni).

Har yo'l uchun A.4.11 dagi testlar majburiy (muvaffaqiyat, ruxsat yo'q, noto'g'ri ma'lumot).

## 9.24. Hodisalar va boshqa modullar bilan shartnoma

### 9.24.1. Bu modul chiqaradigan hodisalar (`domainEvents`)
Payloadlar S.4.1 da (kanonik); jadvalda yo'q hodisani chiqarish taqiqlanadi.
| Hodisa | Payload | Kim tinglaydi |
|---|---|---|
| `integration.status_changed` | `{ integrationId, kind, from, to, errorCode? }` | 7 (async), socket `admins` |
| `integration.inbound_failed` | `{ inboxId, provider, error }` | 7 |
| `call.completed` | `{ callId, clientId, segment, userId, direction, result, talkSec, startedAt, answeredAt?, endedAt, isNewClient, isWholesaleLine, isHidden, affectsDeal }` | 3 (avto-vazifani yopish `talkSec > 0`, bildirishnomani o'qilgan qilish), 5 (faollik, 2 nuqta), 6 (proyeksiya), 7 |
| `call.missed` | `{ callId, clientId, segment, phone, line, at }` (`segment` — mijoz segmenti, `line` — `Call.line`; 6-modul `OTHER_SEGMENT_LINE` sharti uchun) | 3 (`MISSED_CALL`), 6 (`missed_call`) |
| `call.recording_attached` | `{ callId }` | 9 STT (9.11) |
| `transcript.completed` | `{ transcriptId, subjectType, subjectId, clientId, summary }` | 6 (kartaga yozish), 9 (murabbiy) |
| `coach.call_evaluated` | `{ callId, userId, clientId, score }` | socket |
| `coach.daily_report_ready` | `{ userId, date, grade }` | socket; 9 o'zi `sendPush` |
| `telegram.staff_linked`, `telegram.staff_unlinked` | `{ userId }` | socket |

**Olib tashlangan** (ishlatilmaydi, S.4.1): `instagram.comment_received` (→ `message.received { kind: 'COMMENT' }`), `call.manual_talked` (→ `markConversationReplied`), `receipt.detected` (→ `receipts.ingest`), `sms.dispatch_skipped` (→ chaqiruvchi natijasi). `form.submitted` ni bu modul chiqarmaydi: Lead Ads uchun 1-modul `recordExternalFormSubmission` chiqaradi (9.15.3).

Socket hodisalari (S.4.2, A.9): `telephony.ringing`, `telephony.ring_ended`, `telephony.dial_status` (`user:{id}` xonasi); `integration.status` (`admins`); `transcript.completed`, `coach.call_evaluated` (mijozni ko'ra oladiganlarga, 1.16 qoidasi); `telegram.staff_linked` / `telegram.staff_unlinked`.

### 9.24.2. Bu modul tinglaydigan hodisalar
| Hodisa | Nima qilinadi |
|---|---|
| `message.received` (2) | Chek o'qish navbati (9.12.7); Lead Ads teskari birlashtirish (9.15.3, 5-qadam) |
| `message.failed` (2) `{ reason: RECIPIENT_NOT_FOUND, channel: TELEGRAM }` | «Telegram topilmasa» SMS (9.5.6) |
| `deal.won`, `deal.created` (1) | Conversions API (9.16) |
| `user.updated`, `user.deleted` (0) | Qurilma va bot keshini bekor qilish; faolsiz xodim qurilmasi va boti ishlamaydi |
| `payroll.closed` (5) | Xodimga botda xabar (Telegram adapteri, `code: 'PAYROLL_CLOSED'`) |
| `monitor.alert_raised` (7), `group = backup` | Adminlarning Telegram'iga xabar (`code: 'MONITOR_ALERT'`) |
| `order.cancelled` (4) | S.4.1 da 9-modul tinglovchi deb belgilangan; alohida mantiq yo'q: bekor qilingan buyurtma hisobiga to'lov 9.17.2 qoidalari bilan rad etiladi |
| `call.recording_attached`, `transcript.completed` (9, ichki) | STT navbati (9.11.3); murabbiy baholash (9.13.2) |

`session.revoked` / `auth.logout` ni bu modul tinglamaydi: push obunalarini 3-modul o'chiradi (9.19, S.10, 39-qaror).

Birlashtirish: `registerClientMergeHook('9.merge', fn)` orqali (S.2.3) `Call.clientId`, `Transcript.clientId`, `MetaLead.clientId`, `SmsDispatch.clientId`, `TelegramHandoff.clientId` ikkinchi kartadan asosiyga ko'chiriladi (1.15.2). Hook birlashtirish tranzaksiyasi (`ctx.tx`) ichida bajariladi; tartib: 2 → 3 → 4 → 6 → 8 → 9.

### 9.24.3. Bu modul beradigan interfeyslar (boshqa modullar uchun)
9-modul boshqa modullar chaqiradigan servis bermaydi, faqat registrlarga amalga oshirish qo'yadi (S.3.10):
| Registr | Amalga oshirish | Band |
|---|---|---|
| `registerChannelAdapter` (2) | Telegram Business, Telegram MTProto, Instagram, Messenger, WhatsApp, SMS | 9.3.1 |
| `registerMessageAssistant`, `registerTranscriber` (2) | AI tugmalari, Aisha STT | 9.12.6, 9.11 |
| `registerExternalNotifier`, `registerPushSender('FCM')` (3) | Telegram bot, FCM | 9.14.2, 9.19 |
| `registerPaymentProvider`, `registerOrderListParser` (4) | Payme, Click; AI ro'yxat ajratish | 9.17.1, 9.12.1 |
| `registerRule('coach_daily')`, `registerReportSection('morning_plan', 'strategy')` (6) | Murabbiy | 9.13.3, 9.13.4 |
| `registerHealthCheck`, `registerCleanupJob` (7) | 9.21 ro'yxati | 9.21 |
| `registerAiProvider`, `registerSmsService` (`lib/ai`, `lib/sms`) | Claude, Eskiz | 9.12.1, 9.9.3 |
| `registerClientMergeHook` (1) | `Call`, `Transcript`, `MetaLead`, `SmsDispatch`, `TelegramHandoff` | 9.24.2 |

Ichki (boshqa modul chaqirmaydi): `processCompletedCall` (PBX, SIM, simulyatsiya), `resolveBotActor(chatId)`, `WebhookIntake`, `getDailyReport` (bot menyusi).

### 9.24.4. Boshqa modullardan kutilayotgan servislar (nomlar S.3 bo'yicha)
| Modul | Servis |
|---|---|
| 0 | `getSetting`, `registerSettings`, `audit.write`, `users.getBasic`, `users.listActiveWithPermission`; hodisalar `user.updated`, `user.deleted`; `domainEvents`, `afterCommit`, `socketOut` |
| 1 | `ingestLead(…)` (`noDeal?: boolean` bilan); `recordExternalFormSubmission`; `claimOnFirstReply(clientId, userId, opts)`; `attachIdentity(clientId, identity, opts)`; `addClientPhone(clientId, phone, { source }, actor, opts)`; `findClientByPhone(segment, phone)`; `getHiddenNumberBucket(segment, opts)` (segmentga bitta, yo'q bo'lsa yaratadi); `createLeadSource(input, actor, opts)`; `upsertVehicleModels(items, opts)`; `recordClientEvent`; `mergeClients(primaryId, secondaryId, actor, opts)`; `registerClientMergeHook(key, fn)` |
| 2 | `registerChannelAdapter`, `processInboundEvent(accountId, event, opts)` (9.3.2); `sendSystemMessage`; `saveSystemMessage`; `upsertCallMessage`; `markConversationReplied`; `checkIntervention`, `recordIntervention`; `getConversationContext(clientId, { limit })`; `findClientsByPhoneInMessages(phoneKey, since, channels)`; `listAwaitingReply`; `registerMessageAssistant`, `registerTranscriber`, `setMessageTranscript`; `files`: `createFileFromStream`, `openFileStream`, `setFileMeta`, `signFileUrl`; hodisalar `message.received`, `message.failed` |
| 3 | `notify`, `registerNotificationType` (`COACH_DAILY_REPORT`), `sendPush`, `registerExternalNotifier`, `registerPushSender('FCM', …)`, `notifyUserExternal` (yetkazish natijasi `ExternalResult`); `listTasksForDigest`, `listOpenTasksSummary`, `createTask` |
| 4 | `invoices.getForPayment`, `markPending`, `markPaid`, `markCancelled`; `registerPaymentProvider`; `registerOrderListParser`; `receipts.ingest`; `products.upsertFromExternal`, `products.removeMissingExternal`, `warehouses.ensure`; `fx.setRate`; `clientBalances.upsertExternal`; `orders.createExternal`, `orders.confirmExternal` |
| 5 | `getWorkDay(userId, date)`; `attendanceService.checkIn`, `checkOut`; `listDayOffOptions`, `setDayOff`, `cancelDayOff`; `attendanceReminders.teamDigest`; hodisa `payroll.closed` |
| 6 | `registerRule`, `registerReportSection`; `applyExtractedClientInfo`; `sms.sendAutomated` chaqiruvchisi (qachon yuborishni hal qiladi) |
| 7 | `registerHealthCheck`, `registerCleanupJob`, `cleanupReport`; `getStaffDailyMetrics({ userIds, date })`; `getTeamDailyAverages({ segment, date })`; `getStaffPlan({ userIds, date })`; `getSalesToday({ segment? })` |
| 8 | Kuryer boti: `getCourierCard`, `listMyDeliveries`, `prepareClose`, `completeDelivery`, `getReturnReasons`, `returnDelivery`, `getMyCash`, `getMyToday`; usta boti: `listServices`, `addListedWork`, `parseFreeWorkText`, `addFreeWork`, `getMyWorkToday`; admin boti: `getCouriersOverview`, `getMastersOverview` |

## 9.25. Yangi ruxsatlar (S.5.2 yagona jadvalida)
| Kalit | ADMIN | OPERATOR | WHOLESALE_MANAGER | Izoh |
|---|---|---|---|---|
| `integrations.manage` | ✓ | — | — | Hamma ulanishlar, kalitlar, holat, inbox (simulyatsiya `channels.simulate`da) |
| `telephony.dial` | ✓ | ✓ | ✓ | CRM'dan qo'ng'iroq, qo'lda natija |
| `telephony.devices.manage` | ✓ | — | — | SIM ilova ulash va ajratish, APK |
| `calls.readAll` | ✓ | — | — | Hamma qo'ng'iroqlar jurnali |
| `stt.transcribe` | ✓ | ✓ | ✓ | «📝 Matnga o'girish» (qo'lda); 2-modul `POST /messages/:id/transcribe` yo'lida tekshiriladi |
| `ai.use` | ✓ | ✓ | ✓ | ✨ 📝 🔎 tugmalari; 2-modul `…/ai/suggest\|summarize\|extract` yo'llarida tekshiriladi |
| `coach.readAll` | ✓ | — | — | Hamma xodim baholari, oylik jamlanma, AI kamchiliklar |
| `telegram.linkOthers` | ✓ | — | — | Boshqa xodim (usta, kuryer ham) uchun bot havolasi |

`MASTER` va `COURIER` CRM ruxsatiga ega emas (0.3.2). Ular botda faqat o'z yozuvlari bilan ishlaydi: ruxsat `BOT_PERMISSIONS` dan (`courier.self`, `master.self`, `attendance.self`, S.5.3), `resolveBotActor` yasaydi; egalikni 8 va 5-modul servislari tekshiradi. Simulyatsiya ruxsati `channels.simulate` (2-modul kaliti, `integrations.manage` emas).

## 9.26. Sozlamalar registriga qo'shiladi
Maxfiy qiymatlar bu yerda **yo'q** (9.2.2). Jadval S.6 bilan bir xil (egasi 9-modul).
| Kalit | Scope | Public | Standart |
|---|---|---|---|
| `company.ownChannelIds` | GLOBAL | — | `[]` (kompaniyaning o'z Telegram/Instagram ID'lari, mijoz bo'lmasin) |
| `integrations.rateLimits` | GLOBAL | — | `{ telegramBotPerSec: 30, telegramPerChatPerSec: 1, telegramAccountPerSec: 1, metaPerChatPerSec: 1, whatsappPerSec: 80, smsPerSec: 5 }` |
| `meta.graphVersion` | GLOBAL | — | `"v23.0"` |
| `meta.capi` | GLOBAL | — | `{ enabled: false, sendLeads: false }` (`meta.capi.enabled` va `meta.capi.sendLeads` bitta kalitga birlashtirildi) |
| `telegram.handoffText` | GLOBAL | — | `"Assalomu alaykum! Kod:"` |
| `telegram.handoffMinutes` | GLOBAL | — | `20` |
| `telegram.companyStickerSet` | GLOBAL | — | `null` |
| `telegram.helpText` | GLOBAL | — | Rol bo'yicha uz/ru matnlar (seed) |
| `sms.adQuietHours` | GLOBAL | ✓ | `{ start: "18:00", end: "09:00" }` |
| `sms.templates` | GLOBAL | — | `{ formDay: "", formNight: "", tgNotFound, orderDelivered, padReminder }` (seed; Eskiz'da tasdiqlangan matnlar; `orderReady` → `orderDelivered`; 6-modul matnlari ham shu yerda) |
| `sms.limits` | GLOBAL | — | `{ formLeadDaily: 150, formLeadPerPhoneHours: 24, padReminderPerTick: 30, tgNotFoundPerClientPerDay: 1 }` (pul himoyasi; `sms.auto.*` va `automation.formSms` limitlari birlashtirildi) |
| `sms.tgNotFoundEnabled` | GLOBAL | — | `true` |
| `sms.balanceWarnUzs` | GLOBAL | — | `30000` |
| `telephony.deviceMonitorHours` | GLOBAL | — | `{ start: "09:30", end: "19:00" }` |
| `telephony.deviceOfflineMinutes` | GLOBAL | — | `30` |
| `telephony.ownerFirstRingSec` | GLOBAL | — | `10` |
| `stt.auto` | GLOBAL | — | `{ enabled: true, calls: true, voiceMessages: false }` |
| `stt.language` | GLOBAL | — | `"uz"` |
| `stt.minCallSec` | GLOBAL | — | `90` |
| `stt.dailyLimitMinutes` | GLOBAL | — | `12` (0 = limitsiz) |
| `stt.perUserDaily` | GLOBAL | — | `4` |
| `stt.pricePerMinute` | GLOBAL | — | `null` (kiritilmaguncha balans hisobi o'chiq) |
| `stt.balanceWarnMinutes` | GLOBAL | — | `30` |
| `ai.models` | GLOBAL | — | `{ main: "claude-opus-5-5", fast: "claude-haiku-5-5" }` |
| `ai.tasks` | GLOBAL | — | 9.12.1 jadvalidagi model va `effort` |
| `ai.companyInfo` | GLOBAL | — | `""` (admin to'ldiradi) |
| `ai.prompts` | GLOBAL | — | Qoidalar, optom ohangi, murabbiy mezonlari (seed) |
| `ai.limits` | GLOBAL | — | `{ perUserHourly, systemHourly, catalog: { textPerHour: 60, imagePerHour: 150 } }` (9.12.4; 8-moduldagi `limits.catalogAi` → `ai.limits.catalog`) |
| `ai.monthlyBudgetUsd` | GLOBAL | — | `null` |
| `ai.pricing` | GLOBAL | — | 9.12.5 |
| `ai.receipts` | GLOBAL | — | `{ enabled: true }` (`ai.receipts.enabled` o'rniga) |
| `coach.enabled` | GLOBAL | — | `true` |
| `coach.minTalkSec`, `coach.minTextChars`, `coach.lookbackDays`, `coach.batchSize` | GLOBAL | — | `25`, `80`, `3`, `4` |
| `coach.dailyReportAt` | GLOBAL | — | `"19:30"` |
| `coach.grade` | GLOBAL | — | `{ goodScore: 80, lowScore: 60, goodSales: 2, goodConnect: 60, lowConnect: 40, lowConnectMinOutgoing: 5, lowOverdue: 20, goodOverdueMax: 5, goodCallsRatio: 1.2, lowActivityRatio: 0.5 }` |
| `onec.enabled` | GLOBAL | — | `false` |
| `onec.productsIntervalMin`, `onec.vehiclesIntervalHours` | GLOBAL | — | `15`, `6` |
| `system.sandbox` | GLOBAL | ✓ | `INTEGRATIONS_MODE = sandbox` dan hisoblanadi, faqat o'qish, bazaga yozilmaydi |

**Olib tashlangan kalitlar** (S.6.2): `sms.auto.formLead`, `sms.auto.orderReady`, `sms.auto.padReminder`, `sms.auto.tgNotFound` (yoqish — `AutomationRule`, limit — `sms.limits`, matn — `sms.templates`; `tgNotFound` yoqilishi `sms.tgNotFoundEnabled`), `monitoring.smsBalanceThreshold` (→ `sms.balanceWarnUzs`), `monitoring.mutedKeys` (→ `monitor.ignored`, 7-modul), `limits.catalogAi` (→ `ai.limits.catalog`), `coach.plan` (→ `analytics.dailyPlan`), `coach.morningWindow` (→ `automation.reports.morningPlanWindow`), `coach.defaultTips` (→ `automation.reports.fallbackTips`), `ai.autoReply.*` (→ `automation.nightAutoReply`), `meta.capi.enabled`, `meta.capi.sendLeads`, `ai.receipts.enabled`. Forma SMS, «buyurtma berildi» SMS'i va eslatma SMS'ining yoqilganligi sozlamada emas, `AutomationRule.enabled` / `enabledAt`da (S.6.3, 6-modul).

## 9.27. Prisma sxema (9-modul)

```prisma
enum IntegrationKind {
  TELEGRAM_BOT TELEGRAM_API_APP TELEGRAM_ACCOUNT
  META_APP INSTAGRAM_ACCOUNT FACEBOOK_PAGE WHATSAPP META_CAPI
  SMS_ESKIZ PBX STT_AISHA AI_CLAUDE PAYME CLICK ONEC
  FCM DIGITALOCEAN
}
enum IntegrationStatus { CONNECTING CONNECTED ERROR LOGGED_OUT DISABLED }
enum InboxStatus { PENDING DONE FAILED SKIPPED }
enum CallSource { PBX SIM_APP }
enum CallDirection { IN OUT }
enum CallResult { ANSWERED MISSED REJECTED NO_ANSWER }
enum RecordingStatus { NONE EXPECTED READY MISSING }
enum TranscriptSubject { CALL MESSAGE }
enum TranscriptStatus { QUEUED RUNNING DONE NO_SPEECH FAILED }
enum SmsStatus { QUEUED SENT DELIVERED FAILED SKIPPED }

model Integration {
  id            String            @id @default(uuid(7)) @db.Uuid
  kind          IntegrationKind
  name          String
  externalId    String?
  parentId      String?           @db.Uuid
  status        IntegrationStatus @default(CONNECTING)
  config        Json              @default("{}")
  secretsEnc    String?
  testMode      Boolean           @default(false)
  lastEventAt   DateTime?         @db.Timestamptz
  lastInboundAt DateTime?         @db.Timestamptz
  lastErrorAt   DateTime?         @db.Timestamptz
  lastErrorCode String?
  lastErrorText String?
  connectedAt   DateTime?         @db.Timestamptz
  createdById   String?           @db.Uuid
  createdAt     DateTime          @default(now()) @db.Timestamptz
  updatedAt     DateTime          @updatedAt @db.Timestamptz
  deletedAt     DateTime?         @db.Timestamptz
  version       Int               @default(0)
  @@index([kind, status])
  // UNIQUE (kind, externalId) WHERE "deletedAt" IS NULL AND "externalId" IS NOT NULL — migratsiyada SQL
  // segment, standart akkaunt va leadSourceId bu yerda yo'q: 2-modul ChannelAccount (integrationId bilan bog'lanadi); «kuzatmaslik» — Setting monitor.ignored
}

model WebhookInbox {
  id            String      @id @default(uuid(7)) @db.Uuid
  provider      String
  integrationId String?     @db.Uuid
  dedupeKey     String
  groupKey      String?
  payload       Json
  status        InboxStatus @default(PENDING)
  attempts      Int         @default(0)
  error         String?
  receivedAt    DateTime    @default(now()) @db.Timestamptz
  processedAt   DateTime?   @db.Timestamptz
  @@unique([provider, dedupeKey])
  @@index([status, receivedAt])
}

// Faqat Instagram adapterining ichki holati (24 soat oynasi yadroda, 2.10.3)
model IdentityChannelState {
  identityId         String    @id @db.Uuid
  dmOpenedAt         DateTime? @db.Timestamptz
  lastCommentId      String?
  lastCommentAt      DateTime? @db.Timestamptz
  commentReplyDoneId String?
  updatedAt          DateTime  @updatedAt @db.Timestamptz
}

model TelegramBusinessConnection {
  connectionId  String   @id
  integrationId String   @db.Uuid
  tgUserId      String
  username      String?
  displayName   String
  isEnabled     Boolean
  canReply      Boolean
  connectedAt   DateTime @db.Timestamptz
  updatedAt     DateTime @updatedAt @db.Timestamptz
  @@index([integrationId])
}

model TelegramHandoff {
  id            String    @id @default(uuid(7)) @db.Uuid
  code          String
  clientId      String    @db.Uuid
  accountRef    String    // integrationId yoki business connectionId
  createdById   String    @db.Uuid
  expiresAt     DateTime  @db.Timestamptz
  usedAt        DateTime? @db.Timestamptz
  createdAt     DateTime  @default(now()) @db.Timestamptz
  @@index([accountRef, expiresAt])
  @@index([code])
}

model TelegramStaffLink {
  userId    String   @id @db.Uuid
  chatId    String   @unique
  tgUserId  String
  username  String?
  isBlocked Boolean  @default(false)
  linkedAt  DateTime @default(now()) @db.Timestamptz
}

model InstagramEchoStat {
  integrationId String   @db.Uuid
  textHash      String
  count         Int      @default(0)
  lastAt        DateTime @db.Timestamptz
  @@id([integrationId, textHash])
}

model SmsDispatch {
  id         String    @id @default(uuid(7)) @db.Uuid
  kind       String    // MANUAL | FORM_LEAD | ORDER_DELIVERED | PAD_REMINDER | TG_NOT_FOUND_LINK | SHOP_OTP | TEST
  refId      String?
  dayKey     String?   // TG_NOT_FOUND_LINK uchun YYYY-MM-DD
  messageId  String?   @db.Uuid
  clientId   String?   @db.Uuid
  phone      String
  text       String
  parts      Int       @default(1)
  eskizId    String?
  status     SmsStatus
  skipReason String?
  errorCode  String?
  createdAt  DateTime  @default(now()) @db.Timestamptz
  updatedAt  DateTime  @updatedAt @db.Timestamptz
  @@index([kind, createdAt])
  @@index([eskizId])
  // UNIQUE (kind, refId) WHERE kind IN ('FORM_LEAD','ORDER_DELIVERED','PAD_REMINDER') AND status <> 'SKIPPED'
  // UNIQUE (kind, clientId, dayKey) WHERE kind = 'TG_NOT_FOUND_LINK' AND status <> 'SKIPPED' — migratsiyada SQL
}

model Call {
  id              String          @id @default(uuid(7)) @db.Uuid
  source          CallSource
  externalId      String
  direction       CallDirection
  result          CallResult
  phoneRaw        String
  phoneE164       String?
  isHidden        Boolean         @default(false)
  clientId        String?         @db.Uuid
  segment         Segment
  userId          String?         @db.Uuid
  extension       String?
  deviceId        String?         @db.Uuid
  line            String?
  isWholesaleLine Boolean         @default(false)
  startedAt       DateTime        @db.Timestamptz
  answeredAt      DateTime?       @db.Timestamptz
  endedAt         DateTime        @db.Timestamptz
  talkSec         Int             @default(0)
  recordingFileId String?         @db.Uuid
  recordingStatus RecordingStatus @default(NONE)
  transcriptId    String?         @db.Uuid
  createdAt       DateTime        @default(now()) @db.Timestamptz
  @@unique([source, externalId])
  @@index([clientId, startedAt(sort: Desc)])
  @@index([userId, startedAt(sort: Desc)])
  @@index([startedAt])
}

model PhoneDevice {
  id          String    @id @default(uuid(7)) @db.Uuid
  userId      String    @db.Uuid
  line        String
  segment     Segment
  model       String?
  appVersion  String?
  tokenHash   String    @unique
  pairedById  String    @db.Uuid
  pairedAt    DateTime  @default(now()) @db.Timestamptz
  lastSeenAt  DateTime? @db.Timestamptz
  revokedAt   DateTime? @db.Timestamptz
  @@index([userId, revokedAt])
}

model PhonePairingCode {
  id          String    @id @default(uuid(7)) @db.Uuid
  codeHash    String    @unique
  userId      String    @db.Uuid
  line        String
  segment     Segment
  createdById String    @db.Uuid
  expiresAt   DateTime  @db.Timestamptz
  usedAt      DateTime? @db.Timestamptz
  revokedAt   DateTime? @db.Timestamptz
}

model Transcript {
  id          String            @id @default(uuid(7)) @db.Uuid
  subjectType TranscriptSubject
  subjectId   String            @db.Uuid
  clientId    String            @db.Uuid
  userId      String?           @db.Uuid
  mode        String            // AUTO | MANUAL
  status      TranscriptStatus  @default(QUEUED)
  attempts    Int               @default(0)
  errorCode   String?
  text        String?
  segments    Json?
  summary     Json?
  audioSec    Int               @default(0)
  billedSec   Int               @default(0)
  credits     Decimal           @default(0) @db.Decimal(12, 4)
  createdAt   DateTime          @default(now()) @db.Timestamptz
  completedAt DateTime?         @db.Timestamptz
  @@unique([subjectType, subjectId])
  @@index([status, createdAt])
  @@index([userId, createdAt])
}

model AiUsage {
  id               String   @id @default(uuid(7)) @db.Uuid
  task             String
  model            String
  userId           String?  @db.Uuid
  clientId         String?  @db.Uuid
  inputTokens      Int      @default(0)
  outputTokens     Int      @default(0)
  cacheReadTokens  Int      @default(0)
  cacheWriteTokens Int      @default(0)
  costUsd          Decimal  @default(0) @db.Decimal(12, 6)
  durationMs       Int      @default(0)
  status           String   // OK | ERROR | REFUSED
  errorCode        String?
  batchId          String?
  createdAt        DateTime @default(now()) @db.Timestamptz
  @@index([createdAt])
  @@index([task, createdAt])
}

model ReceiptScan {
  messageId String   @id @db.Uuid
  isReceipt Boolean
  data      Json?
  usageId   String?  @db.Uuid
  createdAt DateTime @default(now()) @db.Timestamptz
}

model CallEvaluation {
  callId          String   @id @db.Uuid
  userId          String   @db.Uuid
  clientId        String?  @db.Uuid
  score           Int
  tone            Int
  clarity         Int
  talkShareStaff  Int
  talkShareClient Int
  outcome         String   // SOLD | AGREED | WILL_THINK | REFUSED | INFO_GIVEN | UNKNOWN
  strengths       Json
  improvements    Json
  summary         String
  usageId         String?  @db.Uuid
  createdAt       DateTime @default(now()) @db.Timestamptz
  @@index([userId, createdAt(sort: Desc)])
}

model CoachDailyReport {
  userId  String    @db.Uuid
  date    DateTime  @db.Date
  metrics Json
  grade   String    // GOOD | AVERAGE | LOW
  plan    Json
  advice  String?
  sentAt  DateTime? @db.Timestamptz
  @@id([userId, date])
  @@index([date])
}

model MetaLeadForm {
  formId        String    @id
  integrationId String    @db.Uuid
  name          String
  status        String
  leadSourceId  String    @db.Uuid
  fieldMap      Json
  lastLeadTime  DateTime? @db.Timestamptz
  updatedAt     DateTime  @updatedAt @db.Timestamptz
}

model MetaLead {
  id           String   @id @default(uuid(7)) @db.Uuid
  leadgenId    String   @unique
  formId       String
  pageId       String
  adId         String?
  adName       String?
  campaignName String?
  platform     String?
  createdTime  DateTime @db.Timestamptz
  fields       Json
  clientId     String?  @db.Uuid
  dealId       String?  @db.Uuid
  status       String   // RECEIVED | INGESTED | FAILED
  error        String?
  receivedAt   DateTime @default(now()) @db.Timestamptz
  @@index([clientId])
  @@index([createdTime])
}

model MetaPermissionCheck {
  id         String   @id @default(uuid(7)) @db.Uuid
  permission String
  objectId   String?
  ok         Boolean
  httpStatus Int?
  errorCode  String?
  checkedAt  DateTime @default(now()) @db.Timestamptz
  @@index([permission, checkedAt(sort: Desc)])
}

model CapiEvent {
  dealId    String   @db.Uuid
  eventName String
  status    String   // QUEUED | SENT | FAILED
  attempts  Int      @default(0)
  error     String?
  sentAt    DateTime? @db.Timestamptz
  createdAt DateTime @default(now()) @db.Timestamptz
  @@id([dealId, eventName])
}

model PaymeTransaction {
  id          String   @id @default(uuid(7)) @db.Uuid
  paymeId     String   @unique
  invoiceId   String   @db.Uuid
  amountTiyin BigInt
  state       Int      // 1, 2, -1, -2
  createTime  BigInt
  performTime BigInt?
  cancelTime  BigInt?
  reason      Int?
  createdAt   DateTime @default(now()) @db.Timestamptz
  @@index([invoiceId, state])
  @@index([createTime])
  // UNIQUE (invoiceId) WHERE state = 1 — bir hisobga bitta kutilayotgan to'lov
}

model ClickTransaction {
  id           String   @id @default(uuid(7)) @db.Uuid
  clickTransId String   @unique
  invoiceId    String   @db.Uuid
  amount       Decimal  @db.Decimal(14, 2)
  status       String   // PREPARED | COMPLETED | CANCELLED
  preparedAt   DateTime @db.Timestamptz
  completedAt  DateTime? @db.Timestamptz
  cancelledAt  DateTime? @db.Timestamptz
  @@index([invoiceId])
}

model OneCSyncRun {
  id         String    @id @default(uuid(7)) @db.Uuid
  kind       String    // PRODUCTS | VEHICLES
  status     String    // RUNNING | OK | FAILED
  counts     Json      @default("{}")
  error      String?
  startedAt  DateTime  @default(now()) @db.Timestamptz
  finishedAt DateTime? @db.Timestamptz
  @@index([kind, startedAt(sort: Desc)])
}

model SandboxOutbox {
  id            String   @id @default(uuid(7)) @db.Uuid
  channel       String
  integrationId String?  @db.Uuid
  messageId     String?  @db.Uuid
  payload       Json
  createdAt     DateTime @default(now()) @db.Timestamptz
}
```
Izoh: `PushSubscription` 3-modul jadvali (S.8); `ChannelAccount` 2-modulniki (`integrationId` bilan bog'lanadi). Boshqa modul ID'lari (`clientId`, `userId`, `invoiceId`, `identityId`) bilan Prisma `@relation` qo'yilmaydi: modullar bir-birining jadvaliga bog'lanmaydi (A.1.3), yaxlitlikni servislar va hodisalar ta'minlaydi. `Call.clientId` va boshqalar uchun 1-modul merge hook'i ishlaydi (9.24.2).

## 9.28. Xato kodlari (9-modul)
**Umumiy:** `INTEGRATION_NOT_FOUND`, `INTEGRATION_NOT_CONNECTED`, `INTEGRATION_DISABLED`, `INTEGRATION_SECRET_MISSING`, `INTEGRATION_VERIFY_FAILED`, `WEBHOOK_SIGNATURE_INVALID`, `SANDBOX_ONLY`, `CHANNEL_MEDIA_UNSUPPORTED`, `CHANNEL_FILE_TOO_LARGE`, `CHANNEL_RATE_LIMITED`, `CHANNEL_NETWORK`, `CHANNEL_AUTH`. Kanalga xos kodlar (quyida) `SendResult.reason` ning kengaytmasi yoki `detail`i (9.2.4); noaniq natija 2-modul `UNCONFIRMED` failReason'i bilan ifodalanadi.
**Telegram:** `TG_BOT_TOKEN_INVALID`, `TG_WEBHOOK_URL_INVALID`, `TG_BUSINESS_NO_RIGHTS`, `TG_PHONE_INVALID`, `TG_CODE_INVALID`, `TG_PASSWORD_INVALID`, `TG_FLOOD_WAIT`, `TG_NOT_FOUND`, `TG_NOT_FOUND_SMS_SENT`, `TG_ACCOUNT_LOGGED_OUT`, `TG_HANDOFF_NOT_FOUND`, `TG_LINK_TOKEN_INVALID`, `TG_ALREADY_LINKED`.
**Meta:** `META_OAUTH_FAILED`, `META_TOKEN_INVALID`, `META_PERMISSION_MISSING`, `IG_WINDOW_CLOSED`, `IG_COMMENT_EXPIRED`, `IG_COMMENT_UNAVAILABLE`, `IG_COMMENT_ONLY`, `IG_PRIVATE_REPLY_TEXT_ONLY`, `IG_COMMENT_AI_FORBIDDEN`, `MSG_WINDOW_CLOSED`, `MSG_NO_IDENTITY`, `WA_WINDOW_CLOSED`, `WA_NOT_ON_WHATSAPP`, `WA_REGISTER_FAILED`, `LEADADS_SYNC_FAILED`.
**SMS:** `SMS_NO_PHONE`, `SMS_PHONE_UNSUPPORTED`, `SMS_TEXT_ONLY`, `SMS_TEMPLATE_NOT_APPROVED`, `SMS_BALANCE_LOW`, `SMS_NIGHT_AD_BLOCKED`, `SMS_NIGHT_WARNING`, `SMS_AUTH_FAILED`.
**Telefoniya:** `TEL_NO_EXTENSION`, `TEL_PHONE_INVALID`, `TEL_DEVICE_OFFLINE`, `TEL_USER_INACTIVE`, `TEL_PAIRING_CODE_INVALID`, `TEL_PAIRING_BLOCKED`, `TEL_PAIRING_LOCKED`, `TEL_APK_NOT_BUILT`, `DEVICE_REVOKED`, `DEVICE_CALL_FOREIGN`, `PBX_AGENT_UNAUTHORIZED`, `INTERVENTION_REASON_REQUIRED`.
**STT:** `STT_NOT_CONNECTED`, `STT_KEY_INVALID`, `STT_NO_PERMISSION`, `STT_BALANCE_EMPTY`, `STT_AUDIO_NOT_FOUND`, `STT_NO_SPEECH`.
**AI:** `AI_NOT_CONNECTED`, `AI_KEY_FORMAT`, `AI_KEY_INVALID`, `AI_NO_CREDIT`, `AI_NO_CONVERSATION`, `AI_BAD_RESPONSE`, `AI_REFUSED`, `AI_RATE_LIMITED`, `AI_BUDGET_EXCEEDED`, `AI_BUSY`, `AI_UNAVAILABLE`.
**Murabbiy:** `COACH_DISABLED`, `COACH_NO_TRANSCRIPT`.
**To'lov:** `PAY_NOT_CONFIGURED`, `PAY_AMOUNT_TOO_SMALL`, `PAY_REVERSAL_FAILED` (Payme va Click protokol kodlari 9.17 dagi raqamli kodlar bilan qaytadi).
**1C:** `ONEC_DISABLED`, `ONEC_UNREACHABLE`, `ONEC_AUTH_FAILED`, `ONEC_SYNC_RUNNING`.

## 9.29. Qabul qilish mezonlari (testlar)

**Karkas**
- [ ] Maxfiy kalit saqlangandan keyin hech bir API javobida, logda va auditda ochiq ko'rinmaydi; `GET` faqat `isSet` qaytaradi
- [ ] Bir qatorning `secretsEnc` qiymatini boshqa qatorga ko'chirsa, o'qish xato beradi (AAD)
- [ ] `pnpm secrets:rotate` dan keyin hamma ulanish ishlayveradi
- [ ] Imzosi noto'g'ri Meta va Telegram webhook → `401`, bazaga yozilmaydi
- [ ] Kanal ulanganda `Integration` bilan birga `ChannelAccount` (`integrationId`, `leadSourceId`, `isDefault`) yaratiladi; webhook `adapter.parseWebhook` → 2-modul `inbound` navbati → `processInboundEvent` orqali o'tadi
- [ ] Bir xil webhook 5 marta kelsa (Meta qayta yuborishi) → bitta xabar
- [ ] Redis o'chiq paytida kelgan webhook bazada `PENDING` qoladi va Redis qaytgach 2 daqiqa ichida qayta ishlanadi
- [ ] `sandbox`da hech bir tashqi HTTP so'rov ketmaydi (test HTTP mock'i bilan tekshiriladi), xabar `SandboxOutbox`da va `SENT` holatida `payload.sandbox = true` bilan; simulyatsiya yo'llari `channels.simulate` ruxsatini talab qiladi

**Kanallar**
- [ ] Telegram Business: mijoz xabari → chat; xodim javobi kompaniya akkauntidan ketadi; telefondan yozilgan javob «Telefon (Telegram)»; tahrir «✎», o'chirish «(mijoz o'chirdi)»
- [ ] Optom deb belgilangan biznes ulanishiga yozgan yangi mijoz `WHOLESALE` segmentida
- [ ] Handoff kodi bilan kelgan yangi Telegram profili ko'rsatilgan mijozga bog'lanadi; 20 daqiqadan keyin bog'lanmaydi
- [ ] MTProto: timeout'dan keyin qayta yuborilgan xabar mijozga **bitta** marta yetadi (`random_id`)
- [ ] MTProto: Telegram'da yo'q raqam → `TG_NOT_FOUND`, SMS havola bilan ketadi; shu mijozga o'sha kuni ikkinchi marta SMS ketmaydi
- [ ] Instagram: 25 soat oldin yozgan mijozga xodim yozsa `HUMAN_AGENT` bilan ketadi; AI yozsa `FAILED WINDOW_EXPIRED` (`IG_WINDOW_CLOSED`); 8 kundan keyin xodim ham `WINDOW_EXPIRED`
- [ ] Instagram izoh: Direct yo'q mijozga matn → ommaviy + shaxsiy javob; fayl → `IG_PRIVATE_REPLY_TEXT_ONLY`; 8 kunlik izoh → `IG_COMMENT_EXPIRED`; keyingi xabar faqat Direct'ga
- [ ] Instagram'dan bir xil echo matni 4-marta kelsa, u `platformAuto: true` bilan keladi («Instagram avtojavob») va «javob kerak» o'chmaydi
- [ ] Messenger profili yo'q mijozga Messenger orqali yuborish darhol `MSG_NO_IDENTITY`
- [ ] WhatsApp: `wa_id` raqami bilan mavjud qo'ng'iroq kartasi topiladi (ikkinchi karta ochilmaydi); `reaction` chatga yozilmaydi; 24 soatdan keyin `WA_WINDOW_CLOSED`

**SMS**
- [ ] Forma SMS: bir lidga 2-chaqiruv `SKIPPED ALREADY_SENT`; bir telefonga 24 soatda ikkinchisi `PHONE_24H`; 151-SMS `DAILY_LIMIT`; 31-eslatma bir tickda `PER_TICK_LIMIT` — har biri sabab bilan sanaladi (`TOO_OLD`, `WHOLESALE`, `MOBILE_APP`, `OUT_OF_HOURS` shartlari 6-modul testlarida)
- [ ] 200 ta parallel `FORM_LEAD` chaqiruvi kunlik 150 limitidan oshmaydi
- [ ] `sms` ulanmagan bo'lsa `sendAutomated` → `SKIPPED NOT_CONNECTED`; `SHOP_OTP` chatga yozilmaydi
- [ ] Javob kutish paytidagi timeout'da SMS qayta yuborilmaydi; ulanish xatosida qayta yuboriladi
- [ ] Eskiz holati callback'i noto'g'ri sir bilan → `404`, holat o'zgarmaydi

**Telefoniya**
- [ ] Yangi raqamdan kiruvchi qo'ng'iroq → yangi mijoz (ism = raqam) + 1-bosqichda murojaat; javobsiz bo'lsa «javob kerak» va `call.missed`
- [ ] `UNSORTED` murojaatli mijoz qo'ng'iroq qilsa → murojaat 1-bosqichga o'tadi
- [ ] Chiquvchi qo'ng'iroq yangi raqamga → mijoz yaratiladi, murojaat **ochilmaydi**, qo'ng'iroq qilgan operator mas'ul
- [ ] Yashirin raqamdan kiruvchi → «Yashirin / noma'lum raqamlar» kartasi, lid yo'q; yashirin raqamga chiquvchi → yozilmaydi
- [ ] Optom liniyasiga dona mijoz qo'ng'iroq qilsa → faqat tarix, murojaat va bildirishnoma yo'q (`call.completed.affectsDeal = false`)
- [ ] Gaplashilgan qo'ng'iroq va qo'lda `TALKED` natijasi `markConversationReplied({ via: 'CALL' })` ni chaqiradi (`conversation.replied` chiqadi); `call.manual_talked` hodisasi yo'q
- [ ] Bir qo'ng'iroq hisoboti ikki marta kelsa → bitta yozuv
- [ ] Jiringlash ro'yxati: dam olayotgan xodim raqami olinadi, ofis umumiy raqami qoladi, hamma xodim dam olsa asl ro'yxat qaytadi
- [ ] Mas'ul ishda bo'lsa `route` javobida uning ichki raqami va 10 s
- [ ] Ulash kodi: 11-xato urinish bitta IP'dan → `429`; jami 100 xato → hamma kodlar bekor
- [ ] Faolsizlantirilgan xodim qurilmasi keyingi so'rovda `401 DEVICE_REVOKED`
- [ ] Qurilma boshqa qurilma qo'ng'irog'iga yozuv yuklasa → `403`
- [ ] Dial buyrug'i 45 s ichida olinmasa `EXPIRED`

**STT, AI, murabbiy**
- [ ] Avtomatik STT: 89 s qo'ng'iroq olinmaydi; bir xodimning 5-qo'ng'irog'i o'sha kuni olinmaydi; 12 daqiqa tugagach to'xtaydi; 3 ta worker parallel ishlaganda ham limit oshmaydi
- [ ] Qo'lda STT limitlarga qaramay ishlaydi
- [ ] AI javobi sxemaga mos kelmasa `AI_BAD_RESPONSE`, `AiUsage`da `ERROR`
- [ ] AI chaqiruvi `AiUsage`ga token va narx bilan yoziladi; takroriy chaqiruvda `cacheReadTokens > 0`
- [ ] Xodim soatiga 61-«javob taklifi» → `429 AI_RATE_LIMITED`
- [ ] AI hech qachon mijozga xabar yubormaydi (`REPLY_SUGGEST` faqat matn qaytaradi)
- [ ] Chek bo'lmagan rasm jim o'tkaziladi; chek → `receipts.ingest` (4-modul) va chatga ichki izoh (`saveSystemMessage`); bir fayl ikki marta o'qilmaydi
- [ ] 24 s qo'ng'iroq baholanmaydi, 25 s va 81 belgili matn baholanadi; baho xodimning Telegram'iga ketadi
- [ ] Kun bahosi qoidalari (ball 85 → `GOOD`; chiquvchi 6, bog'lanish 33% → `LOW`; ikkalasi → `GOOD`) birlik testlari bilan
- [ ] Kunlik hisobot bir xodimga kuniga bir marta; dam olish kunida yo'q

**Bot**
- [ ] 15 daqiqalik havola bilan bog'lanish; ikkinchi marta ishlatilgan token rad etiladi
- [ ] Kuryer boshqa kuryerning yetkazishi tugmasini bossa (eski xabar) → rad etiladi
- [ ] «Boshqa summa»ga harf yozilsa → qayta so'raladi; raqam → `completeDelivery`
- [ ] Botni bloklagan xodimga xabar `BLOCKED`, qayta yuborishga urinilmaydi
- [ ] Bog'lanmagan odam botga yozsa mijoz yaratilmaydi

**Lead Ads, to'lov, 1C**
- [ ] Bir lid webhook va sinxron orqali ikkalasidan kelsa → bitta mijoz va bitta `MetaLead`
- [ ] Lead Ads lidi `recordExternalFormSubmission` orqali yoziladi va `form.submitted`ni 1-modul chiqaradi; sinxron orqali 40 daqiqa kech kelgan lidda `submittedAt` eski, forma SMS ketmaydi (6-modul)
- [ ] Instagram'da 2 soat oldin raqamini yozgan mijoz formani to'ldirsa → yangi karta ochilmaydi
- [ ] Payme sandbox'idagi rasmiy test ssenariylari (noto'g'ri summa, mavjud bo'lmagan hisob, takroriy Create/Perform, 12 soat timeout, bajarilgandan keyin bekor qilish) hammasi o'tadi
- [ ] Bitta hisobga ikkinchi Payme tranzaksiyasi `-31050`
- [ ] Click: noto'g'ri imzo `-1`; takroriy Complete `-4`, ikkinchi marta to'lov yozilmaydi
- [ ] To'lov o'tganda buyurtma holati o'zgarmaydi, qabul qilingan summa oshadi
- [ ] `onec.enabled = false` bo'lsa hech qanday 1C so'rovi ketmaydi, tugmalar `409 ONEC_DISABLED`
- [ ] 1C sinxroni o'rtada uzilsa birorta tovar o'chirilmaydi

**Tezlik**
- [ ] Webhook qabul qilish p95 < 100 ms (50 so'rov/s yuklamada)
- [ ] Kiruvchi xabar webhook'dan xodim ekranidagi socket hodisasigacha p95 < 2 s
- [ ] `telephony.ringing` socket hodisasi agent so'rovidan keyin < 1 s; `route` javobi p95 < 300 ms
- [ ] Payme/Click callback p95 < 500 ms
- [ ] Dial buyrug'i qurilmaga (uzun so'rov ochiq bo'lsa) < 1 s
- [ ] Ilova autentifikatsiyasi (qurilma tokeni) keshdan, bazaga murojaatsiz

## 9.30. Qarorlar (14.12.2026)
Umumiy qoida: **manbada qanday bo'lsa, shunday qilinadi**. Manbadagi mo'rt joylar quyidagicha to'g'rilandi.
1. **Bitta Telegram bot** ham Telegram Business ulanishi, ham xodimlar boti (manba 3.4: «CRM boti faqat xodimlar uchun»). Ikkinchi bot kerak emas; bog'lanmagan odam yozsa mijoz yaratilmaydi.
2. **Maxfiy kalitlar faqat `Integration.secretsEnc`da**, `Setting`da emas: sozlamalar keshlanadi va admin API'da to'liq qaytadi. Shifr AES-256-GCM + AAD, kalit almashtirish buyrug'i bor.
3. **Webhook → baza → navbat → tez `200`.** Takrorlar bazadagi noyob kalit bilan tashlanadi. Manbadagi «oxirgi 3000 ta Lead Ads ID ro'yxati» o'rniga `MetaLead.leadgenId` noyob: ro'yxatdan chiqib ketgan eski lid qayta tushmaydi.
4. **So'rab turish (polling) o'rniga hodisa:** jiringlash oynasi socket bilan (manbada 4 s polling); telefon ilovasi va PBX agenti buyruqni uzun so'rov bilan oladi (NAT ortida ishlaydi, kechikish < 1 s); javobsiz qo'ng'iroq vazifasi `call.missed` bilan darhol; chek o'qish `message.received` bilan; Android qobig'i FCM bilan (manbada 20 s polling). Natija bir xil, tezroq va server yuklamasi kam.
5. **Messenger profili yo'q mijoz** — xato yuborish paytida darhol (`MSG_NO_IDENTITY`), manbadagi «2 daqiqadan keyin belgilash» fon ishi kerak emas.
6. **SMS 18:00–09:00:** cheklovni Eskiz o'zi faqat reklama matniga qo'yadi, shuning uchun CRM o'zi bloklamaydi (aks holda tungi tasdiqlangan forma SMS'i ham to'xtaydi). Xodimga oldindan ogohlantirish, Eskiz rad etsa aniq sabab. Oraliq sozlamada.
7. **WhatsApp shablon xabarlari qilinmaydi**, chunki manbada yo'q: 24 soatdan keyin xabar `WA_WINDOW_CLOSED`. Adapter interfeysi keyin shablon qo'shishga imkon beradi.
8. **Telegram MTProto:** GramJS, alohida `tg-worker` jarayoni, raqamga bitta Redis lock. Qayta yuborish `random_id` bilan idempotent — manbadagi «tasdiqlanmagan xabarni 3 marta qayta yuborish» mijozga takror xabar bermaydi.
9. **«Telegram'da yozish» havolasi** oldindan to'ldirilgan matndagi qisqa kod bilan bog'lanadi; kod bo'lmasa — 20 daqiqada yagona faol havola bo'lsa (manbadagi xatti-harakat). Bog'lanish tarixga yoziladi.
10. **`Call` jadvali 9-modulga tegishli**, chatdagi qo'ng'iroq qatori 2-modul xabari. 1.15.2 dagi «2-modul qo'ng'iroqlarni ko'chiradi» chat qatorlariga tegishli; `Call` yozuvlarini bu modul o'z merge hook'i bilan ko'chiradi.
11. **Chiquvchi qo'ng'iroq murojaat ochmaydi** (manba 1.3.5). Buning uchun 1-modul `ingestLead`ga `noDeal` parametri qo'shilishi kerak (9.24.4).
12. **«Mas'ul avval jiringlaydi»** har qo'ng'iroqda agentning `route` so'rovi bilan, butun «raqam → ichki raqam» ro'yxatini har daqiqada yuborish o'rniga: har doim yangi ma'lumot, katta ro'yxat yo'q. Javob kechiksa agent odatdagidek ishlaydi.
13. **Instagram webm audio** server tomonida M4A'ga o'giriladi; manbadagi «ovozni qayta yozing» xatosi faqat o'girish imkonsiz bo'lsa chiqadi.
14. **AI modellari:** `main = claude-opus-5-5`, `fast = claude-haiku-5-5` (14.12.2026 holatiga eng so'nggi). ID'lar `Setting ai.models`da, kodda emas; vazifa bo'yicha model va `effort` sozlanadi. Javob JSON sxema bilan, prefill va majburiy `tool_choice`siz. Doimiy qoidalar keshlanadi. Shoshilinch bo'lmagan vazifalar (mashina nomlari, oylik kamchiliklar) Batch API bilan.
15. **Avtojavob va 7 kunlik yakuniy xabar AI tomonidan yozilmaydi** — manbada ular tayyor matn (4.2, 3.9). AI faqat xodim tugmalari va fon tahlillari uchun.
16. **AI soatlik limitlari:** manba faqat «xodim uchun cheklov bor» deydi (katalog AI). Boshqa vazifalar uchun ham standart qiymatlar qo'yildi (xarajat nazorati), hammasi sozlamada, `0` = limitsiz. Oylik byudjet standart o'chiq.
17. **STT limitlari** Redis'da oldindan atomar band qilinadi: bir nechta worker kunlik 12 daqiqa va xodimga 4 ta limitidan oshmaydi.
18. **Kun bahosi** 05-7.3 dagi aniq qoidalar bo'yicha (Yaxshi / O'rtacha / Past). Manbadagi ziddiyat (baho 25 s, avtomatik o'girish 90 s) o'zgartirilmadi: qisqa qo'ng'iroq qo'lda o'girilsa baholanadi.
19. **Lead Ads 30 daqiqa qoidasi** Meta'dagi `created_time` bo'yicha: sinxron orqali kech kelgan lidga SMS va signal ketmaydi (manba 2.1). Shu uchun `form.submitted` ga `kind` va `submittedAt` qo'shildi.
20. **Payme qaytarish** Payme'ning `CancelTransaction` chaqiruvi bilan avtomatik; **Click qaytarish** admin tugmasi bilan Click Merchant API orqali (Click bekor qilishni o'zi chaqirmaydi). Buyurtma holati to'lovdan o'zgarmaydi (manba 4.3).
21. **1C o'chiq holatda yetkaziladi** (manba 16.11 qarori). Yoqilsa, 1C'dan yo'qolgan tovar faqat to'liq va xatosiz sinxrondan keyin o'chiriladi — uzilishda katalog o'chib ketmaydi.
22. **Conversions API** manbada kod yo'q; rejaga qo'shildi, standart o'chiq, oxirgi bosqich. Telefon faqat SHA-256 bilan yuboriladi.
23. **Push:** PWA uchun Web Push (VAPID) va obunalar 3-modulda (S.10, 39-qaror); 9-modul faqat Android qobig'i uchun FCM transportini beradi (`registerPushSender('FCM')`). Obuna sessiyaga bog'langan, chiqishda o'chadi.
24. **Qurilish tartibi** 9.22 jadvalidagidek: karkas → xodimlar boti va push → Telegram Business → SIM telefoniya → PBX → Meta (App Review arizasi birinchi kundan) → SMS → AI → WhatsApp → STT va murabbiy → MTProto → Payme/Click → Android FCM → 1C → CAPI.
25. **Shartnomaga moslashtirish (13-shartnomalar.md).** Kanal adapteri 2.10.2 bo'yicha (`preflight`, `send(OutboundSendRequest)`, `SendResult`), kiruvchi oqim `processInboundEvent(accountId, InboundEvent)`, ulanish `Integration` (kalit, holat) va akkaunt `ChannelAccount` (segment, standart) bo'lib ajratildi (S.10, 3–5-qarorlar). Nomlar va imzolar ziddiyatida shartnoma ustun.
26. **SMS va sinov rejimi.** Pul himoyasi limitlari faqat shu modulda (`sms.limits`, `lib/sms`), «qachon yuborish» shartlari 6-modulda; sinov rejimi bitta kalit `INTEGRATIONS_MODE`, sandbox xabari `SENT` + `payload.sandbox` (S.10, 7–10-qarorlar).
27. **Boshqa modullarga tegishli narsalar olib tashlandi:** Web Push va `PushSubscription` (3-modul), `receipt.detected`, `call.manual_talked`, `instagram.comment_received`, `sms.dispatch_skipped` hodisalari, `/stt/transcribe` va `/ai/*` yo'llari (2-modul), reja formulasi va ertalabki reja (6 va 7-modul), `form.submitted` chiqarish (1-modul).
