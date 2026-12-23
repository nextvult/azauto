# HOLAT — ish jurnali

## >>> KEYINGI CLAUDE UCHUN (16.12.2026, ~16:40 — foydalanuvchi so'rovi bilan TO'XTATILDI) <<<
1. `CLAUDE.md` ni o'qing (qoidalar, stack, muhit, git va portfolio tartibi).
2. **`miraziz` da tayyor va push qilingan:** 0–4-modullar (429 test). TZ to'liq: `tz/00`–`tz/13`, `tz/13-shartnomalar.md` ustun.
3. **5, 6, 7, 8-modullar hali `miraziz` da YO'Q** — ular lokal git worktree'larda, lokal commitlarda (push qilinmagan). **Worktree'larni va branchlarni o'chirmang** (`git worktree list`). Hammasi `311d371` dan boshlangan.

   | Modul | Worktree (`.claude/worktrees/…`) / branch | Commitlar | Holat |
   |---|---|---|---|
   | 5 Xodimlar | `agent-ac2ec1186964d5e26` / `worktree-agent-ac2ec1186964d5e26` | `c6a1201` qurish, `400743b` tuzatish | ✅ **tayyor**: tekshirildi (jiddiy xato yo'q, oylik misollari aynan), 15 band tuzatildi, 489 test 2 marta o'tdi |
   | 7 Analitika, zaxira, import | `agent-ab4b28db911e350d9` / `worktree-agent-ab4b28db911e350d9` | `41011d1` qurish (487 test 2 marta), `d26bfa8` **yarim** | tekshiruv-tuzatish o'rtada to'xtatildi |
   | 8 Kuryer, usta, katalog, do'kon | `agent-a6430b7fdc8fa99ca` / `worktree-agent-a6430b7fdc8fa99ca` | `33715dc` qurish (548 test 2 marta), `6f3749e` **yarim** | tekshiruv-tuzatish o'rtada to'xtatildi |
   | 6 Avtomatika | `agent-a0e906ffd49fd56e4` / `worktree-agent-a0e906ffd49fd56e4` | `c6a1201` ustida, `dd8a364` **yarim** (24 fayl) | qurish o'rtada to'xtatildi, testlar o'tmagan |
   | Oraliq birlashma | `agent-a06d00b3a2549612e` / **`integ-578`** | `fee7789` = miraziz + 5 + 7 + 8 + 5-tuzatish, to'qnashuvlar hal qilingan | to'liq test o'tkazilmagan (birinchi yurgizishda yiqilishlar bor edi, sababi tekshirilmagan) |

   «Yarim» commitlar to'xtatish paytida `git add -A` bilan saqlandi: kompilyatsiya bo'lmasligi mumkin. Ularni ko'rib, davom ettiring yoki `git reset --hard HEAD~1` bilan tashlang.

3a. **16.12 loyiha egasi qarori: pochta hisoblash, Katalog (FMSI), kuryer va usta (MASTER/COURIER rollari, ularning oyligi va davomati, botlari) loyihadan olib tashlandi.** TZ yangilangan (`95519c3`); `tz/10` endi `tz/10-modul-8-mobil-dokon.md` — 8-moduldan faqat mobil do'kon qoldi. Koddan olib tashlanadiganlar ro'yxati `95519c3` commitidagi TZ «Qarorlar»ida va tz/13 S.6.2 da. `miraziz` (0–4-modul) kodini Tozalovchi-kod agenti tozalayapti. **Worktree'larda:** 5-modul (`400743b`) dan kuryer/usta qismlari (WORKS oylik manbasi, `BOT_GPS`, `EXTERNAL` faollik, `fieldNotCheckedIn`, MASTER/COURIER kuzatuvi) olib tashlanadi; 8-moduldan (`33715dc`/`6f3749e`) faqat `modules/shop/` va unga keraklilari olinadi, `delivery/`, `master/`, `catalog/` olinmaydi; 6 va 7 dagi kuryer/usta/katalog hisobot bo'limlari va tozalash ishi ham. Shuni birlashtirish bosqichida (`integ-578`) qiling. **Kod tozalandi** (`miraziz`, 16.12): pochta, `MASTER`/`COURIER`, `CATALOG_IMAGE`, `Product.catalogNormalized`, 1-modul `findClientsByVin`/`getClientDefaultAddress`, 4-modul `getDeliveryContext` va `productLookup` katalog metodlari; migratsiya `20261216090000_remove_postal_courier_catalog`; endi 424 test (411 api + 13 shared). **Diqqat (birlashtirishda):** bu migratsiya vaqt bo'yicha 5/7/8 migratsiyalaridan OLDIN turadi — ularning SQL'ida `MASTER`/`COURIER`, `CATALOG_IMAGE` yoki `catalogNormalized` ishlatilsa (masalan 5-modul backfill'i, 8-modul indekslari), o'sha qatorlarni olib tashlang; `integ-578` ni `miraziz` ning yangi holatiga qayta asoslang (merge). `pnpm lint` endi `.claude/` ni tekshirmaydi (ilgari worktree'lar sabab OOM bo'lardi).
3b. **16.12 kech (foydalanuvchi: «modul bo'yicha davom et»):** 7-modul tekshiruv-tuzatish TUGADI — `33e2519` (1 jiddiy: mas'ul almashganda analitika butun mijoz bo'yicha qayta hisoblanmasdi; 6 o'rta: zaxira havolasi bir martalik, S3 https/timeout/multipart, osilgan zaxira qulfi, bloklangan xodim nomidan import; 497 test 2 marta; import 384 MB heap bilan +91 MB). **Moslashtiruvchi** agenti `integ-578` da: miraziz'ni merge → 8-moduldan faqat do'kon, 5-moduldan kuryer/usta olib tashlash → migratsiyalarni moslash → `33e2519` ni merge → to'liq test. Keyin: do'kon tekshiruvi, 6-modul `integ-578` ustida, 9-modul. 7-modul «Qarorlar»i uchun ro'yxat Tekshiruvchi-tuzatuvchi-7 hisobotida (tz/09 ga yozilsin: qo'ng'iroqlar `Message` dan 9-modulgacha; buyurtma qidiruvi raqam oralig'i; TZ'da yo'q cheklovlar — import 1M qator, katak 5000 belgi, sarlavha 300 — egasi tasdiqlashi kerak; bir martalik zaxira havolasi; `WORKER_MAX_OLD_SPACE_MB` 384, `scripts/worker.mjs`; S3 multipart 64 MiB; http faqat lokal).
3c. **18.12: 5, 7, 8 (faqat do'kon) `miraziz` ga birlashtirildi va push qilindi — `f63aa0a`** (589 api + 13 shared test, deadlock yo'q; dev baza `migrate deploy` bilan yangilandi). Endi 0–5, 7, 8 `miraziz` da. Ishlayotgan agentlar: **Quruvchi-6** (`agent-a0e9…` worktree, `dd8a364` ustiga miraziz'ni merge qilib 6-modulni tugatadi, `m6.env`); **Tekshiruvchi-tuzatuvchi-8** (`agent-a643…` worktree, yangi branch `shop-review` = miraziz, faqat do'kon, `m8.env`); **Tahrirchi-Qarorlar** (asosiy papkada, faqat `tz/07`, `tz/09`, `tz/04` «Qarorlar»). Keyin: do'kon va 6-modulni `miraziz` ga, 9-modul, frontend bilan `main` (oldidan to'xtab hisobot). Yuqoridagi 3-band jadvalidagi worktree ma'lumotlari endi tarixiy.
3d. **18.12 (tezlashtirish, limit tejab): 3 agent parallel.** (1) **Tekshiruvchi-tuzatuvchi-6** — `agent-a0e9…` worktree (Quruvchi-6: `b7e3417`, `63a35b9` = 6-modul + miraziz; 741 test), `m6.env`. (2) **Quruvchi-9** (Opus) — yangi worktree, `63a35b9` ustida, `m9.env` (baza `azauto_m9_*`, Redis 5, perf 6). (3) **So'rovchi** (Sonnet) — yangi worktree, miraziz ustida, Abdullohning `BACKENDGA-SOROVLAR.md` so'rovlari (№1, №5 birinchi), `req.env` (baza `azauto_req_*`, Redis 7); javoblar `scratchpad/sorovlar-javob.md` ga. Birlashtirish tartibi: 6 → so'rovlar → 9; keyin `FRONTEND.md` orqali Abdullohga javoblar; keyin backend + frontend → `main` (oldidan to'xtab hisobot).
3e. **18.12 kech:** 6-modul (`c681361`) va frontend so'rovlarining 1-to'plami (`88612b9`, javoblar `docs/frontend-sorovlar-javob.md`) `miraziz` da; 768 test. **9-modul** Quruvchi-9 tomonidan yozildi — worktree `agent-afea…`, `9b092b7` (909 test; to'liq: Telegram bot, Payme, Click, SMS Eskiz, Meta, AI, PBX, STT, murabbiy; yozilmagan: MTProto, 9.20.1/9.20.2, CAPI, 1C buyurtmalari, SMS simulyatori). Hozir parallel: **Tekshiruvchi-tuzatuvchi-9** (shu worktree, `m9.env`) va **Quruvchi-9b** (yangi worktree, yetishmagan qismlar, `m9x.env`: baza `azauto_m9x_*`, Redis 8/9). Birlashtirish: 9 tuzatish → 9b → `miraziz`. Abdulloh F7+ ni kutyapti (`FRONTEND.md` dagi «main gacha yangi bosqich yo'q» qoidasi) — foydalanuvchidan ruxsat so'raldi. Keyin: butun backend xavfsizlik/modullararo tekshiruvi (taklif qilingan), ~25 so'rov bo'yicha egasi qarori, `main`.
3f. **18.12 kech (2):** 9-modul `miraziz` da: tekshirilgan qism (`c13314b`), yetishmagan qismlar — MTProto (teleproto, alohida `tg-worker`), Meta ruxsatlari/reklama akkauntlari, CAPI, 1C buyurtmalari, SMS simulyatori (`1d52a8b`). **Payme va Click loyiha egasi qarori bilan olib tashlandi** (TZ + kod, migratsiya `20261218180000_remove_payme_click`, `107bf74`); 924 api + 13 shared test o'tdi. Abdullohga F7–F10 ochildi va Payme/Click sahifasini olib tashlash yozildi (`FRONTEND.md`). Ochiq: `backup.test.ts` parallel to'plamlarda beqaror (vaqtinchalik baza prefiksi global — worktree bo'yicha ajratish kerak); 9-modul tekshiruvchilarining qarorlarini tz/11 «Qarorlar»ga yozish; protokol tafsilotlarini haqiqiy hujjat bilan solishtirish (Eskiz, Aisha, MTProto). Keyin: butun backend modullararo xavfsizlik tekshiruvi (taklif), ~25 so'rov bo'yicha egasi qarori, `main`.
4. **Davom ettirish tartibi:**
   1. 7 va 8: yarim commitni `git show --stat` bilan ko'rib, tekshiruv-tuzatishni qayta ishga tushirish (bitta agent: TZ bilan solishtirish + tuzatish). Topshiriqlar: 7 — import xotirasi (100k qatorda worker RSS +399 MB, chegara 150; `WORKER_MAX_OLD_SPACE_MB` env, standart 384), CLIENTS shabloni `sample`; 8 — `BOT_PERMISSIONS` ga 5-modul uchun `attendance.self` va `payroll.readOwn` (TZ 5.16, S.5.3), `order.delivered` → `COMPLETED` testi, «cobalt» qidiruvi p95 ~145 ms (chegara 200).
   2. Tuzatishlarni `integ-578` ga merge → to'liq test 2 marta (`timeout` ≥ 900) + `grep -c "deadlock detected" ~/.local/share/azauto/pg.log`.
   3. 6-modulni `integ-578` ustiga ko'chirib tugatish (7/8 registrlari endi mavjud) → tekshiruv-tuzatish.
   4. 9-modul `integ-578` ustida (foydalanuvchi «hammasini parallel» degan).
   5. `integ-578` → `miraziz`: mazmun bo'yicha commitlar, TZ «Qarorlar» (tz/07, tz/08, tz/09, tz/10), push.
   6. **Foydalanuvchi so'ragan:** `miraziz` + `origin/abdulloh` → `main`: backend va frontend testlari, `pnpm --filter @azauto/web build`, API + web ni ishga tushirib brauzerda tekshirish. **`main` ga push qilishdan oldin to'xtab hisobot.** Abdullohga xabar `FRONTEND.md` boshida yozilgan.
5. **Muhit (parallel agentlar):** `/tmp/claude-1000/s/604662619329/scratchpad/m{5,6,7,8}.env` va `int.env` (scratchpad o'chib ketgan bo'lsa qayta yarating). Bazalar `azauto_m{5,6,7,8}_{dev,test}`, `azauto_int_{dev,test}`, perf `azauto_perf_m{5,7,8}`. Redis: m5 11, m6 3/4 (perf 2), m7 13 (perf 9), m8 14 (perf 10), int 1, asosiy test 15. Agent har bash'da o'z `.env` faylini `source` qiladi.
6. **Qarorlar «Qarorlar» bandiga yozilishi kerak** (agentlar hisobotidan, hali TZ'ga yozilmagan):
   - 5-modul: qo'ng'iroqning har daqiqasi faollik nuqtasi (5.7.1 matni tuzatilsin); `live=true` admin bo'lmaganda e'tiborsiz; oklad oy oxiridagi jadval versiyasidan, me'yor har kun o'z versiyasidan; `EXTERNAL` zonada faollik → `AUTO_GPS`; `trackActivity` javobdan keyin ishlaydi; 4xx/5xx faollik, 401 emas; qotirilgan kunga kech faollik yozilmaydi; rol o'zgarsa yangi versiya `validFrom = bugun`; Redis xatosida ping 204; DST uchun `dayClock`; 2-modul `listInboundForPenalty` 5-modul uchun o'zgartirildi (`occurredAt`, javob ta'rifi) — S.1.2 istisnosi. **Ochiq:** rol o'zgargan xodim ro'yxatda ko'rinmaydi (versiyada rolni saqlash kerak — sxema qarori); 3 kundan eski kunga admin IN qo'ysa worker qayta ishga tushguncha ochiq; GPS va `X-User-Action` ga ishonish (ochiq xavf); jarima ikki marta bosilsa ikki marta.
   - 7-modul: rollup iflos kaliti kunlik tranzaksiya ichida o'chiriladi; buyurtma qidiruvi raqam oraliqlari bilan; o'z SigV4 S3 klienti (haqiqiy S3 bilan sinalmagan); `dataConfig.maxRows` 1M; `print.engine` 24 soat kesh; `PRINT_TYPE_UNKNOWN` 400; `updateSettings` ga `internal`, `apiWritable:false`; `clients.list.ts` CSV `lib/csv.ts` dan.
   - 8-modul: `Delivery` da Order/Client FK yo'q; ochiq do'konga rate limit (manbada yo'q — asoslash kerak); `JWT_SHOP_SECRET` yo'q → do'kon o'chiq; narxsiz tovar 0; optom hisobni «o'chirish» = bloklash; OE ≥ 4 belgi; `ai.limits` 60/150; rasm tozalash va tarjimani 8-modul o'zi rejalashtiradi.
7. **Ochiq:** Abdullohning 38 so'rovi (`origin/abdulloh:apps/web/BACKENDGA-SOROVLAR.md`; №1 shared javob sxemalari, №5 `/auth/refresh`/`logout` 426 dan ozod) — birlashtirishdan keyin. Beqaror test `notifications.test.ts` «bir mijozdan 5 ta xabar» (16.12 da bir marta yiqilgan). Foydalanuvchiga savol: `getReconciliation` dona va `NEW` buyurtmalarni qarzga qo'shsinmi. Serverda Chromium kerak (PDF).
8. **Har bosqich oxirida to'xtab, foydalanuvchiga hisobot bering.** O'zbekcha, qisqa. Lokal xizmatlar: `scripts/dev-services.sh start`. Frontend — Abdulloh (`abdulloh` branch, faqat `apps/web/`); backend sessiyasi `apps/web/` ga yozmaydi.

### Nima qilyapmiz
KALODKA CRM'ga o'xshash CRM'ni noldan quryapmiz. Bu qayta ishlatiladigan shablon: keyingi mijoz uchun kod o'zgarmaydi, faqat sozlamalar o'zgaradi. Avval backend, keyin frontend (dizaynni boshqa dasturchi beradi). Loyiha foydalanuvchining portfoliosi, shuning uchun commitlar batafsil yoziladi.

### Qancha qoldi (10 ta moduldan 5 tasi `miraziz` da; 5 tayyor worktree'da)
| Modul | TZ fayli | Holati | Taxminiy vaqt |
|---|---|---|---|
| 0 Asos | 02 | ✅ | — |
| 1 Mijozlar va lidlar | 03 | ✅ | — |
| 2 Suhbatlar (inbox, xabarlar, fayllar) | 04 | ✅ | — |
| 3 Vazifalar va bildirishnomalar | 05 | ✅ | — |
| 4 Sotuv (buyurtma, to'lov, qoldiq, fx) | 06 | ✅ | — |
| 5 Xodimlar (davomat, oylik) | 07 | ✅ worktree'da, birlashtirish kutilmoqda | — |
| 6 Avtomatika (qoidalar, fon ishlari) | 08 | 🔨 yarim (worktree) | 60–90 daq |
| 7 Analitika, zaxira, import | 09 | 🔨 kod bor, tekshiruv yarim | 30 daq |
| 8 Kuryer, usta, katalog | 10 | 🔨 kod bor, tekshiruv yarim | 30 daq |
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
| `tz/10-modul-8-mobil-dokon.md` | **Agent «Katalogchi»** | Sonnet / high | Tayyor (8.1–8.18) |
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
