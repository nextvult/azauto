# S. Modullararo shartnoma

Bu fayl 0–9-modullar va frontend bir-biridan kutadigan **servis, hodisa, ruxsat, sozlama, env va jadval** nomlarini bitta joyga yig'adi va ziddiyatlarni hal qiladi. Bandlar `S.x` deb raqamlanadi. Modul fayllari S.9 ro'yxati bo'yicha shu faylga moslashtiriladi.

Manba: `tz/00`–`tz/12` fayllari, `HOLAT.md` dagi moslashtirish ro'yxati (14.12.2026).

---

## S.1. Qoidalar

S.1.1. **Ustunlik.** Shartnoma va modul fayli bir-biriga zid bo'lsa, **shartnoma ustun**. Modul fayli S.9 bo'yicha tuzatilguncha ham kod shu fayl bo'yicha yoziladi. Shartnomaga o'zgartirish faqat shu faylda va S.10 ga qaror bilan kiritiladi.

S.1.2. **Servis faqat egasi modulda yoziladi.** Modul boshqa modul jadvaliga yozmaydi (A.1.3), faqat uning servisini chaqiradi. O'qish istisnolari ikkita va boshqasi yo'q:
- 7-modul `modules/analytics/sources/*.ts` ichida 0–6, 9-modul jadvallarini **faqat o'qiydi** (7.2.3);
- 2-modul `Conversation` triggeri 1-modulning `Client` va `Deal` jadvallarini o'qiydi va faqat o'z jadvaliga yozadi (2.24, 1-qaror).

S.1.3. **Bog'liqlik yo'nalishi.** Modullar 0 → 9 tartibida quriladi. Servis chaqiruvi faqat **oldin quriladigan** modulga (yoki `lib/`, `packages/shared`ga) bo'ladi. Keyingi modulning imkoniyatidan oldingi modul faqat ikki yo'l bilan foydalanadi:
- **registr** (`register*`): interfeys va registr oldingi modulda yoki `lib/`da, amalga oshirish keyingi modulda;
- **hodisa** (`domainEvents`): hodisa nomini tinglash kod bog'liqligi hisoblanmaydi.
Registrda amalga oshirish yo'q bo'lsa servis **xato tashlamaydi**, aniq «ulanmagan» natija qaytaradi (`NOT_CONNECTED`, `DISABLED`, `available: false`, `null`).

