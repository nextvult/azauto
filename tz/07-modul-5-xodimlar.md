# 5-modul. Xodimlar: ish jadvali, dam olish, davomat, oylik, jarimalar, oyni yopish

Modullararo nomlar va imzolar: [13-shartnomalar.md](13-shartnomalar.md). Zid kelsa, shartnoma ustun.

Manba: `../05-xodimlar-oylik-vazifalar.md` (1–5-bo'limlar, 7.4, 9-bo'lim), `../01-umumiy-rollar-sozlamalar.md` (2.2, 3.7, 4.6, 4.24), `../02-lidlar-mijozlar.md` (3.5). Umumiy qoidalar: [01-arxitektura.md](01-arxitektura.md). Rollar, ruxsatlar, sozlamalar: [02-modul-0-asos.md](02-modul-0-asos.md). Mijoz va taqsimlash: [03-modul-1-mijozlar-lidlar.md](03-modul-1-mijozlar-lidlar.md).

---

## 5.1. Maqsad va chegara

**Kiradi:**
- ish jadvali: ish vaqti, kunlik me'yor, oklad (so'm), haftalik dam olish kunlari. Jadval versiyalar bilan saqlanadi;
- dam olish kunlari: haftalik, aniq sana, sanalar ro'yxati;
- `isOnShift(userId, at)` ning to'liq amalga oshirilishi (1-moduldagi vaqtinchalik versiya o'rniga);
- davomat zonasi: do'kon internetlari (IP) va do'kon joylashuvlari (GPS);
- faollikni yig'ish: har autentifikatsiyalangan so'rovda arzon yozish (Redis), worker'da bazaga;
- avtomatik «keldi» va «ketdi», ofis tarmog'ini avtomatik o'rganish, GPS «ping»;
- qo'lda «Ishga keldim / Ketdim», admin tuzatishi;
- kunlik hisob: ishlagan vaqt, kechikish, kam ishlangan vaqt, kelmagan kun;
- davomat ko'rinishlari: kunma-kun, «Bugun» katakchasi, oylik jamlanma;
- davomat eslatmalarining **sharti** (qachon va kimga);
- oylik hisobi: oklad, sotuvdan ulush, foydadan ulush, kam ishlangan vaqt, javob kechikishi jarimasi, vazifa kechikishi jarimasi, qo'lda jarima, usta va kuryer ishlari;
- kurs manbai;
- oyni yopish: snapshot, versiya, CSV, o'chirish;
- qayta hisoblash, keshlash va invalidatsiya;
- ko'rish huquqi: xodim faqat o'zinikini ko'radi, okladni boshqalar ko'rmaydi.

**Kirmaydi:**
| Narsa | Qaysi modulda |
|---|---|
| Xodim CRUD, login, rollar | 0-modul |
| Taqsimlash (navbat bilan, kim birinchi) | 1-modul. U `isOnShift` va `getUpcomingDaysOff`ni chaqiradi (5.5) |
| Xabarlar, qo'ng'iroqlar, aralashuvlar jurnali (manba 7.4) | 2-modul. Bu modul faqat javob faktlarini oladi (5.17.2) |
| Vazifalar | 3-modul. Bu modul faqat jarima uchun faktlarni oladi (5.17.3) |
| Buyurtmalar, to'lovlar, brendlar | 4-modul. Bu modul faqat sotuv qatorlarini oladi (5.17.1) |
| Eslatmalarni vaqtida ishga tushirish va takrorlamaslik | 6-modul. Shartlar shu yerda (5.11) |
| «Jamoa» kartochkasidagi javob, qo'ng'iroq, sotuv sonlari, ish stoli, kunlik hisobotlar, murabbiy | 7-modul |
| Usta ishlari, kuryer yetkazishlari, kuryer qo'lidagi naqd pul | 8-modul. Oylikka summa interfeys orqali keladi (5.17.4) |
| Telegram bot («Keldim/Ketdim», «Dam olish kuni» tugmalari), Telegram xabar yuborish, 1C dan kurs olish | 9-modul. Bot shu moduldagi servislarni chaqiradi. Kursning o'zi (`fx`) 4-modulda |
| Ombor dasturi bilan bog'lanish | Loyihaga kirmaydi (0.13.4). Tashqi faollik uchun umumiy kirish nuqtasi bor (5.7.5) |

## 5.2. Asosiy tushunchalar va o'zgarmas qoidalar

5.2.1. **Kun va oy** kompaniya vaqt zonasida hisoblanadi (A.4.6, `company.timezone`). Kun = mahalliy `00:00` dan keyingi `00:00` gacha. Oy = mahalliy oyning 1-kuni `00:00` dan keyingi oyning 1-kuni `00:00` gacha. API'da oy `YYYY-MM`, sana `YYYY-MM-DD` ko'rinishida beriladi.

5.2.2. **Xodim kaliti — `userId`.** Manbada «ism — tizim bo'ylab xodimning kaliti» (oylik, davomat ism bilan bog'lanadi). Bu mo'rt: ism o'zgarsa, tarix uzilib qoladi. Bizda hamma joyda `userId` ishlatiladi, ism faqat ko'rsatish uchun.

5.2.3. **Davomat kuzatiladigan rollar:** `OPERATOR`, `WHOLESALE_MANAGER`, `MASTER`, `COURIER`. Ro'yxat bitta joyda: `packages/shared` dagi `ATTENDANCE_TRACKED_ROLES`. `ADMIN` kuzatilmaydi: unga avtomatik «keldi» yozilmaydi, davomat tugmasi chiqmaydi, oylik ro'yxatida yo'q (manba 2.2, 4.2).

5.2.4. **Xodimlar ro'yxati (roster)** oylik va davomat sahifalari uchun joriy segmentga bog'liq (manba 1-bo'lim):
- `RETAIL` → `OPERATOR` rolidagilar; `WHOLESALE` → `WHOLESALE_MANAGER` rolidagilar;
- ikkala segmentda ham `MASTER` va `COURIER` qo'shiladi;
- `Setting staff.hiddenUserIds` ro'yxatidagi xodimlar (manbadagi «Meta Review» kabi xizmat akkauntlari) chiqmaydi.
- Manbada faqat **faol** xodimlar chiqadi. Bizda tanlangan oyda kamida bir kun ishda bo'lgan (jadval versiyasi faol bo'lgan, 5.3.3) xodimlar ham chiqadi: aks holda o'chirilgan xodimning oxirgi oyini yopib bo'lmaydi.

