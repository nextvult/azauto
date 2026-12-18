# 2-modul. Suhbatlar (yagona inbox) va xabarlar yadrosi

Modullararo nomlar va imzolar: [13-shartnomalar.md](13-shartnomalar.md). Zid kelsa, shartnoma ustun.

Manba: `../03-xabarlar-kanallar.md` (to'liq), `../01-umumiy-rollar-sozlamalar.md` (2.3, 3.5–3.9, 4.4, 4.8), `../02-lidlar-mijozlar.md` (3.1, 3.5, 6.8), `../06-telefoniya-va-boshqalar.md` (3.5–3.6, qayta yuborish). Umumiy qoidalar: [01-arxitektura.md](01-arxitektura.md). Rollar, ruxsatlar, sozlamalar: [02-modul-0-asos.md](02-modul-0-asos.md). Mijoz, murojaat, `ingestLead`: [03-modul-1-mijozlar-lidlar.md](03-modul-1-mijozlar-lidlar.md).

---

## 2.1. Maqsad va chegara

**Kiradi:**
- xabar modeli (`Message`): hamma kanal, qo'ng'iroq yozuvi uchun joy, hodisa qatorlari, ichki va admin izohlari;
- suhbat (`Conversation`) — inbox qatori uchun denormallashtirilgan jadval;
- inbox ro'yxati: ko'rish huquqi, filtrlar, qidiruv, tartib, kursor, sonlar, o'qilgan/o'qilmagan;
- chat tarixi: kursor bilan sahifalash, xabarga o'tish, chat ichida qidirish, muhim (★) xabarlar;
- xabar yuborish yo'li: API → `outbound` navbati → kanal adapteri → holat → socket;
- kanal adapter interfeysi (`ChannelAdapter`), kanal akkauntlari (`ChannelAccount`), kiruvchi hodisalarni qayta ishlash (`processInboundEvent`; webhook qabul qilish 9-modulda), **TEST adapter** va simulyatsiya yo'llari;
- 24 soat qoidasi (adapter capability'si sifatida);
- `claimOnFirstReply` chaqiruvi va poyga himoyasi;
- boshqa xodim mijoziga yozish: «sabab» qoidasi va **Aralashuvlar jurnali**;
- ichki izoh, admin izohi, `@mention`;
- tayyor javoblar (`/`);
- fayllar: saqlash abstraksiyasi, yuklash, xavfsiz yuklab olish, kiruvchi media;
- qoralamalar;
- presence («👀 ochgan», «✍️ yozyapti») Socket.IO orqali;
- `needsReply`, `lastInboundAt`, o'qilmaganlik yangilanishi;
- mijozlarni birlashtirish hook'i, lokatsiyadan manzil saqlash;
- AI tugmalari, avtojavob, ovoz→matn uchun **faqat** interfeys va hook.

**Kirmaydi:**
| Narsa | Qaysi modulda |
|---|---|
| Haqiqiy kanallar: Telegram (Business va akkauntlar), Instagram (Direct va izohlar), Messenger, WhatsApp, SMS (Eskiz), telefoniya, Lead Ads | 9-modul. Ular shu moduldagi `ChannelAdapter`ni amalga oshiradi |
| «Telegram topilmasa → SMS», Instagram izohiga ikki joyga javob, Telegram stiker paketlari | 9-modul (adapter ichida) |
| AI javob taklifi, xulosa, ma'lumot ajratish, avtojavob, chek o'qish, ovoz→matn, suhbat murabbiyi | 6-modul (qoidalar) va 9-modul (provayder). Bu yerda faqat hook |
| Bosqich avtoxabarlari, 15 daqiqa qoidasi, 7+2 kun, «javob kut» vazifasi | 6-modul |
| Bildirishnomalar (🔔), push, ovozli signal | 3-modul (bildirishnoma), frontend (ovoz) |
| Vazifa qatori («Keyingi qadam»), «Vazifa qilish» | 3-modul |
| Svecha taklifi chizig'i, tovar paneli, taklif (savat) | 4-modul |
| Xodimlar uchun Telegram bot | 9-modul |
| Emoji tanlagich, ovoz yozish oynasi, sudrab tashlash, klaviatura | Frontend |

## 2.2. Asosiy tushunchalar va o'zgarmas qoidalar

2.2.1. **Suhbat = mijoz.** Har mijozning bitta umumiy yozishma tarixi bor, hamma kanallar aralash turadi (manba 03, kirish izohi). Alohida «Instagram sahifasi» yoki «Telegram sahifasi» yo'q. Suhbat kaliti — `clientId`.

2.2.2. **Xabar mijozga, murojaat esa havola.** `Message.clientId` majburiy. `Message.dealId` — xabar paytidagi faol murojaat (faol murojaat yo'q bo'lsa `null`). Murojaat yopilib yangisi ochilsa, eski xabarlar eski murojaatda qoladi; chat tarixi esa mijoz bo'yicha uzluksiz ko'rinadi.

2.2.3. **Yo'nalish uchta:** `IN` (mijozdan), `OUT` (mijozga), `INTERNAL` (CRM ichida qoladi, mijozga **hech qachon** yuborilmaydi). Ichki izoh, admin izohi va tizim hodisa qatorlari faqat `INTERNAL`.

2.2.4. **Xabar faqat bitta servis orqali yoziladi:** `appendMessage(tx, data)`. U xabarni qo'shadi, `Conversation` qatorini yangilaydi (2.4), 1-modul servisi orqali `Client` vaqtlarini yangilaydi va commit'dan keyin hodisalarni yuboradi. Boshqa joyda `Message` jadvaliga to'g'ridan-to'g'ri `INSERT` qilinmaydi.

2.2.5. **Xodim yuborgan xabarni CRM'da tahrirlab ham, o'chirib ham bo'lmaydi** (manba 2.12). Faqat mijoz tomonidagi tahrir va o'chirish aks etadi (2.3.6).

2.2.6. **Jonli yangilanish faqat Socket.IO orqali** (A.1.6). Manbadagi «har 4 soniyada so'rash» va «presence 2 soniyada yangilanadi» qilinmaydi, chunki hodisa darhol keladi va server yuklamasi ko'p marta kam.

## 2.3. Xabar (`Message`)

### 2.3.1. Maydonlar
| Maydon | Tur | Qoida |
|---|---|---|
| `id` | uuid v7 | |
| `clientId` | uuid | Majburiy |
| `dealId` | uuid? | 2.2.2 |
| `segment` | `Segment` | Xabar paytidagi mijoz segmenti (tarix uchun; mijoz ko'chsa o'zgarmaydi) |
| `direction` | `IN` / `OUT` / `INTERNAL` | 2.2.3 |
| `type` | `MessageType` | 2.3.2 |
| `authorType` | `MessageAuthorType` | 2.3.3 |
| `userId` | uuid? | Muallif xodim (`USER`, izohlar) |
| `channel` | `Channel`? | `INTERNAL` uchun `null` |
| `channelAccountId` | uuid? | Qaysi ulangan akkauntimiz orqali (2.10.1) |
| `identityId` | uuid? | Mijozning qaysi kanal profili (`ClientIdentity`) |
| `address` | string? | Ko'rsatish uchun: kimga ketdi yoki kimdan keldi (`+998…`, `@nom`). Profilsiz raqamga yozilganda shu maydon ishlatiladi |
| `text` | string? | 0–10 000 belgi. Rasm, fayl uchun sarlavha (caption) |
| `originalText` | string? | Mijoz birinchi marta tahrirlaganda asl matn shu yerga ko'chadi |
| `payload` | Json | Turga xos ma'lumot (2.3.2). Zod bilan tekshiriladi |
| `fileId` | uuid? | Bitta xabarda ko'pi bilan **bitta** fayl (2.7.1) |
| `replyToId` | uuid? | Javob (iqtibos) qilingan xabar. Shu mijozniki bo'lishi shart |
| `forwardedFromId` | uuid? | «Boshqa mijozga yuborish» manbasi |
| `batchId` | uuid? | Bitta yuborishda yaratilgan xabarlar guruhi yoki kiruvchi albom |
| `mentions` | uuid[] | Izohda belgilangan xodimlar (2.9) |
| `status` | `MessageStatus`? | Faqat `OUT` uchun (2.3.5) |
| `failReason` | string? | Kod (2.3.5) |
| `failDetail` | string? | Provayder matni (500 belgigacha), faqat log va admin uchun |
| `attempts` | int | Yuborish urinishlari soni |
| `idempotencyKey` | string?, noyob | `u:{userId}:{clientMessageId}` yoki tizim kaliti (2.7.7) |
| `templateId` | uuid? | Tayyor javobdan qo'yilgan bo'lsa (analitika uchun) |
| `interventionId` | uuid? | Aralashuv yozuvi (2.8) |
| `ownerIdAtReceive` | uuid? | Faqat `IN` xabarda: xabar kelgan paytdagi `Client.ownerId` (5-modul jarimasi uchun; keyin mas'ul o'zgarsa ham o'zgarmaydi) |
| `purpose` | string? | Avto va tizim xabarining maqsadi: `STAGE_AUTO_MESSAGE`, `NIGHT_AUTOREPLY`, `STALE_LEAD_FINAL`, `FORM_SMS`, `ORDER_DELIVERED`, `REMINDER_SMS`, `TG_NOT_FOUND`, `RECEIPT_CONFIRMED` |
| `ownerIdAtSend` | uuid? | Xodim boshqa mas'ulning mijoziga yozgan bo'lsa, o'sha mas'ul. Pufak ostida «↪ mas'ul: Ism» |
| `starredAt`, `starredById` | | Muhim xabar (★), jamoa uchun umumiy |
| `occurredAt` | timestamptz | Xabar vaqti: kiruvchida kanal bergan vaqt, qolganlarida yaratilgan vaqt. Tartib shu bo'yicha |
| `sentAt`, `deliveredAt`, `readAt`, `failedAt` | timestamptz? | |
| `editedAt`, `clientDeletedAt` | timestamptz? | 2.3.6 |
| `createdAt` | timestamptz | Bazaga yozilgan vaqt |

### 2.3.2. Turlar (`MessageType`) va `payload`
| Tur | Ma'nosi | `fileId` | `payload` |
|---|---|---|---|
| `TEXT` | Matn | — | Kanal qo'shimchalari: `igComment { commentId, postUrl, mediaType }`, `storyReply { storyUrl }`, `adCard { title, imageUrl, url }` |
| `IMAGE` | Rasm | ✓ | `{ width?, height? }` |
| `VIDEO` | Video | ✓ | `{ durationSec? }` |
| `AUDIO` | Audio fayl | ✓ | `{ durationSec? }` |
| `VOICE` | Ovozli xabar («golosovoy») | ✓ | `{ durationSec? }` |
| `FILE` | Hujjat | ✓ | — |
| `STICKER` | Stiker (chatda rasm bo'lib ko'rinadi) | ✓ | `{ externalStickerId?, emoji? }` |
| `LOCATION` | Lokatsiya kartochkasi | — | `{ lat, lng, label? }` |
| `CONTACT` | Kontakt (WhatsApp'dan keladi) | — | `{ name, phones: string[] }` |
| `CALL` | Qo'ng'iroq yozuvi (joy; mantiq 9-modulda) | yozuv fayli | `{ callId, result: ANSWERED/MISSED/NO_ANSWER/BUSY, durationSec?, answeredById? }` |
| `EVENT` | Hodisa qatori | — | `{ code, params }`. Matn kod bo'yicha frontendda tarjima qilinadi (A.4.10); `text` ichida o'zbekcha nusxa saqlanadi (qidiruv va AI uchun) |
| `NOTE` | Ichki izoh (hamma xodim ko'radi) | ✓ ixtiyoriy | — |
| `ADMIN_NOTE` | Admin izohi (faqat `messages.adminNotes`) | ✓ ixtiyoriy | — |

- `NOTE` va `ADMIN_NOTE` doim `INTERNAL`.
- `EVENT` odatda `INTERNAL`. Istisno: mijoz harakatidan kelgan hodisa (forma arizasi, Lead Ads) — `IN`, `authorType = CLIENT`, `channel = FORM`. U oxirgi xabar bo'ladi va o'qilmaganlar soniga qo'shiladi.
- `CALL` yo'nalishi qo'ng'iroq yo'nalishiga teng (`IN`/`OUT`), `channel = PHONE`.
- `payload` sxemasi `packages/shared`da diskriminatsiyalangan Zod birlashmasi sifatida yoziladi. Noma'lum kalitlar olib tashlanadi.

### 2.3.3. Muallif turi (`MessageAuthorType`)
| Qiymat | Kim | Pufak ostida | «Javob berildi» hisoblanadimi (2.7.5) |
|---|---|---|---|
| `USER` | CRM'dan yozgan xodim (`userId`) | 👤 Ism | ✓ |
| `CLIENT` | Mijoz | — | — |
| `AI` | AI (avtojavob, yakuniy xabar) | 🤖 AI | — |
| `AUTO` | Avtoxabar; kanalning o'z avtojavobi (`payload.source = "PLATFORM"`, masalan Instagram avtojavobi) | 🤖 Avtoxabar | — |
| `SYSTEM` | Tizim (hodisa qatorlari, tizim izohlari) | — | — |
| `EXTERNAL` | Kompaniya akkauntidan CRM tashqarisida yozilgan (telefondagi ilova) | 📱 «Telefondan yozilgan» | ✓ |

### 2.3.4. Ko'rinish qoidalari
- `ADMIN_NOTE` faqat `messages.adminNotes` ruxsati borlarga qaytadi: tarixda, qidiruvda, socket'da va AI kontekstida ham.
- `INTERNAL` xabarlar `Conversation.lastMessage*`ni o'zgartirmaydi (ro'yxatdagi «oxirgi xabar» faqat mijoz bilan yozishma).
- Mijoz savatga tushsa, suhbati ro'yxatdan yo'qoladi (manba 2.12). Savatdan tiklansa qaytadi.

### 2.3.5. Yetkazish holatlari (`MessageStatus`, faqat `OUT`)
```
QUEUED ──► SENT ──► DELIVERED ──► READ
   │
   └──► FAILED (+ failReason) ──(«Qayta yuborish»)──► QUEUED
```
| Holat | Pufakda | Qachon |
|---|---|---|
| `QUEUED` | ⏳ «yuborilmoqda» | Yaratilgan, navbatda |
| `SENT` | ✓ «yuborildi» | Adapter kanal qabul qilganini aytdi |
| `DELIVERED` | ✓✓ «yetkazildi» | Kanal yetkazilganini aytdi (WhatsApp, SMS) |
| `READ` | ✓✓ «o'qildi» | Kanal o'qilganini aytdi yoki mijoz shu profildan keyinroq yozdi (2.10.4, 6-qadam) |
| `FAILED` | ✖ «Yuborilmadi» + sabab, «Qayta yuborish» tugmasi | 2.7.4 |

- Holat faqat **oldinga** o'zgaradi: `READ` kelgandan keyin kechikkan `DELIVERED` e'tiborga olinmaydi. `FAILED` faqat `QUEUED`dan bo'ladi.
- ⚠ «yetib bormagan bo'lishi mumkin» alohida holat emas: frontend `QUEUED` xabar `messages.uncertainAfterSeconds` (standart 180) dan uzoq tursa shu belgini ko'rsatadi.
- `failReason` kodlari (`packages/shared`, adapter yangisini qo'sha oladi):

| Kod | Ma'nosi (UI matni frontendda) |
|---|---|
| `WINDOW_EXPIRED` | 24 soatlik muddat o'tgan — mijoz yana yozishi kerak |
| `COMMENT_REPLY_EXPIRED` | Izohga shaxsiy javob muddati (7 kun) o'tgan yoki izoh o'chirilgan |
| `NO_ADDRESS` | Telefon raqami yoki profil yo'q |
| `RECIPIENT_NOT_FOUND` | Kanalda topilmadi (masalan Telegram'da topilmadi) |
| `CHANNEL_DISCONNECTED` | Akkaunt uzilgan yoki o'chirilgan |
| `CONTENT_UNSUPPORTED` | Kanal bu turdagi xabarni qabul qilmaydi |
| `TEXT_NOT_APPROVED` | SMS matni tasdiqlanmagan (shablon kerak) |
| `INSUFFICIENT_BALANCE` | Balans yetarli emas |
| `QUIET_HOURS` | SMS 18:00–09:00 oralig'ida reklama deb to'xtatildi |
| `RATE_LIMITED` | Kanal limiti |
| `NETWORK_ERROR` | Ulanish xatosi (qayta urinishlar tugadi) |
| `PROVIDER_ERROR` | Boshqa provayder xatosi (`failDetail`da matn) |
| `CLIENT_DELETED` | Navbatda turganda mijoz savatga tushdi |
| `UNCONFIRMED` | Adapter `ambiguous` qaytardi: kanal qabul qilganmi, noma'lum. Avtomatik qayta yuborilmaydi; xodim «Qayta yuborish»ni o'zi bosadi |

### 2.3.6. Mijoz tahriri va o'chirishi
- Tahrir: birinchi tahrirda `originalText = text`; `text` yangilanadi; `editedAt = now`. UI «✎» qo'yadi.
- O'chirish: `clientDeletedAt = now`; matn va fayl bazada **qoladi**. Ko'rinish adapter capability'si `deletedContentPolicy` bo'yicha:
  - `HIDE` (Instagram): API `text = null`, `file = null`, `clientDeleted = true` qaytaradi → UI «🗑 Mijoz bu xabarni o'chirdi». AI kontekstiga kirmaydi.
  - `MARK` (Telegram Business): matn ko'rinadi, `clientDeleted = true` → UI oxiriga «(mijoz o'chirdi)» qo'shadi.
- Oxirgi xabar o'chirilsa yoki tahrirlansa, `Conversation.lastMessagePreview` ham yangilanadi.

### 2.3.7. Tashqi ID va takrordan himoya — `MessageExternalRef`
`id`, `messageId`, `channelAccountId`, `externalId`, `part` (uzun matn bo'laklari: 0, 1, 2…), `createdAt`. `UNIQUE (channelAccountId, externalId)`.
- Webhook qayta kelsa (provayderlar qayta yuboradi), shu indeks xabarni ikkinchi marta yozdirmaydi.
- Kanaldan kelgan holat (`DELIVERED`, `READ`) shu jadval orqali xabarga bog'lanadi.
- CRM yuborgan xabarning kanaldagi aks-sadosi (echo) ham shu orqali tashlab yuboriladi (2.10.4).

## 2.4. Suhbat (`Conversation`) — inbox qatori

2.4.1. **Nega alohida jadval.** Inbox tartibi va filtrlari mijoz, murojaat va xabar jadvallaridan yig'iladi. Har so'rovda ularni birlashtirib saralash katta bazada sekin. Shuning uchun har mijoz uchun bitta denormallashtirilgan qator saqlanadi va ro'yxat faqat shu jadvaldan indeks bo'yicha o'qiladi.

2.4.2. **Maydonlar:**
| Maydon | Manba | Ma'nosi |
|---|---|---|
| `clientId` (PK) | | |
| `segment`, `ownerId`, `isDeleted` | `Client` (trigger, 2.4.4) | Ko'rish huquqi va filtr |
| `activeDealId`, `activeDealStatus` | `Deal` (trigger) | Faol murojaat (`UNSORTED` / `OPEN` / `SPAM` yoki `null`) |
| `needsReply` | `Deal` (trigger) | Faol murojaatning `needsReply` qiymati. «Javobsiz» filtri va tartib |
| `unreadCount` | 2-modul | O'qilmagan kiruvchi xabarlar soni (2.5.5) |
| `lastReadAt`, `lastReadById` | 2-modul | Oxirgi o'qilgan vaqt va kim o'qigan |
| `channels` | 2-modul | Suhbatda ishlatilgan kanallar to'plami (filtr va belgi uchun) |
| `lastMessageId`, `lastMessageAt`, `lastMessageType`, `lastMessagePreview` (120 belgi), `lastMessageDirection`, `lastMessageAuthorType`, `lastMessageChannel`, `lastMessageStatus` | 2-modul | Oxirgi `IN`/`OUT` xabar |
| `lastInboundAt`, `lastInboundPreview`, `lastInboundChannel` | 2-modul | Oxirgi kiruvchi xabar (doska kartochkasi va «Yangi kelganlar» qatori uchun) |
| `createdAt`, `updatedAt` | | |

2.4.3. **Qator qachon paydo bo'ladi.** Mijozning birinchi `IN` yoki `OUT` xabarida (`INSERT … ON CONFLICT DO UPDATE`). Bu manbadagi «faqat kamida bitta kanali bor mijozlar» qoidasining aniq ko'rinishi: xabari yo'q mijoz inboxda yo'q, lekin kartadan chatni ochib unga yozsa bo'ladi.

2.4.4. **Sinxronlash.**
- `appendMessage` har `IN`/`OUT` xabarda qatorni yangilaydi. Yangilash sharti `EXCLUDED.lastMessageAt >= Conversation.lastMessageAt`, shuning uchun kechikib kelgan eski xabar yangi ko'rinishni bosib ketmaydi. `unreadCount` atomar oshadi (`unreadCount + 1`).
- `segment`, `ownerId`, `isDeleted` va murojaat maydonlari **PostgreSQL trigger** bilan yangilanadi:
  - `Client` ustida `AFTER UPDATE OF "ownerId", "segment", "deletedAt"`;
  - `Deal` ustida `AFTER INSERT OR UPDATE OF "status", "needsReply", "clientId" OR DELETE` → `conversation_refresh_deal(clientId)` funksiyasi faol murojaatni noyob qisman indeks (1.2.3) bo'yicha o'qib, `activeDealId`, `activeDealStatus`, `needsReply`ni yozadi. Birlashtirishda eski va yangi `clientId` ikkalasi yangilanadi.
  - Sabab: mas'ul va segment ko'rish huquqiga ta'sir qiladi. Nusxa qaysi kod yo'li (qabul qilish, navbat bilan taqsimlash, admin, birlashtirish, segment almashtirish) o'zgartirganidan qat'i nazar to'g'ri bo'lishi kerak. Trigger faqat 2-modulning o'z jadvaliga yozadi va 2-modul migratsiyasida turadi (A.1.3 buzilmaydi).
- Socket uchun 2-modul 1-modul hodisalarini (`client.assigned`, `client.segment_moved`, `client.trashed`, `client.restored`, `deal.*`) asinxron tinglaydi. Commit'dan keyin qatorni o'qib, `conversation.updated` yuboradi (2.17.2).
- `recomputeConversation(clientId, tx)` qatorni `Message`, `Client` va `Deal`dan to'liq qayta hisoblaydi. Birlashtirishda (2.16.1) va `pnpm conversations:rebuild` buyrug'ida (import yoki tiklashdan keyin) ishlatiladi.

## 2.5. Inbox ro'yxati

### 2.5.1. Ko'rish huquqi
Hamma so'rov joriy segment (0.4) bo'yicha va `isDeleted = false` bilan filtrlanadi.
| | Admin (`clients.readAll`) | Operator / Optom menejer |
|---|---|---|
| Ro'yxat | Segmentdagi hamma suhbat; `ownerId` filtri bor | `ownerId = men` **yoki** `ownerId IS NULL` (manba 1.2) |
| Bitta suhbatni ochish (tarix, yozish) | ✓ | Segmentdagi istalgan mijoz (1.5, kartani ochish kabi). Boshqa mas'ulning mijoziga **yozish** 2.8 qoidasi bilan |

> Manbada «Telegram akkaunt bo'limga biriktirilgani uchun, qaysi akkauntdan yozilgan bo'lsa, o'sha bo'lim ham mijozni ko'radi» deyilgan. Bizda bu alohida qoida emas: optom akkauntiga yozgan odam `ingestLead`da optom segmentida o'z kartasini oladi (telefon va identity noyobligi segment bo'yicha, 1.4.2–1.4.3). Natija bir xil.

### 2.5.2. `GET /api/v1/conversations`
Parametrlar:
| Parametr | Qiymat |
|---|---|
| `filter` | `ALL` (standart) / `UNSORTED` («Yangi»: `activeDealStatus = UNSORTED` va `ownerId IS NULL`) / `NEEDS_REPLY` («Javobsiz») / `MINE` (`ownerId = men`) / `STARRED` (★, `ClientStar`) |
| `q` | Qidiruv (2.5.3), kamida 2 belgi |
| `ownerId` | Faqat admin: uuid yoki `none` (mas'ulsiz) |
| `channel` | `Channel`, `channels` to'plami bo'yicha |
| `cursor`, `limit` | A.5.2, standart 50 |

**Tartib** (manba 1.5): `needsReply DESC, lastMessageAt DESC, clientId DESC`. Javob kutayotganlar tepada, har guruh ichida eng yangisi birinchi.

**Kursor:** `(needsReply, lastMessageAt, clientId)` uchligi base64url ko'rinishida (keyset). Ro'yxat jonli o'zgaradi. Frontend sahifalarni `clientId` bo'yicha birlashtiradi va `conversation.updated` hodisasi bilan qatorni joyiga ko'chiradi.

**Qator maydonlari:**
```json
{ "clientId": "…", "clientNumber": 1042, "name": "Ali", "avatarUrl": null,
  "starred": true, "ownerId": "…", "ownerName": "Vali",
  "activeDealStatus": "OPEN", "needsReply": true,
  "unreadCount": 3, "channel": "TELEGRAM",
  "lastMessage": { "id": "…", "type": "TEXT", "preview": "Narxi qancha?", "direction": "IN",
                   "authorType": "CLIENT", "channel": "TELEGRAM", "status": null, "at": "…" },
  "presence": { "viewers": [{ "userId": "…", "name": "Vali", "expiresAt": "…" }], "typers": [] } }
```
- `channel` = `lastMessageChannel`, bo'lmasa `channels[0]` (manba 1.5).
- `preview` 70 belgigacha qirqishni frontend qiladi. Bizniki bo'lsa «Siz:» qo'shiladi.
- `name`, `avatarUrl`, `clientNumber` sahifadagi 50 ta qator uchun `Client`dan PK bo'yicha bitta so'rovda olinadi. `starred` — `ClientStar (userId, clientId)` bo'yicha, `ownerName` — `User` bo'yicha. N+1 yo'q (A.7).
- `presence` sahifadagi qatorlar uchun bitta Redis `pipeline` bilan olinadi (2.14).

### 2.5.3. Qidiruv
- Qidiruv `Client.searchText` (1.13.2, trigram) orqali: ism, telefon, username, mashina modeli. Natija `Conversation` bilan birlashtiriladi, ko'rish huquqi va tartib saqlanadi.
- Maxsus ko'rinishlar (manba 1.3):
  - faqat raqam (≥ 4) → qo'shimcha ravishda telefon oxiri (`ClientPhone.key`) va mijoz raqami (`Client.number`);
  - `M1234` → `Deal.number = 1234` mijozi;
  - boshqa prefiksli kodlar (masalan buyurtma `Z1234`) → ro'yxatdan o'tgan resolver'lar: `registerInboxSearchResolver(fn: (q) => Promise<clientId[]>)`. 4-modul buyurtma kodi uchun shuni ulaydi.
- Frontend yozish paytida 250 ms kechiktirib so'raydi.

### 2.5.4. Sonlar — `GET /api/v1/conversations/counts`
Javob: `{ needsReply, unsorted, unread }`, ko'rish huquqi bo'yicha. Hammasi qisman indekslardan `COUNT(*)` (2.5.6). «Javobsiz N» tugmasi va «📥 Yangi kelganlar N» paneli shu sonlardan foydalanadi. Frontend `conversation.updated` kelganda bu so'rovni 2 soniya kechiktirib qayta oladi.

### 2.5.5. O'qilgan / o'qilmagan
- O'qilmaganlik **umumiy** (manbadagidek bitta belgi): `Conversation.unreadCount`. Har `IN` xabarda +1.
- `POST /api/v1/conversations/:clientId/read` (frontend chat ochiq va oyna faol bo'lganda chaqiradi): `unreadCount = 0`, `lastReadAt = now`, `lastReadById = men`. Lekin bu faqat **mas'ul** (yoki mijoz mas'ulsiz bo'lsa istalgan xodim) chaqirganda ishlaydi. Boshqa holatda `204` qaytadi, hech narsa o'zgarmaydi.
  - Sabab: admin yoki boshqa xodim chatni shunchaki ko'rib chiqsa, mas'ulning «o'qilmagan» belgisi yo'qolmasligi kerak.
- Xodim javobi kanalga ketganda (`SENT`, 2.7.5) `unreadCount = 0` bo'ladi (manba 02, 3.1-band, 5-qadam).
- `POST /api/v1/conversations/:clientId/unread` («O'qilmagan deb belgilash», manba 2.13): `unreadCount = GREATEST(unreadCount, 1)` va faol murojaat bo'lsa 1-modul `markNeedsReply` servisi (1.7.7) chaqiriladi.
- Chatdagi «o'qilmagan xabarlar» chizig'i javobdagi `lastReadAt` bo'yicha chiziladi.

### 2.5.6. Indekslar va so'rov rejasi
Hamma indeks qisman: `WHERE NOT "isDeleted"`.
| Indeks | Kim ishlatadi |
|---|---|
| `(segment, needsReply DESC, lastMessageAt DESC, clientId DESC)` | Admin `ALL` |
| `(segment, ownerId, needsReply DESC, lastMessageAt DESC, clientId DESC)` | Operator, `MINE`, admin `ownerId` filtri |
| `(segment, ownerId) WHERE needsReply` | «Javobsiz» soni va filtri |
| `(segment) WHERE activeDealStatus = 'UNSORTED' AND ownerId IS NULL` | «Yangi» soni va filtri |
| `(segment, ownerId) WHERE unreadCount > 0` | `unread` soni |
| GIN `(channels)` | `channel` filtri |
| `(lastMessageDirection, lastMessageAt)` | 6-modul uchun `listAwaitingReply` (2.16.3) |

Operator so'rovi `ownerId = men OR ownerId IS NULL` sharti bilan bitta indeksni yaxshi ishlata olmaydi. Shuning uchun u ikki qismga bo'linadi: `UNION ALL`, har qism o'z indeksidan `limit + 1` qator o'qiydi, keyin ular tartib bo'yicha birlashtiriladi.

### 2.5.7. «Yangi kelganlar» bilan bog'lanish (1-modul)
- Ro'yxat va qabul qilish 1-modulda: `GET /api/v1/deals/unsorted` (1.9.1), `POST /api/v1/deals/:id/accept` (1.9.2), admin uchun `POST /api/v1/clients/assign` (1.9.7), «Spam» `POST /api/v1/deals/:id/spam` (1.7.4).
- 2-modul beradi:
  - inboxda `filter=UNSORTED` va `counts.unsorted` («📥 Yangi kelganlar N · Qabul qilish →» paneli);
  - `getConversationSummaries(clientIds)` → `{ clientId, lastMessagePreview, lastMessageAt, lastInboundPreview, lastInboundChannel, channel }[]`. 1-modul navbat qatori va doska kartochkasi (`lastInboundText`, `channel`, 1.6.4) shundan oladi;
  - chat tepasidagi «Qabul qilish» tugmasini ko'rsatish uchun `GET /conversations/:clientId` javobidagi `activeDeal.status = UNSORTED` va `owner = null`.
- Qabul qilinganda 1-modul `deal.accepted` yuboradi. Trigger `Conversation`ni yangilaydi, 2-modul segment xonasiga `conversation.updated` yuboradi. Natijada boshqa xodimlarning «Yangi» ro'yxatidan qator darhol yo'qoladi.

## 2.6. Chat tarixi

### 2.6.1. `GET /api/v1/conversations/:clientId`
Chat ochilganda bitta so'rov:
```json
{ "conversation": { /* 2.5.2 qatori */ }, "lastReadAt": "…",
  "client": { "id": "…", "name": "…", "locale": "uz", "segment": "RETAIL", "isBlocked": false },
  "owner": { "id": "…", "name": "Vali" } | null,
  "activeDeal": { "id": "…", "number": 512, "status": "OPEN", "stageId": "…" } | null,
  "compose": { /* 2.7.3 */ }, "draft": { /* 2.13 */ } | null }
```
Mijoz boshqa segmentda yoki o'chirilgan bo'lsa → `404 CLIENT_NOT_FOUND`.

### 2.6.2. Xabarlar — `GET /api/v1/conversations/:clientId/messages`
| Parametr | Ma'nosi |
|---|---|
| (yo'q) | Oxirgi `limit` ta xabar (standart 50, 1–100) |
| `before=cursor` | Eskiroqlar («Eski xabarlar», tepaga skroll) |
| `after=cursor` | Yangiroqlar (uzilishdan keyin to'ldirish) |
| `around=messageId` | Xabar atrofida: 25 ta oldin + o'zi + 25 ta keyin (iqtibosga yoki qidiruv natijasiga o'tish) |
| `types=IMAGE,VIDEO,FILE,…` | Turlar bo'yicha («Fayllar» paneli) |
| `starred=true` | Muhim xabarlar paneli |

- Javob: `{ items, prevCursor, nextCursor }`. `items` vaqt bo'yicha o'sish tartibida, eng yangisi oxirida. Kursor `(occurredAt, id)` juftligi.
- Indeks: `(clientId, occurredAt DESC, id DESC)`. Bir sahifa mijozda nechta xabar bo'lishidan qat'i nazar bitta indeks diapazonini o'qiydi.
- Manbadagi «faqat oxirgi 45 kun» cheklovi **yo'q**. U eski CRM'da butun bazani brauzerga yuklash sababli qo'yilgan edi. Bizda tarix kursor bilan bo'lak-bo'lak keladi, shuning uchun eski xabarlar ham tez ochiladi.

**Xabar DTO:**
```json
{ "id": "…", "clientId": "…", "dealId": "…", "direction": "OUT", "type": "IMAGE",
  "authorType": "USER", "author": { "id": "…", "name": "Vali" },
  "channel": "TELEGRAM", "account": { "id": "…", "name": "Dona raqami" }, "address": "@ali",
  "text": "…", "payload": {}, "clientDeleted": false, "editedAt": null,
  "file": { "id": "…", "name": "rasm.jpg", "mime": "image/jpeg", "size": 81234, "status": "READY",
            "url": "/api/v1/files/…/content?t=…", "previewUrl": "…", "width": 1280, "height": 960 },
  "replyTo": { "id": "…", "type": "TEXT", "text": "(100 belgi)", "authorType": "CLIENT" } | null,
  "status": "SENT", "failReason": null, "sentAt": "…", "deliveredAt": null, "readAt": null,
  "occurredAt": "…", "batchId": "…", "starred": false,
  "ownerAtSend": { "id": "…", "name": "Sardor" } | null,
  "transcript": { "status": "DONE", "text": "…", "analysis": "…" } | null,
  "warnings": [] }
```
`failDetail` faqat adminga qaytadi.

### 2.6.3. Chat ichida qidirish — `GET /api/v1/conversations/:clientId/messages/search?q=`
- Kamida 2 belgi. `text` va fayl nomi bo'yicha `ILIKE`, faqat shu mijoz xabarlari (`clientId` indeksi bilan cheklangan, umumiy trigram indeks kerak emas). `ADMIN_NOTE` faqat ruxsat bilan.
- Javob: `{ items: [{ id, occurredAt, snippet }] }`, ko'pi bilan 50 ta, yangisi birinchi. Bosilganda frontend `around=id` bilan ochadi va so'zni yoritadi.

### 2.6.4. Muhim xabar (★)
`PUT /api/v1/messages/:id/star` va `DELETE …/star`. Belgi jamoa uchun umumiy, chunki «Muhim xabarlar» paneli mijoz kartasiga tegishli. Ro'yxat: `messages?starred=true`.

## 2.7. Xabar yuborish

### 2.7.1. `POST /api/v1/conversations/:clientId/messages`
```ts
{
  clientMessageId: uuid,              // majburiy; frontend yaratadi (idempotentlik, oflayn qayta yuborish)
  mode: 'MESSAGE' | 'NOTE' | 'ADMIN_NOTE',
  text?: string,                      // 0–10 000
  fileIds?: uuid[],                   // 0–10, avval /files orqali yuklangan
  location?: { lat, lng, label? },
  sticker?: { accountId, externalStickerId } | { fileId },
  replyToId?: uuid,
  target?: { channel, accountId, identityId? , address? },   // faqat MESSAGE; 2.7.3
  expectedOwnerId: uuid | null,       // faqat MESSAGE; frontend ko'rib turgan mas'ul (2.7.2, 4-qadam)
  interventionReason?: { code, comment? },                   // 2.8
  mentions?: uuid[],                  // faqat NOTE / ADMIN_NOTE
  templateId?: uuid
}
```
- Matn ham, fayl ham, lokatsiya ham, stiker ham bo'lmasa → `400 MESSAGE_EMPTY` (manba 2.4).
- **Bir nechta fayl:** har fayl alohida xabar bo'ladi, hammasi bitta `batchId` bilan. Matn adapterda `supports.caption` bor va `captionMaxLength`ga sig'sa, birinchi faylning sarlavhasi bo'ladi (manba: WhatsApp, 1000 belgigacha). Aks holda matn fayllardan **oldin** alohida `TEXT` xabar bo'ladi. Shunda har xabarning holati aniq bo'ladi va kanallarning «bitta xabar — bitta media» cheklovi yadroga tegmaydi.
- Javob `201`: `{ messages: MessageDTO[] }`. Shu `clientMessageId` bilan qayta so'rov kelsa, yangi xabar yaratilmaydi, mavjudi `200` bilan qaytadi.

### 2.7.2. Ketma-ketlik (`MESSAGE` rejimi)
Hammasi bitta tranzaksiyada, 7-qadamdan tashqari:
1. Mijoz joriy segmentda va o'chirilmagan bo'lishi shart → aks holda `404`.
2. Idempotentlik: `idempotencyKey = u:{userId}:{clientMessageId}` mavjud bo'lsa, o'sha xabarlar qaytadi.
3. **Maqsad va mazmun tekshiruvi** (2.7.3, 2.10.3): kanal yozsa bo'ladigan va akkaunt faol bo'lishi shart → `409 MESSAGE_CHANNEL_UNAVAILABLE`. Mazmun capability'ga mos bo'lishi shart → `400 MESSAGE_CONTENT_UNSUPPORTED` (`details.reason`: `LOCATION`, `FILE`, `VOICE_FORMAT`, `FILE_TOO_LARGE`, `STICKER`; masalan «Lokatsiya SMS orqali yuborilmaydi — Telegram yoki WhatsApp tanlang»). Matn uzun bo'lib, kanal bo'laklashni qo'llamasa → `400 MESSAGE_TEXT_TOO_LONG` (`details.max`). Bu xatolarda xabar saqlanmaydi, matn yozish maydonida qoladi.
4. **Eskirgan nusxa himoyasi:** mijozning hozirgi `ownerId` qiymati `expectedOwnerId`dan farq qilsa va u boshqa xodim bo'lsa → `409 MESSAGE_CLIENT_TAKEN`, `details: { ownerId, ownerName }`. Xabar saqlanmaydi va mijozga ketmaydi (manba 3.5, «poyga himoyasi»). Frontend «Boshqa operator oldi: Ism — xabaringiz yuborilmadi» deb ko'rsatadi va matnni yozish maydoniga qaytaradi.
5. **Birinchi javob:** mijoz mas'ulsiz bo'lsa, yoki mas'ul — yozayotgan xodimning o'zi va faol murojaat `UNSORTED` bo'lsa, `claimOnFirstReply(clientId, userId, { tx })` (1.9.3) chaqiriladi:
   - `CLAIMED` yoki `NOT_CLAIMED` (admin yoki optom, 1.9.3) → davom etiladi;
   - `TAKEN` (parallel so'rovda boshqasi oldi) → `409 MESSAGE_CLIENT_TAKEN`, tranzaksiya bekor qilinadi.
6. **Boshqa mas'ulning mijozi:** mas'ul boshqa xodim bo'lsa, 2.8 qoidasi bajariladi (sabab talab qilinishi mumkin). Xabarga `ownerIdAtSend` va kerak bo'lsa `interventionId` yoziladi.
7. Xabar(lar) `appendMessage` bilan `status = QUEUED` holatida yoziladi. Xodimning shu mijozdagi qoralamasi o'chiriladi.
8. Commit'dan keyin `outbound` navbatiga ish qo'yiladi (`jobId = batchId`) va `message.created` socket hodisasi yuboriladi.

`needsReply` bu bosqichda **o'zgarmaydi**: u xabar haqiqatan kanalga ketganda o'chadi (2.7.5).

### 2.7.3. Maqsad (kanal, akkaunt, manzil)
`GET /api/v1/conversations/:clientId` javobidagi `compose` bloki:
```json
{ "targets": [
    { "key": "tg:acc1:identity9", "channel": "TELEGRAM", "accountId": "…", "accountName": "Dona raqami",
      "identityId": "…", "address": "@ali", "isNewChat": false,
      "window": { "state": "OPEN", "expiresAt": "…" },
      "supports": { "image": true, "video": true, "audio": true, "voice": true, "file": true,
                    "location": true, "sticker": true, "reply": true }, "maxFileBytes": 52428800 },
    { "key": "sms:acc3:+998901234567", "channel": "SMS", "address": "+998901234567", "isNewChat": true,
      "window": { "state": "NONE" } } ],
  "defaultTargetKey": "tg:acc1:identity9",
  "owner": { "id": "…", "name": "…" }, "reason": { "required": true, "givenToday": false },
  "ai": { "available": false }, "transcriber": { "available": false } }
```
- **Maqsadlar ro'yxati:**
  - mijozning har `ClientIdentity`si, agar kanal adapteri ro'yxatdan o'tgan, akkaunt faol va kanal yozsa bo'ladigan bo'lsa;
  - har telefoni bo'yicha `canInitiateByPhone` capability'si bor akkauntlar (SMS, WhatsApp, Telegram akkaunt). Bular «yangi chat» (`isNewChat`) bo'ladi (manba 2.13).
  - `PHONE` va `FORM` kanallari yozish uchun yo'q (manba 2.3).
  - Akkaunt segmentga bog'langan bo'lsa (2.10.1), faqat mijoz segmentidagi akkauntlar chiqadi.
- **Standart maqsad:** oxirgi kiruvchi xabarning profili va akkaunti; bo'lmasa oxirgi chiquvchi xabarniki; bo'lmasa ro'yxatdagi birinchisi (manba 2.3: «suhbat qaysi raqamda ketgan bo'lsa, o'sha»).
- **Oyna holati (`window.state`)**: `OPEN`, `HUMAN_AGENT` (faqat xodim yoza oladi, 2.10.3), `CLOSED` yoki `NONE` (kanalda oyna qoidasi yo'q). Frontend `CLOSED` bo'lsa yuborishdan oldin ogohlantiradi. Yakuniy tekshiruv worker'da bo'ladi.
- Telegram'da «Qaysi raqamdan» tanlash = `target.accountId`ni almashtirish. Tanlangan akkauntda mijoz profili yo'q bo'lsa, telefon bo'yicha yangi chat sifatida ketadi (capability bo'lsa).

### 2.7.4. `outbound` navbati va worker
- Bitta ish = bitta `batchId` (bitta xabar ham batch). Worker batch xabarlarini **tartib bilan** yuboradi.
- Bir mijozga ikki batch bir vaqtda ketmasligi uchun Redis qulfi `lock:outbound:{clientId}` (TTL 60 s) olinadi. Band bo'lsa, ish 500 ms kechiktiriladi (bu urinish hisoblanmaydi).
- Har xabar uchun:
  1. `status ≠ QUEUED` bo'lsa o'tkazib yuboriladi (idempotentlik).
  2. Mijoz savatda bo'lsa → `FAILED CLIENT_DELETED`.
  3. Oyna qoidasi (2.10.3) yadroda tekshiriladi → `FAILED WINDOW_EXPIRED`.
  4. `adapter.send(req)` chaqiriladi, 30 s timeout bilan.
  5. Natija:
     - `ok` → `SENT` (yoki adapter aytsa `DELIVERED`), `sentAt`, `MessageExternalRef` yoziladi. Ogohlantirishlar `payload.warnings`ga yoziladi (masalan «Izoh ostiga yozildi (Direct'ga ketmadi: sabab)»);
     - `retryable` xato → batchning qolgan xabarlari to'xtaydi, ish xato bilan tugaydi va BullMQ qayta urinadi;
     - `retryable` bo'lmagan xato → `FAILED` + `failReason`, batchning keyingi xabariga o'tiladi.
- **Qayta urinish:** birinchi urinish + `messages.outboundRetries` (standart **3**, manba 06, 3.6) ta qayta urinish. Kechikishlar 15 s, 45 s, 120 s. Oxirgi urinishdan keyin ham `QUEUED` qolganlar → `FAILED` (oxirgi sabab, odatda `NETWORK_ERROR`).
- **Qaysi xato qayta uriniladi** — buni adapter `retryable` bilan aytadi. Qoida: faqat provayder xabarni qabul qilmagani aniq bo'lsa (ulanish bosqichidagi xato, 429, 5xx). Javob kelmay qolgan (timeout) xato SMS uchun qayta urinilmaydi, chunki mijozga ikki marta SMS ketishi mumkin (manba 06, 3.6). Adapter provayder qo'llasa `messageId`ni idempotentlik kaliti sifatida uzatadi.
- **Tiqilib qolganlarni tiklash:** har daqiqada ishlaydigan worker ishi 2 daqiqadan beri `QUEUED` turgan va navbatda ishi yo'q xabarlarni qayta navbatga qo'yadi. Masalan Redis qayta ishga tushgan bo'lsa.
- Holat o'zgarishi: `message.updated` socket hodisasi, oxirgi xabar bo'lsa `Conversation.lastMessageStatus` ham yangilanadi. `FAILED` bo'lsa `message.failed` domen hodisasi (3-modul xodimga «Xabar yuborilmadi — tekshiring» bildirishnomasini beradi, 9-modul «Telegram topilmasa → SMS» zaxira yo'lini bajaradi).

### 2.7.5. «Javob berildi» (`needsReply`, `unread`)
`authorType ∈ {USER, EXTERNAL}` bo'lgan `OUT` xabar **birinchi marta** `SENT` (yoki undan yuqori) holatga o'tganda, bitta tranzaksiyada `markConversationReplied({ clientId, userId, via: 'MESSAGE', at })` chaqiriladi:
- shart: `message.occurredAt >= Conversation.lastInboundAt`. Mijoz bu orada yana yozgan bo'lsa, belgi qoladi;
- 1-modul `clearNeedsReply(clientId, { tx })` → mijozning **hamma** murojaatlarida `needsReply = false` (manba 02, 3.1-band, 5-qadam). Trigger `Conversation.needsReply`ni yangilaydi;
- `Conversation.unreadCount = 0`;
- `conversation.replied` domen hodisasi: 3-modul «javob kut» vazifasini yopadi va shu mijozning «Yangi xabar» bildirishnomalarini o'qilgan qiladi, 6-modul taymerlarini qayta boshlaydi.

`AI` va `AUTO` xabarlari belgini o'chirmaydi (manba 06, 3.6: «AI emas»; 3.8: avtoxabar «javob kutmoqda» holatiga ta'sir qilmaydi). `FAILED` xabar ham o'chirmaydi, chunki mijoz javob olmagan.

> Manbada belgi har 2 daqiqalik fon ishi bilan tozalanadi. Bizda xabar ketgan zahoti tozalanadi: natija bir xil, kechikish yo'q.

Telefoniya (9-modul) xuddi shu `markConversationReplied({ via: 'CALL' })` servisini chaqiradi: xodim gaplashgan qo'ng'iroq tugaganda (`processCompletedCall`) ham, qo'ng'iroq natijasi qo'lda kiritilganda (9.10.6) ham.

### 2.7.6. Qayta yuborish va boshqa mijozga yuborish
- `POST /api/v1/messages/:id/resend` — faqat `FAILED` holatdagi `OUT` xabar uchun, aks holda `409 MESSAGE_NOT_RESENDABLE`. 2.7.2 dagi 4–6-qadamlar (egalik va sabab) qayta tekshiriladi. Natija: `status = QUEUED`, `failReason = null`, `attempts = 0`, yangi `outbound` ishi. Maqsad o'zgarmaydi. Boshqa kanalga yuborish uchun yangi xabar yoziladi.
- `POST /api/v1/messages/:id/forward` — tana: `{ toClientId, target, clientMessageId, expectedOwnerId, interventionReason? }` («Boshqa mijozga yuborish», manba 2.2). Matn, lokatsiya va fayl nusxalanadi: fayl uchun yangi `File` qatori yaratiladi, u o'sha `storageKey`ga ishora qiladi va yangi mijozga bog'lanadi. Keyin xabar 2.7.2 bo'yicha yangi mijozga yuboriladi. `forwardedFromId` yoziladi. `INTERNAL` xabarlarni forward qilib bo'lmaydi.

### 2.7.7. Tizim, AI va avtoxabarlar — `sendSystemMessage()`
Boshqa modullar mijozga xabar yuborish uchun **faqat** shu servisdan foydalanadi:
```ts
sendSystemMessage({
  clientId, authorType: 'AI' | 'AUTO' | 'SYSTEM',
  purpose,                          // `Message.purpose` (2.3.1): STAGE_AUTO_MESSAGE, NIGHT_AUTOREPLY, …
  target?: TargetRef | 'DEFAULT' | { channel: 'SMS', address },
                                    // DEFAULT: oxirgi kiruvchi profil/akkaunt; bo'lmasa mijoz segmentiga mos akkaunt
                                    // { channel: 'SMS', address }: profilsiz telefon raqamiga SMS (2.3.1 `address`)
  allowedChannels?,                 // faqat shu kanallar ichidan tanlanadi
  windowSafetyHours?,               // 24 soat oynasiga zaxira: oyna tugashiga shuncha soatdan kam qolsa WINDOW_CLOSED
  text?, fileId?, payload?,
  idempotencyKey: string,           // masalan `autoreply:{clientId}:{yyyy-mm-dd}` — worker qayta ishlasa ham ikki marta ketmaydi
}, opts?: { tx?: Tx })
  → { status: 'QUEUED', message }
  | { status: 'SKIPPED', reason: 'CLIENT_BLOCKED' | 'CLIENT_DELETED' | 'NO_TARGET' | 'WINDOW_CLOSED' }
```
- Egalik tekshiruvi, `claimOnFirstReply`, sabab qoidasi va `needsReply` tozalash **yo'q**.
- `client.isBlocked = true` bo'lsa `AI` va `AUTO` yuborilmaydi (1.4.1: «avtomatik xabarlar tegmaydi»).
- Oyna qoidasi oddiy holatda qo'llanadi, `HUMAN_AGENT` istisnosi esa qo'llanmaydi (manba 9-jadval: «AI/avtomatik — yo'q»).
- Pauza (`pausedUntil`), ish vaqti va limitlarni chaqiruvchi modul (6) tekshiradi.

**Xodim nomidan yuborish — `sendMessageAsUser()`** (S.3.3; chaqiruvchi: 4-modul, masalan optom «Tayyor» xabari). Xodim tugmani bosadi, shuning uchun bu oddiy `MESSAGE` rejimi: 2.7.2 qoidalari (egalik, `claimOnFirstReply`, sabab qoidasi, `needsReply` tozalash) to'liq qo'llanadi va xabar «javob» hisoblanadi.
```ts
sendMessageAsUser({
  actor, clientId, text, fileIds?, target?: 'DEFAULT' | TargetRef, idempotencyKey
}, opts?: { tx?: Tx })
  → { sent: true, messages } | { sent: false, reason: 'NO_TARGET' | 'CLIENT_TAKEN' | 'REASON_REQUIRED' }
```

**Tekshiruv servislari** (S.3.3):
- `canSendToClient(clientId, { channels? }) → { canSend, reason? }` — mijozga hozir yozish mumkinmi (maqsad, oyna, blok); chaqiruvchi: 4, 8;
- `isChannelConnected(channel, segment?) → boolean` — shu segment uchun kanal akkaunti ulanganmi; chaqiruvchi: 6.

## 2.8. Boshqa xodim mijoziga yozish: «sabab» qoidasi va Aralashuvlar jurnali

2.8.1. **Qachon sabab so'raladi.** Uchala shart bajarilsa:
- mijozning mas'uli bor va u yozayotgan xodim emas;
- `Setting messages.interventionReasonRequired` (segment bo'yicha) `true`. Standart: `RETAIL = true`, `WHOLESALE = false` (manba: «Admin va optom xodimi uchun bu oyna chiqmaydi», «faqat dona mijozlar uchun»);
- xodimda `messages.writeOthersNoReason` ruxsati yo'q (admin).

2.8.2. **Kuniga bir marta, mijoz bo'yicha** (manba 01, 2.3). Bitta `(xodim, mijoz, mas'ul, kompaniya vaqt zonasidagi sana)` uchun sabab bir marta beriladi. O'sha kuni shu mijozga keyingi xabarlar (va qo'ng'iroqlar) sababsiz o'tadi. Mas'ul kun ichida almashsa, yangi mas'ul uchun sabab qayta so'raladi.

2.8.3. **Sabab kerak, lekin berilmagan** → `409 MESSAGE_REASON_REQUIRED`, `details: { ownerId, ownerName, reasons }`. Xabar saqlanmaydi. Frontend oynani ochadi va o'sha `clientMessageId` bilan `interventionReason` qo'shib qayta yuboradi. Oldindan bilish uchun `compose.reason { required, givenToday }` bor.

2.8.4. **Sabablar** `Setting messages.interventionReasons`dan olinadi: `[{ code, nameUz, nameRu, requiresComment }]`. Standart 6 ta: `OWNER_AWAY` «Mas'ul joyida yo'q», `OWNER_OFF_HOURS` «Mas'ul ish vaqtida emas», `OWNER_BUSY` «Mas'ul band», `OWNER_ASKED` «Mas'ulning iltimosiga ko'ra», `CLIENT_ASKED` «Mijoz shu xodimni so'radi», `OTHER` «Boshqa sabab» (`requiresComment = true`). Noma'lum kod yoki izohsiz `OTHER` → `400 MESSAGE_REASON_INVALID`.

2.8.5. **Natija** (manba 3.10, 01-2.3):
- mas'ul **o'zgarmaydi**, sabab mijozga yuborilmaydi;
- `Intervention` yozuvi (2.8.6) va chatga `INTERNAL` hodisa qatori: `EVENT { code: "INTERVENTION", params: { userId, ownerId, reasonCode, comment } }` (kuniga birinchi marta);
- xabar `ownerIdAtSend` bilan saqlanadi → pufak ostida «↪ mas'ul: Ism»;
- `intervention.created` hodisasi → 3-modul mas'ulga «Ism mijozingizga yozdi: sabab» bildirishnomasini beradi.

Sabab talab qilinmaydigan holatda (admin, optom segmenti) ham `ownerIdAtSend` yoziladi, lekin jurnalga yozuv va bildirishnoma bo'lmaydi.

2.8.6. **Jadval `Intervention`** (Aralashuvlar jurnali):
`id`, `userId`, `clientId`, `ownerId`, `kind` (`MESSAGE` | `CALL`), `localDate` (date), `reasonCode?`, `comment?`, `reasonGivenAt?`, `firstMessageId?`, `firstText?` (200 belgi), `messageCount`, `callId?`, `callDurationSec?`, `createdAt`.
- `UNIQUE (userId, clientId, ownerId, localDate, kind)`. Shu kuni yana yozsa `messageCount + 1`. Shu kuni qo'ng'iroq ham bo'lsa, sabab qayta so'ralmaydi: `CALL` qatori o'sha sababni ko'chirib oladi.
- Qo'ng'iroq uchun (9-modul) `reasonCode = null` bilan yozuv ochilishi mumkin. Xodim keyin `POST /api/v1/interventions/:id/reason` bilan to'ldiradi (faqat o'z yozuvini). Manbadagi «Keyin to'ldirish — 10 daqiqaga kechiktiradi» frontend ishi.
- Indekslar: `(createdAt DESC)`, `(ownerId, createdAt DESC)`, `(userId, createdAt DESC)`, `(clientId, createdAt DESC)`.

2.8.7. **Jurnal API** — `GET /api/v1/interventions?userId=&ownerId=&clientId=&kind=&from=&to=&cursor=&limit=` (ruxsat `interventions.read`).
Qator: vaqt, xodim, harakat (💬 / 📞), mijoz (id, ism), mas'ul, sabab, izoh, `firstText` yoki qo'ng'iroq davomiyligi, `messageCount`. Manbadagi «oxirgi 300 ta» o'rniga kursor bilan sahifalanadi va filtrlanadi, shuning uchun eski yozuvlar yo'qolmaydi.

2.8.8. **Boshqa modullar uchun servis:**
```ts
checkIntervention(actor, clientId) → { required: boolean, givenToday: boolean, ownerId: string | null }
recordIntervention({ actor, clientId, kind, reason?: { code, comment? }, messageId?, callId?, callDurationSec? }, opts?: { tx?: Tx })
  → Intervention   // sabab kerak bo'lsa va berilmasa — InterventionReasonRequired xatosi
```

## 2.9. Ichki izoh, admin izohi va `@mention`

2.9.1. `mode = NOTE` → `type NOTE`, `INTERNAL`. Hamma xodim ko'radi, mijozga hech qachon ketmaydi (manba 2.11). `mode = ADMIN_NOTE` → faqat `messages.adminNotes` bilan, aks holda `403`.

2.9.2. Izohda egalik tekshiruvi, sabab, `claimOnFirstReply`, `needsReply` va `unread` o'zgarishi yo'q. Izoh `Conversation.lastMessage*`ni ham o'zgartirmaydi. Izohga bitta fayl biriktirish mumkin (yoki bir nechta, 2.7.1 dagi batch qoidasi bilan).

2.9.3. **`@mention` ism bo'yicha emas, ID bo'yicha.** Frontend `@` yozilganda xodimlar ro'yxatidan (`users.readBasic`) tanlatadi. Matnda `@Ali` ko'rinadi, so'rovda esa `mentions: uuid[]` keladi. Sabab: ism bo'yicha qidirish ishonchsiz, ismlar takrorlanadi va o'zgaradi.
- Server tekshiradi: xodimlar faol va CRM rolida bo'lishi kerak. `ADMIN_NOTE`da faqat `messages.adminNotes` ruxsati borlar belgilanadi. Noto'g'ri ID → `400 MESSAGE_MENTION_INVALID`. Takrorlar olib tashlanadi, o'zini belgilash e'tiborga olinmaydi.
- Natija: `message.note_created { messageId, clientId, authorId, mentions, isAdminNote }` → 3-modul har belgilangan xodimga «eslatma (@)» bildirishnomasini beradi.

2.9.4. Tizim izohlari (vazifa natijasi, «kiruvchi qo'ng'iroqni ko'tardi», «Forma SMS yuborilmadi: limit tugadi» va h.k.) boshqa modullar tomonidan `saveSystemMessage()` (2.16.2) bilan yoziladi.

## 2.10. Kanal adapterlari

### 2.10.1. Kanal akkaunti — `ChannelAccount`
Kompaniyaning ulangan har bir akkaunti: Telegram raqami, Instagram akkaunti, Facebook sahifasi, WhatsApp raqami, SMS hisobi, TEST.
| Maydon | Ma'nosi |
|---|---|
| `id` | uuid. `ClientIdentity.accountId` va `Message.channelAccountId` shunga teng |
| `channel` | `Channel` |
| `name` | Ko'rinadigan nom («Dona raqami», «@kompaniya») |
| `externalAccountId?` | Provayder tomonidagi ID (sahifa ID, raqam) |
| `leadSourceId?` | 1.11.1 `LeadSource` (`type = CHANNEL`). Kiruvchi xabar uchun **majburiy**: segment, boshlang'ich bosqich (`targetStage`) va standart mas'ul shundan olinadi. `null` = faqat chiqish uchun, ikkala segmentga xizmat qiladi (masalan bitta SMS raqam) |
| `isDefault` | Shu kanal va segment uchun AI va avtoxabarlar boradigan standart akkaunt |
| `integrationId?` | uuid?, noyob | 9-modul `Integration` (ulanish, kalit, holat). Haqiqiy kanal ulanganda 9-modul `ChannelAccount`ni shu bog'lanish bilan yaratadi; `TEST` akkauntida `null` |
| `isActive` | |
| `config` | Json, maxfiy bo'lmagan sozlamalar (adapter Zod sxemasi bilan) |
| `lastEventAt` | Oxirgi hodisa vaqti |
| `createdAt`, `updatedAt`, `deletedAt?` | |

> Maxfiy kalitlar (`credentialsEnc`) va ulanish holati (`status`, `lastError`, `lastErrorAt`) bu jadvalda saqlanmaydi: ular 9-modul `Integration`da (S.10, 5-qaror).

API (`settings.manage`): `GET /api/v1/channel-accounts`, `POST` (hozir faqat `TEST`; boshqa kanallarni 9-modul o'z ulash oqimi bilan yaratadi), `PATCH /:id` (`name`, `leadSourceId`, `isDefault`, `isActive`, `config`), `DELETE /:id` (yumshoq; tarixdagi xabarlar qoladi). Hamma CRM rollari uchun `GET /api/v1/channel-accounts/:id/stickers` (adapterda `listStickers` bo'lsa; aks holda bo'sh ro'yxat).

### 2.10.2. `ChannelAdapter` interfeysi
Bu interfeys kanonik, 9.3.1 shunga moslanadi.
```ts
interface ChannelAdapter {
  channel: Channel;

  /** Akkaunt bo'yicha imkoniyatlar. Sinxron, keshdan. */
  capabilities(account: ChannelAccountView): ChannelCapabilities;

  /** Bitta xabarni yuborish. DB'ga yozmaydi; natijani yadro saqlaydi. */
  send(req: OutboundSendRequest): Promise<SendResult>;

  /** Yuborishdan oldin ixtiyoriy tekshiruv (ogohlantirishlar, rejim). `ok: false` bo'lsa yuborilmaydi. */
  preflight?(req: OutboundSendRequest): { ok: true; warnings: string[]; mode?: string } | { ok: false; reason: FailReason };

  /** Webhook imzosini tekshirish (xom tana bilan). */
  verifyWebhook?(req: RawWebhookRequest, account: ChannelAccountView): boolean | WebhookChallenge;
  /** Webhook tanasini hodisalarga aylantirish. Sof funksiya: DB'ga tegmaydi. */
  parseWebhook?(req: RawWebhookRequest, account: ChannelAccountView): Promise<InboundEvent[]>;

  /** Kiruvchi media faylni yuklab olish (2.11.5). */
  fetchMedia?(ref: RemoteMediaRef, account: ChannelAccountView): Promise<{ stream: Readable; mime?: string; size?: number; name?: string }>;
  /** Faylni kanal talab qiladigan formatga o'tkazish (masalan webm → ogg/opus). Bo'lmasa format mos kelmagan fayl rad etiladi. */
  transcode?(file: FileView, to: string): Promise<FileView>;
  listStickers?(account: ChannelAccountView): Promise<StickerItem[]>;
}

type ChannelCapabilities = {
  writable: boolean;                       // PHONE, FORM: false
  canInitiateByPhone: boolean;             // mijoz yozmagan bo'lsa ham telefon bo'yicha yozish
  replyWindow: null | { hours: number; humanAgentHours?: number };   // 24 soat qoidasi (2.10.3)
  maxTextLength: number;                   // bitta xabar bo'lagi
  splitLongText: boolean;                  // uzun matnni adapter o'zi bo'laklaydi (IG/Messenger 900)
  supports: { image; video; audio; voice; file; location; sticker; reply; caption: boolean };
  captionMaxLength?: number;
  voiceMimeTypes: string[];                // masalan ['audio/ogg'] yoki ['audio/mp4','audio/aac']
  maxFileBytes: number;
  receipts: { delivered: boolean; read: boolean };
  receivesClientEdits: boolean;
  deletedContentPolicy: 'HIDE' | 'MARK';
  canEditOutbound: boolean;                // hozir ishlatilmaydi (2.2.5), kelajak uchun
};

type OutboundSendRequest = {
  messageId: string;                       // provayderga idempotentlik kaliti sifatida
  account: ChannelAccountView;
  to: { identity?: ClientIdentityView; address?: string };
  type: MessageType; text?: string; file?: FileView & { open(): Promise<Readable> };
  location?: { lat; lng; label? }; sticker?: { externalStickerId?: string };
  replyToExternalId?: string;
  humanAgent: boolean;                     // 2.10.3
  lastInbound?: MessageView;               // kontekst: masalan oxirgi kiruvchi Instagram izoh bo'lsa, javob izohga ham ketadi
  authorType: MessageAuthorType;
};

type SendResult =
  | { ok: true; externalIds: string[]; status?: 'SENT' | 'DELIVERED'; at?: Date; warnings?: string[] }
  | { ok: false; reason: FailReason; retryable: boolean; ambiguous?: boolean; detail?: string };  // ambiguous: kanal qabul qilganmi, noma'lum → FAILED UNCONFIRMED (2.3.5)

type InboundEvent =
  | { kind: 'message'; externalId: string; at: Date; from: IdentityRef; echo?: { crmMessageId?: string };
      type: MessageType; text?: string; media?: RemoteMediaRef; location?; contact?; payload?;
      replyToExternalId?: string; albumId?: string; phones?: string[]; platformAuto?: boolean }
  | { kind: 'status'; externalId: string; status: 'DELIVERED' | 'READ' | 'FAILED'; at: Date; reason?: FailReason; detail?: string }
  | { kind: 'readUpTo'; from: IdentityRef; at: Date }
  | { kind: 'edited'; externalId: string; text: string; at: Date }
  | { kind: 'deleted'; externalId: string; at: Date };

type IdentityRef = { externalId: string; username?: string; displayName?: string; avatarUrl?: string; phone?: string };
```
- Ro'yxatga olish: `registerChannelAdapter(adapter)` ilova ishga tushganda chaqiriladi (api va worker'da). Bir kanalga bitta adapter.
- Adapter Express'ni ham, Prisma'ni ham bilmaydi. U faqat shu tiplar bilan ishlaydi. Shunda kanalni yadroni o'zgartirmasdan qo'shsa bo'ladi (A.1.7).
- Kanalga xos mantiq adapter ichida bo'ladi: markdown belgilarini olib tashlash (Telegram), matnni 900 belgidan bo'laklash (Instagram/Messenger), izohga ikki joyga javob, WhatsApp shablonlari, Telegram'da topilmaslik.

### 2.10.3. 24 soat qoidasi (yadro, capability bo'yicha)
Worker har yuborishdan oldin tekshiradi (2.7.4, 3-qadam):
1. `capabilities.replyWindow = null` → cheklov yo'q (Telegram, SMS).
2. `lastIn` = shu **profil** (`identityId`) bo'yicha oxirgi `IN` xabar vaqti. Indeks: `(identityId, direction, occurredAt DESC)`. Profil yo'q yoki undan hech qachon xabar kelmagan bo'lsa → `FAILED WINDOW_EXPIRED`.
3. `now − lastIn < hours` → oddiy yuborish.
4. Aks holda, agar `humanAgentHours` berilgan, `now − lastIn < humanAgentHours` va `authorType = USER` bo'lsa → `humanAgent = true` bilan yuboriladi (Instagram/Messenger «inson agent», 7 kun).
5. Aks holda → `FAILED WINDOW_EXPIRED`.

`humanAgentHours`ni adapter akkaunt sozlamasiga qarab beradi (Meta ruxsati berilgan bo'lsa). 6-modulning «23 soat» kabi ehtiyot qoidalari `getConversationState()` (2.16.3) bilan o'zida tekshiriladi.

### 2.10.4. Kiruvchi oqim
```
Provayder ──► 9-modul `WebhookIntake` (`/api/hooks/…`)
                 │ adapter.verifyWebhook (xom tana)       ── xato → 401
                 │ `inbound` navbatiga { accountId, raw } ── darhol 200
                 ▼
worker: adapter.parseWebhook(raw) → InboundEvent[]
        har hodisa alohida tranzaksiyada → processInboundEvent()
```
- Haqiqiy kanal webhook'i yo'li 2-modulda yo'q: yagona kirish nuqtasi 9-modul `WebhookIntake` (S.10, 3-qaror). `POST/GET /api/webhooks/:channel/:accountId` olib tashlangan. Imzo, takror va navbat shu yerda hal bo'ladi; 2-modul faqat `adapter.verifyWebhook` / `parseWebhook` va `processInboundEvent` ni beradi.
- Provayder tasdiqlash so'rovlari (`WebhookChallenge`), akkaunt topilmaganda yoki faol bo'lmaganda javob va webhook tanasi limiti 9-modul `WebhookIntake` qoidalari bo'yicha.

**`processInboundEvent` — `kind = message`:**
1. **Takror:** `MessageExternalRef (accountId, externalId)` bor bo'lsa → tashlanadi.
2. **Echo** (kompaniya akkauntidan yozilgan):
   - `echo.crmMessageId` bor bo'lsa yoki CRM yuborgan xabar bilan mos kelsa, tashlanadi;
   - aks holda u telefondan yozilgan xabar: `authorType = EXTERNAL`, `direction = OUT`, `status = SENT`. `platformAuto = true` bo'lsa → `authorType = AUTO`, `payload.source = "PLATFORM"` («Instagram avtojavob»).
   - Echo ishlari navbatda 5 s kechiktirib bajariladi. Shu orada CRM'ning o'z yuborishi `externalId`ni yozib ulguradi va echo takror deb topiladi.
3. **Mijoz va murojaat:** `ingestLead({ segment: leadSource.segment, leadSourceId, channel, identity: { channel, accountId, ...from }, phones, name: from.displayName, defaultOwnerId: leadSource.defaultOwnerId, targetStage: leadSource.targetStage, inbound: !echo }, { tx })` (1.8). Natija: `{ client, deal }`. Echo uchun `inbound: false`: `needsReply` va `lastInboundAt` o'zgarmaydi (2.16.4).
4. **Xabarni saqlash** — `saveInboundMessage(tx, { client, deal, identityId, event })` → `appendMessage`:
   - `IN`, `CLIENT`, `occurredAt = event.at`, `ownerIdAtReceive = client.ownerId` (xabar kelgan paytdagi mas'ul), `replyToId` (`replyToExternalId` bo'yicha), `batchId` (`albumId` bo'yicha, deterministik uuid v5);
   - media bo'lsa: `File (status PENDING, purpose INBOUND_MEDIA)` va `media` navbatiga ish (2.11.5);
   - `Conversation`: `lastMessage*`, `lastInbound*`, `unreadCount + 1`, `channels`ga kanal qo'shiladi;
   - 1-modul `touchClientMessageTimes(clientId, { lastInboundAt, lastMessageAt, lastInboundPreview, lastInboundChannel }, { tx })` (preview va kanal bilan; `Client.lastInboundPreview` / `lastInboundChannel` shu yerda yoziladi).
5. **Lokatsiya:** `type = LOCATION` bo'lsa, 1-modul `addAddress(clientId, { lat, lng }, { tx })` chaqiriladi (40 m va 8 ta qoidasi 1.4.5 da).
6. **O'qildi deb hisoblash** (manba 2.2): shu profilga ketgan, `SENT` yoki `DELIVERED` holatdagi va `occurredAt < event.at` bo'lgan `OUT` xabarlar → `READ` (`readAt = event.at`).
7. Commit'dan keyin: `message.received` domen hodisasi (payloadi S.4.1: `ownerIdAtReceive`, `kind`, `textPreview`, `isNewClient`, `isNewDeal` va h.k.; 2.17.1), `message.created` va `conversation.updated` socket hodisalari.

**Boshqa turdagi hodisalar:**
- `status` → `updateMessageStatus(accountId, externalId, status, at, reason?)`. Holat faqat oldinga o'zgaradi (2.3.5). `FAILED` faqat `SENT`/`DELIVERED` holatdagi xabarga keyin kelsa (masalan WhatsApp keyinroq rad etsa) qabul qilinadi.
- `readUpTo` → shu profildagi `at`gacha bo'lgan `OUT` xabarlar `READ` (Telegram akkaunt).
- `edited`, `deleted` → 2.3.6.

### 2.10.5. TEST adapter va simulyatsiya
Hozir yagona adapter. Haqiqiy kanallar 9-modulda shu interfeys bilan qo'shiladi.
- **Yoqilishi:** `.env TEST_CHANNEL_ENABLED` (`development` va `test`da standart `true`, `production`da `false`). O'chiq bo'lsa adapter ro'yxatga olinmaydi va simulyatsiya yo'llari `404` qaytaradi.
- **Seed:** test kanali yoqiq bo'lsa, har segment uchun bittadan `LeadSource (type CHANNEL, channel TEST)` va `ChannelAccount (channel TEST, isDefault)` yaratiladi.
- **Capability'lar** standartda hammasi yoqiq: `replyWindow { hours: 24, humanAgentHours: 168 }`, `maxTextLength 4096`, `splitLongText true`, `maxFileBytes 50 MB`, `deletedContentPolicy MARK`, `voiceMimeTypes ['audio/ogg','audio/webm','audio/mp4']`. Har birini `ChannelAccount.config.capabilities` orqali o'zgartirsa bo'ladi. Shunda yadro qoidalari (oyna, mazmun, uzunlik) haqiqiy kanalsiz tekshiriladi.
- **Yuborish xatti-harakati** `config.behavior` bilan boshqariladi: `OK` (standart), `FAIL { reason, retryable }`, `FAIL_TIMES { n, reason }` (n marta retryable xato, keyin muvaffaqiyat), `DELAY { ms }`. Matnda `#fail:REASON` bo'lsa, o'sha xabar shu sabab bilan rad etiladi (qo'lda sinash uchun).
- «Yuborilgan» xabarlar Redis ro'yxatiga yoziladi: `testchannel:outbox:{accountId}`, oxirgi 1000 tasi.
- **Simulyatsiya yo'llari** (ruxsat `channels.simulate`; 9-modul `dev/simulate` yo'llari ham shu ruxsatni tekshiradi; faqat test kanali yoqiq bo'lsa). Hammasi haqiqiy oqimdan o'tadi: `inbound` navbati → `parseWebhook` → `processInboundEvent`. Javob ish tugashini kutadi (10 s gacha), shuning uchun testlar deterministik bo'ladi.

| Yo'l | Tana | Natija |
|---|---|---|
| `POST /api/v1/test-channel/inbound` | `{ accountId, from: { externalId, username?, displayName?, phone? }, type?, text?, fileId?, location?, contact?, replyToExternalId?, externalId?, albumId?, at?, echo?, platformAuto? }` | `{ messageId, clientId, dealId, isNewClient, isNewDeal }` |
| `POST /api/v1/test-channel/status` | `{ messageId, status: DELIVERED\|READ\|FAILED, reason? }` | `204` |
| `POST /api/v1/test-channel/read-up-to` | `{ accountId, externalId, at }` | `204` |
| `POST /api/v1/test-channel/edit` | `{ accountId, externalId, text }` | `204` |
| `POST /api/v1/test-channel/delete` | `{ accountId, externalId }` | `204` |
| `GET /api/v1/test-channel/outbox?accountId=` | | Adapter «yuborgan» xabarlar |

`fileId` — `/files` orqali yuklangan fayl. Simulyatsiya uni `RemoteMediaRef` qilib beradi va `fetchMedia` o'sha faylni o'qiydi. Shunda media oqimi ham tekshiriladi.

## 2.11. Fayllar

### 2.11.1. Saqlash abstraksiyasi
`FileStorage` drayveri 0-modul `lib/storage` ga ko'chdi (S.2.4); 2-modul unga tegmaydi, faqat `files` servisi orqali ishlatadi.
```ts
interface FileStorage {   // lib/storage.ts (egasi 0-modul), S.2.4
  put(key: string, body: Readable | Buffer, meta: { mime: string; size?: number }): Promise<{ size: number }>;
  get(key: string, range?: { start: number; end?: number }): Promise<{ body: Readable; size: number }>;
  head(key: string): Promise<{ size: number } | null>;
  delete(key: string): Promise<void>;
  signedGetUrl?(key: string, ttlSec: number, disposition: string): Promise<string>;   // faqat s3
}
```
- Drayverlar: `local` (`FILES_DIR/files/…`) va `s3` (S3 mos: `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`). Tanlov `.env STORAGE_DRIVER`. Ikkalasi bir xil testlardan o'tadi.
- Kalit: `files/{yyyy}/{mm}/{uuid}`. Foydalanuvchi bergan fayl nomi kalitga **kirmaydi** (yo'l bilan bog'liq hujumlar bo'lmaydi).
- **`File` jadvali va `files` servisi 2-modulda** (`modules/files/`, S.2.4). Boshqa modullar (do'kon bannerlari, prays, qo'ng'iroq yozuvlari) faylni faqat shu servis orqali yaratadi va o'qiydi:
```ts
createFileFromStream(input: {
  stream: Readable; name: string; mime?: string;            // mime berilmasa tarkibdan aniqlanadi
  purpose: FilePurpose; visibility?: 'PRIVATE' | 'PUBLIC'; // standart PRIVATE
  maxBytes: number; allowedMimes?: string[];
  clientId?: string; ownerType?: string; ownerId?: string; // biriktirish (biriktirilmagan fayl 24 soatda o'chadi)
  actor: Actor;
}, opts?: Opts): Promise<FileView>;
getFile(id, opts?): Promise<FileView | null>;
openFileStream(id, range?): Promise<{ body: Readable; size: number; mime: string }>;
attachFile(id, owner: { ownerType; ownerId; clientId? }, opts?): Promise<void>;
setFileMeta(id, patch: Record<string, unknown>, opts?): Promise<void>;   // JSONB ||
signFileUrl(id, actor, o?: { ttlSec? }): Promise<string>;                // PRIVATE: /api/v1/files/:id/content?t=…
publicFileUrl(id, variant?: 'original' | 'preview'): string;             // PUBLIC: /api/public/files/:id
deleteFile(id, opts?): Promise<void>;                                     // yumshoq
```
- `FilePurpose`: `CHAT_UPLOAD`, `INBOUND_MEDIA`, `CALL_RECORDING`, `AUTO_MESSAGE`, `PRICE_LIST`, `SHOP_BANNER`, `APK`, `SYSTEM`.
- Eski `source` (`UPLOAD` | `INBOUND` | `SYSTEM`) o'rniga `purpose` ishlatiladi.

### 2.11.2. Jadval `File`
`id`, `storageKey`, `previewKey?`, `originalName` (tozalangan, 255 belgigacha), `mime` (tarkibdan aniqlangan), `sizeBytes`, `sha256`, `kind` (`IMAGE` | `VIDEO` | `AUDIO` | `VOICE` | `FILE` | `STICKER`), `width?`, `height?`, `durationSec?`, `status` (`PENDING` | `READY` | `FAILED`), `purpose` (`FilePurpose`, 2.11.1), `visibility` (`PRIVATE` | `PUBLIC`, standart `PRIVATE`), `ownerType?`, `ownerId?` (biriktirilgan egasi: xabar, katalog mahsuloti, prays va h.k.), `clientId?`, `uploadedById?`, `meta` Json (masalan 6/9-modul chek tekshiruvi natijasi), `createdAt`, `deletedAt?`.

### 2.11.3. Yuklash — `POST /api/v1/files`
- `multipart/form-data`, bitta `file` maydoni, ixtiyoriy `clientId`, `asVoice` (bool). Fayl oqim bilan (busboy) to'g'ridan-to'g'ri saqlash joyiga yoziladi, xotiraga to'liq yuklanmaydi. Bir vaqtda SHA-256 va hajm hisoblanadi.
- **Limit:** `Setting files.maxUploadBytes` (standart **8 MB**, manba 2.6). Limitdan oshsa oqim to'xtatiladi, yozilgan qism o'chiriladi → `413 FILE_TOO_LARGE`. Boshqa modullar o'z yo'lida boshqa limit beradi.
- **Tur:** MIME birinchi baytlardan aniqlanadi (`file-type`), brauzer aytgan turga ishonilmaydi. Bajariladigan fayllar (`exe`, `msi`, `bat`, `cmd`, `com`, `scr`, `ps1`, `vbs`, `jar`, `sh`) → `400 FILE_TYPE_FORBIDDEN`.
- `kind` turdan aniqlanadi (`image/*` → `IMAGE` va h.k.; `asVoice` + audio → `VOICE`).
- Rasm uchun worker 480 px WebP ko'rinish (`previewKey`) tayyorlaydi va o'lchamini yozadi.
- Javob `201`: `{ id, name, mime, size, kind, url, previewUrl? }`.
- Biriktirilmagan fayl (hech bir xabar va qoralamaga tegishli emas) 24 soatdan keyin worker tomonidan o'chiriladi: `registerCleanupJob({ key: '2.files.unattached', module: 2, everyHours: 24, description })` (S.2.9; 7-modul «Kutilmoqda» ro'yxatida ko'rinadi).

### 2.11.4. Xavfsiz yuklab olish — `GET /api/v1/files/:id/content?t=…`
- `<img>` va `<audio>` teglari `Authorization` sarlavhasini yubora olmaydi. Shuning uchun xabar DTO'sidagi `url` imzolangan bo'ladi: `t = base64url(fileId, userId, sessionId, exp) + HMAC-SHA256 (FILE_URL_SECRET)`. Muddati 12 soat.
- Har so'rovda: imzo va muddat tekshiriladi, **sessiya hali ochiqligi** Redis'dan tekshiriladi (0.6.6). Sessiya yopilsa havola darhol ishlamay qoladi. Xato → `403 FILE_URL_INVALID`.
- Ruxsat havola yaratilayotganda tekshiriladi: fayl ko'rish huquqi bor mijozga tegishli bo'lishi (segment) yoki o'zi yuklagan bo'lishi kerak. `ADMIN_NOTE` fayli faqat ruxsat bilan.
- Sarlavhalar:
  - `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox`;
  - `Content-Disposition`: rasm (jpeg, png, webp, gif), video, audio va pdf uchun `inline`, qolganlari (shu jumladan `svg`, `html`) uchun `attachment`. Fayl nomi RFC 5987 bo'yicha kodlanadi;
  - `Range` qo'llanadi (audio va video);
  - `Cache-Control: private, max-age=3600`.
- `s3` drayverda javob qisqa muddatli imzolangan S3 havolasiga `302` bo'ladi (5 daqiqa, `response-content-disposition` bilan).
- Pino logida `t` parametri yashiriladi (`redact`).

### 2.11.5. Kiruvchi media
- `media` navbati: `adapter.fetchMedia` → `FileStorage.put` → `File.status = READY` → `message.updated` socket hodisasi.
- Qayta urinish: **6 marta**, kechikish 1,5 s dan 9 s gacha o'sib boradi (manba 2.2: «buzilgan rasm qolib ketmasin»). Oxirida `FAILED`; UI «fayl yuklanmadi» ko'rsatadi.

### 2.11.6. Ochiq fayllar — `GET /api/public/files/:id?v=preview`
- Faqat `visibility = PUBLIC` fayllar (do'kon bannerlari, logotip). `PRIVATE` fayl uchun `404`.
- Tokensiz va sessiyasiz ochiladi; `v=preview` — 480 px ko'rinish, `v` berilmasa asl fayl.
- Javob sarlavhasi: `Cache-Control: public, max-age=86400`. `X-Content-Type-Options: nosniff` va 2.11.4 dagi `Content-Disposition` qoidalari o'zgarmaydi.
- Havolani `publicFileUrl(id, variant?)` yasaydi (S.2.4).

## 2.12. Tayyor javoblar (`/`)

2.12.1. **Jadval `MessageTemplate`:** `id`, `segment?` (`null` = ikkala segment), `command` (`/` siz), `name` (1–100), `textUz`, `textRu` (har biri 0–4000; kamida bittasi bo'sh emas, aks holda `400 TEMPLATE_TEXT_REQUIRED`), `channels Channel[]` (bo'sh = hamma kanal; masalan SMS shablonlari `[SMS]`), `position`, `createdById`, `updatedAt`, `version`.

2.12.2. **Buyruq qoidasi:** saqlashda `trim` va kichik harf qilinadi, `^[\p{L}\p{N}_-]{1,32}$`. Buyruq bir segmentda ko'rinadigan shablonlar orasida noyob bo'ladi: `segment = null` shablon boshqa hamma shablon bilan, segmentli shablon o'z segmenti va `null`lar bilan solishtiriladi. Takror → `409 TEMPLATE_COMMAND_TAKEN` (manba: «takror bo'lmasin»). Tekshiruv `pg_advisory_xact_lock` ostida bajariladi, parallel saqlashda ham takror bo'lmaydi.

2.12.3. **API:**
| Yo'l | Ruxsat | |
|---|---|---|
| `GET /api/v1/templates` | hamma CRM rollari | Joriy segment uchun hammasi (`segment = joriy` yoki `null`), `position` bo'yicha. Ro'yxat kichik, frontend `/` menyusida buyruq va nom bo'yicha o'zi filtrlaydi. Redis'da keshlanadi, o'zgarganda bekor qilinadi |
| `POST /api/v1/templates` | `templates.manage` | |
| `PATCH /api/v1/templates/:id` | `templates.manage` | `version` bilan (A.5.4) |
| `DELETE /api/v1/templates/:id` | `templates.manage` | Qattiq o'chirish; `Message.templateId` `null` bo'ladi |
| `PUT /api/v1/templates/order` | `templates.manage` | `{ ids: uuid[] }` |
| `POST /api/v1/templates/:id/render` | hamma CRM rollari | `{ clientId }` → `{ text, locale, missing: string[] }` |

2.12.4. **Til:** mijozning `locale` qiymati. Shu tildagi matn bo'sh bo'lsa, ikkinchi tildagisi olinadi.

2.12.5. **O'zgaruvchilar** server tomonida to'ldiriladi. Kengaytiriladi: `registerTemplateVariable(name, resolver(ctx: { clientId, userId, locale }) → Promise<string | null>)`.
| O'zgaruvchi | Kim beradi | Bo'sh bo'lsa |
|---|---|---|
| `{client}` | 2-modul (`Client.name`) | Ism faqat raqamdan iborat bo'lsa «mijoz» / «клиент» (manba 2.10) |
| `{operator}` | 2-modul (yozayotgan xodim ismi) | — |
| `{mashina}` | 2-modul (faol murojaat mashinasi, bo'lmasa birinchi mashina: `model yil`) | «mashinangiz» / «ваш автомобиль» |
| `{buyurtma}` | 4-modul (oxirgi buyurtma kodi) | bo'sh satr, `missing`ga qo'shiladi |
| `{qarz}` | 9-modul (1C qarz) | bo'sh satr, `missing`ga qo'shiladi |

Noma'lum `{…}` o'zgarmasdan qoladi. Natija yozish maydoniga qo'yiladi, xodim tekshirib o'zi yuboradi (manba 3.11).

2.12.6. **Seed:** boshlang'ich shablonlar (`salom`, `avto`, `manzil`, `qayta`; SMS uchun `tayyor`, `yetkazish`, `javobsiz`, `almashtirish`, `rahmat`, `telegramyoq`, `qarz`) seed faylida umumiy matnlar bilan yaratiladi. Ular kompaniyaga xos, shuning uchun kodda emas, bazada turadi va admin o'zgartiradi.

## 2.13. Qoralamalar

2.13.1. **Jadval `MessageDraft`:** birlamchi kalit `(userId, clientId)`, `mode` (`MESSAGE` | `NOTE` | `ADMIN_NOTE`), `text` (0–10 000), `replyToId?`, `fileIds uuid[]` (≤ 10), `targetKey?`, `updatedAt`. Har xodim va har mijoz uchun alohida (manba 2.3).

2.13.2. **API:** `GET`, `PUT`, `DELETE /api/v1/conversations/:clientId/draft`. `PUT` idempotent: frontend yozish to'xtaganidan 1 s keyin yuboradi. Matn bo'sh va fayl yo'q bo'lsa, qoralama o'chiriladi. Chat ochilganda qoralama `GET /conversations/:clientId` javobida keladi.

2.13.3. Xabar yuborilganda shu xodimning shu mijozdagi qoralamasi yuborish tranzaksiyasida o'chiriladi.

2.13.4. Oflayn holat (manba 2.4, 01-3.6): frontend yuborilmagan xabarlarni `clientMessageId` bilan o'z navbatida ushlab turadi va aloqa tiklangach qayta yuboradi. Server `idempotencyKey` tufayli takror yaratmaydi.

2.13.5. Birlashtirishda ikkinchi kartaning qoralamasi asosiy kartaga ko'chadi. Agar xodimning asosiy kartada ham qoralamasi bo'lsa, ikkinchisi tashlanadi.

## 2.14. «Kim ochgan / kim yozyapti» (presence)

2.14.1. **Mijozdan server'ga socket hodisalari:**
| Hodisa | Qachon |
|---|---|
| `conversation.join { clientId }` | Chat ochilganda. Server huquqni tekshiradi (2.5.1), socket'ni `conv:{clientId}` xonasiga (admin izohi ruxsati bo'lsa `convadm:{clientId}`ga ham) qo'shadi va «ko'ryapti» belgisini qo'yadi |
| `conversation.leave { clientId }` | Chat yopilganda |
| `presence.ping { clientId }` | Chat ochiq turganda har 20 s |
| `presence.typing { clientId, typing: boolean }` | Yozish boshlanganda `true`; yozish davom etsa ko'pi bilan har 3 s da; yuborilganda yoki 5 s jimlikdan keyin `false` |

2.14.2. **Saqlash (Redis):** ZSET `presence:view:{clientId}` va `presence:type:{clientId}`, a'zo `userId:socketId`, ball = tugash vaqti. Ko'rish uchun TTL 45 s, yozish uchun 6 s. Kalitning o'zi 60 s TTL bilan. Socket uzilsa uning hamma yozuvlari o'chiriladi.

2.14.3. **Server'dan hodisa:** `presence.changed { clientId, viewers: [{ userId, name, expiresAt }], typers: [{ userId, name, expiresAt }] }`. Faqat to'plam o'zgarganda yuboriladi, `userId` bo'yicha birlashtirilib, o'zi chiqarib tashlanadi. Qabul qiluvchilar:
- `conv:{clientId}` — chat tagidagi «✍️ Ism hozir shu mijozga yozyapti — ikkalangiz yozmang» / «👀 Ism ham shu mijozni ochgan» chizig'i;
- suhbat qatorini ko'ra oladiganlar (2.17.2 dagi xonalar) — ro'yxatdagi «👀 Ism» / «✍️ Ism» belgisi.

Frontend har yozuvni `expiresAt` o'tgach o'zi yashiradi. Shuning uchun server'da tozalovchi taymer kerak emas.

2.14.4. Mijozning «yozyapti…» belgisi **yo'q** va mijozga «xodim yozmoqda» belgisi yuborilmaydi (manba 3.12).

## 2.15. AI, avtojavob va ovoz→matn — ulanish nuqtalari

Amalga oshirish 6-modul (qoidalar) va 9-modulda (provayder). 2-modul faqat quyidagilarni beradi.

2.15.1. **Suhbat oynasidagi AI tugmalari (✨ 📝 🔎):**
```ts
interface MessageAssistant {
  suggestReply(i: { clientId; userId; hint?: string; targetKey?: string }): Promise<{ text: string }>;
  summarize(i: { clientId; userId }): Promise<{ text: string; pendingTranscriptions?: number }>;
  extractClientData(i: { clientId; userId }): Promise<{ applied: Record<string, unknown> }>;
}
registerMessageAssistant(impl: MessageAssistant): void
```
Yo'llar (`ai.use` ruxsati bilan, S.5.2; standart hamma CRM rollarida): `POST /api/v1/conversations/:clientId/ai/suggest` (`{ hint?, targetKey? }`), `…/ai/summarize`, `…/ai/extract`. Assistent ulanmagan bo'lsa → `409 AI_NOT_CONNECTED`. `compose.ai.available` tugmalarni ko'rsatish uchun. AI **hech narsani o'zi yubormaydi**: taklif yozish maydoniga qo'yiladi (manba 5.1). Soatlik limitlar (manba 01-2.4) implementatsiya ichida.

2.15.2. **AI uchun kontekst:** `getConversationContext(clientId, { limit = 30, includeNotes = false })` → oxirgi xabarlar. `ADMIN_NOTE` va `HIDE` siyosati bilan o'chirilgan xabarlar kirmaydi. Fayllar `File.meta` bilan keladi, masalan «chek tasdiqlangan / tasdiqlanmagan» (manba 5.2). Ovozli xabar va qo'ng'iroqlarning tayyor matni (`MessageTranscript`) ham kiradi.

2.15.3. **Avtojavob, avtoxabar, yakuniy xabar** (6-modul): `message.received` hodisasini tinglaydi, shartlarni o'zi tekshiradi va `sendSystemMessage({ authorType: 'AI' | 'AUTO' })` (2.7.7) bilan yuboradi. 2-modulda bu qoidalar uchun hech qanday mantiq yo'q.

2.15.4. **Ovoz → matn:**
```ts
interface Transcriber { request(i: { messageId; userId: string | null; manual: boolean }): Promise<void> }  // asinxron
registerTranscriber(impl: Transcriber): void
setMessageTranscript(messageId, { status: 'PENDING' | 'DONE' | 'FAILED'; text?; analysis?; error? }): Promise<void>
```
- `POST /api/v1/messages/:id/transcribe` — `stt.transcribe` ruxsati bilan (S.5.2). Bu **yagona** transkripsiya yo'li: qo'ng'iroq uchun ham shu yo'l, uning `CALL` xabari bo'yicha (9-modul `/stt/transcribe` olib tashlangan, S.10, 31-qaror). Faqat `VOICE`, `AUDIO` va yozuvi bor `CALL` uchun, aks holda `400 MESSAGE_NOT_TRANSCRIBABLE`. Transcriber yo'q → `409 TRANSCRIBER_NOT_CONNECTED`.
- Natija jadvali `MessageTranscript` (1:1): `messageId`, `status`, `text?`, `analysis?`, `provider?`, `error?` (`BALANCE` | `KEY_INVALID` | `NO_PERMISSION` | `AUDIO_NOT_FOUND` | `NO_SPEECH`), `updatedAt`. Har yangilanishda `message.updated` socket hodisasi. UI «📝 Matni» va «🤖 AI tahlil»ni ko'rsatadi.

## 2.16. Boshqa modullar bilan ulanish

### 2.16.1. Mijozlarni birlashtirish hook'i
2-modul `registerClientMergeHook(key, fn)` (1.15.2, S.2.3) bilan ro'yxatdan o'tadi. Hook birlashtirish tranzaksiyasi ichida bajariladi:
1. `Message.clientId`: ikkinchi → asosiy. Yopilgan (`MERGED`) murojaat xabarlarining `dealId`si qolgan faol murojaatga o'tadi (`ctx.dealMoves`: `Array<{ fromDealId, toDealId }>`, S.2.3).
2. `File.clientId`, `Intervention.clientId` (noyoblik to'qnashsa `messageCount` qo'shiladi va ikkinchi qator o'chiriladi), `MessageDraft` (2.13.5).
3. `Conversation`: ikkinchisining qatori o'chiriladi, asosiysi `recomputeConversation` bilan qayta hisoblanadi (`unreadCount` = ikkalasining yig'indisi, `lastReadAt` = asosiyniki).
4. Commit'dan keyin: `conversation.removed { clientId: secondaryId, mergedInto }` va `conversation.updated` socket hodisalari.

### 2.16.2. Tizim yozuvlari — `saveSystemMessage()`
```ts
saveSystemMessage({
  clientId, dealId?, type: 'EVENT' | 'NOTE' | 'ADMIN_NOTE',
  code?: string, params?: object, text?: string,
  direction?: 'INTERNAL' | 'IN',     // IN — faqat mijoz harakati (forma, Lead Ads)
  channel?: Channel, authorType?: 'SYSTEM' | 'USER' | 'AI', userId?, fileId?,
  idempotencyKey?: string
}, opts?: { tx?: Tx }) → Message
```
2-modulning o'zi tinglaydigan hodisalar va yozadigan qatorlari:
| Hodisa | Chatga yozuv |
|---|---|
| `form.submitted` (1.11.3) | `EVENT FORM_SUBMITTED`, `IN`, `channel FORM`, `CLIENT`: «📝 Yangi ariza: manba» + hamma maydonlar. Matn hodisa payloadidagi `fields` va `leadSourceName` dan olinadi (`params.fields`, `params.leadSourceName`). Kalit `form:{submissionId}` |
| `complaint.created` (1.12.1) | `EVENT COMPLAINT_CREATED`, `INTERNAL`. Kalit `complaint:{id}` |
| `product_request.created` | `EVENT PRODUCT_REQUEST_CREATED`: «🔎 Mahsulot so'rovi: …» (manba 02-6.11). Kalit `product_request:{id}` |
| `client.segment_moved` (1.14.5) | `NOTE`, `SYSTEM`: «🏬 Optom bo'limiga o'tkazildi (kim)» / «🛒 Dona bo'limiga qaytarildi» |
| `task.completed` (3-modul; faqat `closedByType = USER`) | `NOTE`, `SYSTEM`: «✓ Vazifa: natija» (`result`, `comment`) |
| `invoice.paid`, `invoice.refunded` (4-modul) | `EVENT`, `INTERNAL`: to'lov / qaytarish qatori (`provider`, `amountUzs`) |
| `receipt.confirmed` (4-modul) | Chatga yozuv emas: mijozga `sendSystemMessage({ authorType: 'AUTO', purpose: 'RECEIPT_CONFIRMED', text: payments.receiptConfirmedText })` (2.7.7) |

Boshqa modullar yozadiganlar: vazifa natijasi (3), qo'ng'iroq qatorlari, «Telegram'da topilmadi — SMS yuborildi», forma SMS holati, chek (9 va 6). Hodisa kodlari ro'yxati `packages/shared`da turadi, matnni frontend kod bo'yicha tarjima qiladi.

**Qo'ng'iroq yozuvi** (telefoniya, 9-modul): `upsertCallMessage({ callId, accountId, clientId, dealId?, direction, result, durationSec?, userId?, recordingFileId?, at })`. `MessageExternalRef (accountId, callId)` bo'yicha yangilanadi: avval «jiringlayapti», keyin natija, keyin yozuv fayli.

### 2.16.3. 2-modul beradigan servislar (jamlanma)
Kanonik nom va imzolar S.3.3 da; bu yerda qisqacha. Hamma yozuvchi servis oxirgi argument sifatida `opts?: { tx?: Tx }` oladi (S.1.4).
| Servis | Kim ishlatadi |
|---|---|
| `registerChannelAdapter(adapter)` | 9 |
| `processInboundEvent(accountId, event, opts) → { messageId?, clientId?, isNewClient?, duplicate }` — `message`, `status`, `readUpTo`, `edited`, `deleted` turlari (eski `updateMessageStatus` va boshqa `apply*` shu servis ichida) | 9 (inbound worker) |
| `sendSystemMessage({ clientId, authorType, purpose, target?, allowedChannels?, windowSafetyHours?, text?, fileId?, payload?, idempotencyKey }, opts) → { status: 'QUEUED', message } \| { status: 'SKIPPED', reason }` (2.7.7) | 3, 4, 6, 8, 9 |
| `sendMessageAsUser({ actor, clientId, text, fileIds?, target?, idempotencyKey }, opts) → { sent: true, messages } \| { sent: false, reason }` (2.7.7) | 4 |
| `canSendToClient(clientId, { channels? }) → { canSend, reason? }` | 4 |
| `isChannelConnected(channel, segment?) → boolean` | 6 |
| `saveSystemMessage` (2.16.2) | 3, 4, 6, 8, 9 |
| `upsertCallMessage({ callId, accountId, clientId, dealId?, direction, result, durationSec?, userId?, recordingFileId?, at }, opts)` | 9 |
| `markConversationReplied({ clientId, userId, via: 'MESSAGE' \| 'CALL', at }, opts)` | 9 (telefoniya) |
| `checkIntervention`, `recordIntervention` (2.8.8) | 9 (telefoniya) |
| `getConversationSummaries(clientIds) → Map` | 7 (1-modul ishlatmaydi: doska ma'lumoti `Client.lastInbound*` dan, S.10, 27-qaror) |
| `getConversationState(clientIds: string[]) → Map<clientId, { lastInboundAt, lastInboundByChannel, lastHumanOutboundAt, lastAiOutboundAt, lastOutbound, lastMessageDirection }>` (ommaviy; nom 2-modulda qoladi, S.10, 48-qaror) | 6 |
| `listAwaitingReply({ segment, ownerId?, olderThan?, newerThan?, limit, cursor? })` — oxirgi xabari `IN` bo'lgan suhbatlar | 6 (15 daqiqa, 30 daqiqa nazorati), 9 |
| `getConversationContext(clientId, { limit = 30, includeNotes = false })` | 6, 9 (AI) |
| `findClientsByPhoneInMessages(phoneKey, since, channels) → clientId[]` | 9 |
| `listInboundForPenalty({ ownerIds, from, to }) → { messageId, clientId, clientName, ownerIdAtReceive, receivedAt, firstReplyAt }[]` | 5 |
| `getUnreadConversationsCount(actor) → number` | 3 (`conversationsUnread` badge'i; 2-modul `registerBadgeProvider` chaqirmaydi) |
| `registerMessageAssistant`, `registerTranscriber`, `setMessageTranscript` (2.15) | 9 |
| `registerTemplateVariable`, `registerInboxSearchResolver` | 4, 9 |
| `files`: `createFileFromStream`, `getFile`, `openFileStream`, `attachFile`, `setFileMeta`, `signFileUrl`, `publicFileUrl`, `deleteFile` (2.11.1, S.2.4) | 4, 6, 8, 9 |

### 2.16.4. Boshqa modullardan kutiladi
| Modul | Kutilgan narsa |
|---|---|
| 0 (`domainEvents`) | Sinxron tinglovchilar emit qiluvchining tranzaksiyasini (`{ tx }`) oladi; asinxronlar commit'dan keyin ishlaydi (A.1.8) |
| 1 | `ingestLead(input, { tx })` (S.3.2) tashqi tranzaksiyani qabul qiladi va `inbound: boolean` parametriga ega (`false` bo'lsa 1.8 ning 4-qadami — `needsReply`, `lastInboundAt` — bajarilmaydi; echo uchun) |
| 1 | `ingestLead` 4-qadamda va `touchClientMessageTimes` (`lastInboundAt` bilan) `Deal.lastActivityAt`ni ham yangilaydi (1.6.2; 2-modul unga yozmaydi) |
| 1 | Servislar: `clearNeedsReply(clientId, { tx })` (hamma murojaat), `markNeedsReply(clientId, { tx })` (1.7.7), `touchClientMessageTimes(clientId, { lastInboundAt?, lastOutboundAt?, lastMessageAt, lastInboundPreview?, lastInboundChannel? }, { tx })` (`Client.lastInboundPreview`, `lastInboundChannel`, `lastOutboundAt`, `lastMessageAt`, 1.4.1) |
| 1 | `claimOnFirstReply(clientId, userId, { tx })` → `{ result: 'CLAIMED' \| 'NOT_CLAIMED' \| 'TAKEN', ownerId, ownerName }` |
| 1 | Merge hook konteksti `{ tx, primaryId, secondaryId, dealMoves: Array<{ fromDealId, toDealId }>, actor }` (S.2.3) |
| 1 | `product_request.created { productRequestId, clientId, dealId?, text, createdById }` hodisasi (1.16.2 jadvalida yo'q); `complaint.created { complaintId, clientId, orderId?, text, createdById }` hodisasi jadvalga qo'shiladi (S.4.1) |
| 1 | `addAddress(clientId, { lat, lng, label? }, { tx }) → { added }` (1.4.5) |
| 3 | 3-modul 2-modul hodisalarini (`message.received`, `message.failed`, `message.note_created`, `intervention.created`, `conversation.replied`) tinglab bildirishnomani o'zi yaratadi; `conversationsUnread` badge'ini 3 o'zi `getUnreadConversationsCount` bilan ro'yxatdan o'tkazadi |
| 6, 9 | 2.15 dagi interfeyslarni amalga oshirish; 9 — haqiqiy kanal adapterlari |

## 2.17. Hodisalar

### 2.17.1. Domen hodisalari (`domainEvents`)
Payload va tinglovchilar S.4.1 bo'yicha (hammasi asinxron). Nomlash: `modul.hodisa` (S.1.6).
| Hodisa | Payload | Kim tinglaydi |
|---|---|---|
| `message.received` | `{ messageId, clientId, dealId, segment, channel, accountId, identityId, type, kind: 'MESSAGE' \| 'COMMENT' \| 'FORM', textPreview, occurredAt, ownerIdAtReceive, isNewClient, isNewDeal }`. `CALL` turi uchun chiqmaydi | 3 («Yangi xabar» `NEW_MESSAGE`), 6 (proyeksiya va qoidalar: avtojavob, AI ma'lumot ajratish, 15 daqiqa), 7, 9 (chek o'qish, Lead Ads teskari birlashtirish) |
| `message.sent` | `{ messageId, clientId, dealId, segment, authorType, userId?, channel, accountId, purpose?, at }` (birinchi `SENT`; telefondan yozilgan `EXTERNAL` echo ham) | 3 (avto-vazifani yopish: `USER`, `EXTERNAL`), 5 (faollik: `USER`), 6 (proyeksiya, avtoxabar taymerlari), 7 |
| `message.failed` | `{ messageId, clientId, userId?, authorType, channel, accountId, reason, purpose?, idempotencyKey? }` | 3 («Xabar yuborilmadi», `USER` bo'lsa), 6, 9 (Telegram topilmasa → SMS) |
| `message.note_created` | `{ messageId, clientId, authorId, mentions, isAdminNote }` | 3 (`@` eslatma, `MENTION`) |
| `conversation.replied` | `{ clientId, dealId, userId, via: 'MESSAGE' \| 'CALL', at }` | 3 (bildirishnomalarni o'qilgan qilish, javob vazifasini yopish), 6 (proyeksiya va taymerlarni qayta boshlash) |
| `intervention.created` | `{ interventionId, userId, ownerId, clientId, kind, reasonCode }` | 3 (`STAFF_INTERVENED`, mas'ulga bildirishnoma) |

- `message.created` **domen hodisasi emas**, u faqat socket hodisasi (2.17.2). Ichki izoh (`NOTE`) `message.received`/`message.sent` chiqarmaydi.
- `message.sent` mijozga yuborilgan xodim xabari bilan birga telefondan yozilgan `EXTERNAL` echo uchun ham chiqadi.

### 2.17.2. Socket hodisalari (A.9)
| Hodisa | Xona | Payload |
|---|---|---|
| `message.created` | `conv:{clientId}` (`ADMIN_NOTE` → faqat `convadm:{clientId}`) | To'liq xabar DTO |
| `message.updated` | xuddi shunday | `{ clientId, messageId, changes }` (holat, fayl tayyor, tahrir, o'chirish, transkript, ★) |
| `conversation.updated` | Qatorni ko'ra oladiganlar: mas'ul bo'lsa `user:{ownerId}`, mas'ulsiz bo'lsa `segment:{segment}`; doim `admins`. Mas'ul almashsa, eski mas'ulga ham | Qator (2.5.2) + `previousOwnerId` |
| `conversation.removed` | xuddi shunday | `{ clientId, mergedInto? }` (savat, birlashtirish) |
| `presence.changed` | 2.14.3 | |

Frontend `conversation.updated` dagi `ownerId` va `segment`ga qarab qatorni o'z ro'yxatida qoldiradi yoki olib tashlaydi. Signal va ovoz shu hodisadan (`lastMessage.direction = IN`) chiqadi. Shuning uchun xodim faqat o'zi ko'ra oladigan mijozlar haqida signal oladi (manba 1.6).

## 2.18. API yo'llari (jamlanma)

«CRM» — kirgan va `ADMIN`, `OPERATOR` yoki `WHOLESALE_MANAGER` rolidagi xodim.
| Metod va yo'l | Ruxsat | Javob |
|---|---|---|
| `GET /api/v1/conversations` | CRM (2.5.1) | 200 |
| `GET /api/v1/conversations/counts` | CRM | 200 |
| `GET /api/v1/conversations/:clientId` | CRM | 200 / 404 |
| `GET /api/v1/conversations/:clientId/messages` | CRM | 200 |
| `GET /api/v1/conversations/:clientId/messages/search` | CRM | 200 |
| `POST /api/v1/conversations/:clientId/messages` | CRM; `ADMIN_NOTE` uchun `messages.adminNotes` | 201 / 200 (takror) / 400 / 409 |
| `POST /api/v1/conversations/:clientId/read` | CRM | 204 |
| `POST /api/v1/conversations/:clientId/unread` | CRM | 204 |
| `GET/PUT/DELETE /api/v1/conversations/:clientId/draft` | CRM (o'ziniki) | 200 / 204 |
| `POST /api/v1/conversations/:clientId/ai/suggest\|summarize\|extract` | `ai.use` | 200 / 409 |
| `POST /api/v1/messages/:id/resend` | CRM | 200 / 409 |
| `POST /api/v1/messages/:id/forward` | CRM | 201 / 409 |
| `PUT/DELETE /api/v1/messages/:id/star` | CRM | 204 |
| `POST /api/v1/messages/:id/transcribe` | `stt.transcribe` | 202 / 400 / 409 |
| `POST /api/v1/files` | CRM | 201 / 400 / 413 |
| `GET /api/v1/files/:id/content?t=` | imzolangan havola + ochiq sessiya | 200 / 206 / 302 / 403 |
| `GET /api/v1/templates` | CRM | 200 |
| `POST /api/v1/templates`, `PATCH/DELETE /api/v1/templates/:id`, `PUT /api/v1/templates/order` | `templates.manage` | 201 / 200 / 204 / 409 |
| `POST /api/v1/templates/:id/render` | CRM | 200 |
| `GET /api/v1/interventions` | `interventions.read` | 200 |
| `POST /api/v1/interventions/:id/reason` | CRM (o'z yozuvi) | 200 / 400 |
| `GET /api/v1/channel-accounts` | `settings.manage` | 200 |
| `POST /api/v1/channel-accounts`, `PATCH/DELETE /api/v1/channel-accounts/:id` | `settings.manage` | 201 / 200 / 204 |
| `GET /api/v1/channel-accounts/:id/stickers` | CRM | 200 |
| `GET /api/public/files/:id?v=preview` | ochiq, tokensiz (faqat `PUBLIC` fayl, 2.11.6) | 200 / 404 |
| `POST /api/v1/test-channel/inbound\|status\|read-up-to\|edit\|delete`, `GET /api/v1/test-channel/outbox` | `channels.simulate` + `TEST_CHANNEL_ENABLED` | 200 / 204 / 404 |

## 2.19. Yangi ruxsatlar (0.3 jadvaliga qo'shiladi)
| Kalit | ADMIN | OPERATOR | WHOLESALE_MANAGER | Izoh |
|---|---|---|---|---|
| `interventions.read` | ✓ | — | — | Aralashuvlar jurnali (manba 01-4.8) |
| `channels.simulate` | ✓ | — | — | TEST kanalida kiruvchi xabar va holatni simulyatsiya qilish |

`messages.adminNotes`, `messages.writeOthersNoReason`, `templates.manage` S.5.2 yagona jadvalida (13-shartnomalar.md). Kanal akkauntlarini boshqarish 1-moduldagi kabi `settings.manage` bilan. Optom uchun sabab istisnosi ruxsat bilan emas, segment sozlamasi bilan beriladi (2.8.1).

## 2.20. Sozlamalar registriga qo'shiladi
| Kalit | Scope | Public | Standart | Sxema |
|---|---|---|---|---|
| `messages.interventionReasonRequired` | segment | — | `RETAIL: true`, `WHOLESALE: false` | bool |
| `messages.interventionReasons` | GLOBAL | ✓ | 2.8.4 dagi 6 ta | `[{ code: ^[A-Z_]{2,32}$, nameUz 1–100, nameRu 0–100, requiresComment }]`, 1–20 ta, `code` takrorsiz |
| `messages.outboundRetries` | GLOBAL | — | `3` | 0–10 |
| `messages.uncertainAfterSeconds` | GLOBAL | ✓ | `180` | 30–3600 |
| `messages.savedLocations` | GLOBAL | ✓ | `[]` | `[{ label 1–100, lat, lng }]`, ≤ 50. Lokatsiya oynasidagi «saqlangan joylar» (do'konlar) |
| `files.maxUploadBytes` | GLOBAL | ✓ | `8388608` (8 MB) | 1 MB – 100 MB |

`.env`ga qo'shiladi (Zod bilan tekshiriladi, A.6): `STORAGE_DRIVER` (`local` \| `s3`), `FILES_DIR` (`STORAGE_LOCAL_DIR` o'rniga), `S3_*`, `FILE_URL_SECRET` (≥ 32 bayt), `TEST_CHANNEL_ENABLED` (S.7). `STORAGE_DRIVER`, `FILES_DIR`, `S3_*` egasi 0-modul (`lib/storage`), `FILE_URL_SECRET` va `TEST_CHANNEL_ENABLED` egasi 2-modul.

## 2.21. Prisma sxema

```prisma
enum MessageDirection { IN OUT INTERNAL }
enum MessageType { TEXT IMAGE VIDEO AUDIO VOICE FILE STICKER LOCATION CONTACT CALL EVENT NOTE ADMIN_NOTE }
enum MessageAuthorType { USER CLIENT AI AUTO SYSTEM EXTERNAL }
enum MessageStatus { QUEUED SENT DELIVERED READ FAILED }
enum ComposeMode { MESSAGE NOTE ADMIN_NOTE }
enum FileKind { IMAGE VIDEO AUDIO VOICE FILE STICKER }
enum FileStatus { PENDING READY FAILED }
enum FilePurpose { CHAT_UPLOAD INBOUND_MEDIA CALL_RECORDING AUTO_MESSAGE PRICE_LIST SHOP_BANNER APK SYSTEM }
enum FileVisibility { PRIVATE PUBLIC }
enum InterventionKind { MESSAGE CALL }
enum TranscriptStatus { PENDING DONE FAILED }

model Conversation {
  clientId              String             @id @db.Uuid
  segment               Segment
  ownerId               String?            @db.Uuid
  isDeleted             Boolean            @default(false)
  activeDealId          String?            @db.Uuid
  activeDealStatus      DealStatus?
  needsReply            Boolean            @default(false)
  unreadCount           Int                @default(0)
  lastReadAt            DateTime?          @db.Timestamptz
  lastReadById          String?            @db.Uuid
  channels              Channel[]
  lastMessageId         String             @db.Uuid
  lastMessageAt         DateTime           @db.Timestamptz
  lastMessageType       MessageType
  lastMessagePreview    String             @default("")
  lastMessageDirection  MessageDirection
  lastMessageAuthorType MessageAuthorType
  lastMessageChannel    Channel?
  lastMessageStatus     MessageStatus?
  lastInboundAt         DateTime?          @db.Timestamptz
  lastInboundPreview    String?
  lastInboundChannel    Channel?
  createdAt             DateTime           @default(now()) @db.Timestamptz
  updatedAt             DateTime           @updatedAt @db.Timestamptz
  // Qisman indekslar (2.5.6), GIN(channels) va Client/Deal triggerlari (2.4.4) — migratsiyada SQL
}

model Message {
  id               String             @id @default(uuid(7)) @db.Uuid
  clientId         String             @db.Uuid
  dealId           String?            @db.Uuid
  segment          Segment
  direction        MessageDirection
  type             MessageType
  authorType       MessageAuthorType
  userId           String?            @db.Uuid
  channel          Channel?
  channelAccountId String?            @db.Uuid
  identityId       String?            @db.Uuid
  address          String?
  text             String?
  originalText     String?
  payload          Json               @default("{}")
  fileId           String?            @db.Uuid
  file             File?              @relation(fields: [fileId], references: [id])
  replyToId        String?            @db.Uuid
  forwardedFromId  String?            @db.Uuid
  batchId          String?            @db.Uuid
  mentions         String[]           @db.Uuid
  status           MessageStatus?
  failReason       String?
  failDetail       String?
  attempts         Int                @default(0)
  idempotencyKey   String?            @unique
  templateId       String?            @db.Uuid
  interventionId   String?            @db.Uuid
  ownerIdAtReceive String?            @db.Uuid   // faqat IN: kelgan paytdagi Client.ownerId
  purpose          String?                       // sendSystemMessage purpose (2.3.1)
  ownerIdAtSend    String?            @db.Uuid
  starredAt        DateTime?          @db.Timestamptz
  starredById      String?            @db.Uuid
  occurredAt       DateTime           @db.Timestamptz
  sentAt           DateTime?          @db.Timestamptz
  deliveredAt      DateTime?          @db.Timestamptz
  readAt           DateTime?          @db.Timestamptz
  failedAt         DateTime?          @db.Timestamptz
  editedAt         DateTime?          @db.Timestamptz
  clientDeletedAt  DateTime?          @db.Timestamptz
  createdAt        DateTime           @default(now()) @db.Timestamptz
  externalRefs     MessageExternalRef[]
  transcript       MessageTranscript?
  @@index([clientId, occurredAt(sort: Desc), id(sort: Desc)])
  @@index([identityId, direction, occurredAt(sort: Desc)])
  @@index([dealId])
  @@index([batchId])
  @@index([userId, createdAt(sort: Desc)])
  // (ownerIdAtReceive, createdAt) WHERE direction = 'IN' — 5-modul jarimasi; createdAt BRIN — 7-modul hisobotlari;
  // (status, createdAt) WHERE status = 'QUEUED' — tiqilganlarni topish; (clientId, starredAt) WHERE starredAt IS NOT NULL — migratsiyada SQL
}

model MessageExternalRef {
  id               String   @id @default(uuid(7)) @db.Uuid
  messageId        String   @db.Uuid
  message          Message  @relation(fields: [messageId], references: [id], onDelete: Cascade)
  channelAccountId String   @db.Uuid
  externalId       String
  part             Int      @default(0)
  createdAt        DateTime @default(now()) @db.Timestamptz
  @@unique([channelAccountId, externalId])
  @@index([messageId])
}

model MessageTranscript {
  messageId String           @id @db.Uuid
  message   Message          @relation(fields: [messageId], references: [id], onDelete: Cascade)
  status    TranscriptStatus
  text      String?
  analysis  String?
  provider  String?
  error     String?
  updatedAt DateTime         @updatedAt @db.Timestamptz
}

model File {
  id           String     @id @default(uuid(7)) @db.Uuid
  storageKey   String
  previewKey   String?
  originalName String
  mime         String
  sizeBytes    BigInt
  sha256       String
  kind         FileKind
  width        Int?
  height       Int?
  durationSec  Int?
  status       FileStatus @default(READY)
  purpose      FilePurpose
  visibility   FileVisibility @default(PRIVATE)
  ownerType    String?
  ownerId      String?    @db.Uuid
  clientId     String?    @db.Uuid
  uploadedById String?    @db.Uuid
  meta         Json       @default("{}")
  createdAt    DateTime   @default(now()) @db.Timestamptz
  deletedAt    DateTime?  @db.Timestamptz
  messages     Message[]
  @@index([clientId, createdAt(sort: Desc)])
  @@index([status, createdAt])
  @@index([ownerType, ownerId])
}

model MessageDraft {
  userId    String      @db.Uuid
  clientId  String      @db.Uuid
  mode      ComposeMode @default(MESSAGE)
  text      String      @default("")
  replyToId String?     @db.Uuid
  fileIds   String[]    @db.Uuid
  targetKey String?
  updatedAt DateTime    @updatedAt @db.Timestamptz
  @@id([userId, clientId])
  @@index([clientId])
}

model MessageTemplate {
  id          String    @id @default(uuid(7)) @db.Uuid
  segment     Segment?
  command     String
  name        String
  textUz      String    @default("")
  textRu      String    @default("")
  channels    Channel[]
  position    Int       @default(0)
  createdById String?   @db.Uuid
  createdAt   DateTime  @default(now()) @db.Timestamptz
  updatedAt   DateTime  @updatedAt @db.Timestamptz
  version     Int       @default(0)
  @@index([segment, position])
  @@index([command])
}

model Intervention {
  id              String           @id @default(uuid(7)) @db.Uuid
  userId          String           @db.Uuid
  clientId        String           @db.Uuid
  ownerId         String           @db.Uuid
  kind            InterventionKind
  localDate       DateTime         @db.Date
  reasonCode      String?
  comment         String?
  reasonGivenAt   DateTime?        @db.Timestamptz
  firstMessageId  String?          @db.Uuid
  firstText       String?
  messageCount    Int              @default(0)
  callId          String?
  callDurationSec Int?
  createdAt       DateTime         @default(now()) @db.Timestamptz
  @@unique([userId, clientId, ownerId, localDate, kind])
  @@index([createdAt(sort: Desc)])
  @@index([ownerId, createdAt(sort: Desc)])
  @@index([userId, createdAt(sort: Desc)])
  @@index([clientId, createdAt(sort: Desc)])
}

model ChannelAccount {
  id                String               @id @default(uuid(7)) @db.Uuid
  channel           Channel
  name              String
  externalAccountId String?
  leadSourceId      String?              @db.Uuid
  isDefault         Boolean              @default(false)
  isActive          Boolean              @default(true)
  integrationId     String?              @unique @db.Uuid   // 9-modul Integration (FOREIGN KEY migratsiyada)
  config            Json                 @default("{}")
  lastEventAt       DateTime?            @db.Timestamptz
  createdAt         DateTime             @default(now()) @db.Timestamptz
  updatedAt         DateTime             @updatedAt @db.Timestamptz
  deletedAt         DateTime?            @db.Timestamptz
  @@index([channel, isActive])
  // (channel, externalAccountId) noyob WHERE deletedAt IS NULL — migratsiyada SQL
}
```

> Modullar orasidagi tashqi kalitlar (`Message.clientId → Client`, `Conversation.clientId → Client`, `Message.userId → User`) bazada `FOREIGN KEY` sifatida migratsiyada qo'yiladi (`ON DELETE RESTRICT`; mijozlar faqat yumshoq o'chiriladi). Prisma'da relation yozilmaydi, chunki modul sxemalari alohida fayllarda saqlanadi.

## 2.22. Xato kodlari (2-modul)
`MESSAGE_NOT_FOUND`, `MESSAGE_EMPTY`, `MESSAGE_TEXT_TOO_LONG`, `MESSAGE_CONTENT_UNSUPPORTED`, `MESSAGE_CHANNEL_UNAVAILABLE`, `MESSAGE_TARGET_INVALID`, `MESSAGE_CLIENT_TAKEN`, `MESSAGE_REASON_REQUIRED`, `MESSAGE_REASON_INVALID`, `MESSAGE_MENTION_INVALID`, `MESSAGE_REPLY_INVALID`, `MESSAGE_NOT_RESENDABLE`, `MESSAGE_NOT_FORWARDABLE`, `MESSAGE_NOT_TRANSCRIBABLE`, `FILE_NOT_FOUND`, `FILE_TOO_LARGE`, `FILE_TYPE_FORBIDDEN`, `FILE_NOT_READY`, `FILE_URL_INVALID`, `TEMPLATE_NOT_FOUND`, `TEMPLATE_COMMAND_TAKEN`, `TEMPLATE_TEXT_REQUIRED`, `INTERVENTION_NOT_FOUND`, `CHANNEL_ACCOUNT_NOT_FOUND`, `CHANNEL_ADAPTER_MISSING`, `AI_NOT_CONNECTED`, `TRANSCRIBER_NOT_CONNECTED`.
Mijoz topilmasa 1-modulning `CLIENT_NOT_FOUND` kodi ishlatiladi. `WEBHOOK_SIGNATURE_INVALID` 9-modulga o'tdi (`INTEGRATION_*` kodlari, S.10, 3-qaror). Yuborish xatosi sabablari (`failReason`) HTTP xatosi emas, ular 2.3.5 da.

## 2.23. Qabul qilish mezonlari (testlar)

Hamma testlar TEST adapter va simulyatsiya yo'llari bilan, haqiqiy kanalsiz bajariladi.

**Kiruvchi oqim**
- [ ] Yangi `externalId`dan simulyatsiya → yangi mijoz, `UNSORTED` murojaat, `IN` xabar, `Conversation` qatori (`needsReply = true`, `unreadCount = 1`)
- [ ] Bir xil hodisa 5 marta (bir xil `externalId`) `processInboundEvent` ga → bitta xabar, qolganlari `duplicate: true`
- [ ] Bitta yangi profildan parallel 10 ta xabar → 1 mijoz, 1 faol murojaat, 10 xabar, `unreadCount = 10`
- [ ] `LOCATION` kiruvchi → `addAddress` chaqiriladi; 40 m ichidagi ikkinchi lokatsiya manzil qo'shmaydi
- [ ] Media kiruvchi → avval `PENDING`, keyin `READY` va `message.updated`; `fetchMedia` 5 marta xato berib 6-chisida muvaffaqiyatli bo'lsa → `READY`
- [ ] Echo (`echo: true`) → `EXTERNAL`, `needsReply` o'chadi; `platformAuto: true` → `AUTO`, `needsReply` o'chmaydi
- [ ] Mijoz tahriri → `originalText` saqlanadi, `editedAt`; o'chirish `HIDE` siyosatida → API `text = null`, `clientDeleted = true`, AI kontekstida yo'q
- [ ] Mijoz yozgach, shu profilga oldin ketgan `SENT` xabarlar `READ` bo'ladi; boshqa kanaldagilar o'zgarmaydi
- [ ] Kechikib kelgan eski xabar (`at` o'tmishda) suhbatning `lastMessage`ini bosib ketmaydi

**Yuborish**
- [ ] Matn yuborish → `QUEUED` → `SENT`; `needsReply = false`, `unreadCount = 0`, `conversation.replied` bitta marta
- [ ] Bir xil `clientMessageId` bilan qayta so'rov → yangi xabar yo'q, `200` va o'sha xabar
- [ ] Matn + 3 fayl → 4 ta xabar, bitta `batchId`, adapterga tartib bilan yetadi; caption qo'llansa 3 ta xabar
- [ ] Mas'ulsiz mijozga operator yozadi → mas'ul bo'ladi, `UNSORTED` → `OPEN`; parallel ikkinchi operator → `409 MESSAGE_CLIENT_TAKEN` (ism bilan), xabari bazada yo'q va adapterga yetmagan
- [ ] `expectedOwnerId = null`, lekin mijoz allaqachon boshqasiniki → `409 MESSAGE_CLIENT_TAKEN`
- [ ] Admin mas'ulsiz mijozga yozadi → mas'ul bo'lmaydi; optom menejer → murojaat `OPEN`, mas'ul bo'lmaydi (1.9.3)
- [ ] `FAIL_TIMES { n: 2 }` → 3-urinishda `SENT`, `attempts = 3`; `FAIL_TIMES { n: 10 }` → 4 urinishdan keyin `FAILED NETWORK_ERROR`, `message.failed` bitta marta
- [ ] Retryable bo'lmagan xato → qayta urinishsiz darhol `FAILED`; `needsReply` `true` bo'lib qoladi
- [ ] `FAILED` xabarni «Qayta yuborish» → `SENT`; `SENT` xabarni qayta yuborish → `409`
- [ ] Worker yuborish paytida o'ldirilsa, xabar 2 daqiqa ichida qayta navbatga tushadi va bir marta ketadi
- [ ] Oyna: oxirgi kiruvchi 25 soat oldin → xodim xabari `humanAgent = true` bilan ketadi; `AI` xabari `FAILED WINDOW_EXPIRED`; 8 kun oldin → xodim xabari ham `FAILED WINDOW_EXPIRED`
- [ ] `supports.location = false` bo'lgan akkauntga lokatsiya → `400 MESSAGE_CONTENT_UNSUPPORTED`, xabar saqlanmaydi
- [ ] `sendSystemMessage(AUTO)` bloklangan mijozga → `{ status: 'SKIPPED', reason: 'CLIENT_BLOCKED' }`; bir xil `idempotencyKey` bilan ikki chaqiruv → bitta xabar
- [ ] Ichki izoh mijozga hech qachon ketmaydi (TEST outbox bo'sh), `needsReply` va `lastMessage` o'zgarmaydi
- [ ] Operator `ADMIN_NOTE` yozsa → `403`; admin izohi operatorning tarix, qidiruv va socket'ida yo'q
- [ ] `mentions`da faol bo'lmagan xodim → `400`; to'g'ri bo'lsa `message.note_created` belgilanganlar bilan

**Sabab qoidasi**
- [ ] Operator boshqa operatorning dona mijoziga sababsiz yozadi → `409 MESSAGE_REASON_REQUIRED`; sabab bilan → yuboriladi, `Intervention` va chatda hodisa qatori, `intervention.created`, xabarda `ownerIdAtSend`
- [ ] Shu kuni ikkinchi xabar sababsiz o'tadi, `messageCount = 2`; ertasi kuni (kompaniya vaqt zonasida) yana so'raladi
- [ ] Optom segmentida menejer va hamma segmentlarda admin uchun sabab so'ralmaydi, jurnalga yozilmaydi
- [ ] `OTHER` izohsiz → `400 MESSAGE_REASON_INVALID`
- [ ] Jurnal filtrlari va kursor ishlaydi; operator `GET /interventions` → `403`

**Inbox**
- [ ] Operator ro'yxatida faqat o'z va mas'ulsiz suhbatlar; admin hammasini va `ownerId` filtrini ko'radi
- [ ] Tartib: `needsReply` tepada, keyin `lastMessageAt desc`; kursor bilan 3 sahifa takrorsiz va bo'shliqsiz
- [ ] `counts` `needsReply`, `unsorted`, `unread` qatorlar soniga teng
- [ ] Admin mas'ulni almashtirsa (`clients.assign`), trigger tufayli `Conversation.ownerId` shu tranzaksiyada o'zgaradi; eski operator ro'yxatidan qator `conversation.updated` bilan yo'qoladi
- [ ] Qabul qilingan murojaat boshqa operatorlarning `UNSORTED` filtridan yo'qoladi
- [ ] Mijoz savatga tushsa ro'yxatdan yo'qoladi, tiklansa qaytadi
- [ ] `M1234` qidiruvi murojaat mijozini topadi; ro'yxatga olingan resolver `Z1234`ni topadi
- [ ] Admin mas'ulning suhbatini o'qisa, `unreadCount` o'zgarmaydi; mas'ul o'qisa `0`
- [ ] «O'qilmagan deb belgilash» → `unreadCount ≥ 1`, faol murojaat `needsReply = true`

**Tarix, birlashtirish, qoralama, presence**
- [ ] 10 000 xabarli mijozda `before` bilan oxirigacha takrorsiz o'qiladi; `around` 51 ta xabar qaytaradi
- [ ] Birlashtirishdan keyin hamma xabar asosiy kartada, `MERGED` murojaat xabarlari qolgan murojaatda, ikkinchi `Conversation` yo'q, `unreadCount` yig'indi
- [ ] Qoralama boshqa suhbatga o'tib qaytganda saqlanadi; yuborilgach o'chadi
- [ ] Ikki xodim bitta chatni ochsa, bir-birini «👀» ko'radi; biri yozsa «✍️»; socket uzilsa belgi yo'qoladi

**Fayllar va shablonlar**
- [ ] 8 MB + 1 bayt → `413`, saqlash joyida qoldiq yo'q; `.exe` (`txt` deb nomlangan bo'lsa ham) → `400 FILE_TYPE_FORBIDDEN`
- [ ] Imzolangan havola boshqa foydalanuvchi sessiyasida yoki logout'dan keyin → `403`; `svg` doim `attachment` bilan
- [ ] `local` va `s3` (MinIO) drayverlari bir xil testlardan o'tadi
- [ ] `PUBLIC` fayl `GET /api/public/files/:id?v=preview` bilan tokensiz ochiladi (`Cache-Control: public, max-age=86400`); `PRIVATE` fayl uchun `404`
- [ ] Biriktirilmagan fayl 24 soatdan keyin `2.files.unattached` ishi bilan o'chadi; `attachFile` chaqirilgan fayl qoladi
- [ ] Takror buyruq → `409`; `{client}` raqamli ism uchun «mijoz», `{mashina}` yo'q bo'lsa «mashinangiz»; ruscha mijozga `textRu`, u bo'sh bo'lsa `textUz`
- [ ] Operator shablon yaratolmaydi (`403`)

**Tezlik** (100 000 suhbat, 5 000 000 xabar, 30 xodim)
- [ ] `GET /conversations` birinchi va keyingi sahifalari (operator va admin) p95 < 150 ms
- [ ] `GET /conversations/counts` p95 < 50 ms
- [ ] `GET /conversations/:id/messages` (50 ta) p95 < 50 ms
- [ ] `POST …/messages` (adapter vaqtisiz) p95 < 120 ms
- [ ] 9-modul `WebhookIntake` javobi p95 < 50 ms (2-modul `processInboundEvent` ishi alohida o'lchanadi)
- [ ] TEST adapter bilan 1000 xabar bitta worker'da (concurrency 20) 10 s ichida `SENT`
- [ ] Ro'yxat so'rovlarida N+1 yo'q (so'rovlar soni sahifa hajmiga bog'liq emas)

## 2.24. Qarorlar (14.12.2026)
Umumiy qoida: **manbada qanday bo'lsa, shunday qilinadi; mo'rt joylar to'g'ri loyihalanadi.**
1. **Suhbat = mijoz** va inbox `Conversation` jadvalidan o'qiladi. `segment`, `ownerId`, `isDeleted`, `needsReply` va faol murojaat **PostgreSQL trigger** bilan sinxronlanadi. Sabab: ko'rish huquqi qaysi kod yo'li mas'ulni o'zgartirganidan qat'i nazar to'g'ri bo'lishi kerak.
2. **Polling yo'q.** Manbadagi 4 soniyalik so'rash va 2 soniyalik presence o'rniga Socket.IO hodisalari ishlatiladi. Presence yozuvlarida `expiresAt` bor, frontend ularni o'zi yashiradi.
3. **45 kunlik cheklov yo'q.** Chat tarixi `(occurredAt, id)` kursori bilan sahifalanadi va `around` bilan istalgan xabarga o'tiladi. Cheklov eski CRM'da hamma narsani brauzerga yuklash sababli bo'lgan edi.
4. **O'qilmaganlik umumiy** (manbadagidek), lekin uni faqat mas'ul (mas'ulsiz bo'lsa istalgan xodim) yoki kanalga ketgan javob tozalaydi. Sabab: admin kuzatib o'qisa, operator yangi xabarni o'tkazib yubormasligi kerak.
5. **«Javob kerak» xodim xabari kanalga ketganda (`SENT`) o'chadi**, manbadagi 2 daqiqalik fon ishi o'rniga. `FAILED` xabar va `AI`/`AUTO` xabarlari belgini o'chirmaydi (manba 06-3.6: «AI emas, yuborilgan»).
6. **Poyga himoyasi** ikki darajada: `claimOnFirstReply` (1.9.3) va so'rovdagi `expectedOwnerId`. Eskirgan ekrandan yozilgan xabar saqlanmaydi va mijozga ketmaydi (manba 3.5).
7. **Bitta xabar — ko'pi bilan bitta fayl.** Bir nechta fayl `batchId` bilan guruhlanadi, matn sig'sa caption bo'ladi. Sabab: har xabarning yetkazish holati aniq bo'ladi.
8. **Qayta urinishlar:** birinchi urinish + 3 ta qayta urinish (manba: «3 martagacha»). Faqat adapter `retryable` degan xatolarda. Javobi noaniq SMS qayta yuborilmaydi (ikki marta SMS ketmasligi uchun).
9. **24 soat qoidasi** yadroda capability bo'yicha va **profil (identity) bo'yicha** hisoblanadi. «Inson agent» istisnosi faqat xodim xabariga (`USER`) qo'llanadi.
10. **`@mention` ID bilan** (`mentions: uuid[]`), matndagi ism bo'yicha emas. Sabab: ismlar takrorlanadi va o'zgaradi.
11. **Sabab qoidasi** segment sozlamasi (`RETAIL` yoqiq, `WHOLESALE` o'chiq) va admin ruxsati bilan boshqariladi. Optom istisnosi kodga yozilmaydi. Sabab bir kunda bir marta, `(xodim, mijoz, mas'ul, sana)` bo'yicha so'raladi. Jurnal «oxirgi 300 ta» o'rniga kursor va filtrlar bilan beriladi.
12. Admin yoki optom menejer boshqa mas'ulning mijoziga yozsa, jurnalga yozilmaydi va bildirishnoma ketmaydi (manba: «bo'ysunmaydi»). Lekin xabarda `ownerIdAtSend` saqlanadi va «↪ mas'ul» ko'rinadi.
13. **Instagram avtojavobini aniqlash** («matn 3 martadan ko'p takrorlansa») — 9-modul adapterining ishi. Imkon bo'lsa platforma metama'lumoti bilan aniqlanadi. Yadro faqat `platformAuto` belgisini qabul qiladi.
14. **Mijoz o'chirgan xabar** kanal siyosati bo'yicha ko'rsatiladi: `HIDE` (Instagram) yoki `MARK` (Telegram). Asl matn bazada qoladi.
15. **Xodim xabarini tahrirlash va o'chirish yo'q** (manba 2.12). `canEditOutbound` capability'si faqat kelajak uchun.
16. **Inbox qatori birinchi `IN`/`OUT` xabarda paydo bo'ladi.** Bu manbadagi «kamida bitta kanali bor» shartining aniq ko'rinishi. Forma arizasi `IN` hodisa sifatida yoziladi, shuning uchun forma mijozlari ham inboxda bo'ladi.
17. **Saqlangan filtrlar** (manbada chaqiradigan tugma yo'q) backendda qilinmaydi. `ownerId` va `channel` parametrlari bor. Kerak bo'lsa frontend o'zi saqlaydi.
18. **Muhim xabar (★)** jamoa uchun umumiy, chunki «Muhim xabarlar» paneli mijoz kartasiga tegishli.
19. **Fayl havolasi imzolangan** va har so'rovda sessiya tekshiriladi, chunki `<img>` token sarlavhasini yubora olmaydi. Bajariladigan fayllar rad etiladi, xavfli turlar `attachment` bilan beriladi.
20. **Ovoz formati:** adapter `transcode` qila olsa o'giradi. Bo'lmasa `400 MESSAGE_CONTENT_UNSUPPORTED (VOICE_FORMAT)` qaytadi, bu manbadagi «ovozni qayta yozing» bilan bir xil.
21. **Kiruvchi hodisa** 9-modul `WebhookIntake` orqali keladi (darhol `200`), `inbound` navbatida `processInboundEvent` bilan qayta ishlanadi. Takrorlar `MessageExternalRef` noyob indeksi bilan to'xtatiladi.
22. **Ichki izoh** uchun sabab so'ralmaydi, u mas'ulni ham, «javob kerak» belgisini ham o'zgartirmaydi.
23. **Shablon buyrug'i** segmentda ko'rinadigan shablonlar orasida noyob. Boshlang'ich shablon matnlari seed'da turadi, kodda emas.
24. **Kanal akkaunti** `LeadSource` orqali segmentga bog'lanadi (segment, boshlang'ich bosqich, standart mas'ul bitta joyda). Faqat chiqish uchun ishlatiladigan akkaunt (SMS) ikkala segmentga xizmat qiladi.

### Kod yozishda qabul qilingan qarorlar (15.12.2026)
25. `conversation.updated` socket hodisasi `async` emas, `afterCommit` rejimida yuboriladi: ekran worker'ni kutmasdan yangilanadi.
26. Socket'dagi `message.created` ichida fayl havolasi `null` keladi, chunki imzolangan havola foydalanuvchi sessiyasiga bog'langan. Frontend havolani API orqali oladi.
27. Presence ro'yxatidan xodimning o'zini server chiqarmaydi, buni frontend qiladi.
28. `sendSystemMessage` 24 soatlik oynani oldindan faqat `windowSafetyHours` berilganda tekshiradi. Aks holda worker xabarni `FAILED` (`WINDOW_EXPIRED`) qiladi.
29. `recordIntervention` qoida qo'llanmagan holatda `null` qaytaradi.
30. Echo (o'zimiz yuborgan xabarning kanaldan qaytishi) faqat `crmMessageId` va tashqi ID bo'yicha aniqlanadi. Matnni solishtirib taxmin qilinmaydi.
31. `Message` va `Conversation` jadvallari `Client`ga FK bilan bog'langan. `userId` maydonlari uchun FK yo'q (1-moduldagidek).
32. Testlar uchun: jadvallarni tozalashdan oldin worker'lar pauza qilinadi (`pauseWorkers`). Aks holda `TRUNCATE` fonda qayta urinayotgan ish bilan deadlock beradi.
33. **Mijoz bo'yicha yagona qulf** (15.12.2026, sessiya tekshiruvida topilgan deadlock'dan keyin). Bitta mijozning `Message`, `Conversation` va `Deal` qatorlariga yozadigan har tranzaksiya avval `Client` qatorini qulflaydi (`lockClient`), qulf tartibi hamma joyda bir xil: `Client` → `Deal` → `Conversation`. Bu yuborish worker'iga (`markSent`, `failMessage`) va kanal holat hodisalariga (`status`, `readUpTo`, `edited`, `deleted`) ham tegishli. Sabab: worker xabarni kanalga yuborib bo'lgach, natijani saqlash paytida mijozning yangi xabari bilan deadlock (`40P01`) bo'lardi, ish qayta urinilib, xabar mijozga ikki marta ketishi mumkin edi.
34. Mijoz qatori `FOR UPDATE` emas, `FOR NO KEY UPDATE` bilan qulflanadi (1-modul ham). `FOR UPDATE` tashqi kalit tekshiruvini (`FOR KEY SHARE`) to'sadi: `Conversation` qatori bitta tranzaksiyada ikki marta yangilansa PostgreSQL FK'ni qayta tekshiradi va qulfda kutib qoladi. Mijoz qatori bazadan o'chirilmaydi (faqat `deletedAt`), shuning uchun kuchsizroq qulf yetarli.

### Loyiha egasi qarori (16.12.2026)
35. **16.12.2026, loyiha egasi qarori:** Katalog (FMSI) va kuryer/yetkazish moduli loyihadan olib tashlandi; manbada bor, lekin bu mijozga kerak emas. Shu sababli `FilePurpose.CATALOG_IMAGE` va xabar maqsadi `DELIVERY_STATUS` (kuryer «yo'lda/yetkazildi» xabari) olib tashlandi.
36. **S.1.2 istisnosi, 5-modul ehtiyoji:** `listInboundForPenalty` (javob jarimasi uchun) o'zgartirildi. Oy `occurredAt` bo'yicha olinadi (indeks uchun `createdAt >= from − 1 kun`); javob = `FAILED`/`FORM_SMS` va `CALL`/`EVENT` bo'lmagan chiquvchi xabar yoki gaplashilgan qo'ng'iroq (5-modul 5.12.6, 5.17.2).