S.1.4. **Tranzaksiya opsiyasi.** Har yozuvchi servis oxirgi argument sifatida `opts?: { tx?: Tx }` oladi (`type Tx = Prisma.TransactionClient`):
- `tx` berilsa, servis shu tranzaksiyada ishlaydi va o'zi `$transaction` ochmaydi;
- berilmasa, kerak bo'lsa o'zi ochadi.
Modul fayllaridagi birinchi pozitsion `tx` argumentlari (`fn(tx, …)`) shu shaklga o'tkaziladi: `fn(…, { tx })` (S.9). O'qish servislari ham `opts.tx` qabul qiladi (bir tranzaksiyada izchil o'qish uchun).

S.1.5. **Hodisa shinasi** (`domainEvents`, S.2.2):
- **sinxron** tinglovchi emit qiluvchining `tx`ini oladi va shu tranzaksiya ichida bajariladi. U xato tashlasa butun amal bekor bo'ladi;
- **asinxron** tinglovchi tranzaksiya **commit bo'lgandan keyin** BullMQ `events` navbati orqali ishga tushadi (5 urinish, eksponensial kutish). Har tinglovchi idempotent bo'lishi shart (`event.id` bo'yicha);
- standart rejim — asinxron. Sinxron faqat S.4.1 da «sync» deb belgilangan tinglovchilar;
- socket hodisalari domen hodisasi emas: ular `afterCommit(tx, fn)` bilan commit'dan keyin yuboriladi (S.2.2).

S.1.6. **Nomlash.**
| Narsa | Qoida | Misol |
|---|---|---|
| Domen va socket hodisasi | `modul.hodisa`, kichik harf, `snake_case` | `deal.stage_changed` |
| Bekor qilingan holat | Hamma joyda `CANCELLED` / `cancelled` (ikki «l») | `TaskStatus.CANCELLED`, `task.cancelled` |
| Takrorlanmaslik kaliti parametri | `dedupeKey` | `upsertAutoTask({ dedupeKey })` |
| Idempotentlik kaliti | `idempotencyKey` (xabar, SMS), HTTP `Idempotency-Key` | |
| Pul | `Decimal`, maydon oxirida `Uzs` yoki `Usd`; API'da satr | `totalUzs: "125000.00"` |
| Vaqt | `…At` (`timestamptz`), mahalliy sana `YYYY-MM-DD`, oy `YYYY-MM` | |
| Ruxsat | `resurs.amal` (camelCase) | `deliveries.seeFee` |
| Sozlama | `bo'lim.kalit` | `automation.formSignal` |
| Xato kodi | `MODUL_SABAB`, katta harf | `DEAL_ALREADY_TAKEN` |
| Bildirishnoma turi, avto-vazifa turi | `UPPER_SNAKE` | `MISSED_CALL`, `CALL_MISSED` |

S.1.7. **Actor.** Servis kim bajarayotganini `actor` argumentidan biladi (A.4.1). Yagona tur S.2.1 da.

S.1.8. **Matn kodlari.** Bildirishnoma, Telegram, vazifa va tarix matnlari serverda kod + parametr bo'lib saqlanadi (A.4.10). Xodim tilidagi matnni frontend (CRM) yoki transport adapteri (Telegram, push) yasaydi. Lug'atlar `packages/shared/i18n/` da.

---

## S.2. Umumiy infratuzilma

Hammasi `apps/api/src/lib/` (A.3) yoki `packages/shared/` da. «Egasi» — shartnomani o'zgartirish huquqi va amalga oshiruvchi modul. `lib/` dagi registr fayllari 0-modul bilan birga quriladi (har biri bir necha o'n qator), ichidagi ishlovchi esa egasi modulda.

### S.2.1. Asosiy turlar (`packages/shared/core.ts`, egasi 0-modul)
```ts
type Tx = Prisma.TransactionClient;
type Opts = { tx?: Tx };

type Actor =
  | { type: 'USER'; userId: string; role: Role; via: 'CRM' | 'BOT';
      permissions: ReadonlySet<Permission>; segment?: Segment; sessionId?: string }
  | { type: 'AI' | 'SYSTEM'; ruleKey?: string; reasonCode?: string; userId?: string };
// userId AI/SYSTEM da — harakatga sabab bo'lgan xodim (masalan avto-yopishni qo'zg'atgan xodim)

type ActorRef = { type: 'USER' | 'AI' | 'SYSTEM'; userId?: string };  // hodisa va tarixda
type Locale = 'uz' | 'ru';
type Decimal = Prisma.Decimal;
```
- Bot orqali kelgan xodim: `via: 'BOT'`, `permissions = ROLE_PERMISSIONS[role] ∪ BOT_PERMISSIONS[role]` (S.5.3). Actor'ni 9-modul `resolveBotActor(chatId)` yasaydi (ichki, 9.14).
- Worker va qoidalar: `{ type: 'SYSTEM', ruleKey }` yoki `{ type: 'AI', ruleKey }`.

### S.2.2. `domainEvents` va `afterCommit` (`lib/events.ts`, egasi 0-modul)
```ts
// packages/shared/events.ts: hamma hodisa payloadi bitta xaritada (S.4.1)
interface DomainEventMap { 'client.created': ClientCreated; /* … */ }

type EventEnvelope<N extends keyof DomainEventMap> = {
  id: string;            // uuid v7, idempotentlik kaliti
  name: N;
  occurredAt: Date;
  actor?: ActorRef;
  payload: DomainEventMap[N];
};

domainEvents.emit<N>(name: N, payload: DomainEventMap[N], opts?: { tx?: Tx; actor?: ActorRef }): Promise<void>;

domainEvents.on<N>(name: N, key: string,                       // key: 'modul.tinglovchi', noyob
  handler: (e: EventEnvelope<N>, ctx: { tx: Tx }) => Promise<void>,
  opts: { mode: 'sync' }): void;

domainEvents.on<N>(name: N, key: string,
  handler: (e: EventEnvelope<N>) => Promise<void>,
  opts: { mode: 'async'; attempts?: number /* 5 */; concurrency?: number /* 10 */ }): void;

afterCommit(tx: Tx | undefined, fn: () => Promise<void> | void): void;   // tx yo'q bo'lsa darhol
socketOut.to(rooms: string[], event: string, payload: unknown, opts?: { tx?: Tx }): void; // afterCommit orqali
```
- `emit` `tx` bilan: sinxron tinglovchilar darhol shu `tx` bilan chaqiriladi; asinxronlar tranzaksiya buferiga yig'iladi va commit'dan keyin `events` navbatiga `jobId = {event.id}:{key}` bilan qo'yiladi. Rollback bo'lsa navbatga hech narsa tushmaydi.
- `emit` `tx`siz: sinxron tinglovchi o'z yangi tranzaksiyasida bajariladi, asinxronlar darhol navbatga qo'yiladi.
- Socket xonasiga yuborish A.9 qoidalari bilan (ruxsatga qarab xona tanlanadi).

### S.2.3. Mijozlarni birlashtirish hook'i (egasi 1-modul)
```ts
type ClientMergeContext = {
  tx: Tx;
  primaryId: string;
  secondaryId: string;
  dealMoves: Array<{ fromDealId: string; toDealId: string }>;  // LOST(MERGED) qilingan → qolgan faol murojaat
  actor: Actor;
};
registerClientMergeHook(key: string, fn: (ctx: ClientMergeContext) => Promise<void>): void;
mergeClients(primaryId: string, secondaryId: string, actor: Actor, opts?: Opts): Promise<{ primaryId: string }>;
```
- Yagona nom `dealMoves` (massiv). 2-moduldagi `dealRemap: Record` shu massivdan yasaladi.
- Hook'lar modul raqami tartibida chaqiriladi (2 → 3 → 4 → 6 → 8 → 9), hammasi bitta tranzaksiyada. Ro'yxatdan o'tuvchilar: 2 (xabar, fayl, aralashuv, qoralama, suhbat), 3 (vazifa, bildirishnoma), 4 (`sales`: buyurtma, taklif, hisob, chek, prays; `dealMoves` bo'yicha `Order.dealId`; `Quote` faqat `clientId` bo'yicha), 6 (`6.automation`: `RuleFiring`, `FollowUpChain`, proyeksiya), 8 (`8.delivery_shop`: `Delivery`, `ShopAccount`, `ShopOrder`), 9 (`Call`, `Transcript`, `MetaLead`, `SmsDispatch`, `TelegramHandoff`).

### S.2.4. Fayl saqlash: `lib/storage` va `files` servisi
**Drayver** (`lib/storage.ts`, egasi 0-modul). 2, 4, 7, 8, 9-modullar talablari birlashtirildi:
```ts
interface FileStorage {
  put(key: string, body: Readable | Buffer, meta: { mime: string; size?: number }): Promise<{ size: number }>;
  get(key: string, range?: { start: number; end?: number }): Promise<{ body: Readable; size: number }>;
  head(key: string): Promise<{ size: number } | null>;
  delete(key: string): Promise<void>;
  signedGetUrl?(key: string, ttlSec: number, disposition: string): Promise<string>;  // faqat s3
}
export const storage: FileStorage;                 // .env STORAGE_DRIVER = local | s3
export function workDir(sub: 'exports' | 'imports' | 'print' | 'tmp' | 'backup'): string;  // FILES_DIR/{sub}, doim lokal
```
- `local` drayver kalitlarni `FILES_DIR/files/…` ga yozadi. `s3` — `S3_*` kalitlari bilan. Ikkalasi bir xil testlardan o'tadi.
- Kalit: `files/{yyyy}/{mm}/{uuid}` (foydalanuvchi bergan nom kalitga kirmaydi).
- Worker'ning vaqtinchalik fayllari (eksport, import, PDF) drayverdan qat'i nazar `workDir()` da.

**`File` jadvali va `files` servisi** (`modules/files/`, egasi **2-modul**). Hamma modul faylni faqat shu servis orqali yaratadi va o'qiydi:
```ts
type FilePurpose = 'CHAT_UPLOAD' | 'INBOUND_MEDIA' | 'CALL_RECORDING' | 'AUTO_MESSAGE' | 'PRICE_LIST'
                 | 'CATALOG_IMAGE' | 'SHOP_BANNER' | 'APK' | 'SYSTEM';
type FileView = { id: string; name: string; mime: string; size: number; kind: FileKind; status: 'PENDING' | 'READY' | 'FAILED';
                  visibility: 'PRIVATE' | 'PUBLIC'; width?: number; height?: number; durationSec?: number; meta: Record<string, unknown> };

createFileFromStream(input: {
  stream: Readable; name: string; mime?: string;            // mime berilmasa tarkibdan aniqlanadi
  purpose: FilePurpose; visibility?: 'PRIVATE' | 'PUBLIC'; // standart PRIVATE
  maxBytes: number; allowedMimes?: string[];
  clientId?: string; ownerType?: string; ownerId?: string; // biriktirish (biriktirilmagan fayl 24 soatda o'chadi)
  actor: Actor;
}, opts?: Opts): Promise<FileView>;
getFile(id: string, opts?: Opts): Promise<FileView | null>;
openFileStream(id: string, range?: { start: number; end?: number }): Promise<{ body: Readable; size: number; mime: string }>;
attachFile(id: string, owner: { ownerType: string; ownerId: string; clientId?: string }, opts?: Opts): Promise<void>;
setFileMeta(id: string, patch: Record<string, unknown>, opts?: Opts): Promise<void>;   // JSONB ||
signFileUrl(id: string, actor: Actor, o?: { ttlSec?: number }): Promise<string>;      // PRIVATE: /api/v1/files/:id/content?t=…
publicFileUrl(id: string, variant?: 'original' | 'preview'): string;                  // PUBLIC: /api/public/files/:id
deleteFile(id: string, opts?: Opts): Promise<void>;                                     // yumshoq
```
- `PUBLIC` fayllar (katalog rasmlari, do'kon bannerlari, logotip) `GET /api/public/files/:id?v=preview` orqali tokensiz beriladi (`Cache-Control: public, max-age=86400`). Qolgan hammasi `PRIVATE` (2.11.4 imzolangan havola).
- Eski nomlar: 2-modul `FileStorage` (2.11.1) — drayver shu yerga ko'chadi; 4-modul `files.saveStream` → `createFileFromStream`; 8-modul `put/remove/urlFor` → `createFileFromStream`/`deleteFile`/`publicFileUrl`; 6-modul `getFile` — shu.

### S.2.5. Vaqt: `lib/time` (egasi 0-modul)
Hamma «bugun», «ish vaqti», «soat 19:30» hisoblari faqat shu funksiyalar bilan (A.4.6). Vaqt zonasi `company.timezone`dan, `settings.updated`da kesh tozalanadi.
```ts
type Window = { start: string; end: string };           // 'HH:mm'; start > end — yarim tundan o'tadi
localDate(at?: Date): string;                           // 'YYYY-MM-DD'
localTime(at?: Date): string;                           // 'HH:mm'
toUtc(date: string, time: string): Date;
dayRange(date: string): { from: Date; to: Date };       // [00:00, keyingi 00:00)
monthRange(month: string): { from: Date; to: Date };
isWithin(w: Window, at?: Date): boolean;
nextOpenAt(w: Window, at?: Date): Date;                 // oyna ochiq bo'lsa at, aks holda keyingi ochilish
nextLocalTime(time: string, at?: Date): Date;           // bugun yoki ertaga shu soat
tomorrowAt(time: string, at?: Date): Date;
isWorkHours(at?: Date): boolean;                        // company.workHours
```
Eski joy: 6.10.1 (`lib/time` 6-modulda edi).

### S.2.6. Smena: `lib/shift` (interfeys 0-modulda, egasi 5-modul)
```ts
interface ShiftProvider {
  isOnShift(userId: string, at?: Date): Promise<boolean>;
  filterOnShift(userIds: string[], at?: Date): Promise<string[]>;
  getUpcomingDaysOff(userIds: string[], limit?: number): Promise<Record<string, string[]>>;
}
registerShiftProvider(p: ShiftProvider): void;   // 5-modul ishga tushishda
export const shift: ShiftProvider;                // standart: company.workHours, dam olish kunisiz; getUpcomingDaysOff → {}
```
1, 3, 6-modullar faqat `shift.*` ni chaqiradi (1.9.4, 3.12.4, 6.5.3).

5-modulning boshqa servislari (`getWorkDay`, `getTodayAttendance`, `recordActivity`, davomat va dam olish kunlari) S.3.6 da.

### S.2.7. Valyuta kursi: `fx` (egasi 4-modul)
```ts
type RateSource = 'ONE_C' | 'MANUAL' | 'SETTING';
fx.getCurrentRate(opts?: Opts): Promise<{ rate: Decimal; source: RateSource; effectiveAt: Date | null }>;
fx.getRateAt(at: Date): Promise<{ rate: Decimal; source: RateSource; effectiveAt: Date | null }>;
fx.setRate(input: { rate: Decimal; source: 'ONE_C' | 'MANUAL' }, actor: Actor, opts?: Opts): Promise<{ changed: boolean }>;
// hodisa: exchange_rate.changed { rate, source, effectiveAt }
```
- Joriy kurs: `ExchangeRate`dagi eng oxirgi yozuv (`ONE_C` yoki `MANUAL`), yo'q bo'lsa `company.currency.fallbackRate` (`SETTING`). Redis `fx:current`.
- Iste'molchilar: 4 (buyurtma), 5 (oylik), 7 (analitika), 8 (do'kon narxi), 9 (1C yozadi).
- Eski nomlar: 5-modul `ExchangeRateSource.getUsdRate()` (9-moduldan), 7-modul `ratesService.getUsdRate`, 9-modul `currency.setRate`, hodisa `rate.updated` → hammasi shu.

### S.2.8. Bildirishnoma va tashqi xabar (egasi 3-modul)
```ts
// Bildirishnoma turlari registri (packages/shared/notifications/types.ts); Notification.type — String
registerNotificationType(def: { code: string; audience: 'CLIENT' | 'TARGETED'; push: boolean;
                                retention: 'SHORT' | 'LONG'; sound?: 'message' | 'alert' | 'form' }): void;

notify(input: { type: string; clientId?: string; dealId?: string; taskId?: string;
                userIds?: string[];               // TARGETED uchun
                data: Record<string, unknown>; actorId?: string }, opts?: Opts): Promise<{ recipients: number }>;
markClientNotificationsRead(input: { clientId: string; types: string[] }, opts?: Opts): Promise<void>;

sendPush(userIds: string[], payload: { title: string; body: string; url: string; tag: string }): Promise<void>;
registerPushSender(kind: 'FCM', sender: {
  send(sub: { endpoint: string }, payload: { title: string; body: string; url: string; tag: string }): Promise<'OK' | 'GONE' | 'ERROR'>;
}): void;                                          // WEBPUSH ni 3-modul o'zi yuboradi (VAPID, .env)

type ExternalMessage = { code: string; params?: Record<string, unknown>; url?: string;
  buttons?: Array<Array<{ labelCode: string; action: string; payload: Record<string, string> }>> };
type ExternalResult = 'SENT' | 'QUEUED' | 'NOT_CONNECTED' | 'BLOCKED' | 'USER_INACTIVE' | 'DISABLED' | 'DUPLICATE';
registerExternalNotifier(adapter: {
  send(userId: string, msg: ExternalMessage, o: { dedupeKey?: string; silent?: boolean }): Promise<ExternalResult>;
  isConnected(userId: string): Promise<boolean>;
}): void;                                          // 9-modul (Telegram)
notifyUserExternal(userId: string, msg: ExternalMessage, o?: { dedupeKey?: string; silent?: boolean; tx?: Tx }): Promise<ExternalResult>;
notifyUsersExternal(userIds: string[], msg: ExternalMessage, o?: { dedupeKey?: string; silent?: boolean; tx?: Tx }): Promise<Record<string, ExternalResult>>;
isUserExternalConnected(userId: string): Promise<boolean>;      // adapter yo'q → false

registerBadgeProvider(key: string, fn: (actor: Actor) => Promise<number>): void;
```
- `tx` berilsa `notify` va `notifyUser*External` commit'dan keyin bajariladi (`QUEUED`).
- Matnni Telegram adapteri xodim tilida yasaydi (`code` + `params`), 3-modul matn yubormaydi.
- `dedupeKey` adapter Redis'ida 24 soat.
- Bildirishnoma turlari ro'yxati S.4.3 da.

### S.2.9. 7-modul registrlari (`lib/registries.ts`, `lib/pdf.ts`; egasi 7-modul)
Registr funksiyalari `lib/`da, shuning uchun 0–6-modullar ham ularni 7-moduldan oldin chaqira oladi. Ishga tushiruvchi (monitor, tozalash jurnali, `DataJob`, `PrintJob`) 7-modulda.
```ts
// Tizim holati (7.7.2 imzosi kanonik)
type CheckStatus = 'OK' | 'WARN' | 'CRIT' | 'OFF';
interface CheckResult { subject?: string; status: CheckStatus; code: string; params?: Record<string, unknown> }
interface HealthCheck {
  key: string;                                     // 'modul.nom'
  group: 'core' | 'backup' | 'channels' | 'billing' | 'integrations' | 'phone';
  external: boolean; ignorable: boolean; timeoutMs?: number;
  run(ctx: { now: Date; getSetting: GetSetting; logger: Logger }): Promise<CheckResult | CheckResult[]>;
}
registerHealthCheck(check: HealthCheck): void;

// Tozalash ishlari
registerCleanupJob(def: { key: string; module: number; everyHours: number; description: string }): void;
cleanupReport(key: string, result: { deleted: number; error?: string }): Promise<void>;

// CSV import/eksport (7.9.1 imzosi kanonik)
registerDataEntity<Opts>(handler: DataEntityHandler<Opts>): void;

// Chop etish
registerPrintable<P>(p: Printable<P>): void;
renderHtmlToPdf(input: { html: string; pageSize?: 'A4' | 'A5'; landscape?: boolean }): Promise<Readable>;  // lib/pdf.ts, Playwright
```
- `renderHtmlToPdf` 4-modul (prays) bilan birga yoziladi, 7-modul `print` navbati ham shuni ishlatadi. Loyihada PDF dvigateli bitta (Playwright + Chromium, Noto Sans).
- 9-moduldagi boshqa imzo (`title`, `monitorable`, `level`) ishlatilmaydi.

### S.2.10. AI va SMS registrlari (`lib/ai.ts`, `lib/sms.ts`; egasi 9-modul)
```ts
// lib/ai.ts — vazifalar va Zod sxemalari packages/shared/ai-tasks.ts da (9.12.1 ro'yxati)
type AiTask = 'REPLY_SUGGEST' | 'CHAT_SUMMARY' | 'EXTRACT_CLIENT_INFO' | 'RECEIPT_READ' | 'WHOLESALE_LIST_PARSE'
  | 'CATALOG_IMPORT' | 'CAR_NAME_TRANSLATE' | 'STAGE_SIGNALS' | 'TASK_SUGGEST' | 'CALL_SUMMARY' | 'CALL_COACH'
  | 'COACH_DAILY_ADVICE' | 'COACH_MORNING_STRATEGY' | 'COACH_TIPS' | 'COACH_MONTHLY_MISTAKES';
interface AiProvider {
  isEnabled(task: AiTask): Promise<boolean>;
  run<T extends AiTask>(task: T, input: AiTaskInput[T], ctx: { actor: Actor; clientId?: string; segment?: Segment;
         priority?: 'INTERACTIVE' | 'BACKGROUND' }): Promise<{ data: AiTaskOutput[T]; usageId: string; model: string }>;
}
registerAiProvider(p: AiProvider): void;
getAiProvider(): AiProvider | null;               // ulanmagan yoki INTEGRATIONS_MODE=off → null

// lib/sms.ts — pul himoyasi limitlari faqat shu yerda (S.10, 8-qaror)
type SmsKind = 'FORM_LEAD' | 'ORDER_DELIVERED' | 'PAD_REMINDER' | 'TG_NOT_FOUND_LINK' | 'SHOP_OTP' | 'TEST';
type SmsSkipReason = 'NOT_CONNECTED' | 'ALREADY_SENT' | 'PHONE_24H' | 'DAILY_LIMIT' | 'PER_TICK_LIMIT'
  | 'NO_PHONE' | 'INVALID_PHONE' | 'CLIENT_BLOCKED' | 'CLIENT_DELETED' | 'PROVIDER_ERROR';
interface SmsService {
  isConnected(): Promise<boolean>;
  sendAutomated(kind: SmsKind, input: { refId: string; clientId?: string; phone?: string; text: string;
                purpose?: string; authorType?: 'AUTO' | 'AI' }, opts?: Opts)
    : Promise<{ status: 'QUEUED' | 'SKIPPED'; reason?: SmsSkipReason; dispatchId?: string; messageId?: string }>;
}
registerSmsService(s: SmsService): void;
export const sms: SmsService;                      // standart: isConnected → false, sendAutomated → SKIPPED NOT_CONNECTED
```
- 6-modul (`AiProvider`, `queueSms`) va 8-modul (`registerCatalogAiExtractor`, `registerCatalogTranslator`, `registerSmsSender`) hook'lari shu ikkita registrga almashtiriladi.
- `INTEGRATIONS_MODE=sandbox` da 9-modul `FakeAiProvider` va sandbox SMS transportini ro'yxatdan o'tkazadi (9.2.7).

### S.2.11. 6-modul registrlari (egasi 6-modul)
```ts
registerRule(def: RuleDefinition): void;                                 // 6.4.12; 9-modul (coach_daily) ishlatadi
registerReportSection(reportKey: 'daily_summary' | 'morning_plan' | 'team_digest', sectionKey: string,
                      provider: (ctx: { date: string; segment?: Segment; userId?: string }) => Promise<unknown | null>): void;
```
- 1, 3, 4, 5-modullar 6-moduldan oldin quriladi, shuning ularning hisobot bo'limlarini 6-modul o'zi ularning servislarini chaqirib yozadi (S.3.7). 7, 8, 9-modullar bo'limni o'zi ro'yxatdan o'tkazadi.

### S.2.12. Oylik manbalari registri (egasi 5-modul)
```ts
registerPayrollSource(name: 'WORKS', impl: {
  getMonthWorks(i: { userIds: string[]; month: string }): Promise<Record<string, {
    totalUzs: Decimal; pendingUzs: Decimal; pendingCount: number;
    items: Array<{ id: string; at: Date; title: string; amountUzs: Decimal; status: string; addedBy?: string }> }>>;
}): void;   // 8-modul
```
2, 3, 4-modul manbalarini 5-modul o'zi to'g'ridan-to'g'ri chaqiradi (ular 5-moduldan oldin quriladi, S.3.6).

### S.2.13. HTTP va socket umumiy qoidalari (egasi 0-modul)
| Sarlavha | Yo'nalish | Qoida |
|---|---|---|
| `X-Segment` | so'rov | 0.2.1 |
| `X-App-Version` | javob | Har javobda `.env APP_VERSION` |
| `X-Min-Client-Version` | javob | Har javobda `.env MIN_CLIENT_VERSION` |
| `X-Client-Version` | so'rov | Frontend `VITE_APP_VERSION`. `POST/PUT/PATCH/DELETE` da qiymat `MIN_CLIENT_VERSION`dan kichik bo'lsa → `426 CLIENT_OUTDATED`. `GET` o'tadi |
| `X-User-Action` | so'rov | `1`/`0`, faollik hisobi (5.7.2). Server faqat 5-modul middleware'ida o'qiydi |
| `Idempotency-Key` | so'rov | Buyurtma (4.8.1), do'kon buyurtmasi (8.10.5) |
| `Retry-After` | javob | `429` da |

Socket (A.9 ga qo'shimcha):
| Mijozdan serverga | Ruxsat | Vazifasi |
|---|---|---|
| `segment.set { segment }` | `segment.switch` | Socket `segment:{eski}` xonasidan chiqib `segment:{yangi}`ga kiradi |
| `conversation.join { clientId }`, `conversation.leave { clientId }` | mijozni ko'ra olish (2.5.1) | `conv:{clientId}` (va `convadm:{clientId}`) xonasi |
| `presence.ping { clientId }`, `presence.typing { clientId, typing }` | xuddi shunday | 2.14 |

Xonalar: `user:{userId}`, `session:{sessionId}`, `segment:{RETAIL|WHOLESALE}`, `admins`, `conv:{clientId}`, `convadm:{clientId}`.

---
## S.3. Servislar katalogi

Jadvallar egasi modul bo'yicha. «Imzo» qisqa: `opts` (S.1.4) va `actor` ko'rsatilgan joyda majburiy. Hamma yozuvchi servis `opts?: { tx? }` oladi, jadvalda takrorlanmaydi. «Eski/muqobil nom» ustunidagi nomlar endi **ishlatilmaydi**.

### S.3.1. 0-modul
| Kanonik nom | Imzo | Kim chaqiradi | Eski / muqobil nom |
|---|---|---|---|
| `getSetting` | `(key, segment?) → value` | hammasi | — |
| `registerSettings` | `(defs: SettingDef[]) → void` | hammasi (o'z kalitlari) | — |
| `users.getBasic` | `(ids) → { id, name, role, isActive, locale }[]` | 2–9 | — |
| `users.listActiveWithPermission` | `(permission, { segment? }) → UserBasic[]` (`createdAt` tartibida) | 3, 6, 7, 8 | `listActiveUsersWithPermission` (6.10.2) |
| `users.listSegmentStaff` | `(segment) → UserBasic[]` (segmentga mos rol, faol) | 3, 6 | «SEGMENT_STAFF» (6.5.3) |
| `revokeSession`, `revokeAllUserSessions` | 0.6.7 | 0, 8 (do'kon emas) | — |
| `audit.write` | `({ actor, action, entityType, entityId, before?, after? }, opts) → void` | hammasi | «AuditLog yozish» |
| `domainEvents`, `afterCommit`, `socketOut` | S.2.2 | hammasi | — |
| `storage`, `workDir` | S.2.4 | 2, 7 | `FileStorage` (2.11.1), `lib/storage` (8.2.6) |
| `lib/time` funksiyalari | S.2.5 | hammasi | 6.10.1 |
| `shift`, `registerShiftProvider` | S.2.6 | 1, 3, 6 / 5 | `isOnShift` (1.9.4) |

### S.3.2. 1-modul
| Kanonik nom | Imzo | Kim chaqiradi | Eski / muqobil nom |
|---|---|---|---|
| `ingestLead` | `(input: IngestLeadInput, opts) → { client, deal: Deal \| null, isNewClient, isNewDeal }`. 1.8 dagi maydonlar + `inbound?: boolean = true`, `noDeal?: boolean = false` | 1 (forma), 2, 8, 9 | `ingestLead(input, { tx })` (2.16.4), `noDeal` (9.24.4) |
| `recordExternalFormSubmission` | `({ leadSourceId, kind: 'LEAD_ADS', externalId, submittedAt, fields, clientId, dealId }, opts) → { submissionId }`; `form.submitted` chiqaradi | 9 | 9 o'zi `form.submitted` chiqarardi (9.15.3) |
| `claimOnFirstReply` | `(clientId, userId, opts) → { result: 'CLAIMED' \| 'NOT_CLAIMED' \| 'TAKEN', ownerId, ownerName }` | 2, 9 | — |
| `clearNeedsReply`, `markNeedsReply` | `(clientId, opts) → void` | 2 | — |
| `touchClientMessageTimes` | `(clientId, { lastInboundAt?, lastOutboundAt?, lastMessageAt, lastInboundPreview?, lastInboundChannel? }, opts)`. `lastInboundAt` bo'lsa faol murojaatning `lastActivityAt` ham yangilanadi | 2 | — |
| `addAddress` | `(clientId, { lat, lng, label? }, opts) → { added: boolean }` | 2 | `addAddress(clientId, lat, lng, tx)` |
| `addClientPhone` | `(clientId, phone, { source: 'USER' \| 'AI_EXTRACT' \| 'LEAD' \| 'IMPORT' }, actor, opts) → { added, e164 }`; band raqam → `CLIENT_PHONE_TAKEN` | 6, 9 | — |
| `replaceClientPhones` | `(clientId, phones[], actor, opts)` (1.14.2 qoidasi) | 8 | «telefonni almashtirish servisi» |
| `addClientVehicle` | `(clientId, { model, year?, vehicleTypeCode? }, actor, opts) → ClientVehicle` | 6, 9 | — |
| `updateClient` | `(clientId, patch: { name?, region?, locale?, telegramUsername?, customFields?, isBlocked? }, actor, opts)` | 6, 8 | `updateClientFields` (6.10.2) |
| `attachIdentity` | `(clientId, identity, opts)` | 9 | — |
| `getClientBrief` | `(clientId, opts) → { id, number, name, segment, ownerId, ownerName, locale, isBlocked, isHiddenNumberBucket, deletedAt, pausedUntil, phones: { e164, isPrimary }[], vehicles: { id, model, year, vehicleTypeCode }[] }` | 2–9 | har modulda alohida o'qish |
| `findClientByPhone` | `(segment, phone) → Client \| null` | 8, 9 | — |
| `findClientsByVin` | `(vin, segment) → ClientBrief[]` | 8 | — |
| `getClientDefaultAddress` | `(clientId) → { lat, lng, label } \| null` | 4, 8 | — |
| `getHiddenNumberBucket` | `(segment, opts) → Client` | 9 | — |
| `createLeadSource` | `(input, actor, opts) → LeadSource` | 8, 9 | `ensureShopLeadSource` 8 ichida shuni chaqiradi |
| `setClientPause` | `(clientId, until: Date \| null, reason, opts)` | 3 | `setClientPause(tx, …)` |
| `setPurchaseStats` | `(clientId, { count, sumUzs }, opts)` | 4 | `clients.setPurchaseStats(tx, …)` |
| `recordClientEvent` | `({ clientId, dealId?, actor: ActorRef, type, data }, opts)` | 3, 4, 6, 8, 9 | `clientEvents.add` (4.17.2), `recordClientEvent(tx, …)` |
| `resolvePendingProductRequests` | `(clientId, { resolution: 'FOUND', actor }, opts) → { count }` | 3 | — |
| `searchClientIds` | `(q, segment, limit) → string[]` | 4, 7 | — |
| `importClient`, `exportClientRows` | 7.9.1 `DataEntityHandler` (`CLIENTS`) | 7 | `clientsService.importClient`, `exportRows` |
| `mergeClients`, `registerClientMergeHook` | S.2.3 | 9 / 2, 3, 4, 6, 8, 9 | — |
| `getDealById` | `(dealId, opts) → Deal \| null` | 4 | `deals.getById` |
| `getActiveDeal` | `(clientId, opts) → Deal \| null` | 2, 4, 6 | — |
| `changeDealStage` | `(dealId, { stageId, expectedFromStageId?, version? }, actor, opts) → { result: 'CHANGED' \| 'STATE_CHANGED' }` | 1 (API), 6 | — |
| `loseDeal` | `(dealId, { reasonCode, comment?, commentCode?, productText?, version? }, actor, opts)` | 1 (API), 6 | — |
| `winDealFromOrder` | `(dealId, { orderId, amount }, actor, opts)`; `deal.won { manual: false }` | 4 | — |
| `ensureActiveDealForOrder` | `(clientId, { amount, stageId? }, actor, opts) → { dealId }` | 4 | — |
| `getStageByRole`, `getFirstStage` | `(segment, role?) → PipelineStage \| null` | 4, 6 | — |
| `setDealPrimaryTask` | `(dealId, { taskId, dueAt } \| null, opts)` | 3 | `setDealPrimaryTask(tx, …)` |
| `getDistributionMembers` | `(segment) → { userId, receivesLeads }[]` (`userId` tartibida, faqat faol) | 3, 6 | «a'zolarni o'qish servisi» |
| `resolveVehicleModel` | `(text, { create }, opts) → { vehicleModelId } \| null` | 4, 8 | — |
| `upsertVehicleModels` | `(items: { make, model, imageUrl?, externalId? }[], opts) → { created, updated }` | 9 (1C) | `replaceVehicleTree` (9.24.4) |
| `getLeadsDayStats` | `({ segment, date }) → { newDeals, wonToday, unsortedNow }` | 6 | — |
| `toSearchText`, `normalizePhone` | `packages/shared` | 2, 4, 7, 8, 9 | `normalizeSearchText` (7), «kirill→lotin» (8) |

### S.3.3. 2-modul
| Kanonik nom | Imzo | Kim chaqiradi | Eski / muqobil nom |
|---|---|---|---|
| `registerChannelAdapter` | `(adapter: ChannelAdapter)` (2.10.2 + `preflight?`) | 9 | `channelRegistry.register` (9.3.1) |
| `processInboundEvent` | `(accountId, event: InboundEvent, opts) → { messageId?, clientId?, isNewClient?, duplicate }` — `message`, `status`, `readUpTo`, `edited`, `deleted` turlari | 9 (inbound worker) | `conversations.receiveInbound`, `applyStatus`, `applyReadUpTo`, `applyClientEdit`, `applyClientDelete` (9.3.2) |
| `sendSystemMessage` | `({ clientId, authorType: 'AI' \| 'AUTO' \| 'SYSTEM', purpose, target?: TargetRef \| 'DEFAULT' \| { channel: 'SMS', address }, allowedChannels?, windowSafetyHours?, text?, fileId?, payload?, idempotencyKey }, opts) → { status: 'QUEUED', message } \| { status: 'SKIPPED', reason: 'CLIENT_BLOCKED' \| 'CLIENT_DELETED' \| 'NO_TARGET' \| 'WINDOW_CLOSED' }` | 3, 4, 6, 8, 9 | `sendAutomatedMessage` (6), `sendSystemMessage(clientId, { text, locale })` (8) |
| `sendMessageAsUser` | `({ actor, clientId, text, fileIds?, target?: 'DEFAULT' \| TargetRef, idempotencyKey }, opts) → { sent: true, messages } \| { sent: false, reason: 'NO_TARGET' \| 'CLIENT_TAKEN' \| 'REASON_REQUIRED' }` (2.7.2 qoidalari bilan) | 4 | `messages.sendToClient` (4.9.3) |
| `canSendToClient` | `(clientId, { channels? }) → { canSend, reason? }` | 4, 8 | `messages.canSendToClient` |
| `isChannelConnected` | `(channel, segment?) → boolean` | 6 | — |
| `saveSystemMessage` | 2.16.2 imzosi | 3, 4, 6, 8, 9 | `addInternalNote` (6), `appendInternalNote` (9) |
| `upsertCallMessage` | `({ callId, accountId, clientId, dealId?, direction, result, durationSec?, userId?, recordingFileId?, at }, opts)` | 9 | `recordCallMessage(callId)` (9.10.2) |
| `markConversationReplied` | `({ clientId, userId, via: 'MESSAGE' \| 'CALL', at }, opts)` | 9 | `call.manual_talked` hodisasi |
| `checkIntervention`, `recordIntervention` | 2.8.8 | 9 | `logIntervention` (9.10.5) |
| `getConversationSummaries` | `(clientIds) → Map` | 7 | (1-modul ishlatmaydi, S.10) |
| `getConversationState` | `(clientIds: string[]) → Map<clientId, { lastInboundAt, lastInboundByChannel, lastHumanOutboundAt, lastAiOutboundAt, lastOutbound, lastMessageDirection }>` (ommaviy) | 6 | `getClientMessageSummary` (6) |
| `listAwaitingReply` | `({ segment, ownerId?, olderThan?, newerThan?, limit, cursor? })` | 6, 9 | `listWaitingClients(userId, limit)` (9) |
| `getConversationContext` | `(clientId, { limit = 30, includeNotes = false })` | 6, 9 | `getRecentMessages` (6) |
| `findClientsByPhoneInMessages` | `(phoneKey, since: Date, channels: Channel[]) → clientId[]` | 9 | — |
| `listInboundForPenalty` | `({ ownerIds, from, to }) → { messageId, clientId, clientName, ownerIdAtReceive, receivedAt, firstReplyAt }[]` | 5 | — |
| `getUnreadConversationsCount` | `(actor) → number` | 3 (badge) | 2 `registerBadgeProvider` chaqirmaydi |
| `registerMessageAssistant`, `registerTranscriber`, `setMessageTranscript` | 2.15 | 9 | `stt.request` (9.24.3) |
| `registerTemplateVariable`, `registerInboxSearchResolver` | 2.16.3 | 4, 9 | — |
| `files`: `createFileFromStream`, `getFile`, `openFileStream`, `attachFile`, `setFileMeta`, `signFileUrl`, `publicFileUrl`, `deleteFile` | S.2.4 | 4, 6, 8, 9 | `files.saveStream` (4), `getFile` (6), `put/remove/urlFor` (8) |

### S.3.4. 3-modul
| Kanonik nom | Imzo | Kim chaqiradi | Eski / muqobil nom |
|---|---|---|---|
| `upsertAutoTask` | `({ clientId, kind, dueAt, line: { code, params? }, text?, dealId?, ownerId?, actorType: 'AI' \| 'SYSTEM', dedupeKey?, closeOnlyByCall?, preparedMessage?, meta?, source?: { ruleKey, firingId }, onlyIf? }, opts) → { task, action, skipReason? }` | 4, 6 | `upsertAutoTask(tx, …)`; 6: `{ titleCode, params, closeOn, penaltyExempt }`; 4: `tasks.createSystemTask` |
| `closeAutoTask` | `({ taskId } \| { clientId, kind }, reason: 'REPLACED' \| 'DEAL_CLOSED' \| 'CHAIN_NEXT_STEP' \| 'CHAIN_STOPPED', opts)` | 6 | `closeAutoTask(tx, …)`, `closeAutoTask(taskId, reasonCode)` |
| `resolveAutoTaskOwner` | `(client: { id, segment, ownerId? }) → userId \| null` (3.12.4; `null` → `SKIPPED NO_OWNER`) | ichki (3); 6 `upsertAutoTask` orqali (`ownerId` bermasdan) | — |
| `getClientTaskState` | `(clientId) → { hasOpenTask, hasFutureManualTask, autoSlotTask, contactTask, recontactTaskChangedByUser }` | 6 | `hasOpenTask`, `hasFutureManualTask` (6) |
| `getTask` | `(taskId) → Task \| null` | 6 | — |
| `updateTaskMeta` | `(taskId, patch, opts)` | 6 | `updateTaskMeta(tx, …)` |
| `markEscalated` | `(taskIds)` | 6 | — |
| `listTasksForDigest` | `(userId, { today: 8, overdue: 5 }) → { today: TaskBrief[], overdue: TaskBrief[] }` | 6, 9 | `listTasksForReport` (6), `listMyTasksToday` (9) |
| `listOpenTasksSummary` | `({ segment? }) → { byOwner: { userId, open, overdue }[] }` | 9 | `listOpenTasksAll` (9) |
| `listDueAutoTasks` | `({ kind, dueFrom, dueTo, limit }) → TaskBrief[]` | 6 (reminder SMS zaxirasi) | — |
| `createTask` | `(input, actor, opts) → Task` (3.7.1 qoidalari) | 9 (qo'ng'iroq natijasi) | — |
| `getPenaltyTaskCandidates` | `({ ownerIds, dueFrom, dueTo }) → { id, clientId, clientName, ownerId, dueAt, status, completedAt, autoKind, origin }[]` | 5 | `listTasksForPenalty` (5.17.3) |
| `getOverdueCountsByOwner` | `(segment, userIds?) → Record<userId, number>` | 7 | `tasksService.overdueByUser` |
| `getTaskCounts` | `(actor, segment) → { overdue, today, upcoming }` | 7 | `tasksService.dashboardCounts` |
| `registerAutoTaskKind` | 3.4.1 | 3 (standart turlar), 6 (yangi turlar bo'lsa) | — |
| `notify`, `markClientNotificationsRead`, `registerNotificationType` | S.2.8 | 4, 5, 6, 7, 8, 9 | `notifyUser` (6), `notify({ userIds, type, params })` (8) |
| `sendPush`, `registerPushSender` | S.2.8 | 6, 7, 9 / 9 | `registerPushSender({ send(userId, …) })` (9.19) |
| `notifyUserExternal`, `notifyUsersExternal`, `registerExternalNotifier`, `isUserExternalConnected` | S.2.8 | 5, 6, 7, 8 / 9 | `registerExternalNotifier('TELEGRAM', { send(userId, { kind, text }) })` (9.14.2), `isBotLinked` (8) |
| `registerBadgeProvider` | S.2.8 | 3 (o'zi, 2-modul soni bilan) | — |

### S.3.5. 4-modul
| Kanonik nom | Imzo | Kim chaqiradi | Eski / muqobil nom |
|---|---|---|---|
| `fx.getCurrentRate`, `fx.getRateAt`, `fx.setRate` | S.2.7 | 5, 7, 8 / 9, 5 (admin «Dollar kursi») | `getUsdRate`, `ratesService.getUsdRate`, `currency.setRate` |
| `orders.payrollLines` | `({ sellerIds, from, to }) → { orderId, number, createdAt, sellerId, status, totalUzs, paidUzs, acceptedUzs, paidRatio, lines: { brandId, brandName, quantity, unitPriceUzs, lineTotalUzs }[] }[]`. `isTest` va `CANCELLED` kirmaydi | 5 | `getSalesLines` (5.17.1) |
| `orders.salesDayStats` | `({ segment, date, sellerIds? }) → { bySeller: { sellerId, count, sumUzs }[] }` | 6 | — |
| `orders.getDeliveryContext` | `(orderId, actor) → { orderId, number, label, segment, deliverable, clientId, clientName, phone, address: { lat, lng, label } \| null, items: { name, qty }[], totalUzs, cashToCollectUzs }` | 8 | `getOrderForDelivery` (8.12), `collectableUzs` |
| `orders.createExternal` | `({ source: 'SHOP' \| 'ONE_C', externalKey, externalNumber?, clientId, segment, items: { productId, qty, unitPriceUzs, unitPriceUsd? }[], rate?, isTest, comment? }, actor, opts) → { orderId, label }` | 8, 9 | `createExternalOrder` (8), `orders.importExternal` (4.17.6) |
| `orders.confirmExternal` | `(orderId, actor, opts)` | 9 | — |
| `orders.cancel` | `(orderId, { reason }, actor, opts)` | 8, 9 | `cancelExternalOrder` (8) |
| `orders.findByNumber` | `(q, actor, limit = 4)` | 7 | — |
| `getClientBalance` | `(clientId) → { balanceUzs, balanceUsd?, source: 'ORDERS' \| 'ONE_C' }` | 8 | — |
| `getReconciliation` | `(clientId, from, to) → { openingBalanceUzs, rows, closingBalanceUzs }` | 8 | — |
| `clientBalances.upsertExternal` | `(rows: { clientId, balanceUzs, balanceUsd? }[], opts)` | 9 | `upsertWholesaleDebts` (9.24.4) |
| `products.upsertFromExternal`, `products.removeMissingExternal`, `warehouses.ensure` | 4.17.6 | 9 | `catalogImport.upsertProducts`, `markMissingAsRemoved` |
| `productLookup.*` | `findByNorms`, `search`, `searchUnlinked`, `listUnlinked`, `searchByVehicleWords`, `vehicleNames`, `shopSearch`, `shopGet`, `shopFacets`, `shopPrice` (8.12 imzolari) | 8 | `ProductLookup` |
| `invoices.getForPayment` | `(invoiceId) → { id, number, amountUzs, status, orderNumber, provider }` | 9 | — |
| `invoices.markPending`, `invoices.markPaid`, `invoices.markCancelled` | 4.10.5 | 9 | `markPending(invoiceId, provider, externalId)`, `markPaymentCancelled` (9.17.1) |
| `registerPaymentProvider` | `(adapter: PaymentProviderAdapter)` (4.10.4: `code, name, isConfigured, createPaymentUrl, cancel?`) | 9 | `PaymentProvider.createPaymentLink` (9.17.1) |
| `receipts.ingest` | 4.11.2 | 9 | `receipt.detected` hodisasi |
| `registerOrderListParser` | `(impl: OrderListParser)` (4.9.2) | 9 | — |
| `crossSell.dailyStats` | 4.14.6 | 6, 7 | — |

### S.3.6. 5-modul
| Kanonik nom | Imzo | Kim chaqiradi | Eski / muqobil nom |
|---|---|---|---|
| `registerShiftProvider(staffShiftProvider)` | S.2.6 | 5 o'zi | — |
| `getWorkDay` | `(userId, date) → WorkDay` (5.5.1) | 6, 9 | `isDayOff` (9.24.4) |
| `getTodayAttendance` | `(userIds, date?) → Map<userId, { state: 'DAY_OFF' \| 'AT_WORK' \| 'LEFT' \| 'NOT_ARRIVED', firstAt?, leftAt?, lateMinutes? }>` | 7, 8, 9 | `attendanceService.todayCells` (7), `getAttendanceToday` (8) |
| `attendanceService.checkIn`, `checkOut` | `({ userId, via: 'CRM' \| 'BOT', location: { lat, lng, accuracy? } }, actor)` | 9 | `checkIn(userId, { lat, lng, source })` (9) |
| `listDayOffOptions` | `(userId, actor) → string[]` | 9 | — |
| `setDayOff`, `cancelDayOff` | `({ userId, date, source: 'SELF' \| 'BOT' \| 'ADMIN' }, actor)` / `({ userId, date }, actor)` | 9 | — |
| `recordActivity` | `({ userId, at, kind: 'MESSAGE' \| 'CALL' \| 'EXTERNAL', source?, inZone? })` | 8, 9 | `staff.activity` hodisasi (8.11) |
| `attendanceReminders.staffNotStarted`, `fieldNotCheckedIn`, `teamDigest` | 5.11 | 6 | `getTeamToday` (9) |
| `registerPayrollSource('WORKS')` | S.2.12 | 8 | `PayrollWorkSource` |

5-modul o'zi chaqiradi: 2 `listInboundForPenalty`, 3 `getPenaltyTaskCandidates`, 4 `orders.payrollLines`, 4 `fx.getCurrentRate`.

### S.3.7. 6-modul
| Kanonik nom | Imzo | Kim chaqiradi | Eski / muqobil nom |
|---|---|---|---|
| `registerRule`, `registerReportSection` | S.2.11 | 7, 8, 9 | — |
| `getAutomationClientStates` | `(clientIds) → AutomationClientState[]` | 7 | `getConversationState(clientIds)` (6.10.1; 2-modul nomi bilan to'qnashardi) |
| `applyExtractedClientInfo` | `(clientId, extracted, actor, opts) → { applied }` | 9 (🔎 tugma va AI) | — |

6-modul o'zi chaqiradi (hisobot bo'limlari uchun): 1 `getLeadsDayStats`, 3 `listTasksForDigest`, 4 `orders.salesDayStats` va `crossSell.dailyStats`, 5 `attendanceReminders.*`. Savdo doskasidagi zanjir qadami va vazifa oynasidagi «SMS eslatma» frontend tomonidan 6-modul API'sidan olinadi (`GET /api/v1/automation/follow-up-chains?dealIds=`, `GET|POST /api/v1/automation/reminder-sms/:taskId`), 1 va 3-modul 6-modulni chaqirmaydi.

### S.3.8. 7-modul
| Kanonik nom | Imzo | Kim chaqiradi | Eski / muqobil nom |
|---|---|---|---|
| `registerHealthCheck`, `registerCleanupJob`, `cleanupReport`, `registerDataEntity`, `registerPrintable`, `renderHtmlToPdf` | S.2.9 | 0–9 | 9-modul `registerHealthCheck({ title, monitorable, level })` |
| `getStaffDailyMetrics` | `({ userIds, date }) → Record<userId, { messages, repliedClients, salesCount, salesSumUzs, overdueTasks, callsOut, callsIn, callsNotReached, talkSec }>` | 9 | `getStaffDailyMetrics(userId, date)` |
| `getTeamDailyAverages` | `({ segment, date }) → { messages, calls, repliedClients }` | 9 | `getTeamDailyAverages(date, segment)` |
| `getSalesToday` | `({ segment? }) → { count, sumUzs, bySeller }` | 9 | — |
| `getStaffPlan` | `({ userIds, date }) → Record<userId, { repliesTarget, callsTarget, avgReplies, avgCalls }>` (sozlama `analytics.dailyPlan`) | 9; 6-modul `morning_plan.plan` bo'limi orqali (registr; 6-modul 7-moduldan oldin quriladi, S.1.3) | `coach.plan` hisobi (9.13.3) |

7-modul `registerReportSection` bilan beradi: `daily_summary.employees` (javob qismi), `morning_plan.plan`, `morning_plan.weekCompare`.

### S.3.9. 8-modul
| Kanonik nom | Imzo | Kim chaqiradi | Eski / muqobil nom |
|---|---|---|---|
| `normalizeCode` | `packages/shared/catalog.ts` | 4, 8 | — |
| `getCourierEarnings`, `getMasterEarnings`, `getCourierDaySummary`, `getMasterDaySummary`, `getDailyDigest`, `countOnRoute` | 8.8.3 | 5 (WORKS manbasi ichida), 9 | — |
| Kuryer boti: `getCourierCard`, `listMyDeliveries`, `prepareClose`, `completeDelivery`, `getReturnReasons`, `returnDelivery`, `getMyCash`, `getMyToday` | 8.6 imzolari, birinchi argument `actor` | 9 | `listActiveDeliveries`, `getCourierCash`, `completeDelivery(id, …, actor)`, `returnDelivery(id, reason, actor)` (9.14.3) |
| Usta boti: `listServices`, `addListedWork`, `parseFreeWorkText`, `addFreeWork`, `getMyWorkToday` | 8.7.4 | 9 | `addMasterJob` (9) |
| Admin bot: `getCouriersOverview`, `getMastersOverview` | 8.8.1, 8.8.2 | 9 | `getCouriersToday`, `getMastersToday` (9) |

8-modul `registerReportSection` bilan beradi: `daily_summary.couriers`, `daily_summary.masters`, `team_digest.couriersOnRoad`; `registerPayrollSource('WORKS')`.

### S.3.10. 9-modul
9-modul boshqa modullar chaqiradigan servis bermaydi, faqat registrlarga amalga oshirish qo'yadi:
| Registr | Amalga oshirish |
|---|---|
| `registerChannelAdapter` (2) | Telegram Business, Telegram MTProto, Instagram, Messenger, WhatsApp, SMS |
| `registerMessageAssistant`, `registerTranscriber` (2) | AI tugmalari, Aisha STT |
| `registerExternalNotifier`, `registerPushSender('FCM')` (3) | Telegram bot, FCM |
| `registerPaymentProvider`, `registerOrderListParser` (4) | Payme, Click; AI ro'yxat ajratish |
| `registerRule('coach_daily')`, `registerReportSection('morning_plan', 'strategy')` (6) | Murabbiy |
| `registerHealthCheck`, `registerCleanupJob` (7) | 9.21 ro'yxati |
| `registerAiProvider`, `registerSmsService` (`lib/`) | Claude, Eskiz |

Ichki (boshqa modul chaqirmaydi): `processCompletedCall`, `resolveBotActor`, `WebhookIntake`.

---

## S.4. Hodisalar katalogi

### S.4.1. Domen hodisalari (`domainEvents`)
Payload `packages/shared/events.ts` dagi `DomainEventMap`da. «Rejim» — tinglovchi turi (S.1.5): **sync** emit qiluvchi tranzaksiyasida, qolgani **async** (commit'dan keyin). Jadvalda yo'q hodisani chiqarish taqiqlanadi: yangisi avval shu jadvalga qo'shiladi.

**0-modul**
| Hodisa | Payload | Tinglovchilar (rejim) |
|---|---|---|
| `user.created` | `{ userId, role, isActive }` | 1 taqsimlash a'zolari, 3 `users:segment` keshi, 5 birinchi jadval versiyasi (async) |
| `user.updated` | `{ userId, changes: { role?, isActive?, name?, locale?, login? } }` | 1, 3, 5, 8 (kuryer faolsizlantirildi), 9 (bot va qurilma keshi) (async) |
| `user.deleted` | `{ userId }` | 1, 3, 5, 8, 9 (async) |
| `session.revoked` | `{ sessionId, userId, reason }` | 3 push obunalarini o'chirish (async) |
| `settings.updated` | `{ keys: string[], scope }` | 5, 6, 7, keshlar (async) |

**1-modul**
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
| `deal.created` | `{ dealId, clientId, segment, status, leadSourceId? }` | 3 `NEW_DEAL` (UNSORTED bo'lsa), 6, 9 CAPI (async) |
| `deal.stage_changed` | `{ dealId, clientId, segment, from, to, toRole, actorType, at }` | 6 (async) |
| `deal.accepted` | `{ dealId, clientId, userId }` | socket |
| `deal.closed` | `{ dealId, clientId, status, reasonCode? }` | 3 vazifalarni bekor qilish, 6 (async) |
| `deal.won` | `{ dealId, clientId, amount?, manual, orderId?, closedAt }` | 4 qo'lda buyurtma (`manual = true`), 9 CAPI (async) |
| `deal.reopened` | `{ dealId, clientId }` | 6 (async) |
| `form.submitted` | `{ submissionId, leadSourceId, leadSourceName, leadSourceType, kind: 'FORM' \| 'LEAD_ADS', clientId, dealId, submittedAt, fields: { label, value }[] }` | 2 chat yozuvi, 3 `FORM_SUBMITTED`, 6 `form_signal`/`form_sms` (async) |
| `complaint.created` | `{ complaintId, clientId, orderId?, text, createdById }` | 2 chat yozuvi, 3 `COMPLAINT` (async) |
| `product_request.created` | `{ productRequestId, clientId, dealId?, text, createdById }` | 2 chat yozuvi, 3 `PRODUCT_REQUEST` (async) |

**2-modul**
| Hodisa | Payload | Tinglovchilar (rejim) |
|---|---|---|
| `message.received` | `{ messageId, clientId, dealId, segment, channel, accountId, identityId, type, kind: 'MESSAGE' \| 'COMMENT' \| 'FORM', textPreview, occurredAt, ownerIdAtReceive, isNewClient, isNewDeal }`. `CALL` turi uchun chiqmaydi | 3 `NEW_MESSAGE`, 6 proyeksiya va qoidalar, 7, 9 chek o'qish va Lead Ads teskari birlashtirish (async) |
| `message.sent` | `{ messageId, clientId, dealId, segment, authorType, userId?, channel, accountId, purpose?, at }` (birinchi `SENT`; telefondan yozilgan `EXTERNAL` echo ham) | 3 avto-vazifani yopish (`USER`, `EXTERNAL`), 5 faollik (`USER`), 6 proyeksiya, 7 (async) |
| `message.failed` | `{ messageId, clientId, userId?, authorType, channel, accountId, reason, purpose?, idempotencyKey? }` | 3 `MESSAGE_FAILED` (`USER` bo'lsa), 6 firing, 9 «Telegram topilmasa → SMS» (async) |
| `message.note_created` | `{ messageId, clientId, authorId, mentions, isAdminNote }` | 3 `MENTION` (async) |
| `conversation.replied` | `{ clientId, dealId, userId, via: 'MESSAGE' \| 'CALL', at }` | 3 bildirishnomalarni o'qilgan qilish, 6 proyeksiya va taymerlar (async) |
| `intervention.created` | `{ interventionId, userId, ownerId, clientId, kind, reasonCode }` | 3 `STAFF_INTERVENED` (async) |

**3-modul**
| Hodisa | Payload | Tinglovchilar (rejim) |
|---|---|---|
| `task.created` | `{ taskId, clientId, dealId, ownerId, type, origin, autoKind, dueAt }` | 6, 7 (async) |
| `task.updated` | `{ taskId, clientId, changes: { dueAt?, ownerId?, type?, origin? }, byUser: boolean }` | 6 zanjir kutishi (async) |
| `task.completed` | `{ taskId, clientId, dealId, type, result, comment, closedByType, closedById, closeReason }` | 2 chatga izoh (`closedByType = USER`), 6, 7 (async) |
| `task.cancelled` | `{ taskId, clientId, dealId, closeReason }` | 6 (async) |
| `task.due` | `{ taskId, clientId, ownerId, autoKind, dueAt, createdAt, meta }` | 6 `reminder_sms` (async) |

**4-modul**
| Hodisa | Payload | Tinglovchilar (rejim) |
|---|---|---|
| `order.created` | `{ orderId, clientId, segment, kind, sellerId, totalUzs, isTest }` | 7 (async) |
| `order.updated` | `{ orderId, fields }` | socket |
| `order.delivered` | `{ orderId, clientId, segment, kind, sellerId, totalUzs, acceptedUzs, createdAt, deliveredAt, isTest }` | 5 kesh, 6 `order_delivered_sms`, 7, 8 do'kon buyurtmasini `COMPLETED` (async) |
| `order.cancelled` | `{ orderId, clientId, segment, reason, isTest }` | 5, 7, 8 yetkazish va do'kon buyurtmasi, 9 (async) |
| `order.payment_changed` | `{ orderId, acceptedUzs, paidUzs }` | 5 (async) |
| `invoice.created` | `{ invoiceId, groupId, orderId, provider, amountUzs }` | socket |
| `invoice.paid`, `invoice.refunded` | `{ invoiceId, orderId, clientId, provider, amountUzs }` | 2 chatga ichki izoh, 5 (async) |
| `receipt.created` | `{ receiptId, clientId, matchStatus, orderId? }` | socket |
| `receipt.confirmed` | `{ receiptId, clientId, orderId?, locale }` | 2 mijozga avtoxabar (async) |
| `quote.saved` | `{ quoteId, clientId }` | socket |
| `product.changed`, `stock.changed` | `{ productIds }` | 8 katalog keshi (async), socket |
| `exchange_rate.changed` | `{ rate, source, effectiveAt }` | 5 `genAll++`, 8 do'kon narxi keshi (async), socket |

**5-modul**
| Hodisa | Payload | Tinglovchilar (rejim) |
|---|---|---|
| `schedule.changed` | `{ userId, validFrom }` | 1 `onShiftNow`, 6 eslatma vaqtlari, kesh (async) |
| `dayoff.changed` | `{ userId, date, action: 'SET' \| 'CANCEL', source }` | 1, 6, kesh (async) |
| `attendance.marked` | `{ userId, markId, kind, method, at }` | 6 eslatmani to'xtatish, 7 (async) |
| `attendance.mark_deleted` | `{ userId, markId }` | kesh |
| `attendance.office_learned` | `{ date, ip, reason }` | socket |
| `payroll.input_changed` | `{ userId, month, kind }` | kesh |
| `payroll.closed` | `{ userId, month, version, closureId }` | 7, 9 botda xabar (async) |
| `payroll.closure_deleted` | `{ closureId, userId, month }` | socket |

**6-modul**
| Hodisa | Payload | Tinglovchilar (rejim) |
|---|---|---|
| `automation.rule_changed` | `{ key, enabled, dryRun, actorId }` | 6 rejalovchi (async) |
| `automation.fired` | `{ ruleKey, firingId, action, clientId?, dealId?, taskId? }` | 7 (async) |
| `follow_up_chain.changed` | `{ dealId, clientId, status, step, nextStepAt }` | socket |

**7-modul**
| Hodisa | Payload | Tinglovchilar (rejim) |
|---|---|---|
| `monitor.alert_raised` | `{ checkKey, subject, group, code, params }` | 3 orqali push (7 o'zi `notify` + `sendPush` chaqiradi), 9 `group = backup` bo'lsa Telegram (async) |
| `monitor.alert_resolved` | `{ checkKey, subject }` | jurnal |
| `backup.finished` | `{ runId, kind, status, remoteStatus }` | socket |
| `data.job_finished` | `{ jobId, kind, entity, status, requestedById }` | socket; 7 o'zi `notify(DATA_JOB_FINISHED)` |
| `print.job_finished` | `{ jobId, status, requestedById }` | socket |
| `analytics.rolled_up` | `{ segment, days }` | ichki |

**8-modul**
| Hodisa | Payload | Tinglovchilar (rejim) |
|---|---|---|
| `delivery.created` | `{ deliveryId, orderId, clientId, courierId, createdById, notifyClient }` | 8 o'zi: mijozga xabar va kuryerga kartochka (async) |
| `delivery.delivered` | `{ deliveryId, orderId, clientId, courierId, createdById, cashToCollectUzs, cashCollectedUzs, shortfallUzs, feeUzs, notifyClient }` | 8 o'zi: mijozga xabar va `notify` (async) |
| `delivery.returned` | `{ deliveryId, orderId, clientId, courierId, createdById, reasonCode, reasonText, feeUzs }` | 8 o'zi `notify` (async) |
| `delivery.cancelled` | `{ deliveryId, orderId, courierId, cancelledById }` | 8 o'zi: kuryerga Telegram (async) |
| `delivery.updated` | `{ deliveryId, fields }` | socket |
| `courier.cash_received`, `courier.cash_handover_deleted` | `{ courierId, handoverId, amountUzs?, cashOnHandUzs }` | 8 o'zi: kuryerga Telegram (async) |
| `master_work.created`, `master_work.approved`, `master_work.deleted` | `{ workId, masterId, status, amountUzs }` | 8 o'zi `notify(MASTER_WORK_PENDING)` (`PENDING` bo'lsa) |
| `payroll.work_changed` | `{ userId, month }` | 5 `genUser++` (async) |
| `catalog.card_created/updated/deleted`, `catalog.oe_link_created/deleted`, `catalog.import_finished` | 8.11 | socket |
| `shop.order_created` | `{ shopOrderId, orderId, clientId, segment, isTest }` | 8 o'zi: lid (qayta urinish) va `notify(SHOP_ORDER_CREATED)` (async) |
| `shop.order_status_changed`, `shop.order_cancelled` | 8.11 | socket; `SHOP_ORDER_CANCELLED` |

**9-modul**
| Hodisa | Payload | Tinglovchilar (rejim) |
|---|---|---|
| `integration.status_changed` | `{ integrationId, kind, from, to, errorCode? }` | 7 (async), socket `admins` |
| `integration.inbound_failed` | `{ inboxId, provider, error }` | 7 |
| `call.completed` | `{ callId, clientId, segment, userId, direction, result, talkSec, startedAt, answeredAt?, endedAt, isNewClient, isWholesaleLine, isHidden, affectsDeal }` | 3 avto-vazifani yopish (`talkSec > 0`) va bildirishnomani o'qilgan qilish, 5 faollik (2 nuqta), 6 proyeksiya, 7 (async) |
| `call.missed` | `{ callId, clientId, segment, phone, line, at }` | 3 `MISSED_CALL`, 6 `missed_call` (async). `segment` — mijoz segmenti, `line` — `Call.line`: 6-modul `OTHER_SEGMENT_LINE` shartini shulardan hisoblaydi |
| `call.recording_attached` | `{ callId }` | 9 STT (async) |
| `transcript.completed` | `{ transcriptId, subjectType, subjectId, clientId, summary }` | 6 kartaga yozish, 9 murabbiy (async) |
| `coach.call_evaluated` | `{ callId, userId, clientId, score }` | socket |
| `coach.daily_report_ready` | `{ userId, date, grade }` | socket; 9 o'zi `sendPush` |
| `telegram.staff_linked`, `telegram.staff_unlinked` | `{ userId }` | socket |

**Olib tashlangan hodisalar** (ishlatilmaydi): `message.created` (domen; faqat socket nomi qoladi), `call.ended` → `call.completed`, `call.manual_talked` → `markConversationReplied`, `rate.updated` → `exchange_rate.changed`, `task.canceled` → `task.cancelled`, `task.due_changed` → `task.updated`, `staff.activity` → `recordActivity`, `instagram.comment_received` → `message.received { kind: 'COMMENT' }`, `receipt.detected` → `receipts.ingest`, `sms.dispatch_skipped` → chaqiruvchi natijasi, `notification.created` (domen), `products.import_finished` → `data.job_finished`, `auth.logout` → `session.revoked`, `user.deactivated` → `user.updated`.

### S.4.2. Socket hodisalari
Server → frontend. Xona qoidasi A.9: operator faqat ko'ra oladigan yozuv hodisasini oladi.
| Hodisa | Egasi | Xona | Payload |
|---|---|---|---|
| `session.revoked` | 0 | `session:{sid}` | `{ reason }` |
| `settings.updated` | 0 | hamma | `{ keys }` |
| `client.created`, `client.updated`, `client.assigned`, `client.segment_moved`, `client.merged`, `client.trashed`, `client.restored` | 1 | segment / `user:{ownerId}` / `admins` | S.4.1 payloadi |
| `deal.created`, `deal.stage_changed`, `deal.accepted`, `deal.closed`, `deal.reopened` | 1 | xuddi shunday | S.4.1 payloadi + `version` |
| `deal.primary_task_changed` | 1 (3 chaqiradi) | xuddi shunday | `{ dealId, clientId, primaryTask }` |
| `form.submitted` | 1 | xuddi shunday | `{ clientId, dealId }` |
| `message.created`, `message.updated` | 2 | `conv:{clientId}` (`ADMIN_NOTE` → `convadm:`) | 2.17.2 |
| `conversation.updated`, `conversation.removed` | 2 | `user:{ownerId}` / `segment:` / `admins` | 2.17.2 |
| `presence.changed` | 2 | `conv:{clientId}` va qatorni ko'ruvchilar | 2.14.3 |
| `task.created`, `task.updated`, `task.completed`, `task.cancelled`, `task.due` | 3 | `user:{ownerId}`, `admins` | 3.22.2 |
| `notification.created`, `notification.updated`, `notifications.read`, `badges.changed` | 3 | `user:{userId}` (`badges` — `admins` ham) | 3.22.2 |
| `order.*`, `invoice.*`, `receipt.*`, `quote.saved`, `product.changed`, `stock.changed`, `exchange_rate.changed` | 4 | `admins`, `segment:WHOLESALE`, `user:{sellerId}` | 4.18 |
| `pricelist.ready` | 4 | `user:{id}` | `{ id, clientId }` |
| `attendance.state`, `payroll.changed` | 5 | `user:{userId}`, `admins` | 5.19.1 |
| `schedule.changed`, `dayoff.changed`, `attendance.office_learned` | 5 | segment / `admins` | 5.19.1 |
| `automation.rule_changed`, `automation.rule_status`, `automation.fired`, `follow_up_chain.changed` | 6 | `admins` / segment | 6.9.1 |
| `monitor.updated`, `backup.progress`, `backup.finished` | 7 | `admins` | 7.13 |
| `data.job.progress`, `data.job.updated`, `print.job.updated` | 7 | `user:{requestedById}` | 7.13 |
| `delivery.*`, `courier.*`, `master_work.*`, `catalog.*`, `shop.order_*` | 8 | segment, `admins` | 8.11 |
| `integration.status`, `telephony.ringing`, `telephony.ring_ended`, `telephony.dial_status`, `transcript.completed`, `coach.call_evaluated`, `telegram.staff_linked/unlinked` | 9 | `admins` / `user:{id}` / mijozni ko'ruvchilar | 9.24.1 |

Frontend → server socket hodisalari S.2.13 da.

### S.4.3. Bildirishnoma turlari (`registerNotificationType`, 3-modul registri)
| Kod | Kim yaratadi | Auditoriya | Push | Saqlash | Ovoz |
|---|---|---|---|---|---|
| `NEW_MESSAGE` | 3 (`message.received`) | CLIENT | ✓ | SHORT | message |
| `MISSED_CALL` | 3 (`call.missed`) | CLIENT | ✓ | LONG | alert |
| `FORM_SUBMITTED` | 3 (`form.submitted`) | CLIENT | ✓ | LONG | form |
| `NO_REPLY` | 6 (`awaiting_reply_task`) | TARGETED | — | LONG | alert |
| `NEW_DEAL` | 3 (`deal.created`, `UNSORTED`) | CLIENT | — | LONG | message |
| `DEAL_ASSIGNED` | 3 (`client.assigned`) | TARGETED | — | LONG | — |
| `STAFF_INTERVENED` | 3 (`intervention.created`) | TARGETED | — | LONG | — |
| `MENTION` | 3 (`message.note_created`) | TARGETED | — | LONG | message |
| `MESSAGE_FAILED` | 3 (`message.failed`) | TARGETED | — | LONG | alert |
| `COMPLAINT` | 3 (`complaint.created`) | CLIENT | — | LONG | alert |
| `PRODUCT_REQUEST` | 3 (`product_request.created`) | CLIENT | — | LONG | — |
| `AUTOMATION_RULE_FAILING` | 6 (6.4.10) | TARGETED (`automation.adminAlerts`) | — | LONG | — |
| `MONITOR_ALERT` | 7 (7.7.5) | TARGETED (`monitor.read`) | ✓ | LONG | alert |
| `DATA_JOB_FINISHED` | 7 (7.9.5) | TARGETED | — | LONG | — |
| `DELIVERY_DELIVERED`, `DELIVERY_DELIVERED_SHORT`, `DELIVERY_RETURNED`, `COURIER_INACTIVE` | 8 (8.4.8) | TARGETED | — | LONG | — |
| `MASTER_WORK_PENDING` | 8 (`masterWorks.manage` egalariga) | TARGETED | — | LONG | — |
| `SHOP_ORDER_CREATED`, `SHOP_ORDER_CANCELLED` | 8 (8.10.5) | TARGETED | ✓ / — | LONG | message |
| `COACH_DAILY_REPORT` | 9 (9.13.3) | TARGETED | ✓ | SHORT | — |

### S.4.4. Avtomatik vazifa turlari (3-modul registri, 3.4.2 kodlari kanonik)
| Kanonik `kind` | Kim qo'yadi | Eski nomlar |
|---|---|---|
| `AWAITING_REPLY` | 6 | — |
| `PHONE_GIVEN` | 6 | — |
| `CALL_MISSED` | 6 | `MISSED_CALL` (5.17.3, 6.10.2) |
| `FORM_SIGNAL` | 6 | `FORM_CALL` (6.10.2) |
| `SILENCE_1`, `SILENCE_2`, `SILENCE_3` | 6 | `SILENCE` + qadam (6.10.2) |
| `CHAIN_STEP` | 6 | `FOLLOW_UP_STEP` (6.10.2) |
| `FOLLOW_UP_AUTO` | 6 | — |
| `PURCHASE_REMINDER` | 4 (to'g'ridan-to'g'ri `upsertAutoTask`) | `PURCHASE_FOLLOW_UP` (6.6.16), `POST_PURCHASE` + `createSystemTask` (4.8.6) |

6-modulning `closeOn: CONTACT | CALL_TALK` va `penaltyExempt` parametrlari registr xususiyatlariga almashtiriladi: `closeOn = ANY_CONTACT | CALL_ONLY`, `penaltyEligible` (S.10, 13-qaror).

---

## S.5. Ruxsatlar — yagona jadval

S.5.1. Bu jadval `packages/shared/permissions.ts` dagi `PERMISSIONS` va `ROLE_PERMISSIONS` ning yagona manbasi. 0.3.1 jadvali va modullarning «Yangi ruxsatlar» bandlari shu jadvalga havola qiladi. `MASTER` va `COURIER` CRM ruxsatlari bo'sh (0.3.2).

### S.5.2. CRM ruxsatlari (88 ta)
| Kalit | ADMIN | OPERATOR | WHOLESALE_MANAGER | Modul | Izoh |
|---|---|---|---|---|---|
| `auth.multiDevice` | ✓ | — | — | 0 | 0.6.5 |
| `users.read` | ✓ | — | — | 0 | |
| `users.readBasic` | ✓ | ✓ | ✓ | 0 | |
| `users.manage` | ✓ | — | — | 0 | |
| `sessions.manage` | ✓ | — | — | 0 | |
| `settings.read` | ✓ | — | — | 0 | |
| `settings.readPublic` | ✓ | ✓ | ✓ | 0 | |
| `settings.manage` | ✓ | — | — | 0 | Kanal akkauntlari, voronka, manbalar, zona, xizmat ham |
| `audit.read` | ✓ | — | — | 0 | |
| `segment.switch` | ✓ | — | — | 0 | `X-Segment`, socket `segment.set` |
| `clients.readAll` | ✓ | — | — | 1 | |
| `clients.assign` | ✓ | — | — | 1 | |
| `clients.export` | ✓ | — | — | 1 | 1.13.4 va 7.9 eksport |
| `clients.import` | ✓ | — | — | 1 | 7.9 import (7.14 dan ko'chdi) |
| `clients.trash` | ✓ | — | — | 1 | |
| `clients.merge` | ✓ | ✓ | ✓ | 1 | |
| `clients.history` | ✓ | — | — | 1 | |
| `clients.block` | ✓ | — | — | 1 | **Yangi**: `isBlocked` ni o'zgartirish (S.10, 20-qaror) |
| `clients.moveToWholesale` | ✓ | ✓ | — | 1 | |
| `clients.moveToRetail` | ✓ | — | ✓ | 1 | |
| `deals.reopenSpam` | ✓ | — | — | 1 | |
| `messages.adminNotes` | ✓ | — | — | 2 | |
| `messages.writeOthersNoReason` | ✓ | — | — | 2 | |
| `templates.manage` | ✓ | — | — | 2 | |
| `interventions.read` | ✓ | — | — | 2 | |
| `channels.simulate` | ✓ | — | — | 2 | 2-modul TEST kanali va 9-modul `dev/simulate` yo'llari (ikkalasi) |
| `tasks.bulk` | ✓ | — | — | 3 | |
| `tasks.readAll` | ✓ | — | — | 3 | |
| `notifications.allClients` | ✓ | — | — | 3 | Admin nusxasi; avto-vazifaning oxirgi zaxira egasi (3.12.4) |
| `orders.create` | ✓ | ✓ | ✓ | 4 | |
| `orders.deliver` | ✓ | — | — | 4 | |
| `orders.readAll` | ✓ | — | ✓ | 4 | |
| `orders.wholesalePayments` | ✓ | — | ✓ | 4 | |
| `products.read` | ✓ | ✓ | ✓ | 4 | |
| `products.manage` | ✓ | — | — | 4 | Tovar, kurs, ombor; tovar CSV import **va** eksport (7.14 dagi `products.import`/`products.export` shunga qo'shildi) |
| `products.costPrice` | ✓ | — | — | 4 | |
| `invoices.create` | ✓ | ✓ | ✓ | 4 | |
| `invoices.readAll` | ✓ | — | — | 4 | |
| `receipts.manage` | ✓ | ✓ | ✓ | 4 | |
| `priceLists.create` | ✓ | ✓ | ✓ | 4 | |
| `priceLists.upload` | ✓ | — | — | 4 | |
| `postal.calculate` | ✓ | ✓ | — | 4 | |
| `payroll.readAll` | ✓ | — | — | 5 | |
| `payroll.readOwn` | ✓ | ✓ | ✓ | 5 | |
| `payroll.manage` | ✓ | — | — | 5 | «Dollar kursi» ni ham kiritadi (`fx.setRate MANUAL`) |
| `attendance.self` | — | ✓ | ✓ | 5 | Botdagi usta va kuryerga `BOT_PERMISSIONS` orqali |
| `attendance.manage` | ✓ | — | — | 5 | |
| `schedule.read` | ✓ | ✓ | ✓ | 5 | |
| `schedule.manage` | ✓ | — | — | 5 | |
| `automation.read` | ✓ | — | — | 6 | |
| `automation.manage` | ✓ | — | — | 6 | |
| `automation.adminAlerts` | ✓ | — | — | 6 | 6-modul «ADMINS» qabul qiluvchilari |
| `automation.personalReports` | — | ✓ | ✓ | 6 | Ertalabki reja |
| `automation.reminderSms` | ✓ | ✓ | ✓ | 6 | |
| `analytics.read` | ✓ | — | — | 7 | |
| `analytics.manage` | ✓ | — | — | 7 | |
| `dashboard.read` | ✓ | ✓ | ✓ | 7 | |
| `dashboard.team` | ✓ | — | — | 7 | |
| `search.global` | ✓ | ✓ | ✓ | 7 | |
| `monitor.read` | ✓ | — | — | 7 | `MONITOR_ALERT` oluvchilar |
| `monitor.manage` | ✓ | — | — | 7 | |
| `backup.read` | ✓ | — | — | 7 | |
| `backup.run` | ✓ | — | — | 7 | |
| `backup.download` | ✓ | — | — | 7 | |
| `deliveries.read` | ✓ | ✓ | ✓ | 8 | |
| `deliveries.create` | ✓ | ✓ | ✓ | 8 | |
| `deliveries.cancel` | ✓ | ✓ | ✓ | 8 | O'zi yaratganini |
| `deliveries.manage` | ✓ | — | — | 8 | Yetkazish xabarnomalarini oluvchi «adminlar» |
| `deliveries.seeFee` | ✓ | — | — | 8 | |
| `couriers.cash` | ✓ | — | — | 8 | |
| `masterWorks.read` | ✓ | — | — | 8 | |
| `masterWorks.manage` | ✓ | — | — | 8 | `MASTER_WORK_PENDING` oluvchilar |
| `services.read` | ✓ | ✓ | ✓ | 8 | |
| `catalog.read` | ✓ | ✓ | ✓ | 8 | |
| `catalog.write` | ✓ | ✓ | ✓ | 8 | |
| `catalog.delete` | ✓ | — | — | 8 | |
| `catalog.import` | ✓ | — | — | 8 | |
| `catalog.ai` | ✓ | ✓ | ✓ | 8 | |
| `shop.orders` | ✓ | ✓ | ✓ | 8 | |
| `shop.manage` | ✓ | — | — | 8 | |
| `integrations.manage` | ✓ | — | — | 9 | |
| `telephony.dial` | ✓ | ✓ | ✓ | 9 | |
| `telephony.devices.manage` | ✓ | — | — | 9 | |
| `calls.readAll` | ✓ | — | — | 9 | |
| `stt.transcribe` | ✓ | ✓ | ✓ | 9 | 2-modul `POST /messages/:id/transcribe` yo'lida tekshiriladi |
| `ai.use` | ✓ | ✓ | ✓ | 9 | 2-modul `…/ai/suggest\|summarize\|extract` yo'llarida tekshiriladi |
| `coach.readAll` | ✓ | — | — | 9 | |
| `telegram.linkOthers` | ✓ | — | — | 9 | |

Birlashtirilgan yoki olib tashlangan kalitlar: `products.import`, `products.export` → `products.manage`; 9-moduldagi simulyatsiya ruxsati `integrations.manage` → `channels.simulate`.

### S.5.3. Bot ruxsatlari (`BOT_PERMISSIONS`)
CRM yo'llarida ishlatilmaydi. Bot actor'ining ruxsatlari: `ROLE_PERMISSIONS[role] ∪ BOT_PERMISSIONS[role]` (S.2.1). Servis ichida `assertPermission(actor, key)` bilan tekshiriladi.
| Rol | Kalitlar | Nima uchun |
|---|---|---|
| `COURIER` | `courier.self`, `attendance.self` | O'z yetkazishlari va naqdi (8.6); Keldim/Ketdim va dam olish kuni (5.8.7, 5.4.3) |
| `MASTER` | `master.self`, `attendance.self` | O'z ishlari (8.7.4); Keldim/Ketdim va dam olish kuni |
| `OPERATOR`, `WHOLESALE_MANAGER`, `ADMIN` | — | CRM ruxsatlari yetarli |

---

## S.6. Sozlamalar — yagona registr

S.6.1. Registr `packages/shared/settings/registry.ts` da, har modul o'z kalitlarini `registerSettings` bilan qo'shadi (0.7.1). Scope: `GLOBAL` yoki `segment` (`RETAIL`/`WHOLESALE` alohida qiymat). Public — `GET /settings/public` da qaytadi. Maxfiy qiymat sozlamaga yozilmaydi (9.2.2). Sxemalar modul fayllaridagi bandda; bu yerda faqat nom, scope, public, standart va egasi. Jami **151** kalit.

| Kalit | Scope | Public | Standart | Egasi | Izoh |
|---|---|---|---|---|---|
| `company.name` | GLOBAL | ✓ | `"CRM"` | 0 | |
| `company.logoUrl` | GLOBAL | ✓ | `null` | 0 | `publicFileUrl` qiymati |
| `company.timezone` | GLOBAL | ✓ | `"Asia/Tashkent"` | 0 | |
| `company.workHours` | GLOBAL | ✓ | `{ start: "09:00", end: "20:00" }` | 0 | |
| `company.segments` | GLOBAL | ✓ | `["RETAIL","WHOLESALE"]` | 0 | |
| `company.defaultLocale` | GLOBAL | ✓ | `"uz"` | 0 | |
| `company.currency` | GLOBAL | ✓ | `{ base: "UZS", secondary: "USD", fallbackRate: "12100" }` | 0 | `fallbackRate` faqat `ExchangeRate` bo'sh bo'lsa (S.2.7) |
| `security.loginRateLimit` | GLOBAL | — | `{ maxAttempts: 8, windowMinutes: 15 }` | 0 | |
| `security.sessionDays` | GLOBAL | — | `14` | 0 | |
| `audit.retentionDays` | GLOBAL | — | `365` | 0 | **Qo'shildi** (0.8.2 da ishlatilgan, 0.7.3 da yo'q edi); 30–3650 |
| `leads.unsortedEnabled` | segment | — | `true` | 1 | |
| `leads.duplicateControl` | segment | — | `true` | 1 | |
| `sales.wonOnlyFromOrder` | GLOBAL | ✓ | `false` | 1 | |
| `deals.lostReasons` | GLOBAL | ✓ | 1.7.3 dagi 9 ta | 1 | |
| `clients.regions` | GLOBAL | ✓ | 14 ta viloyat | 1 | |
| `clients.sources` | GLOBAL | ✓ | 8 ta | 1 | |
| `vehicles.types` | GLOBAL | ✓ | Benzin 100, Gibrid 200, Elektr 300 | 1 | |
| `wholesale.priceTypes` | GLOBAL | ✓ | `[]` | 1 (sxema 4) | Element `{ code, name, currency }` (4.21) |
| `company.ownPhones` | GLOBAL | — | `[]` | 1 | |
| `messages.interventionReasonRequired` | segment | — | `RETAIL: true`, `WHOLESALE: false` | 2 | |
| `messages.interventionReasons` | GLOBAL | ✓ | 6 ta | 2 | 9-modul qo'ng'iroq sababi ham shundan |
| `messages.outboundRetries` | GLOBAL | — | `3` | 2 | |
| `messages.uncertainAfterSeconds` | GLOBAL | ✓ | `180` | 2 | |
| `messages.savedLocations` | GLOBAL | ✓ | `[]` | 2 | |
| `files.maxUploadBytes` | GLOBAL | ✓ | `8388608` | 2 | |
| `tasks.defaultDueTime` | GLOBAL | ✓ | `"14:00"` | 3 | |
| `tasks.autoInactiveDays` | GLOBAL | — | `30` | 3 | |
| `notifications.retention` | GLOBAL | — | `{ newMessageDays: 2, otherDays: 30 }` | 3 | |
| `notifications.adminCopy` | GLOBAL | — | `true` | 3 | |
| `push.promptSnoozeDays` | GLOBAL | ✓ | `3` | 3 | |
| `orders.numberPrefix` | GLOBAL | ✓ | `"Z"` | 4 | |
| `orders.paymentMethods` | GLOBAL | ✓ | 6 ta | 4 | |
| `orders.paymentFirms` | GLOBAL | ✓ | `[]` | 4 | |
| `orders.postSaleReminder` | GLOBAL | — | `{ enabled: true, time: "10:00", text: {uz,ru}, categoryDays: [] }` | 4 | |
| `orders.wholesaleDealStageId` | WHOLESALE | — | `null` | 4 | |
| `orders.wholesaleReadyText` | GLOBAL | ✓ | 4.21 | 4 | |
| `products.chatText` | GLOBAL | ✓ | 4.21 | 4 | |
| `payments.invoiceMinAmountUzs` | GLOBAL | ✓ | `"1000"` | 4 | |
| `payments.invoiceShareText` | GLOBAL | ✓ | 4.21 | 4 | |
| `payments.receiptConfirmedText` | GLOBAL | — | 4.21 | 4 | |
| `payments.receiptMatchTolerance` | GLOBAL | — | `{ percent: "1", minUzs: "1000" }` | 4 | |
| `postal.tariffs` | GLOBAL | ✓ | `{ brackets: [], extraPerKgUzs: null }` | 4 | |
| `staff.defaultSchedule` | GLOBAL | — | `{ start: "09:00", end: "19:00", lunchMinutes: 60 }` | 5 | |
| `staff.dayOffHorizonDays` | GLOBAL | ✓ | `14` | 5 | |
| `staff.hiddenUserIds` | GLOBAL | — | `[]` | 5 | |
| `attendance.officeNetworks` | GLOBAL | — | `[]` | 5 | |
| `attendance.officeLocations` | GLOBAL | — | `[]` | 5 | |
| `attendance.radiusMeters` | GLOBAL | — | `200` | 5 | |
| `attendance.gpsAccuracyCapMeters` | GLOBAL | — | `150` | 5 | |
| `attendance.learning` | GLOBAL | — | 5.21 | 5 | |
| `attendance.ping` | GLOBAL | ✓ | `{ firstDelaySeconds: 8, intervalMinutes: 10 }` | 5 | |
| `attendance.maxGapMinutes` | GLOBAL | ✓ | `40` | 5 | |
| `attendance.lateGraceMinutes` | GLOBAL | ✓ | `10` | 5 | |
| `attendance.undertimeGraceMinutes` | GLOBAL | ✓ | `10` | 5 | |
| `attendance.reminders` | GLOBAL | — | 5.21 | 5 | Vaqt sharti; yoqish/o'chirish `AutomationRule`da (6) |
| `payroll.calcStartDate` | GLOBAL | — | `null` | 5 | |
| `payroll.profitSharePercent` | GLOBAL | — | `"10"` | 5 | |
| `payroll.brandRates` | GLOBAL | — | `[]` | 5 | |
| `payroll.responsePenalty` | GLOBAL | — | `{ amountUsd: "0.50", thresholdMinutes: 15, cutoffBeforeEndMinutes: 15 }` | 5 | |
| `payroll.taskPenalty` | GLOBAL | — | `{ perDayUsd: "0.25", maxPerTaskUsd: "1.00" }` | 5 | |
| `automation.nextDayDueTime` | GLOBAL | — | `"10:00"` | 6 | |
| `automation.aiStage` | GLOBAL | — | 6.12 | 6 | |
| `automation.silence` | GLOBAL | — | `{ minutes: 15, lookbackDays: 3 }` | 6 | |
| `automation.followUpChain` | GLOBAL | — | `{ stepTime: "10:00", days: 2, batchSize: 25 }` | 6 | |
| `automation.staleLead` | GLOBAL | — | 6.12 | 6 | |
| `automation.awaitingReply` | GLOBAL | — | 6.12 | 6 | |
| `automation.overdueAlert` | GLOBAL | — | `{ afterMinutes: 15, perEmployeeMax: 8 }` | 6 | |
| `automation.formSignal` | GLOBAL | — | 6.12 | 6 | |
| `automation.formSms` | GLOBAL | — | `{ staleMinutes: 30 }` | 6 | **O'zgardi**: `dailyLimit`, `phoneCooldownHours` → `sms.limits`; `dayText`, `nightText` → `sms.templates` |
| `automation.missedCall` | GLOBAL | — | `{ maxRecipients: 3 }` | 6 | `lookbackHours` olib tashlandi (RECONCILE yo'q, S.10, 19-qaror) |
| `automation.phoneGiven` | GLOBAL | — | `{ dueMinutes: 15, noTalkDays: 7 }` | 6 | |
| `automation.aiExtract` | GLOBAL | — | 6.12 | 6 | |
| `automation.nightAutoReply` | GLOBAL | — | 6.12 | 6 | `window` — 9-moduldagi `ai.autoReply.hours` o'rniga ham shu |
| `automation.reminderSms` | GLOBAL | — | `{ window: {start:"10:00",end:"19:00"}, batch: { max: 30, perMinutes: 10 }, categoryIds: [] }` | 6 | **O'zgardi**: `productCodes` → `categoryIds`; `text` → `sms.templates.padReminder` |
| `automation.reports` | GLOBAL | — | `{ dailySummaryAt: "19:30", morningPlanWindow: {start:"09:00",end:"11:00"}, teamDigestWindow: {start:"10:30",end:"12:00"}, fallbackTips: { uz: [], ru: [] } }` | 6 | `fallbackTips` — 9-moduldagi `coach.defaultTips` shu yerga qo'shildi |
| `automation.retention` | GLOBAL | — | `{ runsDays: 30, firingsDays: 90 }` | 6 | |
| `analytics.sourceGroups` | GLOBAL | — | 7.15 | 7 | |
| `analytics.advice` | GLOBAL | — | 7.15 | 7 | |
| `analytics.firstResponse` | GLOBAL | ✓ | `{ goodMinutes: 5, badMinutes: 30 }` | 7 | |
| `analytics.dailyPlan` | GLOBAL | — | `{ multiplier: 1.1, minReplies: 5, minCalls: 3, lookbackWorkdays: 7, workdayWindowDays: 14, workdayMinActions: 3 }` | 7 | **Ko'chdi**: 9-moduldagi `coach.plan` |
| `monitor.intervalMinutes` | GLOBAL | — | `20` | 7 | |
| `monitor.alertCooldownHours` | GLOBAL | — | `12` | 7 | |
| `monitor.disk` | GLOBAL | — | `{ warnFreePct: 20, critFreePct: 10 }` | 7 | |
| `monitor.ignored` | GLOBAL | — | `[]` | 7 | 9-moduldagi `monitoring.mutedKeys` va `Integration.isMonitored` shu yerga qo'shildi |
| `data.maxImportMb` | GLOBAL | — | `50` | 7 | |
| `data.fileRetentionDays` | GLOBAL | — | `7` | 7 | |
| `print.fileRetentionDays` | GLOBAL | — | `7` | 7 | |
| `print.rulesBook` | GLOBAL | — | bo'sh | 7 | |
| `delivery.returnPercent` | GLOBAL | — | `50` | 8 | |
| `delivery.returnReasons` | GLOBAL | ✓ | 4 ta | 8 | |
| `delivery.messages` | GLOBAL | — | 8.14 | 8 | |
| `delivery.mapUrlTemplate` | GLOBAL | — | Google Maps | 8 | |
| `catalog.positions` | GLOBAL | ✓ | 3 ta | 8 | |
| `catalog.externalLookups` | GLOBAL | ✓ | `[]` | 8 | |
| `catalog.clientTextTemplates` | GLOBAL | — | 8.14 | 8 | |
| `shop.enabled` | GLOBAL | ✓ | `false` | 8 | |
| `shop.testMode` | GLOBAL | — | `true` | 8 | |
| `shop.contacts` | GLOBAL | — | `{ phone: null, telegram: null }` | 8 | |
| `shop.deliveryMethods` | GLOBAL | — | 3 ta | 8 | |
| `shop.stockLabels` | GLOBAL | — | `{ lowMax: 3 }` | 8 | |
| `shop.priceRoundTo` | GLOBAL | — | `100` | 8 | |
| `shop.featuredCount` | GLOBAL | — | `8` | 8 | |
| `shop.orderPrefix` | GLOBAL | — | `"S"` | 8 | |
| `shop.orderLimitPerHour` | GLOBAL | — | `10` | 8 | |
| `shop.sessionDays` | GLOBAL | — | `30` | 8 | |
| `shop.otp` | GLOBAL | — | 8.14 | 8 | |
| `shop.otpText` | GLOBAL | — | 8.14 | 8 | |
| `shop.wholesaleLoginLimit` | GLOBAL | — | `{ maxAttempts: 10, windowMinutes: 15 }` | 8 | |
| `shop.leadNames` | GLOBAL | — | 8.14 | 8 | |
| `company.ownChannelIds` | GLOBAL | — | `[]` | 9 | |
| `integrations.rateLimits` | GLOBAL | — | 9.26 | 9 | |
| `meta.graphVersion` | GLOBAL | — | `"v23.0"` | 9 | |
| `meta.capi` | GLOBAL | — | `{ enabled: false, sendLeads: false }` | 9 | `meta.capi.enabled` va `meta.capi.sendLeads` bitta kalitga birlashtirildi |
| `telegram.handoffText` | GLOBAL | — | `"Assalomu alaykum! Kod:"` | 9 | |
| `telegram.handoffMinutes` | GLOBAL | — | `20` | 9 | |
| `telegram.companyStickerSet` | GLOBAL | — | `null` | 9 | |
| `telegram.helpText` | GLOBAL | — | seed | 9 | |
| `sms.adQuietHours` | GLOBAL | ✓ | `{ start: "18:00", end: "09:00" }` | 9 | |
| `sms.templates` | GLOBAL | — | `{ formDay: "", formNight: "", tgNotFound, orderDelivered, padReminder }` (seed) | 9 | `orderReady` → `orderDelivered`; 6-modul matnlari shu yerda |
| `sms.limits` | GLOBAL | — | `{ formLeadDaily: 150, formLeadPerPhoneHours: 24, padReminderPerTick: 30, tgNotFoundPerClientPerDay: 1 }` | 9 | **Yangi**: `sms.auto.*` va `automation.formSms` limitlari birlashtirildi |
| `sms.tgNotFoundEnabled` | GLOBAL | — | `true` | 9 | `sms.auto.tgNotFound.enabled` o'rniga |
| `sms.balanceWarnUzs` | GLOBAL | — | `30000` | 9 | `monitoring.smsBalanceThreshold` o'rniga |
| `telephony.deviceMonitorHours` | GLOBAL | — | `{ start: "09:30", end: "19:00" }` | 9 | |
| `telephony.deviceOfflineMinutes` | GLOBAL | — | `30` | 9 | |
| `telephony.ownerFirstRingSec` | GLOBAL | — | `10` | 9 | |
| `stt.auto` | GLOBAL | — | `{ enabled: true, calls: true, voiceMessages: false }` | 9 | |
| `stt.language` | GLOBAL | — | `"uz"` | 9 | |
| `stt.minCallSec` | GLOBAL | — | `90` | 9 | |
| `stt.dailyLimitMinutes` | GLOBAL | — | `12` | 9 | |
| `stt.perUserDaily` | GLOBAL | — | `4` | 9 | |
| `stt.pricePerMinute` | GLOBAL | — | `null` | 9 | |
| `stt.balanceWarnMinutes` | GLOBAL | — | `30` | 9 | |
| `ai.models` | GLOBAL | — | `{ main: "claude-opus-5-5", fast: "claude-haiku-5-5" }` | 9 | |
| `ai.tasks` | GLOBAL | — | 9.12.1 | 9 | |
| `ai.companyInfo` | GLOBAL | — | `""` | 9 | |
| `ai.prompts` | GLOBAL | — | seed | 9 | |
| `ai.limits` | GLOBAL | — | `{ perUserHourly, systemHourly, catalog: { textPerHour: 60, imagePerHour: 150 } }` | 9 | 8-moduldagi `limits.catalogAi` → `ai.limits.catalog` |
| `ai.monthlyBudgetUsd` | GLOBAL | — | `null` | 9 | |
| `ai.pricing` | GLOBAL | — | 9.12.5 | 9 | |
| `ai.receipts` | GLOBAL | — | `{ enabled: true }` | 9 | `ai.receipts.enabled` o'rniga |
| `coach.enabled` | GLOBAL | — | `true` | 9 | |
| `coach.minTalkSec` | GLOBAL | — | `25` | 9 | |
| `coach.minTextChars` | GLOBAL | — | `80` | 9 | |
| `coach.lookbackDays` | GLOBAL | — | `3` | 9 | |
| `coach.batchSize` | GLOBAL | — | `4` | 9 | |
| `coach.dailyReportAt` | GLOBAL | — | `"19:30"` | 9 | |
| `coach.grade` | GLOBAL | — | 9.26 | 9 | |
| `onec.enabled` | GLOBAL | — | `false` | 9 | |
| `onec.productsIntervalMin` | GLOBAL | — | `15` | 9 | |
| `onec.vehiclesIntervalHours` | GLOBAL | — | `6` | 9 | |
| `system.sandbox` | GLOBAL | ✓ | `INTEGRATIONS_MODE = sandbox` dan | 9 | Faqat o'qish, bazaga yozilmaydi |

S.6.2. **Olib tashlangan kalitlar:** `sms.auto.formLead`, `sms.auto.orderReady`, `sms.auto.padReminder`, `sms.auto.tgNotFound` (yoqish — `AutomationRule`, limit — `sms.limits`, matn — `sms.templates`), `monitoring.smsBalanceThreshold`, `monitoring.mutedKeys`, `limits.catalogAi`, `coach.plan`, `coach.morningWindow` (→ `automation.reports.morningPlanWindow`), `coach.defaultTips`, `ai.autoReply.*` (→ `automation.nightAutoReply`), `meta.capi.enabled`, `meta.capi.sendLeads`, `ai.receipts.enabled`.

S.6.3. **Qoidalar yoqilganligi** sozlamada emas, `AutomationRule.enabled` va `enabledAt` da (6.16, 15-qaror). Bunga avtomatik SMS turlari ham kiradi (`form_sms`, `order_delivered_sms`, `reminder_sms`).

---

## S.7. Env kalitlari (`.env`)

Zod bilan ishga tushishda tekshiriladi (A.6). «Majburiy» — yo'q bo'lsa server ishga tushmaydi. Env sozlamadan farqi: bazaga bog'liq bo'lmasligi kerak bo'lgan yoki maxfiy qiymatlar.

| Kalit | Majburiy | Standart | Egasi | Izoh |
|---|---|---|---|---|
| `NODE_ENV` | ✓ | — | 0 | `development` / `test` / `production` |
| `PORT` | — | `3000` | 0 | |
| `DATABASE_URL` | ✓ | — | 0 | |
| `REDIS_URL` | ✓ | — | 0 | |
| `JWT_ACCESS_SECRET` | ✓ | — | 0 | ≥ 32 bayt (0.6.1) |
| `WEB_ORIGIN` | ✓ | — | 0 | CORS |
| `TRUST_PROXY` | — | `false` | 0 | 0.6.4 |
| `PUBLIC_BASE_URL` | prod'da ✓ | `http://localhost:3000` | 0 | Webhook va callback manzillari (9) |
| `APP_VERSION` | ✓ | — | 0 | `X-App-Version` (S.2.13) |
| `MIN_CLIENT_VERSION` | — | `APP_VERSION` | 0 | `426 CLIENT_OUTDATED` chegarasi |
| `LOG_LEVEL` | — | `info` | 0 | Pino |
| `ENCRYPTION_KEY` | ✓ | — | 0 | base64, 32 bayt; AES-256-GCM (A.6, 9.2.2). Do'kon OTP HMAC kaliti shundan HKDF bilan olinadi (`info = "shop-otp"`) |
| `ENCRYPTION_KEY_ID` | — | `"k1"` | 0 | Kalit almashtirish |
| `ENCRYPTION_KEYS_OLD` | — | `""` | 0 | `id:base64` vergul bilan |
| `WORKER_QUEUES` | — | `all` | 0 | Worker jarayoni qaysi navbatlarni oladi (7.12) |
| `STORAGE_DRIVER` | — | `local` | 0 | `local` \| `s3` |
| `FILES_DIR` | ✓ | — | 0 | Lokal fayllar ildizi va `workDir()` (`exports/`, `imports/`, `print/`, `tmp/`). 2-modul `STORAGE_LOCAL_DIR` va 8-modul `UPLOAD_DIR` o'rniga |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` | `STORAGE_DRIVER=s3` da ✓ | — | 0 | |
| `FILE_URL_SECRET` | ✓ | — | 2 | ≥ 32 bayt, imzolangan fayl havolasi (2.11.4) |
| `TEST_CHANNEL_ENABLED` | — | dev/test `true`, prod `false` | 2 | 2.10.5 |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | ✓ | — | 3 | `pnpm vapid:generate` (3.17.1). 9-modul VAPID'ni bazada saqlamaydi |
| `BACKUP_ENABLED` | — | `false` | 7 | 7.8.2 |
| `BACKUP_INTERVAL_MINUTES` | — | `60` | 7 | ≥ 5 |
| `BACKUP_LOCAL_DIR` | zaxira uchun ✓ | — | 7 | |
| `BACKUP_LOCAL_KEEP` | — | `24` | 7 | |
| `BACKUP_PRE_RESTORE_KEEP` | — | `10` | 7 | |
| `BACKUP_ENCRYPTION_PASSPHRASE` | tashqi joy uchun ✓ | — | 7 | ≥ 16 belgi |
| `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY`, `BACKUP_S3_SECRET_KEY`, `BACKUP_S3_PREFIX` | — | — | 7 | |
| `BACKUP_REMOTE_KEEP_DAYS` | — | `30` | 7 | |
| `BACKUP_FILES_MAX_MB` | — | `300` | 7 | Faqat `STORAGE_DRIVER=local` da fayllar zaxiraga olinadi |
| `EXTERNAL_CHECKS_ENABLED` | — | `INTEGRATIONS_MODE = live` bo'lsa `true` | 7 | 7.7.6 |
| `JWT_SHOP_SECRET` | `shop.enabled` bo'lsa ✓ (ishga tushishda doim tekshiriladi) | — | 8 | ≥ 32 bayt, xodim kalitidan boshqa |
| `SHOP_ORIGIN` | — | `WEB_ORIGIN` | 8 | Do'kon CORS |
| `INTEGRATIONS_MODE` | — | prod `live`, dev/test `sandbox` | 9 | `live` \| `sandbox` \| `off`. 6-moduldagi `EXTERNAL_SEND_MODE` o'rniga (S.10, 7-qaror) |

**Frontend (build vaqtida):** `VITE_APP_VERSION` (✓), `VITE_APP_NAME` (✓, PWA manifest), `VITE_REQUEST_TIMEOUT_MS` (`15000`), `VITE_PUSH_ENABLED` (`false`; 3-modul ulangach `true`).

**Olib tashlangan:** `EXTERNAL_SEND_MODE` (→ `INTEGRATIONS_MODE`), `STORAGE_LOCAL_DIR`, `UPLOAD_DIR` (→ `FILES_DIR`).

---

> **Qo'shimcha (15.12.2026, 4-modul):** `PDF_CHROMIUM_PATH` — PDF yasash uchun Chromium yo'li (ixtiyoriy; berilmasa tizimdan qidiriladi). Serverda Chromium o'rnatilgan bo'lishi shart, aks holda prays PDF ishlamaydi.

## S.8. Ma'lumot modeli egaligi

Jadvalga faqat egasi migratsiya yozadi. «Boshqalar so'ragan» — shartnoma bo'yicha egasi qo'shadigan yoki o'zgartiradigan ustunlar.

| Modul | Jadvallar | Boshqalar so'ragan o'zgarishlar (egasi qiladi) |
|---|---|---|
| 0 | `User`, `Session`, `Setting`, `AuditLog` | Redis `sess:{sid}` qiymatiga `deviceType` (5) |
| 1 | `PipelineStage`, `Client`, `ClientPhone`, `ClientIdentity`, `ClientVehicle`, `ClientAddress`, `ClientWholesaleProfile`, `ClientStar`, `VehicleModel`, `CustomFieldDefinition`, `LeadSource`, `FormSubmission`, `DistributionConfig`, `Complaint`, `ProductRequest`, `ClientEvent`, `Deal` | `Deal.primaryTaskId uuid?`, `Deal.primaryTaskDueAt timestamptz?` + indeks `(segment, status) WHERE "primaryTaskId" IS NULL` (3); `Deal.autoMessageCounter` **olib tashlanadi** (6); `Client.lastInboundPreview` (120), `Client.lastInboundChannel` (2 doska uchun, S.10); `VehicleModel`: `make`, `model`, `name`, `imageUrl?`, `externalId?`, `isActive`, `searchText`, `UNIQUE (make, model)` normallashtirilgan (4, 8, 9); `ProductRequest.resolution` ga `FOUND` (3); `FormSubmission.kind` (`FORM`/`LEAD_ADS`), `submittedAt`, `externalId?` (9); `ClientEvent (createdAt)` indeksi (7) |
| 2 | `Message`, `MessageExternalRef`, `Conversation`, `ChannelAccount`, `File`, `MessageTemplate`, `MessageDraft`, `Intervention`, `MessageTranscript` | `Message.ownerIdAtReceive uuid?` + indeks `(ownerIdAtReceive, createdAt) WHERE direction = 'IN'` (5); `Message.purpose String?` (5, 6); `Message.createdAt` BRIN (7); `ChannelAccount.integrationId uuid?` noyob, `credentialsEnc`/`status`/`lastError*` olib tashlanadi (9); `File.purpose`, `File.visibility`, `File.ownerType?`, `File.ownerId?` (4, 8). Trigger `Client`/`Deal` → `Conversation` 2-modul migratsiyasida |
| 3 | `Task`, `TaskDedupKey`, `Notification`, `PushSubscription` | `TaskStatus.CANCELED` → `CANCELLED`, `canceledAt` → `cancelledAt`; `Notification.type` enum → `String` (registr); `PushSubscription.type` (`WEBPUSH`/`FCM`), `p256dh`, `auth` ixtiyoriy (9) |
| 4 | `Brand`, `ProductCategory`, `Warehouse`, `Product`, `ProductPrice`, `ProductStock`, `ProductFit`, `StockMovement`, `ExchangeRate`, `Order`, `OrderItem`, `OrderPayment`, `Quote`, `QuoteItem`, `Invoice`, `PaymentReceipt`, `PriceListFile`, `CrossSellRule`, `CrossSellOffer`, **`ClientExternalBalance`** (yangi) | `Order.isTest Boolean @default(false)`, `Order.externalSource String?` (`ONE_C`/`SHOP`) (8, 9); `Order.updatedAt` to'lov va holat o'zgarishida ham yangilanadi (7); `Product.catalogNormalized` + `text_pattern_ops` indeks (8); `ProductImportJob` **olib tashlanadi** (7 `DataJob`); `ClientExternalBalance { clientId PK, balanceUzs, balanceUsd?, syncedAt }` (9 1C qarzlari) |
| 5 | `WorkScheduleVersion`, `DayOff`, `AttendanceMark`, `ActivityBucket`, `LearnedOfficeNetwork`, `PayrollAdjustment`, `PayrollFine`, `PayrollClosure` | — |
| 6 | `AutomationRule`, `RuleRun`, `RuleFiring`, `AutomationClientState`, `FollowUpChain`, `AutoMessageRule` | `AutoMessageRule.attachmentFileId` — 2-modul `File` (`purpose = AUTO_MESSAGE`) |
| 7 | `AnDirty`, `AnDealDay`, `AnOrderDay`, `AnPaymentDay`, `AnFirstResponse`, `AnState`, `MonitorState`, `BackupRun`, `DataJob`, `PrintJob`, `CleanupRun` | — |
| 8 | `DeliveryZone`, `Delivery`, `CourierCashHandover`, `MasterService`, `MasterWork`, `CatalogCodeType`, `CatalogVehicleName`, `CatalogFactoryRow`, `CatalogCard`, `CatalogCode`, `CatalogImage`, `CatalogOeLink`, `CatalogImportJob`, `ShopAccount`, `ShopSession`, `ShopCart`, `ShopBanner`, `ShopOrder` | `CatalogImage.storageKey`/`thumbKey` → `fileId`/`thumbFileId` (2-modul `File`, `PUBLIC`); `ShopBanner.imageUrl` → `imageFileId` |
| 9 | `Integration`, `WebhookInbox`, `IdentityChannelState`, `TelegramBusinessConnection`, `TelegramHandoff`, `TelegramStaffLink`, `InstagramEchoStat`, `SmsDispatch`, `Call`, `PhoneDevice`, `PhonePairingCode`, `Transcript`, `AiUsage`, `ReceiptScan`, `CallEvaluation`, `CoachDailyReport`, `MetaLeadForm`, `MetaLead`, `MetaPermissionCheck`, `CapiEvent`, `PaymeTransaction`, `ClickTransaction`, `OneCSyncRun`, `SandboxOutbox` | `Integration`: `segment`, `isPrimary`, `leadSourceId`, `isMonitored` olib tashlanadi (ular `ChannelAccount` va `monitor.ignored`da); `PushSubscription` **olib tashlanadi** (3-modulniki); `SmsDispatch.kind`: `ORDER_READY` → `ORDER_DELIVERED`, `SHOP_OTP` qo'shiladi |

S.8.1. **Bir xil ma'lumot ikki joyda bo'lmaydi:**
- Qo'ng'iroq: `Call` (9) — haqiqiy yozuv; chatdagi `Message (type CALL)` (2) — ko'rinish qatori, `payload.callId` bilan.
- Transkript: `Transcript` (9) — ish, hisob-kitob va segmentlar; `MessageTranscript` (2) — chatda ko'rsatiladigan matn va tahlil. Matnni 9-modul `setMessageTranscript` bilan 2-modulga yozadi.
- Kanal ulanishi: `Integration` (9) — kalitlar, holat, xato; `ChannelAccount` (2) — kanal akkaunti, segment (`leadSourceId` orqali), standart akkaunt.
- Chek: `ReceiptScan` (9) — AI o'qish jurnali; `PaymentReceipt` (4) — natija va bog'lash.
- 24 soat oynasi: yadro hisobi 2-modulda (`Message` indeksi bo'yicha, 2.10.3); `IdentityChannelState` (9) faqat adapter ichidagi Instagram izoh holati.

---

## S.9. Modul fayllariga kiritiladigan o'zgarishlar

Har band: **qaysi joy → nima qilinadi**. «Almashtirish» — eski matn o'chiriladi, yangisi yoziladi. Hamma fayllarda umumiy: `fn(tx, …)` → `fn(…, { tx })` (S.1.4), `CANCELED` → `CANCELLED`, `dedupKey` parametri → `dedupeKey`, eski servis va hodisa nomlari S.3, S.4 dagi kanonik nomlarga.

### S.9.1. `tz/00-README.md`
1. «Fayllar» jadvali: 04–12 holati «Tayyor»; yangi qator `13-shartnomalar.md` — «Modullararo shartnoma (servis, hodisa, ruxsat, sozlama, env). Modul fayli bilan zid bo'lsa shu ustun».
2. «Raqamlash»ga: shartnoma bandlari `S.x`.

### S.9.2. `tz/01-arxitektura.md`
1. A.1.3: «Faqat o'qish istisnolari S.1.2 da» va «Bog'liqlik yo'nalishi S.1.3» jumlalari qo'shiladi.
2. A.1.8: matni S.1.5 ga almashtiriladi (sinxron — emit qiluvchi `tx`i bilan; asinxron — commit'dan keyin BullMQ `events` navbati, idempotent).
3. A.3: `lib/` ro'yxatiga `events.ts`, `storage.ts`, `time.ts`, `shift.ts`, `registries.ts`, `pdf.ts`, `ai.ts`, `sms.ts` qo'shiladi; `modules/files/` (2-modul) ko'rsatiladi.
4. A.4.1: «Yozuvchi servis oxirgi argument `opts?: { tx? }` oladi; `actor` turi S.2.1» qo'shiladi.
5. A.4.5: «Agregat (rollup) jadvallarida `Decimal(16,2)` ruxsat (7.20, 25-qaror)» qo'shiladi.
6. A.5: yangi A.5.6 — sarlavhalar jadvali S.2.13 (`X-App-Version`, `X-Min-Client-Version`, `X-Client-Version` → `426 CLIENT_OUTDATED`, `X-User-Action`, `Idempotency-Key`).
7. A.6: `ENCRYPTION_KEY` formati (base64, 32 bayt), `ENCRYPTION_KEY_ID`, `ENCRYPTION_KEYS_OLD`; maxfiy kalitlar faqat `Integration.secretsEnc` da.
8. A.8: «Env kalitlarining to'liq ro'yxati S.7 da»; `INTEGRATIONS_MODE`, `WORKER_QUEUES` eslatiladi.
9. A.9: xonalarga `conv:{clientId}`, `convadm:{clientId}`; mijozdan serverga hodisalar (`segment.set`, `conversation.join/leave`, `presence.ping/typing`) S.2.13 jadvali bilan.
10. Yangi A.4.12: nomlash qoidalari S.1.6 (`CANCELLED`, `dedupeKey`, hodisa nomi).

### S.9.3. `tz/02-modul-0-asos.md`
1. 0.3.1: jadval o'rniga «Yagona ruxsatlar jadvali — S.5.2» havolasi; 0-modul kalitlari jadvalda qoladi (10 ta).
2. 0.3.2: `BOT_PERMISSIONS` va bot actor ruxsatlari (S.5.3) qo'shiladi.
3. 0.5.4: har amaldan keyin domen hodisasi `user.created`, `user.updated { changes }`, `user.deleted` (S.4.1).
4. 0.6.6: `sess:{sid}` qiymati `{ userId, tokenVersion, role, isActive, deviceType }`.
5. 0.6.7: `revokeSession` socket bilan birga domen hodisasi `session.revoked { sessionId, userId, reason }` chiqaradi (logout ham shu).
6. 0.7.2: `settings.updated { keys, scope }` domen hodisasi ham.
7. 0.7.3: `audit.retentionDays` (GLOBAL, —, 365, 30–3650) qatori qo'shiladi.
8. 0.9: middleware — `X-App-Version`, `X-Min-Client-Version` har javobda; mutatsiyada `X-Client-Version < MIN_CLIENT_VERSION` → `426`.
9. 0.11: `CLIENT_OUTDATED` kodi.
10. Yangi 0.14 «Umumiy infratuzilma»: `lib/events` (S.2.2), `lib/storage` (S.2.4 drayver), `lib/time` (S.2.5), `lib/shift` standart provayderi (S.2.6), `lib/registries` va `lib/ai`, `lib/sms` registr skeletlari (S.2.9, S.2.10), `users.getBasic`, `users.listActiveWithPermission`, `users.listSegmentStaff`, `audit.write`.
11. Yangi 0.15 «Socket»: `segment.set` ishlovchisi (`segment.switch` tekshiradi, xonani almashtiradi).
12. 0.6.12 va 0.8.2: `registerCleanupJob({ key: '0.sessions', module: 0, everyHours: 24, … })`, `registerCleanupJob({ key: '0.audit', module: 0, everyHours: 24, … })` + `cleanupReport`.

### S.9.4. `tz/03-modul-1-mijozlar-lidlar.md`
1. 1.1 «Kirmaydi»: smena qatori → «`lib/shift` (S.2.6), 5-modul amalga oshiradi».
2. 1.4.1: `Client` ga `lastInboundPreview` (120), `lastInboundChannel`; `isBlocked` endi `PATCH` orqali `clients.block` bilan o'zgaradi.
3. 1.4.4: `VehicleModel` maydonlari (S.8 qatori) va `resolveVehicleModel`, `upsertVehicleModels` servislari.
4. 1.4.5: `addAddress(clientId, { lat, lng, label? }, opts)`.
5. 1.6.2: «2-modul yangilaydi» → «`ingestLead` 4-qadami va `touchClientMessageTimes` yangilaydi».
6. 1.6.4: kartochkaga `version`; `lastInboundText`/`channel` `Client.lastInboundPreview`/`lastInboundChannel` dan; `primaryTask` `Deal.primaryTaskDueAt` dan (3 ulanguncha `null`).
7. 1.6.6: indeks `Deal (segment, status) WHERE "primaryTaskId" IS NULL`.
8. 1.7 kirish: hamma amal servis orqali `actor` va `opts` bilan — `changeDealStage`, `winDeal`, `loseDeal`, `markSpam`, `reopenDeal`.
9. 1.7.1: `autoMessageCounter = 0` o'chiriladi; `stageChangedManuallyAt` faqat `actor.type = USER` da; `expectedFromStageId` mos kelmasa `{ result: 'STATE_CHANGED' }`; hodisa payloadi S.4.1.
10. 1.7.2: `winDealFromOrder` (S.3.2); `deal.won` payloadi `{ dealId, clientId, amount?, manual, orderId?, closedAt }`.
11. 1.7.3: `loseDeal` `commentCode` qabul qiladi (`auto_9d`, `auto_follow_up_2d`); matn frontendda, `lostComment = null`, kod `ClientEvent.data.commentCode`da.
12. 1.7.5: `deal.reopened` chiqariladi.
13. 1.8: imzo `ingestLead(input, opts)`; `inbound` (`false` → 4-qadam bajarilmaydi), `noDeal` (murojaat ochilmaydi, `deal: null`); 4-qadamda `Deal.lastActivityAt`; yangi telefon → `client.phone_added { source: 'LEAD' }`, yangi mashina → `client.vehicle_added`.
14. 1.9.2: qabul qilish `client.assigned { via: 'ACCEPT' }` ham chiqaradi.
15. 1.9.3: `claimOnFirstReply(clientId, userId, opts) → { result, ownerId, ownerName }`; biriktirsa `client.assigned { via: 'FIRST_REPLY' }`.
16. 1.9.4: `isOnShift` → `shift.isOnShift` / `shift.filterOnShift`; `getDistributionMembers(segment)` servisi.
17. 1.9.5, 4-qadam: «bildirishnoma servisiga uzatiladi» → «har mijoz uchun `client.assigned { via: 'ROUND_ROBIN' }`; bildirishnoma va Telegramni 3-modul beradi».
18. 1.11.3, 1-qadam: `FormSubmission` ga `kind`, `submittedAt`, `externalId?`; 6-qadam: `form.submitted` payloadi S.4.1; yangi servis `recordExternalFormSubmission` (9 uchun).
19. 1.12.1: `complaint.created` payloadi S.4.1.
20. 1.12.2: `resolution` ga `FOUND`; `product_request.created`; `resolvePendingProductRequests(clientId, { resolution, actor }, opts)`.
21. 1.13.4: so'rov `exportClientRows(ctx)` (7.9 bilan umumiy); 1-modul `registerDataEntity({ entity: 'CLIENTS', importPermission: 'clients.import', exportPermission: 'clients.export', importRow: importClient, exportRows: exportClientRows })`.
22. 1.14.2: tanaga `isBlocked` (`clients.block` bo'lmasa `403`); servislar `updateClient`, `replaceClientPhones`.
23. 1.14.6: `ClientEvent (createdAt)` indeksi.
24. 1.15.2: hook konteksti S.2.3 (`dealMoves`), `mergeClients(primaryId, secondaryId, actor, opts)`; 2-bandda «2-modul qo'ng'iroqlarni» → «2-modul chatdagi qo'ng'iroq qatorlarini; `Call` ni 9-modul».
25. 1.16.1: S.2.2 havolasi. 1.16.2: jadval S.4.1 dagi 1-modul jadvali bilan almashtiriladi (yangi: `client.vehicle_added`, `client.phone_added`, `deal.reopened`, `complaint.created`, `product_request.created`; to'ldirilgan payloadlar; sinxron tinglovchilar).
26. 1.17: `clients.import`, `clients.block` qo'shiladi.
27. 1.19: `Deal.primaryTaskId`, `primaryTaskDueAt` qo'shiladi, `autoMessageCounter` o'chiriladi; `Client` 2 ustun; `VehicleModel`, `FormSubmission`, `ProductRequest` o'zgarishlari (S.8).
28. 1.20: `DEAL_STATE_CHANGED` kodi shart emas (servis natija qaytaradi); qo'shimcha kod yo'q.
29. Yangi 1.23 «Boshqa modullarga beriladigan servislar» — S.3.2 jadvali.

### S.9.5. `tz/04-modul-2-suhbatlar.md`
1. 2.3.1: `ownerIdAtReceive` (IN xabarda kelgan paytdagi `Client.ownerId`), `purpose` (`STAGE_AUTO_MESSAGE`, `NIGHT_AUTOREPLY`, `STALE_LEAD_FINAL`, `FORM_SMS`, `ORDER_DELIVERED`, `REMINDER_SMS`, `TG_NOT_FOUND`, `DELIVERY_STATUS`, `RECEIPT_CONFIRMED`) qo'shiladi (avval: `ORDER_SMS`, `ORDER_READY` → endi `ORDER_DELIVERED`).
2. 2.3.5: `failReason` ga `UNCONFIRMED` (adapter `ambiguous`; xodim «Qayta yuborish»ni o'zi bosadi). Sandbox: `status = SENT`, `payload.sandbox = true`, UI «Maketda yuborildi».
3. 2.7.5: «Telefoniya chaqiradi» qatori — `processCompletedCall` va qo'lda natija (9.10.6) ham.
4. 2.7.7: `sendSystemMessage` imzosi S.3.3 ga almashtiriladi (`purpose`, SMS manzili, `allowedChannels`, `windowSafetyHours`, `{ status }` natija); yangi `sendMessageAsUser`, `canSendToClient`, `isChannelConnected` (S.3.3).
5. 2.10.1: `ChannelAccount` — `integrationId?` (noyob) qo'shiladi; `credentialsEnc`, `status`, `lastError`, `lastErrorAt` olib tashlanadi (holat 9-modul `Integration`da); `isActive` qoladi.
6. 2.10.2: interfeysga ixtiyoriy `preflight?(req) → { ok: true; warnings: string[]; mode?: string } | { ok: false; reason: FailReason }`; `SendResult` xatosiga `ambiguous?: boolean`. «Bu interfeys kanonik, 9.3.1 shunga moslanadi».
7. 2.10.4: `POST/GET /api/webhooks/:channel/:accountId` olib tashlanadi; haqiqiy kanal webhook'i 9-modul `WebhookIntake` (`/api/hooks/…`) → `adapter.verifyWebhook` / `parseWebhook` → `inbound` navbati → `processInboundEvent`. 4-qadamda `ownerIdAtReceive` yoziladi; `touchClientMessageTimes` preview va kanal bilan. 7-qadam: `message.received` payloadi S.4.1.
8. 2.10.5: simulyatsiya `channels.simulate`; 9-modul `dev/simulate` ham shu ruxsat.
9. 2.11.1: `FileStorage` drayveri `lib/storage` ga ko'chadi (S.2.4); `STORAGE_LOCAL_DIR` → `FILES_DIR`; `createFileFromStream` imzosi S.2.4; yangi `getFile`, `openFileStream`, `attachFile`, `setFileMeta`, `signFileUrl`, `publicFileUrl`, `deleteFile`.
10. 2.11.2: `File` ga `purpose`, `visibility`, `ownerType?`, `ownerId?`.
11. 2.11.4 dan keyin yangi 2.11.6: `GET /api/public/files/:id?v=preview` — faqat `PUBLIC` fayl, tokensiz, `Cache-Control: public, max-age=86400`.
12. 2.11.3: biriktirilmagan fayllar tozalashi `registerCleanupJob({ key: '2.files.unattached', module: 2, everyHours: 24, … })`.
13. 2.15.1: yo'llar `ai.use` ruxsati bilan. 2.15.4: `/messages/:id/transcribe` — `stt.transcribe` bilan, yagona transkripsiya yo'li (qo'ng'iroq uchun uning `CALL` xabari).
14. 2.16.1: «`ctx.dealRemap`» → «`ctx.dealMoves`» (S.2.3).
15. 2.16.2: tinglovchilar jadvaliga: `task.completed` (`closedByType = USER`) → `NOTE` («✓ Vazifa: natija»); `invoice.paid`/`invoice.refunded` → `EVENT INTERNAL`; `receipt.confirmed` → `sendSystemMessage(AUTO, purpose RECEIPT_CONFIRMED, payments.receiptConfirmedText)`. `form.submitted` matni payloaddagi `fields` va `leadSourceName` dan.
16. 2.16.3: jadval S.3.3 bilan almashtiriladi (`getConversationSummaries` iste'molchisi faqat 7; yangi servislar; `getConversationState` ommaviy).
17. 2.16.4: jadval: 1-modul nomlari S.3.2 bo'yicha; merge `dealMoves`; 3 qatori «3-modul 2-modul hodisalarini tinglab bildirishnoma beradi, `conversationsUnread` badge'ini 3 o'zi `getUnreadConversationsCount` bilan ro'yxatdan o'tkazadi».
18. 2.17.1: payloadlar S.4.1; `message.sent` telefondan yozilgan `EXTERNAL` echo uchun ham; `message.created` faqat socket.
19. 2.18: webhook qatorlari o'chiriladi; `/api/public/files/:id` qo'shiladi; AI va transkripsiya yo'llari ruxsati.
20. 2.20: env ro'yxati → `STORAGE_DRIVER`, `FILES_DIR`, `S3_*`, `FILE_URL_SECRET`, `TEST_CHANNEL_ENABLED` (S.7).
21. 2.21: `Message` va `File` yangi ustunlari, indekslar (`ownerIdAtReceive`, BRIN `createdAt`), `ChannelAccount` o'zgarishi.
22. 2.22: `WEBHOOK_SIGNATURE_INVALID` 9-modulga o'tadi (`INTEGRATION_*` kodlari).

### S.9.6. `tz/05-modul-3-vazifalar.md`
1. Butun fayl: `CANCELED` → `CANCELLED`, `canceledAt` → `cancelledAt`, `task.canceled` → `task.cancelled`, `dedupKey` → `dedupeKey` (jadval nomi `TaskDedupKey` qoladi).
2. Imzolar `opts.tx` ga: `upsertAutoTask(input, opts)`, `closeAutoTask(target, reason, opts)`, `updateTaskMeta(taskId, patch, opts)`, `setContactTask(input, opts)`, `refreshPrimaryTask(dealId, opts)`; 1-modul chaqiruvlari S.3.2 imzolari bilan.
3. 3.4.2: kodlar kanonik (S.4.4); `PURCHASE_REMINDER` ni 4-modul to'g'ridan-to'g'ri qo'yadi.
4. 3.12.1: kirishga `text?`, `meta?`, `source?: { ruleKey, firingId }` qo'shiladi.
5. 3.12.4: `RETAIL` tartibi: taqsimot a'zolaridan smenadagisi (`shift.filterOnShift`) → bo'lmasa birinchi a'zo → `notifications.allClients` egasi. 6-modul egani bermasa shu ishlaydi.
6. 3.12.5: yangi `getTask`, `listDueAutoTasks`, `listOpenTasksSummary`, `createTask`, `getTaskCounts` (S.3.4).
7. 3.13.1: `message.sent` `authorType ∈ {USER, EXTERNAL}`; `call.completed` maydoni `talkSec`.
8. 3.14: jadvalga 2 va 9-modul hodisalari: `message.received` → `NEW_MESSAGE`; `message.failed` (`USER`) → `MESSAGE_FAILED`; `message.note_created` → `MENTION`; `intervention.created` → `STAFF_INTERVENED`; `conversation.replied` va `call.completed` (`talkSec > 0`) → `markClientNotificationsRead([NEW_MESSAGE, MISSED_CALL])`; `call.missed` → `MISSED_CALL`; `client.assigned` (`ROUND_ROBIN`) → `DEAL_ASSIGNED` + `notifyUsersExternal('distribution.assigned', { count })`. `client.assigned` va `client.segment_moved` tinglovchilari **sync**.
9. 3.14.1: hook imzosi S.2.3 (`ctx` obyekt).
10. 3.15.2: `getPenaltyTaskCandidates({ ownerIds, dueFrom, dueTo })` ommaviy, javobga `ownerId`, `autoKind`, `origin`.
11. 3.16.1–3.16.2: `Notification.type` `String`; turlar registri `registerNotificationType`, ro'yxat S.4.3; «Kim yaratadi» ustuni S.4.3 bo'yicha (2-modul `notify` chaqirmaydi).
12. 3.16.4: `notify(input, opts)`.
13. 3.17: `PushSubscription.type` (`WEBPUSH`/`FCM`), FCM uchun `p256dh`, `auth` bo'sh; `registerPushSender('FCM', …)` (9). VAPID faqat `.env`.
14. 3.18: `ExternalNotifier` S.2.8 bo'yicha (natijaga `BLOCKED`, `USER_INACTIVE`, `QUEUED`; `buttons`; `opts.tx`; `dedupeKey`); `isUserExternalConnected` qo'shiladi. «1-modul chaqiradi» o'chiriladi (1-modul hodisa beradi).
15. 3.19.1: `conversationsUnread` provayderini 3-modul 2-modul `getUnreadConversationsCount` bilan o'zi ro'yxatdan o'tkazadi.
16. 3.20: `registerCleanupJob({ key: '3.notifications', module: 3, everyHours: 24, … })`, `registerCleanupJob({ key: '3.tasks.autoMaintenance', module: 3, everyHours: 1, … })`.
17. 3.22.1: `task.due` payloadi `{ taskId, clientId, ownerId, autoKind, dueAt, createdAt, meta }`; `notification.created` domen hodisasidan olinadi (faqat socket).
18. 3.22.3 va 3.23: jadvallar S.3.4 va S.4.1 bilan almashtiriladi.
19. 3.26: enumlar va `Notification.type`, `PushSubscription` o'zgarishlari.

### S.9.7. `tz/06-modul-4-sotuv.md`
1. 4.1 «Kirmaydi»: «Mijozlar uchun mobil do'kon — loyihaga kirmaydi» → «8-modul (standart o'chiq); 4-modul `orders.createExternal`, `getClientBalance`, `getReconciliation`, `productLookup` beradi».
2. 4.4: `fx` servisi S.2.7 (manba `ONE_C | MANUAL | SETTING`, `exchange_rate.changed { rate, source, effectiveAt }`); 4.4.5 `POST /exchange-rates` ruxsati `products.manage` **yoki** `payroll.manage`.
3. 4.5.2: `Product.catalogNormalized` (= `normalizeCode(catalogNumber)`) + indeks.
4. 4.5.4: import mexanizmi 7-modul `DataJob` ga: `POST /products/import`, `GET /products/import/:jobId`, `ProductImportJob`, `products.import_finished` olib tashlanadi; ustunlar jadvali `registerDataEntity({ entity: 'PRODUCTS', importPermission: 'products.manage', exportPermission: 'products.manage' })` handler spetsifikatsiyasi bo'lib qoladi; `source = CSV`.
5. 4.8.6: `tasks.createSystemTask` → `upsertAutoTask({ kind: 'PURCHASE_REMINDER', clientId, dealId, ownerId, dueAt, line: { code: 'task.auto.purchase_reminder' }, text, actorType: 'SYSTEM', dedupeKey: 'post-sale:{orderId}', meta: { orderId, categoryIds, vehicleModelId } }, { tx })`; `NO_OWNER` bo'lsa `order.post_sale_skipped`.
6. 4.9.3: `messages.sendToClient` → `sendMessageAsUser`; `messages.canSendToClient` → `canSendToClient`.
7. 4.10.4–4.10.5: `invoices.getForPayment` qo'shiladi; «9-modul `markPaymentCancelled` emas, `markCancelled`» eslatmasi.
8. 4.13.3: PDF `pdfkit` o'rniga `renderHtmlToPdf` (`lib/pdf`); `files.saveStream` → `createFileFromStream({ purpose: 'PRICE_LIST', ownerType: 'PRICE_LIST', ownerId })`; `registerPrintable('PRICE_LIST')`.
9. 4.16.2: `setPurchaseStats(clientId, stats, opts)`; `isTest` buyurtmalar hisobga kirmaydi.
10. 4.17.2: nomlar S.3.2 (`getDealById`, `recordClientEvent`, `setPurchaseStats`).
11. 4.17.3: hook imzosi S.2.3; `dealMoves` bo'yicha `Order.dealId` almashtiriladi; `Quote`da `dealId` yo'q, u `clientId` bo'yicha ko'chadi («`dealId` o'zgarmaydi» jumlasi olib tashlanadi).
12. 4.17.4: `orders.payrollLines({ sellerIds, from, to })` (S.3.5 javobi); `isTest` va `CANCELLED` kirmaydi.
13. 4.17.5: `orders.getDeliveryContext` javobiga `label`, `deliverable`, `totalUzs`.
14. 4.17.6: `orders.importExternal` → `orders.createExternal` (`source: 'ONE_C' | 'SHOP'`); `clientBalances.upsertExternal`; `registerOrderListParser`.
15. Yangi 4.17.8 «8-modul do'koni»: `orders.createExternal` (`isTest`), `orders.cancel`, `getClientBalance` (1C snapshot bo'lsa u, aks holda optom nasiyalaridan), `getReconciliation`, `productLookup.*`. `isTest` buyurtma analitika, oylik ulushi va xaridlar sonidan chiqariladi.
16. 4.18: payloadlar S.4.1 (`isTest`); `products.import_finished` o'chiriladi; «buyurtma berildi» SMS — 6-modul `order_delivered_sms` qoidasi.
17. 4.19: import yo'llari olib tashlanadi.
18. 4.22: `Order.isTest`, `Order.externalSource`, `Product.catalogNormalized`, `ClientExternalBalance` qo'shiladi; `ProductImportJob` olib tashlanadi; `recalcOrderMoney` `Order.updatedAt` ni yangilaydi.

### S.9.8. `tz/07-modul-5-xodimlar.md`
1. 5.5: `staffShiftProvider` `registerShiftProvider` bilan ulanadi (S.2.6).
2. 5.4: servislar `listDayOffOptions`, `setDayOff`, `cancelDayOff`; «dam olish kunimi» — `getWorkDay(...).isDayOff`.
3. 5.7.6: «8 va 9-modullar to'g'ridan-to'g'ri chaqiradi»; `staff.activity` hodisasi yo'q.
4. 5.8.7: bot actor'i `BOT_PERMISSIONS` dagi `attendance.self` bilan (S.5.3).
5. 5.10.3: `getTodayAttendance(userIds, date?)` javobi S.3.6; 7 va 8-modul holat nomlari shu (`AT_WORK`, `NOT_ARRIVED`).
6. 5.11: «Ishga tushirish — 6-modul qoidalari `attendance_staff_not_started`, `attendance_field_not_checked_in`; Telegram — 3-modul `notifyUserExternal`».
7. 5.12.2: kurs `fx.getCurrentRate()` (4-modul); manba `ONE_C | MANUAL | SETTING`; «Dollar kursi» maydoni `fx.setRate({ source: 'MANUAL' })` chaqiradi, `company.currency.fallbackRate` faqat kurs yozuvi umuman yo'q bo'lsa.
8. 5.12.6, 6-band: «forma arizasiga avto-SMS» = `Message.purpose = 'FORM_SMS'`.
9. 5.12.7: 2-band → «3-modul `getPenaltyTaskCandidates` faqat `penaltyEligible` vazifalarni beradi (qo'lda va `CALL_MISSED`)»; `kind === 'MISSED_CALL'` o'chiriladi; `CANCELLED` 3-modulda filtrlanadi.
10. 5.15.2: `rate.updated` → `exchange_rate.changed` (4); `payroll.work_changed` (8).
11. 5.17: 5.17.1 → `orders.payrollLines` (to'g'ridan-to'g'ri); 5.17.2 → `listInboundForPenalty` (to'g'ridan-to'g'ri); 5.17.3 → `getPenaltyTaskCandidates`; 5.17.4 → 8-modul `registerPayrollSource('WORKS')` (S.2.12, oylik `month` bilan); 5.17.5 → 4-modul `fx`; 5.17.6 o'zgarmaydi.
12. 5.19.2: `message.created` → `message.sent` (`authorType = USER`, `purpose` bo'sh); `call.ended` → `call.completed` (`startedAt`, `endedAt`, `talkSec > 0`); `rate.updated` → `exchange_rate.changed`.
13. `registerCleanupJob({ key: '5.activity', module: 5, everyHours: 24, … })` (`ActivityBucket` 400 kun).

### S.9.9. `tz/08-modul-6-avtomatika.md`
1. 6.1 «Kirmaydi»: `sendAutomatedMessage`, `queueSms` → `sendSystemMessage`, `sms.sendAutomated` (`lib/sms`); `notifyUser` → `notify`.
2. 6.2: 21-qator «9 `registerRule('coach_daily')`»; 22 — `morning_plan` faqat 6-modulda (9 faqat `strategy` bo'limi); 24, 25 — **6-modul qoidalari** 5-modul shartlarini chaqiradi.
3. 6.3.4, 6.4.11: tinglovchilar `message.received`, `message.sent`, `message.failed`, `call.completed`, `conversation.replied`; `lastInboundKind` `message.received.kind` dan.
4. 6.4.9: `EXTERNAL_SEND_MODE` → `INTEGRATIONS_MODE=sandbox`; `MOCK` holati yo'q (`SENT` + `payload.sandbox`); `RuleFiring.data.externalMode = 'SANDBOX'`.
5. 6.5.3: vazifa egasi zaxirasi — `ownerId` berilmaydi, 3-modul `resolveAutoTaskOwner` (S.9.6, 5-band); «ADMINS» faqat xabar qabul qiluvchilari uchun.
6. 6.5.4: chaqiruv shakllari S.3 bo'yicha: `upsertAutoTask` (3-modul kirishi, `kind` S.4.4), `closeAutoTask`, `changeDealStage`, `loseDeal`, `sendSystemMessage({ authorType, purpose, target: 'DEFAULT', allowedChannels, windowSafetyHours: 23, text: <mijoz tilidagi matn>, idempotencyKey })`, `sms.sendAutomated(kind, …)`, `saveSystemMessage`, `notify`, `notifyUsersExternal(userIds, { code, params }, { dedupeKey, tx })`.
7. 6.5.6: `AiProvider` → `getAiProvider()?.run('EXTRACT_CLIENT_INFO' | 'STAGE_SIGNALS' | 'COACH_MORNING_STRATEGY', …)`; `null` → `INACTIVE AI_NOT_CONNECTED`.
8. 6.6.5: vazifa bilan birga `notify({ type: 'NO_REPLY', userIds: [owner] })`.
9. 6.6.9: 2-qadam (CRM bildirishnomasi) o'chiriladi — 3-modul `FORM_SUBMITTED` (ovoz `form`) beradi; vazifa `kind = FORM_SIGNAL`; `MOBILE_APP` sharti `form.submitted.leadSourceType` bo'yicha.
10. 6.6.10: biznes shartlari 6-modulda (`BEFORE_ENABLED`, `MOBILE_APP`, `WHOLESALE`, `STALE_SUBMISSION`, bloklangan/o'chirilgan, telefon); limitlar `sms.sendAutomated('FORM_LEAD', { refId: dealId, purpose: 'FORM_SMS' })` natijasidan (`ALREADY_SENT` → `ALREADY_SENT_DEAL`, `PHONE_24H` → `PHONE_COOLDOWN`, `DAILY_LIMIT`, `NOT_CONNECTED` → `SMS_NOT_CONNECTED`); matn `sms.templates.formDay/formNight`; `DAILY_LIMIT` da chatga izohni 6-modul yozadi (9 yozmaydi); `pg_advisory_xact_lock` sanog'i olib tashlanadi.
11. 6.6.11: trigger `call.missed` (9); RECONCILE va `lookbackHours` olib tashlanadi; `kind = CALL_MISSED`.
12. 6.6.13: `getRecentMessages` → `getConversationContext`; `updateClientFields` → `updateClient`.
13. 6.6.14: `sendSystemMessage({ authorType: 'AUTO', purpose: 'STAGE_AUTO_MESSAGE', fileId })`; fayl `createFileFromStream({ purpose: 'AUTO_MESSAGE', maxBytes: 2 MB })`.
14. 6.6.15: `purpose: 'NIGHT_AUTOREPLY'`. 6.6.4 yakuniy xabar `purpose: 'STALE_LEAD_FINAL'`.
15. 6.6.16: `kind = PURCHASE_REMINDER`; shart `meta.categoryIds ∩ automation.reminderSms.categoryIds ≠ ∅`; `sms.sendAutomated('PAD_REMINDER', { refId: taskId, purpose: 'REMINDER_SMS' })`; matn `sms.templates.padReminder`; zaxira: har 10 daqiqada `listDueAutoTasks` bilan RECONCILE.
16. Yangi 6.6.19 `order_delivered_sms`: EVENT `order.delivered` (`isTest = false`); shart — qoida yoqiq, `order.createdAt ≥ enabledAt`, mijoz bloklanmagan/o'chirilmagan, telefon to'g'ri; harakat `sms.sendAutomated('ORDER_DELIVERED', { refId: orderId, purpose: 'ORDER_SMS', text: sms.templates.orderDelivered ({ism}, {buyurtma}, {summa}) })`; segment ikkalasi; standart o'chiq; dedupe `order.{orderId}`.
17. Yangi 6.6.20 `attendance_staff_not_started` va `attendance_field_not_checked_in`: CRON har 5 daqiqa, `attendanceReminders.*` (5.11), Telegram kodlari `attendance.not_started`, `attendance.field_not_checked_in_self`, `attendance.field_not_checked_in_admins`; dedupe `{userId}.{date}[.level]`; standart yoqiq.
18. 6.6.17: 1/3/4/5 bo'limlarini 6-modul o'zi yozadi (S.3.7); `plan` — 7-modul `getStaffPlan`; `strategy` — 9; `employees` sotuv qismi `orders.salesDayStats`.
19. 6.9.1–6.9.2: nomlar S.4.1 (`task.due_changed` → `task.updated`, `task.cancelled`, `call.missed`, `message.received/sent`).
20. 6.10.1: `getConversationState` → `getAutomationClientStates`; `lib/time` → 0-modul (S.2.5); `getFollowUpChains`, `sendReminderSms`, `getReminderSmsStatus` — faqat API (frontend), servis sifatida eksport qilinmaydi.
21. 6.10.2: butun band S.3 dagi kanonik nomlar bilan qayta yoziladi; «`Deal.autoMessageCounter` olib tashlash tavsiya» → «olib tashlandi (S.8)».
22. 6.11.2: yangi qoidalar kodlari qo'shiladi.
23. 6.12: `automation.formSms`, `automation.missedCall`, `automation.reminderSms`, `automation.reports` S.6 bo'yicha; seed jadvaliga `order_delivered_sms` (ikkalasi, o'chiq), `attendance_staff_not_started`, `attendance_field_not_checked_in` (yoqiq).
24. 6.6.18: `registerCleanupJob({ key: '6.housekeeping', module: 6, everyHours: 24, … })`.

### S.9.10. `tz/09-modul-7-analitika.md`
1. 7.1 «Kirmaydi»: narx-list qatori — «PDF dvigateli `lib/pdf` (shu modul egasi), 4-modul uni chaqiradi».
2. 7.2.4: `Message` qatori 2-modul nomlariga: `authorKind` → `authorType`, `authorUserId` → `userId`, `kind` → `type`, `isInternal` → `direction = 'INTERNAL'`; qo'ng'iroq davomiyligi `Call.talkSec` (9-modul, `sources/calls.ts`; 9 bo'lmasa 0). `OrderPayment`: `methodCode` → `method`, `firmName` → `firmCode`. `Order`: `isTest = false` sharti. Davomat → `getTodayAttendance`.
3. 7.5.2, 7.5.4: `tasksService.dashboardCounts` → `getTaskCounts`; `overdueByUser` → `getOverdueCountsByOwner`; `todayCells` → `getTodayAttendance` (holatlar `DAY_OFF`, `AT_WORK`, `LEFT`, `NOT_ARRIVED`); SQL ustun nomlari 2-modulniki.
4. 7.7.2: registr funksiyalari `lib/registries.ts` da (egasi 7); «Kuzatmaslik» faqat `monitor.ignored` (`Integration.isMonitored`, `monitoring.mutedKeys` yo'q).
5. 7.7.5: adminga push `notify({ type: 'MONITOR_ALERT' })` + `sendPush` (`monitor.read` egalari).
6. 7.8.2: `FILES_DIR` izohi S.7; fayllar zaxirasi faqat `STORAGE_DRIVER=local` da.
7. 7.9.1: `registerDataEntity` `lib/` da; 7.9.3 `clientsService.importClient` → `importClient`, `exportRows` → `exportClientRows`; 7.9.4 ruxsat `products.manage`, `source = CSV`, ustunlar 4.5.4.
8. 7.10: `renderHtmlToPdf` `lib/pdf.ts` da; `PRICE_LIST` ni 4-modul ro'yxatdan o'tkazadi.
9. 7.11.1: «Kutilmoqda» qatorlari aniq ishlar bilan: 2 `2.files.unattached` (24 soat); 3 `3.notifications`; 4 — tozalash yo'q; 5 `5.activity` (400 kun); 6 `6.housekeeping`; 8 `8.catalog.images` (biriktirilmagan, 24 soat); 9 `9.webhookInbox` (14/30 kun), `9.coachReports` (60 kun), `9.metaPermissionChecks` (30 ta), `9.sandboxOutbox` (7 kun). Chek rasmlari va qo'ng'iroq yozuvlari tozalanmaydi.
10. 7.13: `data.job_finished` → 7 o'zi `notify(DATA_JOB_FINISHED)`.
11. 7.14: `products.import`, `products.export` olib tashlanadi; `clients.import` 1-modul kaliti sifatida qoladi.
12. 7.15: `analytics.dailyPlan` qo'shiladi; `monitor.ignored` izohi.
13. 7.7.6: `EXTERNAL_CHECKS_ENABLED` standarti `INTEGRATIONS_MODE = live`.
14. Yangi 7.21 «Boshqa modullarga beriladigan servislar»: `getStaffDailyMetrics`, `getTeamDailyAverages`, `getSalesToday`, `getStaffPlan` (S.3.8); 6-modulga bo'limlar `daily_summary.employees`, `morning_plan.plan`, `morning_plan.weekCompare`.

### S.9.11. `tz/10-modul-8-kuryer-usta-katalog.md`
1. 8.1 «Kirmaydi»: «Telegram bot … 9-modul» — 8-modul Telegram'ga faqat `notifyUserExternal` orqali yozadi.
2. 8.2.3: `BOT_PERMISSIONS` S.5.3 (`attendance.self` qo'shiladi); `resolveBotActor` 9-modul ichki funksiyasi.
3. 8.2.6: matn S.2.4 ga almashtiriladi: rasmlar `createFileFromStream({ purpose: 'CATALOG_IMAGE' | 'SHOP_BANNER', visibility: 'PUBLIC' })`, havola `publicFileUrl`; `UPLOAD_DIR` → `FILES_DIR`.
4. 8.4.3: `getOrderForDelivery` → `orders.getDeliveryContext`; `collectableUzs` → `cashToCollectUzs`; `isBotLinked` → `isUserExternalConnected`; mijoz xabari `sendSystemMessage({ authorType: 'AUTO', purpose: 'DELIVERY_STATUS', target: 'DEFAULT', allowedChannels: <SMS'siz kanallar>, idempotencyKey: 'delivery:{id}:{status}' })`.
5. 8.4.8: `notify({ type, userIds, data })`; turlar `DELIVERY_DELIVERED`, `DELIVERY_DELIVERED_SHORT`, `DELIVERY_RETURNED`, `COURIER_INACTIVE` (`registerNotificationType`).
6. 8.6: kuryer kartochkasi 8-modul tinglovchisi orqali `notifyUserExternal(courierId, { code: 'delivery.card', params, buttons })`; «Keldim» vaqti `getTodayAttendance`.
7. 8.7.5, 8.8.3: `registerPayrollSource('WORKS', { getMonthWorks })`; yetkazish yopilganda va usta ishi o'zgarganda `payroll.work_changed { userId, month }`; `staff.activity` o'rniga `recordActivity({ kind: 'EXTERNAL', source: 'courier' | 'masterBot', inZone })`.
8. 8.8.1: `attendance.state` qiymatlari 5-modulniki.
9. 8.8.3: `registerReportSection` bilan `daily_summary.couriers`, `daily_summary.masters`, `team_digest.couriersOnRoad`.
10. 8.9.11: `registerCatalogAiExtractor`, `registerCatalogTranslator` → `getAiProvider()?.run('CATALOG_IMPORT' | 'CAR_NAME_TRANSLATE')`; limit `ai.limits.catalog`.
11. 8.9.12: `CatalogImage` `fileId`/`thumbFileId`; `registerCleanupJob({ key: '8.catalog.images', module: 8, everyHours: 24, … })`.
12. 8.10.2: OTP `sms.sendAutomated('SHOP_OTP', { refId: <otp id>, phone, text })` (`lib/sms`); `registerSmsSender` olib tashlanadi; HMAC kaliti `ENCRYPTION_KEY` dan HKDF (S.7).
13. 8.10.5: `createExternalOrder` → `orders.createExternal({ source: 'SHOP', … })`; xodimlarga `notify(SHOP_ORDER_CREATED)`.
14. 8.10.6: `cancelExternalOrder` → `orders.cancel`; telefon almashtirish `replaceClientPhones`.
15. 8.11: `staff.activity` o'chiriladi; `payroll.work_changed` qo'shiladi; `MASTER_WORK_PENDING` bildirishnomasi.
16. 8.12: ikkala jadval S.3 bilan almashtiriladi.
17. 8.14: `limits.catalogAi` qatori olib tashlanadi (`ai.limits.catalog`, 9).
18. 8.15: `CatalogImage`, `ShopBanner` o'zgarishlari.

### S.9.12. `tz/11-modul-9-integratsiyalar.md`
1. 9.1 «Kirmaydi»: «Mijozlar mobil do'koni … qilinmaydi» → «8-modulda (o'chiq); 9-modul faqat `SHOP_OTP` SMS'ini beradi».
2. 9.2.1: `Integration` dan `segment`, `isPrimary`, `leadSourceId`, `isMonitored` olib tashlanadi; kanal ulanganda 9 `ChannelAccount` (2) ni ham yaratadi (`integrationId`, `leadSourceId`, `isDefault`).
3. 9.2.3: kanal provayderlari uchun ishlovchi = `adapter.verifyWebhook`/`parseWebhook` → 2-modul `inbound` navbati → `processInboundEvent`.
4. 9.2.4: `ChannelSendError` → 2.10.2 `SendResult` (`ok: false, reason, retryable, ambiguous`); `AMBIGUOUS` → `FAILED UNCONFIRMED`; `UNCONFIRMED` holati yo'q.
5. 9.2.6, 9.21: `registerHealthCheck` 7.7.2 imzosi; «Kuzatmaslik» `monitor.ignored`.
6. 9.2.7: sandbox xabari `SENT` + `payload.sandbox`; simulyatsiya ruxsati `channels.simulate`.
7. 9.3.1: interfeys o'rniga «2.10.2 kanonik, `checkSendable` → `preflight`, `listAccounts` → `ChannelAccount` jadvali, `send(OutboundMessage)` → `send(OutboundSendRequest)`».
8. 9.3.2: `conversations.*` → `processInboundEvent(accountId, InboundEvent)`; moslik: `OUT_DEVICE` → `echo`, `IG_AUTOREPLY` → `platformAuto`, `COMMENT`/`STORY_REPLY`/`AD_REFERRAL` → `type TEXT` + `payload.igComment/storyReply/adCard`, `attachments` → `media: RemoteMediaRef` (yuklashni 2-modul `media` navbati `adapter.fetchMedia` bilan qiladi).
9. 9.3.3: `IdentityChannelState` — adapter ichki holati; oyna yadro hisobi 2.10.3.
10. 9.9.3: `sms.sendAutomated` `registerSmsService` bilan; turlar S.2.10 (`ORDER_READY` → `ORDER_DELIVERED`, `SHOP_OTP`); faqat pul himoyasi limitlari (`sms.limits`); biznes sabablari (`DISABLED`, `TOO_OLD`, `WHOLESALE`, `MOBILE_APP`, `OUT_OF_HOURS`) 6-modulga o'tadi; xabar 2-modul `sendSystemMessage({ target: { channel: 'SMS', address } , purpose })` orqali (`SHOP_OTP` chatga yozilmaydi, adapterga to'g'ridan-to'g'ri); `recordOutboundSystemMessage` va `sms.dispatch_skipped` olib tashlanadi; «3-modul (kolodka eslatmasi)» → «6-modul».
11. 9.9.5: `monitoring.smsBalanceThreshold` → `sms.balanceWarnUzs`.
12. 9.10.2: 9-qadam `recordCallMessage` → `upsertCallMessage`; `talkSec > 0` yoki chiquvchi bo'lsa `markConversationReplied({ via: 'CALL' })`; 10-qadam `call.completed` payloadi S.4.1 (`startedAt`, `answeredAt`, `endedAt`, `affectsDeal`).
13. 9.10.5: sabab qoidasi 2-modul `checkIntervention` bo'yicha (hardcode «admin yoki optom» emas); `logIntervention` → `recordIntervention({ kind: 'CALL' })`.
14. 9.10.6: `call.manual_talked` → `markConversationReplied` + `recordClientEvent`; vazifa `createTask` (3).
15. 9.11.4: `POST /api/v1/stt/transcribe` olib tashlanadi → 2-modul `POST /messages/:id/transcribe`; 9 `Transcriber` va `setMessageTranscript`.
16. 9.12.1: `registerAiProvider` (`lib/ai`); «6-modul `AiProvider`» → «`lib/ai` interfeysi».
17. 9.12.7: chek: `receipts.ingest` (4) + `saveSystemMessage` + `setFileMeta` (2); `receipt.detected` olib tashlanadi.
18. 9.13.1: `coach.plan`, `coach.morningWindow`, `coach.defaultTips` olib tashlanadi (S.6.2).
19. 9.13.3: jadval `registerRule('coach_daily')` (6); ko'rsatkichlar `getStaffDailyMetrics({ userIds, date })`; reja `getStaffPlan` (`analytics.dailyPlan`).
20. 9.13.4: band «Ertalabki reja 6-modul `morning_plan`; 9 `registerReportSection('morning_plan', 'strategy')`» ga qisqartiriladi.
21. 9.14.2: `registerExternalNotifier` S.2.8 (`code` + `params`, matnni adapter yasaydi, `buttons`, natija enum).
22. 9.14.3: servis nomlari S.3 bo'yicha (`listTasksForDigest`, `listAwaitingReply`, `listDayOffOptions`/`setDayOff`/`cancelDayOff`, `attendanceReminders.teamDigest`, `getCouriersOverview`, `getMastersOverview`, `getSalesToday`, `listOpenTasksSummary`, `attendanceService.checkIn/checkOut`, `addListedWork`/`addFreeWork`, `listMyDeliveries`, `completeDelivery(actor, code, { cashCollectedUzs })`, `returnDelivery(actor, code, { reasonCode, reasonText })`, `getMyCash`).
23. 9.15.3: `form.submitted` ni 9 o'zi chiqarmaydi → `recordExternalFormSubmission` (1).
24. 9.17.1: `PaymentProvider` → `PaymentProviderAdapter` (4.10.4, `createPaymentUrl`); `markPaymentCancelled` → `markCancelled`; `getForPayment`.
25. 9.18: 1C chaqiruvlari `products.upsertFromExternal`, `products.removeMissingExternal`, `warehouses.ensure`, `fx.setRate`, `upsertVehicleModels`, `clientBalances.upsertExternal`, `orders.createExternal`/`confirmExternal`.
26. 9.19: `WEB_PUSH` integratsiyasi va 9-modul `PushSubscription` olib tashlanadi; Web Push 3-modulda (VAPID `.env`); 9 faqat `registerPushSender('FCM')`.
27. 9.24.1: `instagram.comment_received`, `call.manual_talked`, `receipt.detected`, `sms.dispatch_skipped`, `form.submitted` qatorlari o'chiriladi; payloadlar S.4.1.
28. 9.24.2: `session.revoked`/`auth.logout` qatori o'chiriladi (push 3-modulda).
29. 9.24.3–9.24.4: S.3.10 va S.3 bo'yicha qayta yoziladi.
30. 9.25: simulyatsiya `channels.simulate`.
31. 9.26: S.6 bo'yicha (`sms.*`, `meta.capi`, `ai.receipts`, `ai.limits.catalog`, olib tashlanganlar).
32. 9.27: `Integration`, `SmsDispatch` o'zgarishlari; `PushSubscription` olib tashlanadi.
33. `registerCleanupJob({ key, module: 9, everyHours: 24, … })` kalitlari: `9.webhookInbox`, `9.coachReports`, `9.metaPermissionChecks`, `9.sandboxOutbox`.

### S.9.13. `tz/12-frontend.md`
1. F.4.1: har so'rovga `X-Client-Version: VITE_APP_VERSION`; `X-User-Action` qoidasi (5.7.2) bitta joyda; `Idempotency-Key` buyurtma va do'kon uchun.
2. F.6.1: `segment.set` A.9/S.2.13 ga kiritilgani qayd etiladi.
3. F.6.2: jadvalga keyingi modullar socket hodisalari S.4.2 bo'yicha (`deal.primary_task_changed`, `badges.changed`, `conversation.updated`, `task.*`, `order.*`…).
4. F.6.3: `presence.open/close/update` → `conversation.join/leave`, `presence.ping/typing`, `presence.changed` (2.14).
5. F.8.2: savdo doskasi kartochkasidagi zanjir qadami `GET /api/v1/automation/follow-up-chains?dealIds=`; vazifa oynasidagi «SMS eslatma» `GET|POST /api/v1/automation/reminder-sms/:taskId`.
6. F.13.4: `426` kodi `CLIENT_OUTDATED`.
7. F.13.5: `GET /push/public-key` → `GET /api/v1/push/vapid-public-key`; `DELETE /push/subscriptions/:id` → `DELETE /api/v1/push/subscriptions` (tana `{ endpoint }`); backend 3-modul.
8. F.16.2: «1.6.4 ga kiritildi» belgisi.
9. F.16.7: sarlavha nomlari S.2.13.
10. F.16.8: «backend 9-modulda» → «3-modulda (Web Push), 9-modulda faqat FCM».

### S.9.14. O'zgarishlar soni
| Fayl | Bandlar |
|---|---|
| `00-README.md` | 2 |
| `01-arxitektura.md` | 10 |
| `02-modul-0-asos.md` | 12 |
| `03-modul-1-mijozlar-lidlar.md` | 29 |
| `04-modul-2-suhbatlar.md` | 22 |
| `05-modul-3-vazifalar.md` | 19 |
| `06-modul-4-sotuv.md` | 18 |
| `07-modul-5-xodimlar.md` | 13 |
| `08-modul-6-avtomatika.md` | 24 |
| `09-modul-7-analitika.md` | 14 |
| `10-modul-8-kuryer-usta-katalog.md` | 18 |
| `11-modul-9-integratsiyalar.md` | 33 |
| `12-frontend.md` | 10 |
| **Jami** | **224** |

---

## S.10. Topilgan mantiqiy ziddiyatlar va qarorlar

Har qaror: **ziddiyat → qaror → sabab**.

**Arxitektura va bog'liqlik**
1. **Yuqoriga servis chaqiruvlari** (1 → 3 `notify`, 1 → 5 `isOnShift`, 2 → 3 `registerBadgeProvider`/`notify`, 5 → 9 `getUsdRate`, 5 → 8 `getMonthWorks`, 6 → 7/9, 8 → 9 `isBotLinked`, 1 → 6 zanjirlar, 3 → 6 eslatma SMS) → hammasi registr, hodisa yoki frontend API'ga o'tkazildi (S.1.3). Sabab: modullar ketma-ket quriladi; oldingi modul keyingisini import qilsa uni alohida qurib, testlab bo'lmaydi.
2. **7-modul registrlarini 0–6-modullar ishlatadi**, lekin 7-modul keyin quriladi → registr funksiyalari `lib/registries.ts` va `lib/pdf.ts` da, egasi 7-modul (S.2.9). Sabab: interfeys erta kerak, ishlovchi kech.
3. **Ikki webhook yo'li** (2-modul `/api/webhooks/:channel/:accountId`, 9-modul `/api/hooks/…` + `WebhookInbox`) → yagona kirish 9-modul `WebhookIntake`, qayta ishlash 2-modul `processInboundEvent`. Sabab: imzo, takror va navbat bir joyda; Payme, PBX, Eskiz kabi kanal bo'lmagan provayderlar ham shu yo'lda.
4. **Ikki `ChannelAdapter` interfeysi** (2.10.2 va 9.3.1) → 2-modulniki kanonik, 9-modulning `checkSendable` ogohlantirishlari ixtiyoriy `preflight`ga, `ChannelSendError` turlari `SendResult`ga. Sabab: yadro va TEST adapter 2-modulda yozilgan va testlanadi; adapter yadroga moslashadi, aksincha emas.
5. **`ChannelAccount` (2) va `Integration` (9) bir xil narsani saqlaydi** (segment, standart akkaunt, kalit, holat) → `Integration` — ulanish, kalit, holat; `ChannelAccount` — kanal akkaunti, `leadSourceId` orqali segment, `isDefault`; ular `ChannelAccount.integrationId` bilan bog'lanadi. Sabab: `ClientIdentity.accountId` va `Message.channelAccountId` 2-modulda; maxfiy kalitlar bitta jadvalda.
6. **`File` egaligi**: 2, 4, 8 uchta interfeys yozgan, 8-modul «hech kim belgilamagan» degan → drayver `lib/storage` (0), `File` jadvali va servis 2-modulda; `PUBLIC` ko'rinish qo'shildi. Sabab: do'kon mehmonlari va katalog rasmlari sessiyasiz ochilishi kerak, imzolangan havola esa sessiyaga bog'liq.

**Pul, SMS, sinov rejimi**
7. **Ikki sinov rejimi kaliti** (`EXTERNAL_SEND_MODE=mock`, `INTEGRATIONS_MODE=sandbox`) va `MOCK` xabar holati → faqat `INTEGRATIONS_MODE`; sandbox xabari `SENT` + `payload.sandbox`. Sabab: bitta chegara, bitta kalit; yangi holat qo'shish 2-modulning holat mashinasini buzardi.
8. **SMS limitlari ikki joyda** (6-modul `form_sms` sanog'i va advisory lock; 9-modul `sms.sendAutomated` Redis va noyob kalitlari) → pul himoyasi limitlari faqat 9-modulda (`lib/sms`, `sms.limits`), «qachon yuborish» biznes shartlari faqat 6-modulda. Sabab: ikki hisoblagich bir-biridan farq qilib, limitdan oshish yoki keraksiz to'xtash mumkin edi.
9. **«Buyurtma berildi» avto-SMS hech kimga tegishli emas edi** (4 → «6-modul», 6 da qoida yo'q, 9 da `ORDER_READY`) → 6-modul yangi qoidasi `order_delivered_sms`, SMS turi `ORDER_DELIVERED`, standart o'chiq (manba 03-3.6). Sabab: qaror qoidasi 6-modulda, transport 9-modulda — boshqa avto-SMS'lar bilan bir xil.
10. **SMS chekinish izohi ikki marta yozilardi** (6-modul `automation.form_sms_limit` va 9-modul `sms.dispatch_skipped` → 2-modul izohi) → izohni faqat chaqiruvchi (6) yozadi, `sms.dispatch_skipped` olib tashlandi.
11. **Eslatma SMS sharti `meta.productCode`**, lekin 4-modul vazifasi buyurtmaga bitta va mahsulot kodi saqlanmaydi → shart tovar turi bo'yicha (`meta.categoryIds`, `automation.reminderSms.categoryIds`). Sabab: 4-modul eslatma kunlari ham tovar turi bo'yicha (`categoryDays`); bitta buyurtmada bir nechta tovar bo'ladi.
12. **Kurs uch joyda** (4-modul `ExchangeRate` + qo'lda kiritish, 5-modul «Dollar kursi» = `fallbackRate`, 9-modul `getUsdRate`) → yagona `fx` (4); «Dollar kursi» maydoni `fx.setRate(MANUAL)` yozadi; `fallbackRate` faqat yozuv yo'q bo'lsa. Sabab: oylik va buyurtma bir xil kursni ko'rishi kerak; ikki joyda tahrir ziddiyatli raqam beradi.

**Vazifalar va bildirishnomalar**
13. **Avto-vazifa nomlari va imzosi 4 xil** (3: `kind` kodlari, `line`; 6: `titleCode`, `closeOn`, `penaltyExempt`, boshqa kodlar; 4: `createSystemTask`; 5: `MISSED_CALL`) → 3-modul registri va `upsertAutoTask` kanonik (S.4.4). Yopilish va jarima xususiyati registrda, chaqiruvda emas. Sabab: «bir mijozga bitta avto-vazifa» va jarima qoidasi bir joyda hal bo'lishi kerak.
14. **Avto-vazifa egasining zaxirasi ikki xil** (3: taqsimotning birinchisi; 6: avval smenadagisi) → bitta funksiya `resolveAutoTaskOwner`, smenadagisi birinchi (6 qoidasi, manba 02-7.7 «qo'ng'iroq qila oladigan xodim»).
15. **Jarima uchun «qo'lda» belgisi** — 5-modul `manual` + `kind`, 3-modul `penaltyEligible` → faqat `penaltyEligible` (3). Sabab: avto-vazifa oynada saqlanganda qo'lda bo'lishi (3.29, 8-qaror) 3-modulda allaqachon hisoblanadi; 5 qayta hisoblasa farq chiqadi.
16. **Bildirishnomani kim yaratadi** — 3.16.2 «2-modul», 2.16.4 «3-modul tinglaydi» → 3-modul 2 va 9-modul hodisalarini tinglab o'zi yaratadi; 4–9 modullar `notify`ni to'g'ridan-to'g'ri chaqiradi. Sabab: S.1.3.
17. **Forma arizasiga ikki bildirishnoma** (3 `FORM_SUBMITTED` va 6 `form_signal` ning `notifyUser`) → CRM ichida faqat `FORM_SUBMITTED` (ovoz `form`); 6 vazifa, Telegram va 5/15 daqiqa nazoratini qiladi. Sabab: xodim bir ariza uchun ikki signal olmasin.
18. **`NotificationType` yopiq enum**, lekin 6, 7, 8, 9 yangi turlar qo'shadi → `Notification.type String` + `registerNotificationType` (S.4.3). Sabab: yangi modul 3-modul migratsiyasini o'zgartirmasdan ulanadi (A.1.8 g'oyasi).
19. **Javobsiz qo'ng'iroq**: 6 `call.completed { answered }` + RECONCILE (9 jadvalini o'qiydi), 9 `call.missed` chiqaradi → 6 `call.missed`ni tinglaydi, RECONCILE yo'q. Sabab: asinxron hodisalar BullMQ'da saqlanadi va qayta uriniladi; 6-modul 9-modul jadvalini o'qiy olmaydi.
20. **`isBlocked` ni o'rnatuvchi yo'q** (1, 2, 3, 6 ishlatadi, API yo'q) → `PATCH /clients/:id` ga `isBlocked`, yangi ruxsat `clients.block` (faqat admin). Sabab: maydon foydasiz qolardi; avtomatikani to'liq o'chirgani uchun admin qarori.
21. **`task.due` faqat 10 daqiqalik push oynasida** chiqadi — eslatma SMS worker to'xtasa yo'qolardi → 6 `listDueAutoTasks` bilan har 10 daqiqada zaxira tekshiradi.

**Xabarlar va qo'ng'iroqlar**
22. **`message.created` ikki ma'noda** (2-modulda socket, 5/6-modulda domen) va `message.received`/`message.sent` → domen: `message.received`, `message.sent`, `message.failed`; `message.created` faqat socket. Sabab: 5 va 6 kerakli hamma maydonni shu ikki hodisadan oladi; ichki izoh hodisa chiqarmaydi.
23. **`call.completed` va `call.ended`**, `talkSeconds`/`talkSec`/`answered` → `call.completed` (9), maydon `talkSec`, `startedAt`/`endedAt` qo'shildi. Sabab: egasi 9-modul; 5-modul ikki nuqtani shundan oladi.
24. **«Javob kerak»ni qo'ng'iroqdan keyin kim o'chiradi** (9: 2-modul `call.completed`ni tinglaydi; 2: telefoniya `markConversationReplied` chaqiradi; 9: `call.manual_talked`) → 9-modul `markConversationReplied({ via: 'CALL' })` chaqiradi, `call.manual_talked` yo'q. Sabab: bitta yo'l, `conversation.replied` hammaga (3, 6) bir xil keladi.
25. **`form.submitted` Lead Ads uchun**: 9-modul 1-modul hodisasini o'zi chiqarardi va `submissionId` `FormSubmission`ga mos emas edi → 1-modul `recordExternalFormSubmission` yozuv yaratib hodisani chiqaradi; payloadga `kind`, `submittedAt`, `leadSourceType`, `leadSourceName`, `fields`. Sabab: hodisa faqat egasidan chiqadi; 30 daqiqa qoidasi `submittedAt` bo'yicha (manba 06-2.1).
26. **Optom «Tayyor» xabari** muallifi noaniq (`messages.sendToClient`) → `sendMessageAsUser` (2.7.2 qoidalari bilan). Sabab: xodim tugma bosadi, bu javob hisoblanadi va «sabab» qoidasi saqlanadi.
27. **1-modul doskasi 2-modul ma'lumotini kutadi** (`lastInboundText`, `channel`) → `Client.lastInboundPreview`/`lastInboundChannel`, 2-modul `touchClientMessageTimes` orqali yozadi. Sabab: 1-modul 2-modulni chaqira olmaydi; 50 000 murojaatda JOIN'siz tez.
28. **`Deal.lastActivityAt` ni 2-modul yangilaydi** (1.6.2) — A.1.3 ga zid → `ingestLead` va `touchClientMessageTimes` (1) yangilaydi.
29. **`Conversation` trigger 1-modul jadvallarini o'qiydi** → S.1.2 dagi ruxsat etilgan istisno, trigger 2-modul migratsiyasida. Sabab: mas'ul har qanday yo'l bilan o'zgarsa ham inbox huquqi to'g'ri qoladi (2.24, 1-qaror).
30. **Qo'ng'iroq qilishda sabab qoidasi** 9-modulda «admin yoki optom bo'lmasa» deb qotirilgan → 2-modul `checkIntervention` (sozlama + ruxsat). Sabab: 0.2 qoidasi — rol nomi kodda tekshirilmaydi.
31. **Transkripsiya ikki yo'l va ikki jadval** (2: `/messages/:id/transcribe` + `MessageTranscript`; 9: `/stt/transcribe` + `Transcript`) → yo'l bitta (2-modul), jadvallar vazifasi bo'lindi (S.8.1).
32. **`receipt.detected` va `receipts.ingest`** bir ishni ikki yo'l bilan qiladi → faqat `receipts.ingest` (4) + 9 o'zi chatga izoh yozadi.
33. **`instagram.comment_received`** `message.received { kind: 'COMMENT' }` ni takrorlaydi → olib tashlandi.

**Modul chegaralari**
34. **Mobil do'kon**: 4 va 9 «loyihaga kirmaydi», 8 to'liq yozgan → 8-modulda qoladi, `shop.enabled = false`, `testMode = true`. Sabab: manba 04-10 da tavsiflangan («to'xtatilgan, sinovda»); loyiha qoidasi «manbada qanday bo'lsa shunday»; standart o'chiq bo'lgani uchun xavf yo'q.
35. **Tovar CSV importi ikki mexanizmda** (4.5.4 o'z jadvali, 7.9 `DataJob`) → 7-modul mexanizmi, 4-modul handler; ruxsat `products.manage`. Sabab: bitta oqim, bitta xatolar hisoboti, ikki bosqichli tasdiq.
36. **Ikki PDF dvigateli** (4 `pdfkit`, 7 Playwright) → bitta `lib/pdf` (Playwright). Sabab: bitta shrift va bitta shablon usuli; o'zbek/rus harflari bir xil chiqadi.
37. **Ertalabki reja ikki marta yuborilardi** (6 `morning_plan`, 9 `coach.morning`) → faqat 6; 9 `strategy` bo'limini beradi; reja formulasi 7-modulda (`getStaffPlan`, `analytics.dailyPlan`). Sabab: xodimga bir xabar; reja AI'siz ham hisoblanadi.
38. **Davomat eslatmalarini kim ishga tushiradi** (5: «6-modul»; 6.2: «5 `registerRule` bilan») → 6-modul qoidalari 5-modul shartlarini chaqiradi. Sabab: 5-modul 6-moduldan oldin quriladi.
39. **Web Push ikki joyda** (3: VAPID `.env`, `PushSubscription`; 9: VAPID bazada, o'z `PushSubscription`) → 3-modul; 9 faqat FCM transporti. Sabab: push 3-modul bilan birga kerak; 9 eng oxirida quriladi.
40. **Hisobot bo'limlari** 1, 3, 4, 5 tomonidan `registerReportSection` bilan berilishi kerak edi, lekin ular 6-moduldan oldin → 6-modul ularning servislarini o'zi chaqiradi; 7, 8, 9 ro'yxatdan o'tkazadi.
41. **`staff.activity` hodisasi va `recordActivity`** bir ishni qiladi → `recordActivity` (to'g'ridan-to'g'ri). **`payroll.work_changed`** 5 kutgan, 8 chiqarmagan → 8 chiqaradi.
42. **Davomat holati uch xil nomda** (7 `ARRIVED/ABSENT`, 8 `CHECKED_IN/…`, 5 `AT_WORK/NOT_ARRIVED`) → 5-modulniki.
43. **Kuryer va ustaning bot orqali davomati** uchun ruxsat yo'q edi (CRM ruxsati bo'sh) → `BOT_PERMISSIONS` ga `attendance.self`.
44. **1C qarzlari** egasiz (`upsertWholesaleDebts`, 1.4.6 «integratsiyada qo'shiladi») → 4-modul `ClientExternalBalance` va `getClientBalance`. Sabab: qarz pul ma'lumoti, buyurtmalar va nasiya 4-modulda.
45. **`isTest` do'kon buyurtmalari** 8 talab qilgan, 4 bilmagan → `Order.isTest`, analitika, oylik va xaridlar hisobidan chiqariladi.
46. **«Adminlar» to'rt xil ruxsat bilan aniqlanadi** (`automation.adminAlerts`, `deliveries.manage`, `notifications.allClients`, `monitor.read`) → saqlanadi, har biri o'z sohasi uchun (S.5.2 izohlari). Sabab: kompaniya bitta sohadagi xabarlarni boshqa admin'ga berishi mumkin; rollar o'zgarmasdan sozlanadi.

**Nomlar**
47. Birlashtirish konteksti: `dealRemap` (2) / `dealMoves` (3) → `dealMoves`.
48. `getConversationState`: 2 va 6 bir nomni turli ma'noda ishlatgan → 2-modulda qoladi, 6-modulniki `getAutomationClientStates`.
49. `CANCELED`/`CANCELLED`, `dedupKey`/`dedupeKey` → `CANCELLED`, `dedupeKey` (ko'pchilik modullar shunday yozgan).
50. Holat kuzatuvini o'chirish uch joyda (`Integration.isMonitored`, `monitoring.mutedKeys`, `monitor.ignored`) → faqat `monitor.ignored` (7).
51. `Deal.autoMessageCounter` → olib tashlandi; hisob `RuleFiring`dan (6.16, 3-qaror). `stageChangedManuallyAt` faqat xodim o'zgartirganda.