5.2.5. **Hisob boshlanish sanasi** — `Setting payroll.calcStartDate`. Undan oldingi kunlar uchun kechikish, kam ishlash, kelmaganlik, javob va vazifa jarimalari hisoblanmaydi (manba 4.9, 5.2, 5.3). Standart `null` (cheklov yo'q). KALODKA uchun seed `"2026-11-04"` qo'yadi.

5.2.6. **Pul:** oylik hisobi dollarda, `Decimal` bilan (A.4.5). Kurs `Decimal(14,4)`. Yaxlitlash qoidasi 5.12.10 da.

## 5.3. Ish jadvali

### 5.3.1. Maydonlar (`WorkScheduleVersion`)
| Maydon | Tur | Standart | Qoida |
|---|---|---|---|
| `userId` | uuid | | Kuzatiladigan rol (5.2.3) |
| `validFrom` | date | | Shu sanadan boshlab amal qiladi |
| `active` | bool | `true` | `false` = xodim shu sanadan ishda emas (5.3.3) |
| `startTime` | `HH:mm` | `staff.defaultSchedule.start` (`09:00`) | Kechikish shundan hisoblanadi |
| `endTime` | `HH:mm` | `staff.defaultSchedule.end` (`19:00`) | `startTime < endTime` |
| `dailyNormMinutes` | int? | `null` | 1–1440. `null` bo'lsa: `(end − start) − staff.defaultSchedule.lunchMinutes` (standart 60). Standart jadvalda 600 − 60 = **540** |
| `salaryUzs` | Decimal(14,2) | `0` | Oklad, so'm/oy, ≥ 0 |
| `weeklyDaysOff` | int[] | `[]` | Haftalik dam olish kunlari, ISO raqam (1 = dushanba … 7 = yakshanba), takrorsiz |
| `createdById`, `createdAt` | | | |

5.3.2. **Nega versiya.** Manbada jadval bitta yozuv: o'zgarsa, yopilmagan o'tgan oylar ham yangi jadval bilan qayta hisoblanadi. Bizda har saqlash yangi versiya yaratadi va har kun o'sha kunda amalda bo'lgan versiya bilan hisoblanadi. Shuning uchun dekabrda ish vaqtini o'zgartirish noyabr hisobini buzmaydi.
- Kun `D` uchun versiya = `validFrom ≤ D` bo'lgan eng oxirgi versiya.
- `validFrom` so'rovda beriladi (standart — bugun). Shu sanali versiya bor bo'lsa, u almashtiriladi.
- **Oklad** oy uchun bitta: oyning oxirgi kunida (joriy oy uchun — bugun) amalda bo'lgan versiyadagi `salaryUzs`. Oy o'rtasida oklad o'zgarsa, butun oy yangi oklad bilan hisoblanadi (manbadagidek).

### 5.3.3. Ishda bo'lmagan davr
- Xodim yaratilganda (`user.created` hodisasi) birinchi versiya `validFrom = yaratilgan kun` bilan standart qiymatlarda yoziladi.
- Xodim faolsizlantirilsa yoki o'chirilsa (`user.updated`, `user.deleted`), shu kundan `active = false` versiya yoziladi. Qayta yoqilsa, oxirgi faol versiya qiymatlari bilan `active = true` versiya yoziladi.
- Birinchi versiyadan oldingi kunlar va `active = false` kunlar **«ishda emas»** kunlar:
  - `isOnShift` → `false`, eslatma yo'q, kechikish va «kelmagan» hisoblanmaydi;
  - oylikda esa ular ish kuni sifatida oylik me'yorga kiradi va to'liq kam ishlangan hisoblanadi (5.12.5). Natija: oklad ishlangan davrga mutanosib bo'ladi. Manbada bunday kunlar «kelmagan» bo'lib xuddi shu summani ushlaydi; biz summani saqlab, faqat nomini to'g'rilaymiz.
  - Bu kunlarning ish vaqti va haftalik dam olishi eng yaqin faol versiyadan olinadi.

### 5.3.4. Qoidalar
- Jadvalni faqat `schedule.manage` (admin) o'zgartiradi. Xodim o'zinikini ham o'zgartira olmaydi.
- `startTime ≥ endTime` → `400 SCHEDULE_INVALID`. Tunda ishlaydigan smena manbada yo'q.
- `ADMIN` yoki kuzatilmaydigan rolga jadval → `400 SCHEDULE_USER_INVALID`.
- Saqlash optimistic lock bilan (`version`, A.5.4). Hodisa `schedule.changed` (5.19). Audit `schedule.update`.
- Manbadagi «Saqlash → oylik qayta hisoblanadi» — kesh invalidatsiyasi bilan (5.15).

## 5.4. Dam olish kunlari

5.4.1. Dam olish kuni uch manbadan:
| Turi | Qayerda | Kim belgilaydi |
|---|---|---|
| Haftalik | `WorkScheduleVersion.weeklyDaysOff` | Admin, jadval bilan birga |
| Aniq sana | `DayOff` jadvali, bitta qator | Xodim o'zi (CRM yoki bot), admin |
| Sanalar ro'yxati | `DayOff` jadvalida bir nechta qator | Xuddi shunday |

Kun `D` xodim uchun dam olish kuni, agar `D`ning hafta kuni o'sha kungi versiyaning `weeklyDaysOff` ichida bo'lsa **yoki** `D` uchun bekor qilinmagan `DayOff` qatori bo'lsa.

5.4.2. **`DayOff`:** `id`, `userId`, `date`, `source` (`SELF` | `BOT` | `ADMIN`), `createdById?`, `createdAt`, `cancelledAt?`, `cancelledById?`. Bitta xodimga bir sanada bitta faol qator: `UNIQUE (userId, date) WHERE cancelledAt IS NULL`.

5.4.3. **Qoidalar:**
| Kim | Qaysi sanalarga qo'yadi va bekor qiladi |
|---|---|
| `OPERATOR`, `WHOLESALE_MANAGER` (o'ziga) | Ertadan boshlab `staff.dayOffHorizonDays` (14) kun ichida (manba 3.5: «keyingi 14 kundan birini») |
| `MASTER`, `COURIER` (o'ziga, bot orqali) | Bugundan boshlab 14 kun ichida («Bugun dam olaman», manba 3.5) |
| Admin (`schedule.manage`, istalgan xodimga) | Istalgan sana, o'tgan sana ham |

- Oraliqdan tashqari sana → `400 DAY_OFF_DATE_INVALID`.
- Shu sanaga faol qator bor bo'lsa, mavjudi qaytadi (`200`, takror yaratilmaydi).
- Bekor qilish: `cancelledAt` yoziladi, qator o'chirilmaydi. Hamma tarix saqlanadi; manbadagi «oxirgi 120 tasi» cheklovi saqlash usulidan kelgan, bizga kerak emas, chunki o'tgan oylar hisobi shu tarixga tayanadi.
- Manbada admin dam olish kunini o'zgartira olmaydi. Bizda admin qo'ya oladi: bot 9-modulda keyin ulanadi, Telegram'siz xodim ham bor, va admin o'tgan kunni (masalan kasallik) davomat tuzatishi sifatida belgilay olishi kerak. Admin amali auditga yoziladi.
- Hodisa `dayoff.changed`.

5.4.5. **Servislar** (S.3.6; bot va 9-modul shularni chaqiradi):
```ts
listDayOffOptions(userId: string, actor: Actor): Promise<string[]>                     // 5.4.3 bo'yicha tanlanadigan sanalar
setDayOff({ userId, date, source: 'SELF' | 'BOT' | 'ADMIN' }, actor: Actor): Promise<DayOff>
cancelDayOff({ userId, date }, actor: Actor): Promise<void>
```
«Shu kun dam olish kunimi» degan savol uchun alohida funksiya yo'q: `getWorkDay(userId, date).isDayOff` (5.5.1).

5.4.4. **Dam olish kunida** (manba 3.5): kechikish, kam ishlash, kelmaganlik hisoblanmaydi; javob kechikishi jarimasi yozilmaydi; ertalabki eslatmalar yuborilmaydi; `isOnShift = false`, ya'ni navbat bilan taqsimlashda murojaat tushmaydi. Ish vaqti (agar xodim kelib ishlasa) ko'rsatiladi, lekin hech narsaga ta'sir qilmaydi.

## 5.5. Smena va jadval interfeyslari

5.5.1. Bu modul boshqa modullarga quyidagi funksiyalarni beradi (`modules/staff/staff.service.ts`). Smena funksiyalari (`isOnShift`, `filterOnShift`, `getUpcomingDaysOff`) `staffShiftProvider` sifatida ishga tushishda `registerShiftProvider(staffShiftProvider)` bilan `lib/shift` ga ulanadi (S.2.6); 1, 3 va 6-modullar faqat `shift.*` ni chaqiradi:
```ts
isOnShift(userId: string, at?: Date): Promise<boolean>
filterOnShift(userIds: string[], at?: Date): Promise<string[]>
getWorkDay(userId: string, date: string): Promise<WorkDay>
getUpcomingDaysOff(userIds: string[], limit = 4): Promise<Record<string, string[]>>

type WorkDay = {
  date: string
  employed: boolean            // 5.3.3
  isDayOff: boolean
  dayOffSource: 'WEEKLY' | 'SELF' | 'BOT' | 'ADMIN' | null
  start: Date; end: Date       // shu kungi ish vaqti, UTC
  dailyNormMinutes: number
}
```

5.5.2. **`isOnShift(userId, at)`** `true` qaytaradi, agar hammasi bajarilsa:
1. Xodim faol va o'chirilmagan, roli kuzatiladigan (5.2.3);
2. `at` kunining jadval versiyasi bor va `active = true`;
3. o'sha kun dam olish kuni emas (5.4.1);
4. mahalliy vaqt `startTime ≤ t < endTime`.

Xodim haqiqatda kelgan-kelmagani tekshirilmaydi: manbada «smena» faqat jadval va dam olish kuni bo'yicha (02, 3.5).

5.5.3. **Vaqtinchalik versiyani almashtirish.** `lib/shift` dagi standart amalga oshirish (`company.workHours` asosida, 1.9.4) `registerShiftProvider(staffShiftProvider)` bilan almashtiriladi, imzo o'zgarmaydi. 1.9.5 dagi navbat bilan taqsimlash bir o'tishda `filterOnShift(candidates)` ni bir marta chaqiradi. `GET /api/v1/distribution` javobidagi `onShiftNow`, «Bugun dam olish kuni» va «keyingi 4 ta dam olish kuni» (manba 4.2) shu ikki funksiyadan olinadi.

5.5.4. **Tezlik.** Hamma xodimlarning jadval versiyalari va bugundan −40 / +40 kunlik `DayOff` qatorlari jarayon xotirasida keshlanadi (bir necha o'n xodim, bir necha KB). Kesh 60 soniya yashaydi va `schedule.changed` / `dayoff.changed` da Redis pub/sub orqali hamma API va worker nusxalarida darhol tozalanadi (0.7.2 dagi usul). Natija: `isOnShift` bazaga bormaydi.

## 5.6. Davomat zonasi (do'kon IP va GPS)

5.6.1. Sozlamalar (admin, Sozlamalar → «Davomat (do'kon IP/GPS)»):
| Kalit | Mazmuni |
|---|---|
| `attendance.officeNetworks` | `[{ ip, label?, addedAt, addedById }]` — do'kon internetlari |
| `attendance.officeLocations` | `[{ id, name, lat, lng }]` — do'kon joylashuvlari, bir nechta bo'lishi mumkin |
| `attendance.radiusMeters` | Qabul qilish masofasi, standart **200**, chegarasi 50–2000. UI 100/200/300/500 ni taklif qiladi |
| `attendance.gpsAccuracyCapMeters` | 150 (5.8.4) |

5.6.2. **Tarmoqqa tegishlilik.** IP manzil ro'yxatdagi biror manzil bilan **bir tarmoqda** bo'lsa, do'kon interneti hisoblanadi (manba 4.1: «oxirgi qismi farq qiladigan»):
- IPv4: birinchi 3 okteti bir xil (`/24`);
- IPv6: birinchi 64 biti bir xil (`/64`), chunki IPv6'da provayder bitta abonentga odatda shu prefiksni beradi;
- `::ffff:1.2.3.4` ko'rinishidagi manzil IPv4 sifatida olinadi.
- So'rov IP'si 0.6.4 dagidek aniqlanadi (`TRUST_PROXY` bo'lsa `X-Forwarded-For`).

5.6.3. **Joylashuvga tegishlilik:** `distance(lat, lng, location) ≤ radius + min(accuracy ?? 0, gpsAccuracyCapMeters)` bo'lsa, eng yaqin joy olinadi. Masofa Haversine formulasi bilan (1.4.5 dagi funksiya).

5.6.4. **Zona sozlanmagan** (`officeNetworks` ham, `officeLocations` ham bo'sh): avtomatik «keldi» uchun har qanday joydagi harakat «ofisda» hisoblanadi; qo'lda «Ishga keldim» → `409 ATTENDANCE_ZONE_NOT_CONFIGURED` (manba 4.1).

5.6.5. **API (ruxsat `attendance.manage`):**
- `GET /api/v1/attendance/zone` → `{ currentIp, currentIsOffice, networks, locations, radiusMeters, learnedToday: [{ ip, reason, learnedAt }] }`.
- `POST /api/v1/attendance/zone/networks/current` `{ label? }` — so'rov kelgan IP'ni qo'shadi («＋ Hozirgi internetni qo'shish»). IP aniqlanmasa → `400 ZONE_NETWORK_INVALID`. Bir tarmoqdagi manzil allaqachon bo'lsa, qo'shilmaydi, `200`.
- `DELETE /api/v1/attendance/zone/networks/:ip`.
- `POST /api/v1/attendance/zone/locations` `{ name (1–60), lat, lng }`; `DELETE /api/v1/attendance/zone/locations/:id`.
- Masofa `PATCH /api/v1/settings` orqali o'zgaradi.
- Hammasi `setting.update` auditi va `settings.updated` hodisasi bilan.

## 5.7. Faollik: qayerdan keladi va qanday yig'iladi

### 5.7.1. Faollik turlari (`ActivityKind`)
| Tur | Manba | Zonaga bog'liqmi |
|---|---|---|
| `REQUEST` | CRM'ga autentifikatsiyalangan so'rov (5.7.2) | Ha, IP bo'yicha (5.7.4) |
| `GPS` | Joylashuv ping'i do'kon radiusida (5.8.3) | Har doim zonada |
| `MESSAGE` | Xodimning o'zi yozgan chiquvchi xabari (avtomatik va ichki izoh emas), 2-modul hodisasidan | Yo'q, hamma joyda nuqta (manba 4.9) |
| `CALL` | Xodimning qo'ng'irog'i: boshlanish va tugash paytlari, 2-modul hodisasidan | Yo'q |
| `EXTERNAL` | Tashqi tizim: kuryer yetkazishni yopdi, usta botda harakat qildi (8/9-modul) | Chaqiruvchi `inZone` bilan aytadi |

Qo'ng'iroqda ikki nuqta (boshlanishi va tugashi) olinadi: aks holda 50 daqiqalik suhbat 40 daqiqadan uzun «pauza» bo'lib, ish vaqtiga kirmay qoladi.

### 5.7.2. Qaysi so'rov faollik hisoblanadi
Manba: «har qanday ish qilsa, fondagi avtomatik yangilanish so'rovlari hisobga olinmaydi». Biz uni so'rovning o'zidan aniqlaymiz:
1. So'rov autentifikatsiyalangan va xodim roli kuzatiladigan (5.2.3).
2. Yo'l istisnolar ro'yxatida emas: `/api/v1/auth/refresh`, `/api/v1/attendance/ping`, `/api/v1/health`, Socket.IO ulanishi.
3. `X-User-Action` sarlavhasi:
   - `1` → hisoblanadi;
   - `0` → hisoblanmaydi;
   - yo'q bo'lsa: `POST`, `PUT`, `PATCH`, `DELETE` hisoblanadi, `GET` hisoblanmaydi.

Frontend qoidasi (bitta joyda, API klientda): oxirgi 60 soniyada shu tabda foydalanuvchi harakati (`pointerdown`, `keydown`, `touchstart`) bo'lgan bo'lsa, `GET`ga `X-User-Action: 1` qo'shiladi. Foydalanuvchi bosmagan avtomatik `POST`larga (masalan socket hodisasidan keyin «o'qildi» belgisi) `X-User-Action: 0` qo'yiladi. Shunda TanStack Query'ning fondagi qayta so'rovlari va socket invalidatsiyasi faollik bo'lmaydi, ochiq qolgan tab kechasi «ishlab» turmaydi.

### 5.7.3. Yozish (API, arzon)
`trackActivity` middleware `auth`dan keyin, handler'dan oldin ishlaydi. Bazaga murojaat **yo'q**.
- `minute` = mahalliy kun ichidagi daqiqa (0–1439), `date` = mahalliy sana.
- Redis bitmap: `act:{date}:{userId}:{kind}:{sourceKey}`, `SETBIT minute 1`. `sourceKey`: `REQUEST` uchun aniq IP, `GPS` uchun `gps`, `MESSAGE` uchun `msg`, `CALL` uchun `call`, `EXTERNAL` uchun `ext:{source}`.
- Kalit nomi `act:dirty` to'plamiga `SADD` qilinadi. Birinchi yozuvda `EXPIRE 3 kun` va `HSET actmeta:{...} deviceType` (sessiyadan: `WEB` = kompyuter, `MOBILE` = telefon).
- Hammasi bitta pipeline'da. Jarayon ichida `userId|kind|sourceKey|minute` uchun LRU (10 000) bor: bir daqiqada bir xodimdan bir manbaga ko'pi bilan **1 marta** Redis'ga yoziladi.
- Redis xatosi so'rovni buzmaydi: log yoziladi, so'rov davom etadi.
- 0-moduldan kutiladi: `sess:{sid}` keshida (0.6.6) `deviceType` ham bo'lsin.

### 5.7.4. Bazaga o'tkazish (worker, har 60 soniyada)
Job `attendance.flushActivity` (BullMQ `repeat`, `jobId` noyob, A.7):
1. `act:dirty`dan 500 tagacha kalit `SPOP` qilinadi, bitmap'lar `GET` bilan olinadi.
2. `ActivityBucket` jadvaliga upsert: `minutes = minutes | yangi` (PostgreSQL `bit(1440)` ustunida bitli OR, bitta SQL). Redis bitmap'i va PostgreSQL bit satri bir xil tartibda (0-bit = 00:00 daqiqasi).
3. O'zgargan `(userId, date)` juftliklari uchun 5.7.5 dagi zona tasnifi va 5.8.1 dagi avtomatik «keldi» bajariladi.
4. O'zgargan xodimlar uchun oylik keshi invalidatsiya qilinmaydi (bugungi kun har ochishda jonli hisoblanadi, 5.15).

### 5.7.5. Zona tasnifi
Har `ActivityBucket` qatorida `inZone` va `zoneReason` bor:
| Tur | `inZone` qachon `true` | `zoneReason` |
|---|---|---|
| `REQUEST` | IP do'kon tarmog'ida (5.6.2) | `CONFIGURED_NETWORK` |
| | IP shu kun uchun o'rganilgan ofis manzili (5.8.2) | `LEARNED_NETWORK` |
| | Zona sozlanmagan (5.6.4) | `NO_ZONE` |
| `GPS` | Har doim (faqat radius ichidagi ping yoziladi) | `GPS` |
| `EXTERNAL` | Chaqiruvchi `inZone: true` bergan bo'lsa | `EXTERNAL` |
| `MESSAGE`, `CALL` | Zona tushunchasi yo'q (`null`) | — |

- Kun davomida tasnif har flush'da qayta hisoblanadi: tushdan keyin o'rganilgan ofis manzili ertalabki faollikni ham «zonada» qiladi (manba 4.2).
- Kun tugagach (5.8.5 dagi job birinchi marta o'tganda) o'sha kun tasnifi **qotiriladi**. Keyin sozlama o'zgarsa ham o'tgan kunlar o'zgarmaydi. O'tgan kunni tuzatish faqat admin belgisi bilan (5.8.6).

### 5.7.6. Tashqi faollik kirish nuqtasi
```ts
recordActivity({ userId, at, kind: 'MESSAGE' | 'CALL' | 'EXTERNAL', source?: string, inZone?: boolean }): Promise<void>
```
- 5.7.3 dagi Redis yozuvini ishlatadi.
- 2 va 9-modul hodisalarini (`message.sent`, `call.completed`) shu modul o'zi tinglab chaqiradi (5.19.2). 8 va 9-modullar to'g'ridan-to'g'ri chaqiradi; `staff.activity` hodisasi yo'q.

### 5.7.7. Ombor muammosi va uning yechimi
Manbada Ombor dasturidagi faollik davomat **yozuvi** sifatida saqlanadi. Natijada u «oxirgi yozuv» bo'lib qoladi va xodimning qo'lda «Ketdim» tugmasi ishlamay qoladi (manba 9). Bizda:
- faollik (`ActivityBucket`) va davomat belgilari (`AttendanceMark`) **alohida jadvallar**;
- «ochiq keldi bormi» savoli **faqat** `IN`/`OUT` belgilariga qaraydi (5.8.4);
- tashqi tizimlar faqat `recordActivity` orqali yozadi, `AttendanceMark`ga yoza olmaydi.

### 5.7.8. Saqlash muddati
`ActivityBucket` 400 kun saqlanadi (yopilmagan oylarni qayta hisoblash uchun). Tozalash ishi `registerCleanupJob({ key: '5.activity', module: 5, everyHours: 24, description })` bilan ro'yxatdan o'tadi (`lib/registries.ts`, S.2.9); worker kuniga bir marta eskisini o'chiradi va natijani `cleanupReport` bilan yozadi. Hajmi: 50 xodim × ~5 qator × 400 kun ≈ 100 000 qator, har biri ~250 bayt.

## 5.8. Davomat belgilari (`AttendanceMark`)

Belgi: `id`, `userId`, `date` (mahalliy), `at`, `kind` (`IN` | `OUT`), `method`, `deviceType?`, `ip?`, `lat?`, `lng?`, `accuracyM?`, `distanceM?`, `locationId?`, `locationName?`, `comment?`, `createdById?`, `createdAt`, `deletedAt?`, `deletedById?`.

| `method` | Ma'nosi | Izoh (UI) |
|---|---|---|
| `AUTO_NETWORK` | Do'kon internetidagi birinchi harakat | «Avtomatik — ofis Wi‑Fi zonasidagi birinchi harakat» |
| `AUTO_LEARNED` | O'rganilgan ofis manzilidagi birinchi harakat | xuddi shunday |
| `AUTO_GPS` | Do'kon yonidagi birinchi harakat | «Avtomatik — do'kon yonidagi birinchi harakat» |
| `AUTO_ANY` | Zona sozlanmagan, kunning birinchi harakati | «Avtomatik — kunning birinchi harakati» |
| `AUTO_CLOSE` | Esdan chiqqan «Ketdim» | «Avtomatik — kunning oxirgi harakati» |
| `MANUAL_NETWORK`, `MANUAL_GPS` | CRM'da «Ishga keldim / Ketdim» | usul va masofa bilan |
| `BOT_GPS` | Telegram botda «Keldim / Ketdim» | |
| `ADMIN` | Admin qo'lda belgiladi | izoh va kim kiritgani bilan |

### 5.8.1. Avtomatik «keldi»
Flush'dan keyin har o'zgargan `(userId, date = bugun)` uchun:
1. `m` = shu kungi zonadagi (`inZone = true`) faollikning eng erta daqiqasi. Yo'q bo'lsa, tugaydi.
2. Shu kunda **hech qanday** `IN` belgisi bo'lmasa (admin o'chirganlari ham hisobga olinadi), `m` vaqti bilan avtomatik `IN` yoziladi. `method` eng erta daqiqaning `zoneReason`idan olinadi.
3. Shu kunda avtomatik `IN` bor (o'chirilmagan) va `m` undan oldin bo'lsa, uning vaqti `m`ga suriladi (manba 4.2). Qo'lda va admin belgilari surilmaydi.
4. Qo'lda yoki bot belgisi bor bo'lsa, avtomatik belgi qo'shilmaydi (manba: «bugun allaqachon keldi-ketdi bo'lgan bo'lsa — qo'shilmaydi»).

O'chirilgan belgini ham hisobga olish shart: aks holda admin o'chirgan avtomatik «keldi» keyingi flush'da qayta paydo bo'ladi.

### 5.8.2. Ofis tarmog'ini avtomatik o'rganish
Manbadagi qoida (4.2): bir IP manzil **shu kun uchun** ofis interneti bo'ladi, agar:
- **(a)** mahalliy `07:00–20:00` oralig'ida shu aniq IP'dan **2 va undan ko'p** kuzatiladigan xodim `WEB` (kompyuter) sessiyasidan faollik qilgan bo'lsa; yoki
- **(b)** shu IP'dagi `WEB` qurilmadan kelgan GPS ping do'kon radiusida bo'lsa.

Qanday bajariladi:
- (a) har flush'dan keyin bitta SQL bilan tekshiriladi: bugungi `REQUEST` qatorlari, `deviceType = WEB`, `minutes & oynaNiqobi ≠ 0`, `sourceKey` bo'yicha guruhlab `COUNT(DISTINCT userId) ≥ attendance.learning.minComputers`.
- (b) ping kelganda darhol (5.8.3).
- Natija `LearnedOfficeNetwork (date, ip, reason, learnedAt)`ga yoziladi. Keyin 5.7.5 tasnifi shu IP'dagi hamma xodimning bugungi faolligini «zonada» qiladi va 5.8.1 ular uchun «keldi»ni o'sha IP'dagi birinchi harakat vaqtiga qo'yadi.
- O'rganish **aniq IP** bo'yicha, `/24` tarmoq bo'yicha emas. Uyda ishlaydigan ikki xodim bitta provayderning umumiy (CGNAT) tarmog'ida bo'lishi mumkin; `/24` bo'yicha o'rganish ularni ham «ofis» qilib qo'yadi. `/24` qoidasi faqat admin qo'shgan ro'yxatga tegishli (5.6.2).
- Sanashda faqat kuzatiladigan xodimlar hisobga olinadi (admin emas).
- Sozlama `attendance.learning`: `{ enabled: true, minComputers: 2, from: "07:00", to: "20:00" }`. Hodisa `attendance.office_learned`.

### 5.8.3. Joylashuv ping'i
`POST /api/v1/attendance/ping` `{ lat, lng, accuracyM? }` → `204`. Ruxsat `attendance.self`.
- Frontend: brauzerda joylashuv ruxsati **avval berilgan** bo'lsa (ruxsat so'ralmaydi), birinchi marta `attendance.ping.firstDelaySeconds` (8) dan keyin, keyin har `attendance.ping.intervalMinutes` (10) daqiqada jimgina yuboradi (manba 4.2).
- Server: zona joylari bo'lmasa yoki masofa 5.6.3 dan katta bo'lsa — hech narsa yozilmaydi. Radius ichida bo'lsa — `GPS` faollik yoziladi. Qurilma `WEB` bo'lsa — so'rov IP'si bugun uchun o'rganiladi (5.8.2 (b)).
- Bir xodimdan daqiqasiga 1 tadan ko'p ping jimgina tashlab yuboriladi.

### 5.8.4. Qo'lda «Ishga keldim» va «Ketdim» (CRM)
`POST /api/v1/attendance/check-in` va `POST /api/v1/attendance/check-out`, tana `{ lat?, lng?, accuracyM? }`. Ruxsat `attendance.self` (admin'da yo'q → `403`).

**Ochiq «keldi»** = bugungi o'chirilmagan `IN`/`OUT` belgilaridan oxirgisi `IN`. Faollik bunga ta'sir qilmaydi (5.7.7).

Tekshiruv tartibi (ikkala yo'l uchun bir xil, manba 3.7 va 4.3):
1. Zona sozlanmagan → `409 ATTENDANCE_ZONE_NOT_CONFIGURED`.
2. Holat:
   - check-in, ochiq «keldi» bor → `409 ATTENDANCE_ALREADY_IN` («Bugun allaqachon “keldim” bosilgan»), `details: { since }`;
   - check-out, ochiq «keldi» yo'q → `409 ATTENDANCE_NOT_IN` («Avval “Ishga keldim” bosing»).
3. Zona:
   - so'rov IP'si do'kon tarmog'ida yoki bugun o'rganilgan → qabul, `MANUAL_NETWORK`;
   - aks holda `lat/lng` berilgan bo'lsa: 5.6.3 bo'yicha → qabul, `MANUAL_GPS` (masofa va joy nomi saqlanadi), yoki `409 ATTENDANCE_TOO_FAR` (`details: { distanceM }` — «Siz do'kondan uzoqdasiz (N m)»);
   - `lat/lng` berilmagan bo'lsa → `409 ATTENDANCE_NOT_IN_ZONE`. Frontend shunda GPS so'rab qayta yuboradi; GPS berilmasa «Do'kon internetida emassiz. Telefonda joylashuvga ruxsat bering» chiqaradi.
4. Belgi yoziladi (`deviceType` sessiyadan, `ip`). Bir kunda bir nechta `IN`/`OUT` jufti bo'lishi mumkin: «Ketdim»dan keyin tugma «Qaytib keldim» bo'ladi.
5. Hodisa `attendance.marked`, socket `attendance.state`.

«Ketdim» uchun tasdiq oynasi («Ishni tugatyapsizmi?») faqat frontendda.

`GET /api/v1/attendance/me` → tepa panel tugmasi uchun: `{ tracked, zoneConfigured, open, since?, leftToday, lastOutAt? }`.

### 5.8.5. Avtomatik «ketdi»
Job `attendance.autoClose`, har **10 daqiqada** va worker ishga tushganda bir marta (manbadagi «server yonganidan 20 soniyadan keyin» o'rniga):
1. Avval `act:dirty` to'liq flush qilinadi.
2. Har `(userId, date < bugun)` uchun, shu kundagi oxirgi o'chirilmagan belgi `IN` bo'lsa: `AUTO_CLOSE` `OUT` yoziladi, vaqti = `max(o'sha IN vaqti, o'sha kundagi zonadagi oxirgi faollik daqiqasi)` (manba 4.4).
3. Shu kunlarning zona tasnifi qotiriladi (5.7.5).
4. Worker bir necha kun ishlamagan bo'lsa ham hamma ochiq kunlar yopiladi.

### 5.8.6. Admin tuzatishi
- `POST /api/v1/attendance/marks` `{ userId, at, kind: IN|OUT, comment? (≤ 200) }` → `method = ADMIN`, `createdById`. Ruxsat `attendance.manage`.
  - `at` kelajakda (hozirdan 5 daqiqadan keyin) → `400 ATTENDANCE_MARK_INVALID`. Kelajakdagi belgi «ochiq keldi» holatini buzadi.
  - Kuzatilmaydigan xodim → `400 ATTENDANCE_NOT_TRACKED`.
- `DELETE /api/v1/attendance/marks/:id` → yumshoq o'chirish (`deletedAt`, `deletedById`). Ikki bosqichli tasdiq frontendda.
- Ikkalasi `attendance.mark_create` / `attendance.mark_delete` auditiga yoziladi.
- Xodim o'z davomatini o'zgartira olmaydi (manba 4.6).
- Belgini o'chirish faollik nuqtalarini o'chirmaydi. Admin xodimni «kelmagan» qilmoqchi bo'lsa, o'sha kunni dam olish kuni qiladi (5.4.3).

### 5.8.7. Telegram bot orqali (9-modul chaqiradi)
Bot actor'i `BOT_PERMISSIONS[role]` dagi `attendance.self` ruxsati bilan ishlaydi (kuryer va usta; S.5.3). Servis ichida `assertPermission(actor, 'attendance.self')` tekshiriladi.
```ts
attendanceService.checkIn({ userId, via: 'BOT', location: { lat, lng } })
attendanceService.checkOut({ userId, via: 'BOT', location: { lat, lng } })
```
- Faqat GPS tekshiruvi (5.6.3, `accuracy` yo'q). `method = BOT_GPS`.
- Xatolar CRM bilan bir xil kodlarda. Bot ularni o'z matniga aylantiradi: `ATTENDANCE_ZONE_NOT_CONFIGURED` → «adminga ayting», `ATTENDANCE_TOO_FAR` → «❌ Do'kondan uzoqdasiz (N m)», `ATTENDANCE_ALREADY_IN` → «Bugun allaqachon HH:MM da keldingiz».
- Holat qoidasi CRM bilan bir xil (ochiq «keldi»). Manbada bot «bugun kelgan bo'lsa» deb tekshiradi, CRM esa «ochiq keldi»ni. Bitta qoida yetarli: usta tushlikdan qaytib yana «Keldim» bosa oladi.
- «Ketdim»da bot aytadigan bugungi ishlar soni va summasi 8-moduldan olinadi.

## 5.9. Kunlik hisob (rasmiy, oylik uchun)

5.9.1. **Bitta funksiya.** Hisob `packages/shared/attendance/computeDay.ts`da sof funksiya sifatida yoziladi va faqat server ishlatadi. Frontend o'z hisobini qilmaydi: ma'lumot kelguncha skelet ko'rsatadi. Manbadagi «brauzer vaqtincha soddaroq hisob ko'rsatadi, imtiyoz 5 daqiqa; server 10 daqiqa» farqi (manba 9) shu bilan yo'qoladi: hamma joyda bitta qoida va bitta sozlama (`attendance.lateGraceMinutes`).

5.9.2. **Faollik nuqtalari** (kun `D` uchun, manba 4.9):
- zonadagi `REQUEST`, `GPS` va zonadagi `EXTERNAL` daqiqalari;
- `MESSAGE`, `CALL` va zonasiz `EXTERNAL` daqiqalari (manbadagidek, joyidan qat'i nazar);
- o'chirilmagan davomat belgilari (`IN`, `OUT`), aniq vaqti bilan.

Manbada CRM'dagi harakatlardan faqat birinchisi va oxirgisi («keldi», «ketdi») nuqta bo'ladi. Natijada buyurtma yoki katalog bilan ishlagan, lekin xabar yozmagan xodim «tanaffusda» ko'rinadi. Bizda zonadagi har daqiqalik faollik ham nuqta, chunki manbaning o'zi bu harakatlarni «faollik» deb yozadi.

5.9.3. **Qoidalar** (`S` = jadval boshlanishi, `N` = kunlik me'yor, raqamlar sozlamadan):
| Ko'rsatkich | Qoida |
|---|---|
| Keldi | Birinchi nuqta |
| Ketdi | Oxirgi nuqta |
| Ishlagan vaqt | Ketma-ket nuqtalar orasidagi oraliqlar yig'indisi, faqat oraliq ≤ **40 daqiqa** (`attendance.maxGapMinutes`) bo'lsa. `OUT` belgisidan keyingi oraliq qo'shilmaydi. Bugun uchun: oxirgi nuqta `OUT` emas va `hozir − oxirgi ≤ 40` bo'lsa, shu oraliq ham qo'shiladi. Natija butun daqiqaga pastga yaxlitlanadi |
| Kechikish | `k = floor((keldi − S) / 1 daq)`. `k ≤ 10` (`attendance.lateGraceMinutes`) → 0; `k > 10` → `k` (to'liq daqiqalar). Dam olish kunida 0. Jarima emas, faqat ko'rsatkich |
| Kelmagan kun | Dam olish kuni emas, xodim ishda (5.3.3), `D < bugun`, birorta nuqta yo'q |
| Kam ishlangan | Faqat `D < bugun` va dam olish kuni emas. Kelmagan kun → `N`. Kelgan kun → `N − ishlagan`, agar bu **> 10** (`attendance.undertimeGraceMinutes`) bo'lsa, aks holda 0 |
| Ishda emas kuni (5.3.3) | Kechikish va kelmaganlik yo'q. Kam ishlangan = `N` (faqat oylik uchun, alohida hisoblagichda) |
| Hisob boshlanishidan oldingi kun | Hech narsa hisoblanmaydi |

5.9.4. **Kun holati** (`flags`): `DAY_OFF`, `NOT_EMPLOYED`, `ABSENT`, `LATE` (n), `UNDERTIME` (n), `AT_WORK` (bugun, ochiq «keldi» bor yoki oxirgi nuqtadan 40 daqiqa o'tmagan), `FULL` (o'tgan kun, kechikish va kam ishlash yo'q), `NOT_COUNTED` (hisob boshlanishidan oldin), `FUTURE`.

5.9.5. **Misol.** Jadval 09:00–19:00, me'yor 540 daqiqa, chorshanba.
| Nuqta | Vaqt |
|---|---|
| Birinchi zonadagi so'rov (avtomatik «keldi») | 09:14 |
| Xabarlar | 09:20, 09:50, 10:20 |
| Har daqiqalik CRM faolligi | 10:20–12:30 |
| Tushlikdan keyin faollik | 13:30–18:40 |
| Qo'lda «Ketdim» | 18:45 |

- Kechikish: 14 > 10 → **14 daqiqa**.
- Ishlagan: 6 (09:14→09:20) + 30 + 30 + 130 (10:20→12:30) + 0 (12:30→13:30, 60 > 40) + 310 (13:30→18:40) + 5 (→18:45) = **511 daqiqa**.
- Kam ishlangan: 540 − 511 = 29 > 10 → **29 daqiqa**.
- Agar ishlagan 535 bo'lsa: 540 − 535 = 5 ≤ 10 → 0.

## 5.10. Davomat ko'rinishlari

### 5.10.1. Kunma-kun — `GET /api/v1/attendance/days?userId=&month=`
Ruxsat: `attendance.manage` (istalgan xodim) yoki `attendance.self` (faqat o'zi; `userId` berilmasa o'zi, boshqasi → `403`).
```json
{ "userId": "…", "month": "2026-12",
  "schedule": { "start": "09:00", "end": "19:00", "dailyNormMinutes": 540 },
  "totals": { "workedDays": 18, "workedMinutes": 9320, "lateMinutes": 47, "lateDays": 3,
              "undertimeMinutes": 1120, "absentDays": 2, "notEmployedDays": 0 },
  "days": [ { "date": "2026-12-14", "weekday": 1, "firstAt": "…", "lastAt": "…", "open": true,
              "workedMinutes": 212, "lateMinutes": 0, "undertimeMinutes": 0, "flags": ["AT_WORK"] } ],
  "params": { "maxGapMinutes": 40, "lateGraceMinutes": 10, "undertimeGraceMinutes": 10 } }
```
- Kunlar yangisi tepada. Oyning kelajakdagi kunlari `FUTURE` bilan qaytadi.
- Oy oralig'i: joriy oydan 24 oy orqaga va 3 oy oldinga (manba 3-bo'lim). Undan tashqari → `400 PAYROLL_MONTH_INVALID`.
- Hisoblash: bitta so'rov bilan oyning `ActivityBucket` qatorlari, bitta so'rov bilan belgilar, jadval va dam olishlar xotira keshidan. Keyin `computeDay` har kun uchun.

### 5.10.2. Bir kun tafsiloti — `GET /api/v1/attendance/marks?userId=&date=`
Belgilar ro'yxati: vaqt, `kind`, `method`, qurilma, masofa, joy nomi, izoh, kim kiritgani, o'chirilgan bo'lsa kim va qachon. Ruxsat 5.10.1 dagidek.

### 5.10.3. «Bugun» katakchasi
| Holat | Shart | Ko'rinishi |
|---|---|---|
| `DAY_OFF` | Bugun dam olish kuni | «dam» |
| `LEFT` | Bugungi oxirgi belgi `OUT` | «ketdi 18:40» |
| `AT_WORK` | Bugun kamida bitta nuqta bor | «● 09:05», kechikkan bo'lsa «⏰ kechikdi N» |
| `NOT_ARRIVED` | Boshqa holat | «kelmagan» |

`GET /api/v1/attendance/today` — `attendance.manage`: joriy segment ro'yxati (5.2.4) bo'yicha hamma xodim; `attendance.self`: faqat o'zi. 7, 8 va 9-modullar shu ma'lumotni `getTodayAttendance(userIds, date?)` servisidan oladi. Javob: `Map<userId, { state: 'DAY_OFF' | 'AT_WORK' | 'LEFT' | 'NOT_ARRIVED', firstAt?, leftAt?, lateMinutes? }>` (S.3.6); 7 va 8-modul holat nomlari shular (`ARRIVED`, `ABSENT`, `CHECKED_IN` ishlatilmaydi).

### 5.10.4. Oylik jamlanma — `GET /api/v1/attendance/summary?month=`
Ruxsat `attendance.manage`. Joriy segment ro'yxati bo'yicha har xodim: Bugun, Kunlar (kelgan kunlar), Ishlagan vaqt, Kechikish, Kam ishlangan, Kelmagan. Hamma xodim uchun ma'lumot 3 ta so'rovda olinadi (faollik, belgilar, jadvallar), xodim bo'yicha alohida so'rov yo'q.

## 5.11. Davomat eslatmalari (faqat qoida)

Ishga tushirish (har 5 daqiqada, takrorlamaslik) — 6-modul qoidalari `attendance_staff_not_started` va `attendance_field_not_checked_in`; Telegramga yuborish — 3-modul `notifyUserExternal`. Bu modul 6-modulga quyidagi funksiyalarni beradi:
```ts
attendanceReminders.staffNotStarted(at: Date): Promise<Array<{ userId, scheduleStart }>>
attendanceReminders.fieldNotCheckedIn(at: Date): Promise<Array<{ userId, level: 'SELF' | 'ADMINS', scheduleStart }>>
attendanceReminders.teamDigest(date: string): Promise<TeamDigest>
```

5.11.1. **Xodim ish boshlamadi** (`OPERATOR`, `WHOLESALE_MANAGER`; manba 4.10). Xodim ro'yxatga kiradi, agar:
- xodim faol, bugun ishda (5.3.3) va bugun dam olish kuni emas;
- `S + 5 daq ≤ at < S + 120 daq` (`attendance.reminders.staffNotStarted.afterMinutes`, `windowMinutes`);
- bugun **birorta ham** faollik nuqtasi (5.9.2) yo'q.
Kuniga bir marta (6-modul `reminder:staffNotStarted:{userId}:{date}` kaliti bilan). Matn: «⏰ Ism, ish soat 09:00 da boshlandi. CRM'ga kiring — ishga kelganingiz birinchi ishingizdan avtomatik belgilanadi.»

5.11.2. **Usta yoki kuryer «Keldim» bosmadi** (`MASTER`, `COURIER`; manba 4.5, 04-faylning 5.4). Shart: faol, bugun ishda, dam olish kuni emas, bugun o'chirilmagan `IN` belgisi yo'q (har qanday usul bilan). Keyin:
- `S + 15 daq ≤ at` → `level = SELF` (xodimning o'ziga), kuniga bir marta;
- `S + 60 daq ≤ at < S + 240 daq` → `level = ADMINS` (hamma adminga «hali Keldim bosmadi»), har xodim uchun kuniga bir marta.
Sozlama `attendance.reminders.fieldNotCheckedIn`: `{ selfAfterMinutes: 15, adminsAfterMinutes: 60, adminsWindowMinutes: 240 }`.

5.11.3. **Admin uchun ertalabki «🌅 Jamoa»** (manba 4.10). Vaqti `attendance.reminders.adminDigestTime` (standart `10:30`); admin botda istalgan vaqtda ham so'raydi. `teamDigest(date)` qaytaradi:
- kelganlar: ism, «keldi» vaqti, kechikish > 10 bo'lsa «⏰ N daq kech», ketgan bo'lsa ketgan vaqti;
- hali kelmaganlar: ism va jadval boshlanish vaqti;
- dam olayotganlar.
Yo'ldagi kuryer buyurtmalari sonini 6-modul 8-moduldan qo'shadi.

5.11.4. Manbadagi «Kelmagan xodim» qoidasi (10:00 va 14:00 da mijozlarni boshqaga o'tkazish) kodda o'chirilgan (manba 7.2) — qilinmaydi.

## 5.12. Oylik hisobi

### 5.12.1. Umumiy formula
Hamma summa **dollarda**:

**Jami = Oklad + Sotuvdan ulush + Foydadan ulush − Kam ishlangan vaqt − (Javob kechikishi + Vazifa kechikishi + Qo'lda jarimalar) + Usta/kuryer ishlari**

Qaysi qism qaysi rolga tegishli (manba 5.1, 5.7, 5.8):
| Qism | `OPERATOR`, `WHOLESALE_MANAGER` | `MASTER` | `COURIER` |
|---|---|---|---|
| Oklad | ✓ | ✓ (kiritilgan bo'lsa) | ✓ (kiritilgan bo'lsa) |
| Sotuvdan ulush | ✓ | — | — |
| Foydadan ulush | ✓ | — | — |
| Kam ishlangan vaqt | ✓ | — | — |
| Javob kechikishi | ✓ | — | — |
| Vazifa kechikishi | ✓ | — | — |
| Qo'lda jarimalar | ✓ | ✓ | ✓ |
| Usta/kuryer ishlari | — | ✓ | ✓ |

Usta va kuryer kartasida manbada ham faqat oklad, ishlar va qo'lda jarima bor. Bonus, KPI va qo'shimcha ishlangan vaqt uchun to'lov **yo'q** (manba 5.1).

### 5.12.2. Kurs
`getPayrollRate()` kursni 4-modul `fx.getCurrentRate()` dan oladi (S.2.7, manba 5.1): `{ rate, source, effectiveAt }`. Tartib `fx` ichida:
1. `ExchangeRate` dagi eng oxirgi yozuv: `ONE_C` (1C dan, 9-modul `fx.setRate` bilan yozadi) yoki `MANUAL`.
2. «Oylik stavkalari»dagi «Dollar kursi» maydoni `fx.setRate({ rate, source: 'MANUAL' }, actor)` ni chaqiradi (ruxsat `payroll.manage`); ya'ni qo'lda kiritilgan kurs ham `ExchangeRate` yozuvi bo'ladi va buyurtmalar bilan bir xil kursni beradi.
3. `company.currency.fallbackRate` (registr standarti `"12100"`) faqat `ExchangeRate` da yozuv umuman yo'q bo'lsa ishlatiladi, `source = SETTING`.

Javobda `rate: { value, source: 'ONE_C' | 'MANUAL' | 'SETTING' }`. Yopilmagan oy har doim **joriy** kurs bilan hisoblanadi (manba). Yopishda kurs snapshot'ga qotiriladi.

### 5.12.3. Oklad
`okladUsd = salaryUzs ÷ kurs`. `salaryUzs` 5.3.2 bo'yicha oyga bitta. 0 bo'lsa, kartada `configured: false` (adminga «kiritilmagan — Jadval va stavkalar'da yozing»).

### 5.12.4. Sotuvdan ulush
Buyurtmalar 4-moduldan keladi (5.17.1). Hisobga kiradi: shu oyda **yaratilgan** (mahalliy vaqt), sotuvchisi (`sellerId`) shu xodim, holati «bron» yoki «berildi» bo'lgan buyurtmalar.
```
buyurtma ulushi = Σ qatorlar (miqdor × narx × to'lovUlushi × brendFoizi ÷ 100) ÷ kurs
to'lovUlushi    = min(1, to'langan ÷ buyurtma summasi)   (summa 0 bo'lsa → 0)
```
- Ulush faqat **to'langan qism**dan. Chegirma (kam to'lov) ulushni ham kamaytiradi.
- Brend foizi `payroll.brandRates`dan, **brend ID** bo'yicha. Foizi yo'q brend — 0% (manba 5.1).
- Manbada brend **nomi** bo'yicha topiladi: nom o'zgarsa yoki boshqacha yozilsa, foiz jimgina 0 bo'lib qoladi. Bizda 4-moduldagi brend ID ishlatiladi, nom faqat ko'rsatish uchun.
- Har buyurtma ulushi 2 xonagacha yaxlitlanadi. Komponent = yaxlitlangan buyurtma ulushlari yig'indisi. Shunda «Ulush qaysi buyurtmalardan» jadvali yig'indisi kartadagi raqamga teng.
- Tafsilot: buyurtma raqami va sanasi, to'langan summa, brendlar va foizlari, ulush ($). Faqat ulushi > 0 buyurtmalar. Bo'sh bo'lsa: «Bu oyda ulush tushgan buyurtma yo'q».

### 5.12.5. Foydadan ulush va kam ishlangan vaqt
- **Foydadan ulush** = `profitUsd × payroll.profitSharePercent ÷ 100`. `profitUsd` — admin «✎ Tuzatish» oynasida shu xodim va shu oy uchun qo'lda kiritadi (5.13.2). Standart foiz 10.
- **Kam ishlangan vaqt, $** = `kamIshlanganDaqiqa × (okladUsd ÷ oylikMe'yorDaqiqa)`.
  - `kamIshlanganDaqiqa` = oyning hisob boshlanishidan keyingi va bugundan oldingi kunlari bo'yicha 5.9.3 dagi «kam ishlangan» + «ishda emas» kunlari yig'indisi.
  - `oylikMe'yorDaqiqa` = oyning **hamma** kunlari (butun oy, manba 5.1) ichidan dam olish kuni bo'lmaganlarining kunlik me'yorlari yig'indisi. Har kun o'z versiyasi bilan. Jadval o'zgarmagan oyda bu manbadagi «ish kunlari soni × kunlik me'yor» bilan bir xil.
  - Oklad 0 yoki me'yor 0 bo'lsa → 0.
  - Tafsilot: «N soat M daq × so'm/daq», `so'm/daq = salaryUzs ÷ oylikMe'yorDaqiqa`.

### 5.12.6. Javob kechikishi jarimasi
Faktlar 2-moduldan keladi (5.17.2), qaror shu modulda qabul qilinadi. Hisoblanadigan holat — mijozning kiruvchi xabari, agar hammasi bajarilsa (manba 5.2):
1. Xabar kelgan paytda mijozning mas'uli shu xodim edi (`ownerIdAtReceive`).
2. Mijoz yozgan kiruvchi xabar (ichki izoh, tizim yozuvi emas).
3. Xabar vaqti hisob boshlanishidan keyin va shu oyda.
4. Xabar kuni xodimning dam olish kuni emas va xodim ishda (5.3.3).
5. Xabar **ish vaqtida**: `S ≤ t < E − 15 daq` (masalan 09:00–18:45). 15 = `payroll.responsePenalty.cutoffBeforeEndMinutes`.
6. Birinchi javob — xabar vaqtidan keyingi (`≥`) birinchi chiquvchi xabar (har qanday: AI, avtomatik, boshqa xodim, aralashuv ham, manba 7.4) yoki **gaplashilgan** qo'ng'iroq. Forma arizasiga avtomatik ketgan SMS (`Message.purpose = 'FORM_SMS'`) javob hisoblanmaydi.
   - Javob `> 15 daq` (`payroll.responsePenalty.thresholdMinutes`) kech kelgan bo'lsa → holat;
   - javob yo'q va `hozir − xabar > 15 daq` bo'lsa → holat («javob berilmagan»).
7. **Bitta mijoz uchun kuniga ko'pi bilan 1 holat** (kun = xabar kelgan mahalliy kun).

Summa = holatlar soni × `payroll.responsePenalty.amountUsd` (standart **0.50**).

Manbada mas'ul hozirgi mas'ul bo'yicha olinadi: mijoz boshqa xodimga o'tkazilsa, eski kechikish yangi mas'ulga yoziladi. Bizda xabar kelgan paytdagi mas'ul olinadi (2-modul xabarga yozib qo'yadi).

Tafsilot: sana va vaqt, mijoz, necha daqiqada javob berildi yoki «javob berilmagan».

**Misol** (jadval 09:00–19:00, oyna 09:00–18:45, payshanba 2026-12-10):
| Mijoz | Xabar | Birinchi javob | Natija |
|---|---|---|---|
| A | 10:00 | 10:12 | 12 daq — holat emas |
| A | 11:00 | 11:20 | 20 daq — **holat** |
| A | 14:00 | 14:40 | Kech, lekin A uchun bugun holat bor — hisoblanmaydi |
| B | 18:50 | 19:30 | Oynadan tashqari — hisoblanmaydi |
| C | 17:00 | yo'q, hozir 17:16 | **holat** («javob berilmagan») |
| D | 2026-12-13 (yakshanba, haftalik dam olish) 10:00 | 11:00 | Dam olish kuni — hisoblanmaydi |

Natija: 2 holat × $0.50 = **$1.00**.

### 5.12.7. Vazifa kechikishi jarimasi
Faktlar 3-moduldan keladi (5.17.3). Hisoblanadigan vazifa (manba 5.3):
1. Egasi shu xodim, o'chirilmagan, muddati bor.
2. 3-modul `getPenaltyTaskCandidates` faqat `penaltyEligible` vazifalarni beradi: qo'lda qo'yilgan (xodim yoki admin formadan saqlagan) va `CALL_MISSED` («Javobsiz qo'ng'iroq»). AI va boshqa avtomatik vazifalar (raqam berdi, 15 daqiqa qoidasi, qayta aloqa) uchun jarima yo'q; bu modul o'zi qo'lda yoki avtomatikligini qayta hisoblamaydi.
3. Muddati shu oyda va hisob boshlanishidan keyin.
4. Tizim bekor qilgan (`status = CANCELLED`) vazifa hisoblanmaydi; `CANCELLED` ni 3-modul o'zi filtrlaydi. Bajarilgan, lekin bajarilgan vaqti noma'lum vazifa hisoblanmaydi.

```
kunlar = floor(((bajarilgan vaqt ?? hozir) − muddat) ÷ 24 soat)
kunlar < 1 → 0
summa  = min(maxPerTaskUsd, kunlar × perDayUsd)     (standart 1.00 va 0.25)
```
Ochiq vazifa summasi har kuni o'sadi, eng ko'pi $1. Komponent = hamma vazifa summalari yig'indisi.

**Misol** (bugun 2026-12-14 12:00):
| Vazifa | Muddat | Bajarildi | Kunlar | Summa |
|---|---|---|---|---|
| A (qo'lda) | 12-03 14:00 | 12-05 10:00 (44 soat) | 1 | $0.25 |
| B (qo'lda) | 12-10 09:00 | ochiq (99 soat) | 4 | min(1.00, 1.00) = $1.00 |
| C (qo'lda) | 12-08 10:00 | 12-09 06:00 (20 soat) | 0 | — |
| D (javobsiz qo'ng'iroq) | 12-01 10:00 | 12-09 (8+ kun) | 8 | min(1.00, 2.00) = $1.00 |
| E (AI vazifasi) | 12-02 | ochiq | — | jarima yo'q |

Jami **$2.25** (3 ta vazifa). Tafsilot: muddat, mijoz, kechikkan kunlar, «ochiq» belgisi, summa.

### 5.12.8. Qo'lda jarimalar
Admin yozgan, o'chirilmagan, shu oyga bog'langan jarimalar yig'indisi (5.13.1).

### 5.12.9. Usta va kuryer ishlari
8-modul `registerPayrollSource('WORKS')` orqali beradi (5.17.4), summa so'mda:
- usta: tasdiqlangan ishlar summasi, 100% o'ziga. Tasdiq kutayotganlar oylikka kirmaydi, alohida ko'rsatiladi (manba 5.7);
- kuryer: yetkazilgan — zona narxi; qaytgan — zona narxi × qaytish foizi (standart 50%); bekor va yo'ldagilar — 0. Oy yetkazish yakunlangan sana bo'yicha (manba 5.8).

`ishlarUsd = ishlarUzs ÷ kurs`.

### 5.12.10. Yaxlitlash va manfiy summa
- Kurs bo'yicha bo'lish va ko'paytirish to'liq aniqlikda (`Decimal`) bajariladi.
- Har qism (komponent) **2 xonagacha** yaxlitlanadi (half-up). Sotuv ulushi esa har buyurtma bo'yicha (5.12.4).
- `totalUsd` = yaxlitlangan qismlar yig'indisi. Shunda kartadagi qatorlar yig'indisi jamiga aniq teng.
- `totalUzs` = `round(totalUsd × kurs)` butun so'mgacha.
- Jami manfiy bo'lishi mumkin. Javobda `isNegative: true`, kartada «Manfiy summa avtomatik to'lovga o'tmaydi» (manba 5.6). To'lov tizimi bu loyihada yo'q.

### 5.12.11. To'liq misol — operator, dekabr 2026
Ma'lumot: kurs 12 100 (sozlamadan), oklad 6 000 000 so'm, jadval 09:00–19:00, me'yor 540, haftalik dam olish — yakshanba. Dekabrda 31 kun, 4 ta yakshanba (6, 13, 20, 27) → 27 ish kuni.

| Qism | Hisob | $ |
|---|---|---|
| Oklad | 6 000 000 ÷ 12 100 = 495.8677… | **495.87** |
| Sotuvdan ulush | Z101: (700 000 × 0.9 × 3% + 500 000 × 0.9 × 2%) ÷ 12 100 = 27 900 ÷ 12 100 = 2.3058 → 2.31. Z101 summasi 1 200 000, to'langan 1 080 000 (ulush 0.9); qatorlar MONAER 3% va FBR 2%. Z102: 800 000 × 1.0 × 1% (MOBIS) ÷ 12 100 = 0.6612 → 0.66. TRW (foizsiz) qatorlari 0 | **2.97** |
| Foydadan ulush | 1 500 × 10% | **150.00** |
| Kam ishlangan | Me'yor 27 × 540 = 14 580 daq. Kam ishlangan: 2 kelmagan kun (2 × 540 = 1 080) + 40 daq (500 ishlagan kun) + 0 (535 ishlagan kun) = 1 120 daq. 1 120 × 495.8677 ÷ 14 580 = 38.0914. Tafsilot: «18 soat 40 daq × 411.52 so'm/daq» | **−38.09** |
| Javob kechikishi | 7 holat × 0.50 | **−3.50** |
| Vazifa kechikishi | 5.12.7 misoli | **−2.25** |
| Qo'lda jarimalar | 1 ta | **−5.00** |
| **Jami** | 495.87 + 2.97 + 150.00 − 38.09 − 3.50 − 2.25 − 5.00 | **600.00** |
| So'mda | 600.00 × 12 100 | **7 260 000** |

### 5.12.12. Misol — usta va kuryer
- **Usta:** tasdiqlangan ishlar 3 000 000 so'm, tasdiq kutayotgan 200 000 so'm (kirmaydi), oklad 0, qo'lda jarima $5.00. Ishlar: 3 000 000 ÷ 12 100 = **247.93**. Jami 247.93 − 5.00 = **$242.93** → 242.93 × 12 100 = **2 939 453 so'm**.
- **Kuryer:** 30 ta yetkazilgan × 25 000 + 2 ta qaytgan × 25 000 × 50% = 775 000 so'm → 775 000 ÷ 12 100 = **$64.05** → **775 005 so'm** (5.12.10 dagi yaxlitlash farqi).

### 5.12.13. Natija tuzilishi — `GET /api/v1/payroll/:userId?month=`
```json
{ "userId": "…", "month": "2026-12", "role": "OPERATOR", "state": "LIVE",
  "closure": null,
  "rate": { "value": "12100.0000", "source": "SETTING" },
  "components": {
    "salary":          { "usd": "495.87", "uzs": "6000000.00", "configured": true },
    "salesShare":      { "usd": "2.97", "orders": 2, "available": true },
    "profitShare":     { "usd": "150.00", "profitUsd": "1500.00", "percent": "10" },
    "undertime":       { "usd": "38.09", "minutes": 1120, "monthNormMinutes": 14580, "uzsPerMinute": "411.52" },
    "responsePenalty": { "usd": "3.50", "cases": 7, "rateUsd": "0.50", "available": true },
    "taskPenalty":     { "usd": "2.25", "tasks": 3, "available": true },
    "manualFines":     { "usd": "5.00", "count": 1 },
    "works":           { "usd": "0.00", "uzs": "0.00", "pendingUzs": "0.00", "pendingCount": 0, "available": true }
  },
  "totalUsd": "600.00", "totalUzs": "7260000.00", "isNegative": false,
  "computedAt": "2026-12-14T07:00:00Z" }
```
- Rolga tegishli bo'lmagan qism javobda bo'lmaydi (5.12.1 jadvali).
- Manba hali ulanmagan bo'lsa (faqat `works`: 8-modul `registerPayrollSource('WORKS')` ni chaqirmagan), qism `usd: "0.00", available: false` bilan qaytadi, xato yo'q (S.1.3). 2, 3 va 4-modul manbalari doim bor.
- Oy yopilgan bo'lsa `state: "CLOSED"`, ma'lumot snapshot'dan, `closure: { id, version, closedAt, closedBy }`. Admin `?live=true` bilan joriy hisobni ham ko'ra oladi.

Tafsilot ro'yxatlari alohida: `GET /api/v1/payroll/:userId/details?month=&component=SALES|RESPONSE|TASK|FINES|WORKS&cursor=` (yopilgan oyda snapshot'dan).

## 5.13. Qo'lda jarima va foyda summasi

### 5.13.1. Qo'lda jarima — `PayrollFine`
`id`, `userId`, `month` (oyning 1-kuni), `amountUsd` (> 0, 2 xonagacha yaxlitlanadi), `reason` (0–200), `createdById`, `createdAt`, `deletedAt?`, `deletedById?`.
- `POST /api/v1/payroll/:userId/fines` `{ month, amountUsd, reason? }` — `payroll.manage`. Kuzatilmaydigan xodim → `400 PAYROLL_USER_INVALID`. `amountUsd ≤ 0` → `400 VALIDATION_ERROR`.
- `DELETE /api/v1/payroll/fines/:id` — `payroll.manage`, yumshoq o'chirish.
- Usta va kuryerga ham dollarda kiritiladi (manba 5.4); ularning kartasida so'mdagi qiymati ham ko'rsatiladi.
- Qo'lda **bonus** maydoni yo'q (manba 5.4, 9).
- Yopilgan oyga ham jarima qo'shsa bo'ladi: snapshot o'zgarmaydi, admin oyni qayta yopadi (5.14).
- Audit `payroll.fine_add`, `payroll.fine_delete`. Hodisa `payroll.input_changed`.

### 5.13.2. Foyda summasi — `PayrollAdjustment`
`(userId, month)` uchun bitta qator: `profitUsd` (≥ 0, 2 xona), `updatedById`, `updatedAt`, `version`.
- `PUT /api/v1/payroll/:userId/adjustment` `{ month, profitUsd, version? }` — `payroll.manage`. Audit `payroll.adjustment_update`.
- Faqat operator va optom menejerga (5.12.1). Boshqa rolga → `400 PAYROLL_USER_INVALID`.

### 5.13.3. Manbadagi ishlatilmaydigan narsalar
- «Oylik stavkalari»dagi «＋ Jarima qo'shish» ro'yxati hisobga kirmaydi (manba 5.5, 9). Bizda bunday ro'yxat yo'q: ishlatiladigan uchta stavka aniq nomli sozlamalar (5.21), qolgani qo'lda jarima.
- «Kam ishlangan har daqiqa −$0,20, qo'shimcha +$0,05» matni eski qoidadan qolgan (manba 4.6, 5.5, 9) — qilinmaydi.

## 5.14. Oyni yopish

### 5.14.1. `PayrollClosure`
`id`, `userId`, `month`, `version` (shu xodim va oy uchun 1, 2, 3…), `totalUsd`, `totalUzs`, `rate`, `rateSource`, `snapshot` (Json), `closedById`, `closedAt`, `supersededAt?`, `deletedAt?`, `deletedById?`, `deleteReason?`.
- **Amaldagi yopish** = `supersededAt IS NULL AND deletedAt IS NULL`. Bitta `(userId, month)` uchun ko'pi bilan bitta: qisman noyob indeks.

### 5.14.2. Yopish — `POST /api/v1/payroll/:userId/close` `{ month }`
Ruxsat `payroll.manage`.
- `month` joriy oydan keyin → `409 PAYROLL_MONTH_NOT_STARTED`.
- Bitta tranzaksiyada: joriy hisob kesh chetlab o'tilib qayta hisoblanadi; amaldagi yopish bo'lsa, unga `supersededAt` qo'yiladi; yangi qator `version = max + 1` bilan yoziladi.
- Manbada «avvalgi yopilgan yozuv almashtiriladi». Bizda eskisi o'chirilmaydi, «almashtirilgan» bo'ladi va versiyalar tarixida qoladi.
- `snapshot` ichida (manba 5.9): hamma qismlar va tafsilot ro'yxatlari, kurs va manbasi, sozlamalar nusxasi (`brandRates`, `profitSharePercent`, `responsePenalty`, `taskPenalty`, `calcStartDate`, davomat parametrlari), qo'lda kiritilganlar (foyda, jarimalar ro'yxati), ishlatilgan jadval versiyalari, oylik davomat jamlanmasi.
- Bir xodimning bir oyini ikki admin bir vaqtda yopsa: `pg_advisory_xact_lock(hash(userId, month))`.
- Audit `payroll.close`. Hodisa `payroll.closed`.

### 5.14.3. Ko'rish
- `GET /api/v1/payroll/:userId/closures` — «Yopilgan oylar»: oy, versiya, jami $ va so'm, yopilgan sana, kim yopgan. Standart — faqat amaldagilar; admin `?all=true` bilan almashtirilgan va o'chirilganlarini ham ko'radi.
- `GET /api/v1/payroll/closures/:id` — snapshot to'liq: saqlangan sana, $, so'm, kurs.
- `GET /api/v1/payroll/closures/:id/export.csv` — ustunlar: ism, oy, versiya, USD, UZS (manba 5.9). UTF-8 BOM bilan (1.13.4 dagidek).
- Xodim o'z yopilgan oylarini ko'radi va CSV yuklaydi, o'chira olmaydi.

### 5.14.4. O'chirish — `DELETE /api/v1/payroll/closures/:id` `{ reason? }`
Ruxsat `payroll.manage`. `deletedAt`, `deletedById`, `deleteReason` yoziladi, audit `payroll.closure_delete` (manba: «o'chirilgani tarixga yoziladi»). Oy yana joriy (taxminiy) hisobga qaytadi. Almashtirilgan eski versiya avtomatik tiklanmaydi. Ikki bosqichli tasdiq (4 soniya) faqat frontendda.

5.14.5. Yopilmagan oy — doim joriy hisob (manba 5.9).

## 5.15. Qachon qayta hisoblanadi: keshlash va invalidatsiya

5.15.1. Manba: hisob har ochilganda serverdan olinadi; jadval, jarima, usta ishi, kuryer puli o'zgarsa darhol qayta olinadi (5.10). Bizda:
- **Yopilgan oy** — snapshot, hisob yo'q.
- **Yopilmagan oy** — `payrollService.compute(userId, month)` natijasi Redis'da keshlanadi:
  - kalit `payroll:{userId}:{month}:{genUser}:{genAll}`;
  - `genUser` = `payroll:gen:{userId}` hisoblagichi, `genAll` = `payroll:gen:all` hisoblagichi;
  - TTL: joriy oy — **60 soniya**, o'tgan oylar — **1 soat**.

5.15.2. **Invalidatsiya** (hisoblagich `INCR` qilinadi, eski kalit o'z-o'zidan eskiradi):
| Hodisa | Nima oshadi |
|---|---|
| `schedule.changed`, `dayoff.changed`, `attendance.marked`, `attendance.mark_deleted` | `genUser` |
| `payroll.input_changed` (jarima, foyda) | `genUser` |
| `payroll.work_changed` (8-modul: usta ishi qo'shildi, tasdiqlandi yoki o'chirildi; kuryer yetkazishi yopildi) | `genUser` |
| `settings.updated`: `payroll.*`, `attendance.*`, `company.currency`, `company.timezone` | `genAll` |
| `exchange_rate.changed` (4-modul; 1C yoki qo'lda kurs) | `genAll` |

- Xabarlar, vazifalar va buyurtmalar juda tez-tez o'zgaradi, ular uchun hodisa invalidatsiyasi qilinmaydi: joriy oyda 60 soniyalik TTL yetarli. Admin kiritadigan narsalar (jadval, jarima, foyda, belgilar, sozlama) esa **darhol** ko'rinadi.
- Bugungi davomat har doim jonli hisoblanadi: keshda o'tgan kunlar natijasi, bugun alohida qo'shiladi.

5.15.3. Socket: `payroll.changed { userId, month }` `user:{userId}` va `admins` xonalariga yuboriladi (debounce 2 soniya). Frontend TanStack Query keshini bekor qiladi.

5.15.4. **Ro'yxat hisobi** (`GET /api/v1/payroll?month=`) hamma xodim uchun manbalardan **bir martalik** ommaviy so'rovlar bilan yig'iladi (`sellerIds[]`, `ownerIds[]`, `userIds[]`). Xodim bo'yicha alohida so'rov (N+1) yo'q. Keyin har xodim natijasi alohida keshlanadi.

## 5.16. Ko'rish huquqi

| Ma'lumot | Admin | Operator / Optom menejer |
|---|---|---|
| Oylik (hisob, tafsilot, yopilgan oylar, CSV) | Hamma xodim (`payroll.readAll`) | Faqat o'ziniki (`payroll.readOwn`). Boshqasining `userId`si → `403` |
| Davomat (kunma-kun, belgilar, bugun) | Hamma (`attendance.manage`) | Faqat o'ziniki (`attendance.self`) |
| Ish jadvali: vaqt, me'yor, dam olish kunlari | Hamma | Hamma xodimniki (`schedule.read`; manba: «taqsimot uchun kerak») |
| Oklad (`salaryUzs`) | Hamma | **Faqat o'ziniki**. Boshqalar javobidan maydon olib tashlanadi |
| Jadval, jarima, foyda, belgi, yopish o'zgartirish | ✓ | — |

- Filtr servisda `actor.permissions` bo'yicha qo'yiladi (0.3.4). Oklad maydoni javob sxemasida ruxsat bo'yicha **olib tashlanadi** (`null` emas, kalit umuman yo'q).
- Operator boshqa xodimning oylik, davomat yoki snapshot ma'lumotini hech qaysi yo'l bilan, socket hodisasi bilan ham olmaydi: `payroll.changed` va `attendance.state` faqat `user:{id}` va `admins` xonalariga boradi.
- Manbadagi «operator saqlay olmaydi — jimgina o'tkazib yuboriladi» o'rniga `403` qaytadi (A.4.3).
- `MASTER`, `COURIER` CRM'ga kirmaydi. Ular o'z ma'lumotini bot orqali oladi: 9-modul shu servislarni `actor = o'sha xodim` bilan chaqiradi.

## 5.17. Boshqa modullardan kutiladigan interfeyslar

2, 3 va 4-modullar 5-moduldan oldin quriladi, shuning uchun bu modul ularning servislarini to'g'ridan-to'g'ri chaqiradi (S.3.6). Faqat 8-modul keyin quriladi va `registerPayrollSource('WORKS', impl)` bilan ulanadi (S.2.12); u ulanmagan bo'lsa, `works` qismi `available: false` (5.12.13). Hamma funksiyalar **ommaviy** (bir nechta xodim bilan), sana oralig'i yarim ochiq `[from, to)`.

### 5.17.1. 4-modul — `orders.payrollLines`
```ts
orders.payrollLines({ sellerIds, from, to }): Promise<Array<{
  orderId, number, createdAt, sellerId, status,
  totalUzs: Decimal, paidUzs: Decimal, acceptedUzs: Decimal, paidRatio: Decimal,
  lines: Array<{ brandId: string | null, brandName: string | null, quantity: Decimal, unitPriceUzs: Decimal, lineTotalUzs: Decimal }>
}>>
```
- Faqat «bron» va «berildi» holatidagilar (4-modul o'z holat nomlarini shu ikkisiga moslaydi), `createdAt ∈ [from, to)`. `isTest` va `CANCELLED` buyurtmalar kirmaydi.
- `paidUzs` = to'lov yig'indisi (so'm turlari + dollar × buyurtma kursi, 04-faylning 9-bo'limi).
- Brendlar 4-modulda doimiy ID bilan (`Brand` jadvali). «Oylik stavkalari»dagi brend tanlash shu ro'yxatdan.
- Indeks: `Order (sellerId, createdAt)`.

### 5.17.2. 2-modul — `listInboundForPenalty`
```ts
listInboundForPenalty({ ownerIds, from, to }): Promise<Array<{
  messageId, clientId, clientName, ownerIdAtReceive, receivedAt,
  firstReplyAt: Date | null      // 5.12.6, 6-band bo'yicha
}>>
```
- 2-modul har kiruvchi xabarga kelgan paytdagi mas'ulni yozadi (`Message.ownerIdAtReceive`).
- `firstReplyAt` = shu mijozga `receivedAt`dan keyingi birinchi chiquvchi xabar (ichki izoh va `purpose = 'FORM_SMS'` xabaridan tashqari) yoki gaplashilgan qo'ng'iroq boshlangan vaqt. Bitta `LATERAL` so'rov bilan hisoblanadi.
- Indekslar: `Message (ownerIdAtReceive, createdAt) WHERE direction = 'IN'`, `Message (clientId, createdAt)`, `Call (clientId, startedAt)`.
- Hodisalar: `message.sent { …, authorType, userId?, purpose?, at }` (2-modul) va `call.completed { userId, startedAt, endedAt, talkSec, … }` (9-modul) — bu modul ulardan `MESSAGE` va `CALL` faolligini yozadi (5.19.2).

### 5.17.3. 3-modul — `getPenaltyTaskCandidates`
```ts
getPenaltyTaskCandidates({ ownerIds, dueFrom, dueTo }): Promise<Array<{
  id, clientId, clientName, ownerId, dueAt,
  status, completedAt: Date | null,
  autoKind: string | null,                 // avto-vazifa turi (`CALL_MISSED` — «Javobsiz qo'ng'iroq»)
  origin: string
}>>
```
- O'chirilgan vazifalar qaytmaydi.
- Faqat `penaltyEligible` vazifalar qaytadi (qo'lda va `CALL_MISSED`); qo'lda belgisini 3-modul hisoblaydi (manba 6.3), bu modul `manual` yoki `kind` bo'yicha qayta tekshirmaydi (`kind === 'MISSED_CALL'` yo'q). `CANCELLED` vazifalarni 3-modul filtrlaydi.
- Indeks: `Task (ownerId, dueAt)`.

### 5.17.4. 8-modul — `registerPayrollSource('WORKS')`
```ts
getMonthWorks({ userIds, month }): Promise<Record<userId, {
  totalUzs: Decimal,                         // oylikka kiradigan
  pendingUzs: Decimal, pendingCount: number, // usta: tasdiq kutayotgan
  items: Array<{ id, at, title, amountUzs, status, addedBy? }>
}>>
```
- `month` — `YYYY-MM` (S.2.12). Usta: tasdiqlangan ishlar, sana bo'yicha. Kuryer: yetkazish yakunlangan sana bo'yicha (5.12.9).
- 8-modul ish yoki yetkazish o'zgarganda `payroll.work_changed { userId, month }` hodisasini yuboradi, kuryer yetkazishni yopganda `recordActivity({ kind: 'EXTERNAL', source: 'courier' })` chaqiradi (04-fayl 5.4).

### 5.17.5. 4-modul — `fx`
`fx.getCurrentRate()` (S.2.7) va kurs o'zgarganda `exchange_rate.changed { rate, source, effectiveAt }` hodisasi (5.15.2). Admin «Dollar kursi» maydoni `fx.setRate({ source: 'MANUAL' })` ni chaqiradi (5.12.2). 9-modul bot: 5.8.7 dagi `checkIn`/`checkOut`, 5.4.3 dagi dam olish kuni, usta bot harakatida `recordActivity({ kind: 'EXTERNAL', source: 'masterBot', inZone })`.

### 5.17.6. 0-modul
- `user.created`, `user.updated` (`isActive`, `role` o'zgarishi), `user.deleted` hodisalari (5.3.3).
- `sess:{sid}` keshida `deviceType` (5.7.3).

## 5.18. API yo'llari (jamlanma)

| Metod va yo'l | Ruxsat | Javob |
|---|---|---|
| `GET /api/v1/schedules` | `schedule.read` | Joriy segment ro'yxati: jadval, bugungi holat, keyingi 4 dam olish; oklad 5.16 bo'yicha |
| `GET /api/v1/schedules/:userId` | `schedule.read` | Joriy versiya; admin uchun versiyalar tarixi |
| `PUT /api/v1/schedules/:userId` | `schedule.manage` | `{ startTime, endTime, dailyNormMinutes, salaryUzs, weeklyDaysOff, validFrom?, version }` → 200 / 400 / 409 |
| `GET /api/v1/days-off?userId=&from=&to=` | `schedule.read` | Dam olish kunlari (haftalik va sanalar birga) |
| `POST /api/v1/days-off` | `attendance.self` (o'ziga) yoki `schedule.manage` | `{ userId?, date }` → 201 / 200 / 400 |
| `DELETE /api/v1/days-off/:id` | xuddi shunday | 204 / 400 |
| `GET /api/v1/attendance/me` | `attendance.self` | Tepa panel tugmasi holati |
| `POST /api/v1/attendance/check-in` | `attendance.self` | 201 / 409 |
| `POST /api/v1/attendance/check-out` | `attendance.self` | 201 / 409 |
| `POST /api/v1/attendance/ping` | `attendance.self` | 204 |
| `GET /api/v1/attendance/today` | `attendance.manage` yoki `attendance.self` | 5.10.3 |
| `GET /api/v1/attendance/summary?month=` | `attendance.manage` | 5.10.4 |
| `GET /api/v1/attendance/days?userId=&month=` | `attendance.manage` yoki o'zi | 5.10.1 |
| `GET /api/v1/attendance/marks?userId=&date=` | `attendance.manage` yoki o'zi | 5.10.2 |
| `POST /api/v1/attendance/marks` | `attendance.manage` | 201 / 400 |
| `DELETE /api/v1/attendance/marks/:id` | `attendance.manage` | 204 / 404 |
| `GET /api/v1/attendance/zone` | `attendance.manage` | 5.6.5 |
| `POST /api/v1/attendance/zone/networks/current` | `attendance.manage` | 200 / 400 |
| `DELETE /api/v1/attendance/zone/networks/:ip` | `attendance.manage` | 204 |
| `POST /api/v1/attendance/zone/locations` | `attendance.manage` | 201 |
| `DELETE /api/v1/attendance/zone/locations/:id` | `attendance.manage` | 204 / 404 |
| `GET /api/v1/payroll?month=` | `payroll.readAll` | Ro'yxat: Xodim · Oklad · Sotuvdan · Foydadan · Kam ishlangan · Jarimalar · Jami ($ va so'm) · holat (LIVE/CLOSED) |
| `GET /api/v1/payroll/:userId?month=&live=` | `payroll.readAll` yoki o'zi (`payroll.readOwn`) | 5.12.13 |
| `GET /api/v1/payroll/:userId/details?month=&component=` | xuddi shunday | Tafsilot ro'yxati, kursor bilan |
| `PUT /api/v1/payroll/:userId/adjustment` | `payroll.manage` | 200 / 400 / 409 |
| `POST /api/v1/payroll/:userId/fines` | `payroll.manage` | 201 / 400 |
| `DELETE /api/v1/payroll/fines/:id` | `payroll.manage` | 204 / 404 |
| `POST /api/v1/payroll/:userId/close` | `payroll.manage` | 201 / 409 |
| `GET /api/v1/payroll/:userId/closures?all=` | `payroll.readAll` yoki o'zi | 200 |
| `GET /api/v1/payroll/closures/:id` | `payroll.readAll` yoki o'zi | 200 / 404 |
| `GET /api/v1/payroll/closures/:id/export.csv` | `payroll.readAll` yoki o'zi | CSV |
| `DELETE /api/v1/payroll/closures/:id` | `payroll.manage` | 204 / 404 |

- `month` hamma joyda 5.10.1 dagi oraliqda, aks holda `400 PAYROLL_MONTH_INVALID`.
- «Xodim → o'zi» tekshiruvi: `userId === actor.userId`. Boshqasi → `403 FORBIDDEN` (mavjudligini yashirish uchun `404` emas, chunki xodimlar ro'yxati `users.readBasic` bilan baribir ochiq).

## 5.19. Hodisalar

### 5.19.1. Bu modul yuboradigan hodisalar
| Hodisa | Payload | Kim tinglaydi |
|---|---|---|
| `schedule.changed` | `{ userId, validFrom }` | 1 (`onShiftNow`), 6 (eslatma vaqtlari), kesh, socket |
| `dayoff.changed` | `{ userId, date, action: 'SET' \| 'CANCEL', source }` | 1, 6, kesh, socket |
| `attendance.marked` | `{ userId, markId, kind, method, at }` | 6 (eslatmani to'xtatish), 7, 9 (bot javobi), kesh, socket |
| `attendance.mark_deleted` | `{ userId, markId }` | kesh, socket |
| `attendance.office_learned` | `{ date, ip, reason }` | socket (`admins`) |
| `payroll.input_changed` | `{ userId, month, kind: 'FINE' \| 'ADJUSTMENT' }` | kesh, socket |
| `payroll.closed` | `{ userId, month, version, closureId }` | 7, 9 (botda xabar), socket |
| `payroll.closure_deleted` | `{ closureId, userId, month }` | socket |

Socket hodisalari (A.9): `attendance.state { userId, open, since? }` → `user:{userId}`, `admins`; `schedule.changed`, `dayoff.changed` → segment xonasi (jadvalni hamma ko'radi, oklad yuborilmaydi); `payroll.changed { userId, month }` → `user:{userId}`, `admins`.

### 5.19.2. Bu modul tinglaydigan hodisalar
| Hodisa | Kimdan | Nima qilinadi |
|---|---|---|
| `user.created` | 0 | Birinchi jadval versiyasi |
| `user.updated`, `user.deleted` | 0 | `active` versiyasi (5.3.3), jadval keshi tozalanadi |
| `settings.updated` | 0 | `genAll++` (5.15.2), zona va jadval keshi tozalanadi |
| `message.sent` | 2 | `authorType = USER` va `purpose` bo'sh (avtomatik va ichki izoh hodisa chiqarmaydi) → `recordActivity(MESSAGE)` |
| `call.completed` | 9 | `talkSec > 0` bo'lsa → `recordActivity(CALL)` `startedAt` va `endedAt` bilan |
| `payroll.work_changed` | 8 | `genUser++` (8-modul chiqaradi: usta ishi o'zgarganda, kuryer yetkazishi yopilganda) |
| `exchange_rate.changed` | 4 | `genAll++` |

## 5.20. Yangi ruxsatlar (0.3 jadvaliga qo'shiladi)
| Kalit | ADMIN | OPERATOR | WHOLESALE_MANAGER | Izoh |
|---|---|---|---|---|
| `payroll.readOwn` | ✓ | ✓ | ✓ | O'z oyligi, yopilgan oylari, CSV |
| `schedule.read` | ✓ | ✓ | ✓ | Hamma xodim jadvali va dam olish kunlari, okladsiz |
| `schedule.manage` | ✓ | — | — | Jadval, oklad, haftalik dam olish, boshqalarning dam olish kunlari |

`payroll.readAll`, `payroll.manage`, `attendance.self`, `attendance.manage` S.5.2 yagona jadvalida (13-shartnomalar.md). `MASTER` va `COURIER`ning CRM ruxsatlari bo'sh qoladi (0.3.2). Ular bot orqali servis darajasida ishlaydi.

## 5.21. Sozlamalar registriga qo'shiladi
| Kalit | Scope | Public | Standart | Sxema |
|---|---|---|---|---|
| `staff.defaultSchedule` | GLOBAL | — | `{ start: "09:00", end: "19:00", lunchMinutes: 60 }` | `HH:mm`, `start < end`, 0–240 |
| `staff.dayOffHorizonDays` | GLOBAL | ✓ | `14` | 1–60 |
| `staff.hiddenUserIds` | GLOBAL | — | `[]` | uuid[] |
| `attendance.officeNetworks` | GLOBAL | — | `[]` | `{ ip, label?, addedAt, addedById }[]`, IP to'g'ri |
| `attendance.officeLocations` | GLOBAL | — | `[]` | `{ id, name (1–60), lat, lng }[]` |
| `attendance.radiusMeters` | GLOBAL | — | `200` | 50–2000 |
| `attendance.gpsAccuracyCapMeters` | GLOBAL | — | `150` | 0–1000 |
| `attendance.learning` | GLOBAL | — | `{ enabled: true, minComputers: 2, from: "07:00", to: "20:00" }` | 2–20 |
| `attendance.ping` | GLOBAL | ✓ | `{ firstDelaySeconds: 8, intervalMinutes: 10 }` | 1–600, 1–60 |
| `attendance.maxGapMinutes` | GLOBAL | ✓ | `40` | 1–240 |
| `attendance.lateGraceMinutes` | GLOBAL | ✓ | `10` | 0–120 |
| `attendance.undertimeGraceMinutes` | GLOBAL | ✓ | `10` | 0–120 |
| `attendance.reminders` | GLOBAL | — | `{ staffNotStarted: { afterMinutes: 5, windowMinutes: 120 }, fieldNotCheckedIn: { selfAfterMinutes: 15, adminsAfterMinutes: 60, adminsWindowMinutes: 240 }, adminDigestTime: "10:30" }` | daqiqalar 0–720 |
| `payroll.calcStartDate` | GLOBAL | — | `null` (KALODKA seed: `"2026-11-04"`) | `YYYY-MM-DD` \| null |
| `payroll.profitSharePercent` | GLOBAL | — | `"10"` | Decimal 0–100 |
| `payroll.brandRates` | GLOBAL | — | `[]` (KALODKA seed: MONAER 3, FBR 2, MOBIS 1) | `{ brandId, percent }[]`, foiz 0–100, qadam 0.1, `brandId` takrorsiz |
| `payroll.responsePenalty` | GLOBAL | — | `{ amountUsd: "0.50", thresholdMinutes: 15, cutoffBeforeEndMinutes: 15 }` | ≥ 0 |
| `payroll.taskPenalty` | GLOBAL | — | `{ perDayUsd: "0.25", maxPerTaskUsd: "1.00" }` | ≥ 0 |

- Dollar kursi uchun yangi kalit yo'q: «Dollar kursi» maydoni `fx.setRate(MANUAL)` yozadi; `company.currency.fallbackRate` (0.7.3) faqat kurs yozuvi umuman yo'q bo'lsa ishlatiladi (5.12.2).
- Brend nomlari (MONAER, FBR, MOBIS) kompaniyaga xos, shuning uchun kodga emas, seed'ga yoziladi.

## 5.22. Prisma sxema (5-modul)

```prisma
enum AttendanceKind   { IN OUT }
enum AttendanceMethod { AUTO_NETWORK AUTO_LEARNED AUTO_GPS AUTO_ANY AUTO_CLOSE MANUAL_NETWORK MANUAL_GPS BOT_GPS ADMIN }
enum ActivityKind     { REQUEST GPS MESSAGE CALL EXTERNAL }
enum ZoneReason       { CONFIGURED_NETWORK LEARNED_NETWORK GPS NO_ZONE EXTERNAL }
enum DayOffSource     { SELF BOT ADMIN }
enum LearnReason      { TWO_COMPUTERS GPS_CONFIRMED }

model WorkScheduleVersion {
  id               String   @id @default(uuid(7)) @db.Uuid
  userId           String   @db.Uuid
  validFrom        DateTime @db.Date
  active           Boolean  @default(true)
  startTime        String   // "HH:mm"
  endTime          String
  dailyNormMinutes Int?
  salaryUzs        Decimal  @default(0) @db.Decimal(14, 2)
  weeklyDaysOff    Int[]    @default([])
  createdById      String?  @db.Uuid
  createdAt        DateTime @default(now()) @db.Timestamptz
  version          Int      @default(0)
  @@unique([userId, validFrom])
}

model DayOff {
  id            String       @id @default(uuid(7)) @db.Uuid
  userId        String       @db.Uuid
  date          DateTime     @db.Date
  source        DayOffSource
  createdById   String?      @db.Uuid
  createdAt     DateTime     @default(now()) @db.Timestamptz
  cancelledAt   DateTime?    @db.Timestamptz
  cancelledById String?      @db.Uuid
  @@index([userId, date])
  @@index([date])
  // UNIQUE (userId, date) WHERE "cancelledAt" IS NULL — migratsiyada SQL
}

model AttendanceMark {
  id           String           @id @default(uuid(7)) @db.Uuid
  userId       String           @db.Uuid
  date         DateTime         @db.Date          // mahalliy sana
  at           DateTime         @db.Timestamptz
  kind         AttendanceKind
  method       AttendanceMethod
  deviceType   DeviceType?
  ip           String?
  lat          Decimal?         @db.Decimal(9, 6)
  lng          Decimal?         @db.Decimal(9, 6)
  accuracyM    Int?
  distanceM    Int?
  locationId   String?
  locationName String?
  comment      String?
  createdById  String?          @db.Uuid
  createdAt    DateTime         @default(now()) @db.Timestamptz
  deletedAt    DateTime?        @db.Timestamptz
  deletedById  String?          @db.Uuid
  @@index([userId, date, at])
  @@index([date])
}

// Faqat raw SQL bilan o'qiladi va yoziladi (bit(1440) ustuni Prisma'da Unsupported).
model ActivityBucket {
  userId      String       @db.Uuid
  date        DateTime     @db.Date
  kind        ActivityKind
  sourceKey   String       // IP | 'gps' | 'msg' | 'call' | 'ext:{source}'
  deviceType  DeviceType?
  minutes     Unsupported("bit(1440)")
  inZone      Boolean?
  zoneReason  ZoneReason?
  frozen      Boolean      @default(false)
  updatedAt   DateTime     @updatedAt @db.Timestamptz
  @@id([userId, date, kind, sourceKey])
  @@index([date, kind])
}

model LearnedOfficeNetwork {
  date      DateTime    @db.Date
  ip        String
  reason    LearnReason
  learnedAt DateTime    @default(now()) @db.Timestamptz
  @@id([date, ip])
}

model PayrollAdjustment {
  userId      String   @db.Uuid
  month       DateTime @db.Date
  profitUsd   Decimal  @default(0) @db.Decimal(14, 2)
  updatedById String?  @db.Uuid
  updatedAt   DateTime @updatedAt @db.Timestamptz
  version     Int      @default(0)
  @@id([userId, month])
}

model PayrollFine {
  id          String    @id @default(uuid(7)) @db.Uuid
  userId      String    @db.Uuid
  month       DateTime  @db.Date
  amountUsd   Decimal   @db.Decimal(14, 2)
  reason      String?
  createdById String    @db.Uuid
  createdAt   DateTime  @default(now()) @db.Timestamptz
  deletedAt   DateTime? @db.Timestamptz
  deletedById String?   @db.Uuid
  @@index([userId, month])
}

model PayrollClosure {
  id           String    @id @default(uuid(7)) @db.Uuid
  userId       String    @db.Uuid
  month        DateTime  @db.Date
  version      Int
  totalUsd     Decimal   @db.Decimal(14, 2)
  totalUzs     Decimal   @db.Decimal(14, 2)
  rate         Decimal   @db.Decimal(14, 4)
  rateSource   String    // ONE_C | MANUAL | SETTING
  snapshot     Json
  closedById   String    @db.Uuid
  closedAt     DateTime  @default(now()) @db.Timestamptz
  supersededAt DateTime? @db.Timestamptz
  deletedAt    DateTime? @db.Timestamptz
  deletedById  String?   @db.Uuid
  deleteReason String?
  @@unique([userId, month, version])
  @@index([month])
  // UNIQUE (userId, month) WHERE "supersededAt" IS NULL AND "deletedAt" IS NULL — migratsiyada SQL
}
```

Izohlar:
- `ActivityBucket` upsert: `INSERT … ON CONFLICT ("userId","date","kind","sourceKey") DO UPDATE SET minutes = "ActivityBucket".minutes | EXCLUDED.minutes WHERE NOT "ActivityBucket".frozen`.
- O'rganish tekshiruvi (5.8.2 (a)) `minutes & oynaNiqobi <> B'0…0'` sharti bilan bitta SQL.
- `User` jadvaliga ustun qo'shilmaydi: hamma narsa `userId` bo'yicha alohida jadvallarda (A.1.3).

## 5.23. Xato kodlari (5-modul)
`SCHEDULE_INVALID`, `SCHEDULE_USER_INVALID`, `DAY_OFF_DATE_INVALID`, `DAY_OFF_NOT_FOUND`, `ATTENDANCE_NOT_TRACKED`, `ATTENDANCE_ZONE_NOT_CONFIGURED`, `ATTENDANCE_ALREADY_IN`, `ATTENDANCE_NOT_IN`, `ATTENDANCE_NOT_IN_ZONE`, `ATTENDANCE_TOO_FAR`, `ATTENDANCE_MARK_INVALID`, `ATTENDANCE_MARK_NOT_FOUND`, `ZONE_NETWORK_INVALID`, `ZONE_LOCATION_NOT_FOUND`, `PAYROLL_MONTH_INVALID`, `PAYROLL_MONTH_NOT_STARTED`, `PAYROLL_USER_INVALID`, `PAYROLL_FINE_NOT_FOUND`, `PAYROLL_CLOSURE_NOT_FOUND`.

## 5.24. Qabul qilish mezonlari (testlar)

**Jadval va smena**
- [ ] Jadval 12-15 dan o'zgartirilsa, 12-01…12-14 kunlari eski vaqt bilan hisoblanadi
- [ ] `startTime ≥ endTime` → `400 SCHEDULE_INVALID`
- [ ] `dailyNormMinutes = null`, 09:00–19:00 → me'yor 540
- [ ] `isOnShift`: ish vaqtida `true`; 19:00 da `false`; haftalik dam olish kunida va `DayOff` kunida `false`; faolsizlantirilgan xodimda `false`
- [ ] `ROUND_ROBIN` (1.9.5): dam olish kuni belgilangan operatorga lid berilmaydi
- [ ] `isOnShift` jadval keshi bilan bazaga bormaydi. Jadval o'zgargach, boshqa API nusxasi 1 soniya ichida yangi qiymatni ko'radi

**Dam olish kunlari**
- [ ] Operator bugunni dam olish qilolmaydi (`400`), ertani qiladi; 15 kundan keyingi sana → `400`
- [ ] Usta bot orqali bugunni dam olish qiladi
- [ ] Admin o'tgan sanani dam olish qilsa, o'sha kun «kelmagan» va kam ishlangan hisobidan chiqadi
- [ ] Bir sanani ikki marta belgilash — bitta qator

**Faollik**
- [ ] `X-User-Action`siz `GET` faollik yozmaydi; `POST` yozadi; `X-User-Action: 0` bilan `POST` yozmaydi
- [ ] Bir daqiqada 100 so'rov → Redis'ga 1 ta yozuv
- [ ] Redis o'chiq bo'lsa, so'rovlar `200` bilan ishlayveradi
- [ ] Admin so'rovlari faollik yozmaydi

**Avtomatik keldi, o'rganish, ketdi**
- [ ] Do'kon IP'si `1.2.3.10` ro'yxatda; `1.2.3.77` dan so'rov → zonada, avtomatik `IN` (`AUTO_NETWORK`)
- [ ] Ro'yxatdan tashqari IP `5.6.7.8`: 09:10 da operator A kompyuterdan, 09:40 da operator B kompyuterdan kiradi → IP o'rganiladi, A ga 09:10, B ga 09:40 `IN` (`AUTO_LEARNED`)
- [ ] Ikki xodim telefondan (`MOBILE`) bitta IP'dan kirsa, o'rganilmaydi; 06:30 dagi faollik ham o'rganishga kirmaydi
- [ ] `5.6.7.8` o'rganildi, lekin `5.6.7.9` o'rganilmaydi (aniq IP)
- [ ] Avtomatik `IN` 09:30; keyin 09:12 dagi o'rganilgan faollik topiladi → `IN` 09:12 ga suriladi; qo'lda `IN` surilmaydi
- [ ] Admin o'chirgan avtomatik `IN` qayta paydo bo'lmaydi
- [ ] Zona sozlanmagan: har qanday IP'dagi birinchi harakat `AUTO_ANY` `IN`; qo'lda «Ishga keldim» → `409 ATTENDANCE_ZONE_NOT_CONFIGURED`
- [ ] Kecha `IN` qolgan → `autoClose` kechagi zonadagi oxirgi faollik vaqti bilan `OUT` yozadi; faollik bo'lmasa `IN` vaqti bilan
- [ ] Worker 3 kun ishlamagan bo'lsa, 3 kunning hammasi yopiladi
- [ ] Kun qotirilgach do'kon IP'si o'chirilsa, o'tgan kun natijasi o'zgarmaydi

**Qo'lda Keldim/Ketdim**
- [ ] Do'kon IP'sidan check-in → `MANUAL_NETWORK`; ikkinchi check-in → `409 ATTENDANCE_ALREADY_IN`
- [ ] Boshqa IP, GPS yo'q → `409 ATTENDANCE_NOT_IN_ZONE`; GPS 260 m, radius 200, aniqlik 80 → qabul (260 ≤ 280); GPS 400 m → `409 ATTENDANCE_TOO_FAR { distanceM: 400 }`
- [ ] Aniqlik 500 m bo'lsa ham qo'shimcha masofa 150 m dan oshmaydi
- [ ] Ochiq `IN`siz check-out → `409 ATTENDANCE_NOT_IN`; «Ketdim»dan keyin «Qaytib keldim» ishlaydi
- [ ] 8-modul kuryer faolligini yozgandan keyin ham kuryerning «Ketdim»i ishlaydi (Ombor muammosi yo'q)
- [ ] Admin `/attendance/check-in` → `403`

**Kunlik hisob**
- [ ] 5.9.5 misoli: kechikish 14, ishlagan 511, kam ishlangan 29
- [ ] Kechikish 10 daqiqa → 0; 11 daqiqa → 11
- [ ] Kam ishlangan farq 10 → 0; 11 → 11
- [ ] 50 daqiqalik qo'ng'iroq (boshlanish va tugash nuqtasi) ish vaqtiga to'liq kiradi
- [ ] `OUT`dan keyin 20 daqiqada `IN` — oraliq qo'shilmaydi
- [ ] Hisob boshlanishidan oldingi kunlar `NOT_COUNTED`; yakshanba (dam olish) `DAY_OFF`, kam ishlash yo'q
- [ ] 12-15 da ishga kirgan xodimning 12-01…12-14 kunlari «kelmagan» emas, `NOT_EMPLOYED`; oylikda oklad mutanosib kamayadi

**Oylik**
- [ ] 5.12.11 misoli aynan: jami $600.00, 7 260 000 so'm
- [ ] 5.12.6 misoli: 2 holat, $1.00; mijoz boshqa xodimga o'tkazilgach ham holat eski mas'ulda qoladi
- [ ] Forma avto-SMS'i javob hisoblanmaydi; boshqa xodimning javobi hisoblanadi
- [ ] 5.12.7 misoli: $2.25; AI vazifasi va tizim bekor qilgan vazifa hisoblanmaydi
- [ ] Foizi belgilanmagan brend qatori ulush bermaydi; brend nomi o'zgarsa ham foiz saqlanadi (ID bo'yicha)
- [ ] 5.12.12 usta misoli: tasdiq kutayotgan ish jamiga kirmaydi
- [ ] Kurs: 1C yozuvi bor → `ONE_C`; «Dollar kursi» qo'lda kiritilsa → `MANUAL` (`fx.setRate`); `ExchangeRate` bo'sh → `SETTING` (`fallbackRate`, standart 12 100)
- [ ] Oklad 0 → kam ishlangan $0; jami manfiy bo'lsa `isNegative: true`
- [ ] 8-modul manbasi ulanmagan → `works.available = false`, summa 0, xato yo'q

**Yopish**
- [ ] Yopish → snapshot; keyin jarima qo'shilsa, yopilgan natija o'zgarmaydi; `?live=true` yangi summani ko'rsatadi
- [ ] Qayta yopish → `version 2`, `version 1` almashtirilgan bo'ladi; amaldagi yopish bitta
- [ ] Ikki admin bir vaqtda yopsa — ikkita amaldagi yopish paydo bo'lmaydi
- [ ] O'chirilgan yopishdan keyin oy `LIVE`; audit yozilgan
- [ ] CSV: `ism, oy, versiya, USD, UZS`, BOM bilan
- [ ] Kelasi oyni yopish → `409 PAYROLL_MONTH_NOT_STARTED`

**Ko'rish huquqi**
- [ ] Operator boshqa xodimning `/payroll/:id`, `/attendance/days?userId=`, `/payroll/closures/:id` → `403`
- [ ] Operator `GET /schedules` → hamma jadval, lekin faqat o'zining `salaryUzs` maydoni bor
- [ ] Operator `POST /payroll/:id/fines`, `PUT /schedules/:id`, `POST /attendance/marks` → `403`
- [ ] `staff.hiddenUserIds`dagi xodim oylik va davomat ro'yxatida yo'q
- [ ] `payroll.changed` socket hodisasi boshqa operatorga bormaydi

**Kesh**
- [ ] Jarima qo'shilgach, keyingi `GET /payroll/:id` yangi summani beradi (60 soniya kutilmaydi)
- [ ] `payroll.brandRates` o'zgargach, hamma xodim hisobi yangilanadi

**Tezlik**
- [ ] `trackActivity` middleware: p99 qo'shimcha vaqt < 1 ms, bazaga murojaat yo'q
- [ ] Flush: 100 xodim, 1 000 iflos kalit → < 300 ms
- [ ] `filterOnShift` 100 xodim uchun (issiq kesh) < 1 ms
- [ ] Kunma-kun (bir oy) < 150 ms
- [ ] Bitta oylik kartasi: 500 000 xabar, 100 000 vazifa, 50 000 buyurtmali bazada sovuq < 500 ms, keshdan < 30 ms
- [ ] Ro'yxat (30 xodim) sovuq < 2 s, keshdan < 150 ms; xodim soniga qarab so'rovlar soni oshmaydi

## 5.25. Qarorlar (14.12.2026)
Umumiy qoida: **manbada qanday yozilgan bo'lsa, shunday qilinadi; o'zimizdan qo'shimcha cheklov qo'yilmaydi.** Quyidagilar manbadagi mo'rt joylarni to'g'rilash yoki manbada aniq yozilmagan joylarni hal qilish.
1. **Kalit — `userId`**, ism emas (5.2.2). Ism o'zgarsa tarix uzilmaydi.
2. **Jadval versiyalari** (5.3.2). Jadval o'zgarishi yopilmagan o'tgan oylarni qayta yozmaydi. Oklad oyga bitta, oy oxiridagi versiyadan.
3. **Ishda bo'lmagan kunlar** (5.3.3) «kelmagan» deb ko'rsatilmaydi, lekin oylikda me'yorga kiradi. Oylik natijasi manbadagi bilan bir xil (mutanosib oklad), faqat ko'rinishi to'g'ri.
4. **Ro'yxatga shu oyda ishlagan xodimlar ham kiradi** (5.2.4), aks holda o'chirilgan xodimning oyini yopib bo'lmaydi.
5. **Haftalik dam olishni admin jadvalda kiritadi**, sanalarni xodim o'zi (operator ertadan, usta va kuryer bugundan, 14 kun ichida) yoki admin (istalgan sana). Dam olish tarixi to'liq saqlanadi, «120 ta» cheklovi yo'q (5.4.3).
6. **Faollik:** `POST/PUT/PATCH/DELETE` va `X-User-Action: 1` bilan `GET`. Fondagi qayta so'rovlar sarlavhasiz ketadi va hisoblanmaydi. Redis bitmap'da yig'iladi, worker har 60 soniyada bazaga yozadi (5.7).
7. **Zonadagi har daqiqalik CRM faolligi ish vaqti nuqtasi** (5.9.2). Xabar va qo'ng'iroq manbadagidek zonasiz nuqta. Qo'ng'iroq ikki nuqta (boshlanish, tugash) beradi.
8. **Ombor muammosi:** faollik va davomat belgilari alohida. «Ochiq keldi» faqat `IN`/`OUT`dan aniqlanadi. Tashqi tizimlar faqat `recordActivity` orqali yozadi (5.7.7).
9. **Brauzer 5 / server 10 daqiqa farqi:** hisob bitta umumiy funksiyada va faqat serverda. Frontend o'z hisobini qilmaydi (5.9.1).
10. **Ofis tarmog'ini o'rganish aniq IP bo'yicha**, admin ro'yxati esa `/24` (IPv6 `/64`) bo'yicha (5.6.2, 5.8.2). Sanashda faqat kuzatiladigan xodimlar. `WEB` = kompyuter, `MOBILE` = telefon.
11. **Ping va qo'lda GPS bir xil masofa qoidasi:** `radius + min(aniqlik, 150)` (5.6.3).
12. **Kun tugagach zona tasnifi qotiriladi.** Keyingi sozlama o'zgarishi o'tgan kunlarni o'zgartirmaydi (5.7.5).
13. **Bot va CRM bitta holat qoidasi** («ochiq keldi»). Usta tushlikdan keyin qayta «Keldim» bosa oladi (5.8.7).
14. **Admin belgisi kelajakka qo'yilmaydi** (5.8.6). Belgi o'chirilganda faollik qoladi; «kelmagan» qilish uchun dam olish kuni qo'yiladi.
15. **Brend foizi brend ID bo'yicha**, nom bo'yicha emas (5.12.4).
16. **Javob jarimasida mas'ul — xabar kelgan paytdagi mas'ul** (5.12.6). 2-modul uni xabarga yozadi.
17. **Kurs:** yagona `fx` (4-modul): `ExchangeRate` dagi oxirgi yozuv (`ONE_C` yoki `MANUAL`, admin «Dollar kursi» = `fx.setRate(MANUAL)`) → yozuv yo'q bo'lsa `company.currency.fallbackRate` (`SETTING`, standart 12 100). Yopilmagan oy joriy kurs bilan (5.12.2).
18. **Yaxlitlash:** har qism 2 xona, sotuv ulushi har buyurtma bo'yicha; jami = qismlar yig'indisi; so'm = jami × kurs, butun so'mgacha (5.12.10).
19. **Usta va kuryerda** faqat oklad, ishlar va qo'lda jarima. Kam ishlash, javob va vazifa jarimasi yo'q (5.12.1).
20. **Ishlatilmaydigan jarima ro'yxati, eski −$0.20/+$0.05 matni, bonus va KPI qilinmaydi** (5.13.3).
21. **`payroll.calcStartDate` standarti `null`**, KALODKA seed'ida `2026-11-04` (5.2.5).
22. **Yopish versiyali:** qayta yopish eskisini «almashtirilgan» qiladi, o'chirmaydi. O'chirish yumshoq va auditda. Kelasi oyni yopib bo'lmaydi (5.14).
23. **Kesh:** yopilmagan oy natijasi Redis'da (joriy oy 60 s, o'tgan oy 1 soat). Admin kiritgan narsalar avlod hisoblagichi bilan darhol invalidatsiya qilinadi (5.15).
24. **Xizmat akkauntlari** («Meta Review») `staff.hiddenUserIds` sozlamasi bilan yashiriladi (5.2.4).
25. **Eslatmalar:** bu modul faqat shartni hisoblaydi. Vaqt, takrorlamaslik va yuborish 6 va 9-modullarda (5.11).
