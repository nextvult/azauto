# Dizayn tizimi (TZ F.16.19)

> Holat: **1-tahrir, 23.12.2026.** Muallif: «Dizayn-auditor» agenti (audit + spetsifikatsiya). Kod o'zgartirilmagan.
> Qo'llanish joyi: `apps/web/src/ui/` (tokenlar `ui/tokens.css`, `ui/base.css`, `ui/widgets.css`, `ui/*.tsx`).
> Feature kodi faqat `@/ui` o'ramlarini ishlatadi (F.1.2). Toza interfeys qoidasi (F.1.5) to'liq saqlanadi.
> Skrinshotlar: `/tmp/claude-1000/s/609933445632/scratchpad/dizayn/` (vaqtinchalik papka). Fayl nomi:
> `{desk|mob}-{light|dark}{-|_}{yo'l}.png`, masalan `desk-light_deals.png`, `mob-light-clients.png`.

Mundarija:
1. Audit: eng muhim muammolar va topilmalar jadvali
2. Yo'nalish
3. Tokenlar
4. Komponentlar
5. Sahifa maketi
6. Telefon ko'rinishi
7. Migratsiya rejasi
8. Qabul qilish ro'yxati (har PR uchun)

---

## 1. Audit

### 1.1. Qanday ko'rildi
- Chromium (headless), 1440×900 va 390×844, yorug' va qorong'i tema, `admin` roli. Yo'llar: `/dashboard`, `/deals`, `/deals/unsorted`, `/inbox`, `/inbox/:id`, `/tasks`, `/clients`, `/clients/:id`, `/clients/trash`, `/orders`, `/orders/new`, `/payments`, `/staff`, `/staff/payroll`, `/analytics`, `/settings/*` (14 bo'lim), `/notifications`, `/products`, `/login`, 404.
- Audit paytida 6 ta agent feature fayllarini o'zgartirayotgan edi. Shu sababli ba'zi sahifalarda Vite import xatosi yoki faqat spinner chiqdi (`/staff`, `/dashboard`, `/products`, qorong'i `/orders`). Bular dizayn topilmasi emas, ular baholanmadi.
- Kod: `ui/*.css` (≈1 940 qator), 28 ta feature CSS (≈13 300 qator), `grep` bilan qattiq yozilgan qiymatlar va takror klasslar qidirildi.

### 1.2. Raqamlar (kod)
| O'lchov | Qiymat | Izoh |
|---|---|---|
| Feature CSS hajmi | 13 276 qator, 28 fayl | `ui/` dan 7 baravar ko'p: dizaynning asosiy qismi feature'larda |
| Feature CSS'dagi hex/rgb | 0 | Yaxshi: ranglar faqat tokenlardan |
| Qattiq `font-size: Npx` | 28 joy | `9px`, `10px`, `10.5px`, `14.5px`… (masalan `card.css:585`, `notifications.css:53`, `tasks.css:550`) |
| Qattiq `border-radius: N` | 79 joy | tokenlar o'rniga |
| Qattiq `px` qiymatlari (eng ko'p) | `chat.css` 281, `card.css` 180, `shell.css` 177, `conversations.css` 156, `products.css` 152 | oraliqlar tokenlarsiz |
| `.ui-*` klasslarini feature ichida qayta yozish | ≈80 qoida | `tasks.css` (15), `card.css` (13), `notifications.css` (9), `users.css` (7), `auth.css` (6)… |
| O'z filtr qatori | 10 ta klass | `deal-toolbar`, `tasks-toolbar`, `clients-filters`, `users-filters`, `unsorted-toolbar`, `audit-filters`, `inbox-filters`, `pd-filters`, `pay-filters`, `or-filter` |
| O'z chip'i | 6 ta | `deal-chip`, `tasks-chip`, `or-chip`, `pay-chip`, `cf-chip`, `pd-d-chips` (`ui-chip` bor, lekin 3 faylda ishlatiladi) |
| Tab ko'rinishlari | 7 ta | `ui-tabs` line, `pills`, `pills+framed`, `segment`, `ui-page-tabs`, `or-page-tabs` (nusxa), `inbox-filters__tabs` |
| `ui/Table` o'rniga xom `<table>` | 10 fayl | `PaymentsPage`, `OrdersTable`, `OrderDrawer`, `CartTable`, `ProductsTable`, `ProductDrawer`, `PayCard`, `PayDetailsDialog`, `ScheduleTab`, `DaysView` |
| O'z kartochka klassi | `settings-card` (13 joyda), `users-card`, `tasks-side-card`, `pf-card` | `ui-card` / `Section` o'rniga |

### 1.3. Eng muhim 10 muammo

| # | Muammo | Hozir | Bo'lishi kerak | Skrinshot |
|---|---|---|---|---|
| 1 | **Tablar 7 xil ko'rinishda** | Savdo: katta 15px qalin, 3px chiziq; Vazifalar: xuddi shunday, lekin to'liq kenglikdagi chiziq bilan; Mijozlar: oq ramkali «pill» guruh; Buyurtmalar: `or-page-tabs` nusxasi + yon matn «Jarayonda 2»; Suhbatlar: mayda pill; mijoz kartasi: ikki qatorga sinadigan tablar | Sahifa darajasida **bitta** `PageTabs` (§4.6), ichki bo'limda **bitta** `Tabs` (o'sha ko'rinish, kichik o'lcham), holat filtri uchun **bitta** `Segmented` (§4.7) | `desk-light_deals.png`, `desk-light_tasks.png`, `desk-light_clients.png`, `desk-light_orders.png`, `desk-light-chat.png`, `desk-light-clientcard.png` |
| 2 | **Amal tugmasi tablar bilan bitta qatorda emas** (F.1.5-1) | Vazifalar, Mijozlar, To'lovlar, Sozlamalar/Xodimlar: tugma alohida qatorda, tablar undan pastda; Buyurtmalarda tugma tab chizig'idan pastga siljigan | `PageHeader` = bitta 48px qator: chapda tablar, o'ngda amallar; tab bo'lmasa amallar o'ngda, qator balandligi o'sha | `desk-light_tasks.png`, `desk-light_clients.png`, `desk-light-payments.png`, `desk-light_orders.png` |
| 3 | **Filtr qatori 10 xil** | Savdo: oq karta + «Filtr» yorlig'i + ajratgich; Vazifalar: karta, yorliqsiz; Mijozlar: karta ichida faqat qidiruv; Buyurtmalar: «Holat» yorlig'i, qidiruv o'ngda va lupa ikonkasi maydondan **tashqarida**; To'lovlar: 3 qator, «Holati:», «Buyurtma:» yorliqlari ikki nuqta bilan | Bitta `FilterBar` (§4.8): kartasiz, fonda turadigan bitta qator: qidiruv → selectlar → chiplar → (o'ngda) tozalash. Yorliq yo'q (placeholder yetarli) | `desk-light_deals.png`, `desk-light_orders.png`, `desk-light-payments.png` |
| 4 | **Shrift brauzerda Inter emas** | `--font-family: Inter, 'Segoe UI', system-ui…`, Inter ilovaga qo'shilmagan. Linux'da DejaVu Sans (keng, og'ir), Windows'da Segoe, Mac'da SF: har kompyuterda boshqacha zichlik | Inter Variable (`woff2`, o'zimizda, `font-display: swap`, ~100 KB lotin+kirill), `font-feature-settings: 'cv11','ss01'`, raqamlar `tnum` | barcha skrinshotlar |
| 5 | **Zichlik past: operator kam ma'lumot ko'radi** | Doska kartochkasi 3 qator + ajratgich chiziq + alohida «№5» qatori (≈110 px); Vazifalar: har guruh alohida karta, bo'sh guruh 130 px; Mijozlar: jadval ustida takror «Hamma mijozlar 5» sarlavha bloki; Analitika: bo'sh «Maslahat yo'q» 270 px | Kanban kartochka ≈64–76 px (§4.14), jadval qatori 40 px (zich 36 px), bo'sh guruh bitta 32 px qator, karta ichi sarlavhasi faqat jadval o'zi bo'lmasa | `desk-light_deals.png`, `desk-light_tasks.png`, `desk-light_clients.png`, `desk-light_analytics.png` |
| 6 | **Telefon: birinchi ekranda ma'lumot yo'q** | 66 px doimiy ikonka paneli (ekranning 17%); Mijozlarda 3 tugma + 5 qatorli tablar + filtr kartasi — birinchi mijoz 640-px dan keyin; jadval o'ngga kesiladi; Buyurtmalarda tablar kesilgan | Ikonka paneli 56 px, chetsiz (F.12.6 talab qiladi, saqlanadi); tablar gorizontal aylanadi (bir qator); filtr — bitta qidiruv + «Filtr» tugmasi (pastdan ochiladigan drawer); jadval → qator-kartochka (§6) | `mob-light-clients.png`, `mob-light-orders.png`, `mob-light-tasks.png`, `mob-light-deals.png` |
| 7 | **Yorug' temada chap menyu qorong'i** | Yorug' temada ham to'q ko'k (`#0b1730`) panel, ikkita 8 px chet va 16 px radius bilan «suzuvchi» blok; kontent fonidan keskin ajraladi, ko'zni tortadi | Menyu temaga ergashadi: yorug'da `--color-sidebar` = och kulrang, qorong'ida fondan bir pog'ona yuqori; chetsiz, to'liq balandlik, o'ng chegara 1 px (§4.18) | `desk-light_deals.png`, `desk-dark-deals.png` |
| 8 | **Kiritish maydoni chegarasi ko'rinmaydi (WCAG 1.4.11)** | `--color-border-control` yorug'da `#c3ccd9` (oq ustida 1.62:1), qorong'ida `#36475f` (1.88:1); 3:1 talab | Yorug'da `#8b93a1` (3.09:1), qorong'ida `#5c6470` (3.00:1); dekorativ chegara (`--color-border`) och qoladi | `desk-light_settings_company.png`, `desk-dark-settings_users.png` |
| 9 | **Bo'sh/xato holatlari bir xil emas va F.1.5 ga zid matn bor** | Bo'sh holat: ba'zan 270 px karta + 52 px ikonka + qalin 16 px sarlavha («Yangi murojaat yo'q», «Hali buyurtma yo'q»), ba'zan bitta kulrang satr («Murojaat yo'q»); To'lovlarda «Qidiruv yoki filtr shartlarini o'zgartiring.»; buyurtma oynasida «Hali tovar qo'shilmagan — yuqoridagi qidiruvdan tanlang», «Avval tovar qo'shing»; Lid manbalarida «Darhol saqlanadi»; Suhbatlarda «Suhbatni tanlang»; doska ustunida «summa hali yo'q»; analitika kartalarida «Voronka — hozir qaysi bosqichda», «Mijozlar qayerdan keldi» | Ikki o'lcham: `inline` (ro'yxat/ustun ichida, 1 satr, ikonkasiz, `--text-3`) va `page` (butun sahifa bo'sh, 40 px ikonka, 1 satr). Tavsif/yo'riq yo'q (F.1.5-2). Ustunda summa 0 bo'lsa summa yozilmaydi | `desk-light_deals_unsorted.png`, `desk-light-payments.png`, `desk-light_orders_new.png`, `desk-light_settings_lead-sources.png`, `desk-light_inbox.png`, `desk-light_analytics.png` |
| 10 | **Rang semantikasi aralash** | Doska ustunlari tepasida 3 px to'q chiziq + rangli nuqta; qizil — muddati o'tgan vazifa, «Spam» tugmasi, ogohlantirish; sariq — «Vazifa yo'q» belgisi har kartochkada (shovqin); ichki izoh pufakchalari sariq punktir ramkada ikki xil sarlavha bilan («ADMIN IZOHI», «ICHKI IZOH»); yuqori paneldagi tizim belgisi sariq doira | Bosqich rangi faqat 8 px nuqta (chiziqsiz); qizil faqat shoshilinch sanoq va xavfli amal; «Vazifa yo'q» — `+ Vazifa` ghost tugma (kartochka hover/fokusda); izoh — `--color-note-bg` fon, punktirsiz, 2 px chap chiziq; tizim belgisi faqat muammo bo'lganda | `desk-light_deals.png`, `desk-light-chat.png`, `desk-light_tasks.png` |

### 1.4. Boshqa topilmalar (hozir → bo'lishi kerak)

**Qobiq va yuqori panel**
- Yuqori panel balandligi 60 px, sahifa nomi 18 px qalin + breadcrumb ikkinchi qatorda faqat ba'zi sahifalarda (Sozlamalar, Yangi kelganlar). Shuning uchun sarlavha sakraydi → balandlik 52 px, nom 15 px/600, breadcrumb bitta qatorda: `Sozlamalar / Voronka bosqichlari` (`desk-light_settings_pipeline.png`, `desk-light_deals_unsorted.png`).
- «+ Buyurtma» to'ldirilgan asosiy tugma yuqori panelda, sahifadagi «Yangi murojaat» ham asosiy tugma. Bitta ekranda ikkita bir xil og'irlikdagi asosiy tugma bor → yuqori paneldagi `secondary` (oq, chegarali), sahifadagi bitta `primary`.
- Telefonda yuqori panel: «+» to'ldirilgan 34 px, qo'ng'iroq 44 px chegarali, avatar 28 px. O'lchamlar har xil → hammasi 40 px `icon-button ghost` (`mob-light-deals.png`).
- Menyu guruh sarlavhalari («ASOSIY») 11 px, katta harf, keng interval. Qoldiriladi, lekin `--text-3` va 11 px/600, `letter-spacing: .04em`.

**Sozlamalar**
- Ichki navigatsiya paneli 260 px va chap menyu 240 px birga 1440 px ekranning 35% ini oladi → ichki panel 220 px, kartasiz (fonda ro'yxat), joriy band `--color-surface-3` fonli.
- «Qaysi savdo uchun: Dona | Optom» va «Dona bo'limi» yorlig'i ba'zi bo'limlarda kontentni 40 px pastga suradi (`desk-light_settings_pipeline.png` va `desk-light_settings_users.png` ni solishtiring) → `Segmented` PageHeader qatorida, tugmalar bilan yonma-yon; «Dona bo'limi» yorlig'i olib tashlanadi (F.1.5).
- Saqlash modeli ikki xil: ba'zi bo'limlarda pastda «Bekor qilish / Saqlash» paneli, Lid manbalarida darhol saqlanadi va «Darhol saqlanadi» matni bor. Ko'rinish qoidasi: forma bo'limlari — pastki yopishqoq `SaveBar` faqat o'zgarish bo'lganda chiqadi; ro'yxat bo'limlari — darhol saqlanadi, natija toast bilan, doimiy matnsiz.
- Har bo'lim kartasining sarlavhasida ikonka («Asosiy», «Vaqt»…) — shovqin → bo'lim sarlavhasi ikonkasiz, 13 px/600.

**Jadvallar**
- Raqamli ustunlar: Buyurtmalarda «Summa» o'ngga tekislangan, «To'lov» ustunida nom chapda, summa esa sarlavhasiz o'ng chetda (`desk-light_orders.png`) → har raqam ustuni o'z sarlavhasi bilan o'ngga tekislanadi, `tabular-nums`.
- To'lovlar jadvali 1 080 px da to'xtaydi, sahifa 1 140 px (`desk-light-payments.png`) → jadval doim konteyner kengligida.
- Jadval sarlavhasi fon rangli (`--color-table-head`) va 13 px qalin → 12 px/500, `--text-3`, fon sirt bilan bir xil, faqat pastki chegara (Linear/Attio uslubi).
- Pastki «5 ta ko'rsatilmoqda, jami 5 ta mijoz» satri alohida fonda → sanoq PageHeader'dagi tab badge'ida bor; pastki satr faqat sahifalash bo'lsa.

**Chat va mijoz kartasi**
- O'ng panel «Mijoz haqida» sarlavhasi panel tepasidan kesilgan (`desk-light-chat.png`, `desk-dark-chat.png`) → panel sarlavhasi `sticky` emas yoki `padding-top` bilan.
- Ro'yxatda «Suhbatlar» sarlavhasi + ikonka takrorlanadi (yuqori panelda bor, F.1.5-1) → olib tashlanadi.
- Mijoz kartasida 6 ta tab 300 px panelda ikki qatorga sinadi (`desk-light-clientcard.png`) → `Tabs size=sm` gorizontal aylanadi, sinmaydi.
- «Telefon» maydoni bo'sh 60 px ramka; Ism maydoni yorlig'i chapda, Telefon yorlig'i ramka ichida → bitta «yorliq chapda» shakli (§4.3, `layout=inline`).
- Mijoz kartasida «Xaridlar soni / summasi / Oxirgi xarid» — 3 ta alohida chegarali kichik karta → bitta `dl` qatori (yorliq `--text-3`, qiymat 600).
- Xabar pufakchalari: kiruvchi oq + chegarali, chiquvchi och ko'k; vaqt va holat belgisi 11 px. Qoladi, lekin radius 12 px, quyruqsiz, maks. kenglik 72%.

**Qorong'i tema**
- Fon `#080c14` deyarli qora, sirt `#111824`, menyu esa boshqa ko'k oiladan (`#0e1a35`) → bitta neytral oila (§3.2), menyu sirt bilan bir oilada.
- Asosiy tugma `#2f5fb8` qorong'ida xira, fokus halqasi ko'rinmaydi → urg'u `#4566e0`, fokus halqasi `--color-accent-text` 2 px + 2 px oraliq.
- Mavzu tanlanganda login va lazy sahifa yuklanishida faqat markazda spinner (`desk-dark-login.png`, `desk-dark-orders.png`) → `SkeletonPage` (qobiq + sarlavha qatori + 6 qator) va fon rangi `index.html` da temaga qarab (hozir `theme-color` `#edf0f5` qattiq yozilgan).

**Formalar va oynalar**
- «Yangi buyurtma» oynasi: 1–5 raqamli qadam doiralari, karta ichida karta, «3 ta natija» sarlavhali qutida natijalar (`desk-light_orders_new.png`) → raqamli doiralar yo'q, bo'limlar orasida faqat 24 px oraliq + 13 px/600 sarlavha; natijalar qidiruv ostidagi popover ro'yxat.
- O'chirilgan «Saqlash» tugmasi och ko'k — faol tugmadek ko'rinadi (`desk-light_settings_pipeline.png`) → o'chiq holat: `--color-surface-3` fon, `--text-3` matn, kursor `not-allowed`.
- Checkbox va radio brauzer standarti (ko'k), urg'u rangiga bog'lanmagan joylar bor → `accent-color: var(--color-accent)` global.

**Login**
- Telefonda logo o'rnida «CRM» yozuvi, tepada 260 px bo'sh joy (`mob-light-login.png`) → forma vertikal markazda, logo 40 px plitka; kompyuterda chap panel naqshli fon (olti burchaklar) — olib tashlanadi, oddiy `--color-surface-2`.

---

## 2. Yo'nalish

**Xotirjam neytral kulrang sirtlar, bitta urg'u rangi va zich, aniq tipografiya: ma'lumot birinchi, bezak yo'q.** Linear/Attio uslubi: ramka va soya kam, ierarxiya o'lcham, og'irlik va kulrang darajalari bilan beriladi; rang faqat holat va amal uchun.

Tamoyillar:
1. **Bitta vazifa — bitta ko'rinish.** Tab, filtr, chip, jadval, bo'sh holat har sahifada bir xil.
2. **Zichlik.** Kompyuterda boshqaruv 32 px, jadval qatori 40 px, matn 13 px. Telefonda boshqaruv 44 px.
3. **Kartalar kam.** Sahifa fonida turadigan bitta asosiy sirt (jadval, doska ustunlari, chat). Karta ichida karta yo'q.
4. **Rang ma'noli.** Neytral 95%. Urg'u: tanlangan, asosiy amal, havola. Qizil: xavf va shoshilinch sanoq. Sariq: ogohlantirish. Yashil: muvaffaqiyat.
5. **Brend — bitta token.** `--color-accent` (F.1.3). Boshqa tuslar undan hosil bo'ladi.
6. **Matn faqat ma'lumot, amal yoki xato** (F.1.5).

---

## 3. Tokenlar

Hamma qiymat `ui/tokens.css` da. **Mavjud token nomlari saqlanadi** (feature CSS'lari ularga tayanadi); yangi qiymat beriladi, yangi nomlar qo'shiladi. Eski nom → yangi ma'no jadvali §3.9 da.

### 3.1. Rang — yorug' tema
| Token | Hex | Ishlatilishi | Kontrast |
|---|---|---|---|
| `--color-bg` | `#f7f8fa` | ilova foni | — |
| `--color-surface` | `#ffffff` | jadval, ustun, oyna, menyu | — |
| `--color-surface-2` | `#f3f4f6` | hover, ichki panel, chap menyu | — |
| `--color-surface-3` | `#eceef1` | bosilgan/tanlangan neytral, skeleton | — |
| `--color-border` | `#e3e5e9` | dekorativ ajratgich, karta chegarasi | — |
| `--color-border-strong` | `#d0d4da` | hover chegara, jadval sarlavhasi chizig'i | — |
| `--color-border-control` | `#8b93a1` | input/select/checkbox chegarasi | 3.09 oq ustida |
| `--color-text` | `#16181d` | asosiy matn | 17.8 |
| `--color-text-secondary` | `#3f4652` | ikkinchi darajali matn, ikonka | 9.5 |
| `--color-text-muted` | `#5b6472` | yorliq, vaqt, placeholder | 5.98 (fonda 5.63) |
| `--color-accent` | `#3a5bd9` | **brend**: asosiy tugma, tanlangan, havola | oq matn 5.71 |
| `--color-accent-hover` | `#2f4cc0` | asosiy tugma hover | — |
| `--color-accent-soft` | `#eef1fd` | tanlangan qator/chip foni | — |
| `--color-accent-text` | `#3550c8` | urg'u matn (sirt va soft ustida) | 6.70 / 5.95 |
| `--color-on-accent` | `#ffffff` | urg'u ustidagi matn | — |
| `--color-success` / `-soft` / `-solid` | `#0f7a4a` / `#e8f6ee` / `#0f7a4a` | | 5.38 / soft ustida 4.83 |
| `--color-warning` / `-soft` / `-solid` | `#a35c00` / `#fff4e5` / `#b86a00` | | 5.14 / 4.73 |
| `--color-danger` / `-soft` / `-solid` | `#c4312b` / `#fdecea` / `#c4312b` | | 5.50 / 4.81 |
| `--color-info` / `-soft` | `#1e6fbf` / `#eaf3fc` | | 5.15 / 4.59 |
| `--color-attention` (sanoq) | `#d92d20` | shoshilinch sanoq foni (oq matn) | 4.9 |
| `--color-focus` | `var(--color-accent)` | fokus halqasi | — |
| `--color-overlay` | `rgb(15 17 21 / 40%)` | oyna orqa foni | — |
| `--color-sidebar` | `#f3f4f6` | chap menyu foni (yangi) | — |
| `--color-sidebar-text` / `-muted` | `#3f4652` / `#5b6472` | | |
| `--color-sidebar-active` | `#ffffff` + `--shadow-xs` | joriy band | |
| `--color-msg-in` / `--color-msg-out` | `#ffffff` / `#eef1fd` | chat pufakchalari | |
| `--color-note-bg` / `--color-note-line` | `#fff8e6` / `#e0a400` | ichki izoh | |
| `--color-chart-1…5` | `#3a5bd9`, `#7c93ea`, `#14a37f`, `#e0a400`, `#9aa1ad` | grafik (urg'udan boshlanadi) | |

### 3.2. Rang — qorong'i tema
| Token | Hex | Kontrast |
|---|---|---|
| `--color-bg` | `#0f1115` | — |
| `--color-surface` | `#15171c` | — |
| `--color-surface-2` | `#1b1e24` | — |
| `--color-surface-3` | `#23262d` | — |
| `--color-border` | `#2a2e36` | — |
| `--color-border-strong` | `#363b45` | — |
| `--color-border-control` | `#5c6470` | 3.00 sirt ustida |
| `--color-text` | `#e6e8ec` | 14.6 |
| `--color-text-secondary` | `#b6bcc6` | 9.4 |
| `--color-text-muted` | `#8b93a1` | 5.79 (surface-2 ustida 5.40) |
| `--color-accent` | `#4566e0` | oq matn 4.96 |
| `--color-accent-hover` | `#5574e6` | — |
| `--color-accent-soft` | `#1d2440` | — |
| `--color-accent-text` | `#8aa4ff` | 7.54 (soft ustida 6.41) |
| `--color-success` / `-soft` / `-solid` | `#4ec08a` / `#132a20` / `#1f8a5a` | 7.9 / 6.7 |
| `--color-warning` / `-soft` / `-solid` | `#e8a33d` / `#2d2210` / `#b86a00` | 8.3 / 7.2 |
| `--color-danger` / `-soft` / `-solid` | `#f2726b` / `#2e1716` / `#c4312b` | 6.3 / 5.9 |
| `--color-info` / `-soft` | `#6aa8f0` / `#172231` | 7.2 / 6.5 |
| `--color-attention` | `#e5484d` | |
| `--color-overlay` | `rgb(0 0 0 / 60%)` | |
| `--color-sidebar` | `#111317` | menyu matni 15.2 |
| `--color-sidebar-active` | `#1b1e24` | |
| `--color-msg-in` / `--color-msg-out` | `#1b1e24` / `#1d2440` | |
| `--color-note-bg` / `--color-note-line` | `#2a2310` / `#c99a2e` | |
| `--color-chart-1…5` | `#8aa4ff`, `#4566e0`, `#4ec08a`, `#e8a33d`, `#6b7380` | |

Qoidalar:
- Urg'u tuslari (`-hover`, `-soft`, `-text`) mavjud OKLCH formulasi bilan `--color-accent` dan hosil bo'ladi (tokens.css oxiridagi `@supports` bloki saqlanadi, koeffitsientlar yangi qiymatlarga moslab qayta hisoblanadi). Boshqa mijoz brendi: faqat ikki qator (`--color-accent` yorug' va qorong'i) almashadi, keyin kontrast skripti bilan tekshiriladi (§8).
- Holat rangi uchta shaklda: matn (`--color-X`), och fon (`-soft`, ustida `--color-X` matn), to'ldirilgan (`-solid`, ustida oq matn).
- Rang hech qachon yagona ma'no tashuvchi emas: holat badge'ida matn ham bor, muddati o'tgan vaqtda ikonka ham bor.

### 3.3. Shrift
- Oila: **Inter Variable** (o'zimizda, `apps/web/public/fonts/InterVariable.woff2` + `-Italic` kerak emas), lotin + kirill subset. Zaxira: `system-ui, 'Segoe UI', Roboto, sans-serif`.
  `font-feature-settings: 'cv11', 'ss01', 'ss03'; font-optical-sizing: auto;`
- Mono: `ui-monospace, 'JetBrains Mono', 'SF Mono', Menlo, Consolas, monospace` (login, kod, `/shablon`).
- Raqamlar: jadval, sanoq, summa, vaqt — `font-variant-numeric: tabular-nums` (`.ui-num` va `Table` raqam ustuni avtomatik).

| Token | Kompyuter | Telefon | Qator balandligi | Ishlatilishi |
|---|---|---|---|---|
| `--font-size-xs` | 11px | 11px | 16px | badge, vaqt, menyu guruh sarlavhasi |
| `--font-size-sm` | 12px | 13px | 16px | yorliq, jadval sarlavhasi, yordamchi |
| `--font-size-control` | 13px | 16px | 20px | tugma, maydon, jadval katakchasi, menyu |
| `--font-size-md` | 14px | 15px | 20px | asosiy matn, chat xabari |
| `--font-size-lg` | 15px | 16px | 22px | yuqori paneldagi sahifa nomi, oyna sarlavhasi |
| `--font-size-xl` | 18px | 18px | 24px | KPI qiymati (kichik) |
| `--font-size-2xl` | 24px | 22px | 30px | KPI qiymati (asosiy) |

Og'irliklar: `--font-weight-normal: 400`, `--font-weight-medium: 500` (tugma, tab, yorliq), `--font-weight-bold: 600` (sarlavha, tanlangan, raqam), `--font-weight-heading: 600`, `--font-weight-strong: 650` (faqat KPI). Hozirgi `550/650/700` aralashmasi olib tashlanadi.
`letter-spacing`: 13 px va kichik matnda `0`, 18 px va kattada `-0.01em`.
Telefonda maydon shrifti 16 px (iOS kattalashtirmasligi uchun), bu allaqachon `base.css` da bor.

### 3.4. Oraliqlar (4 px asos)
Shkala: 0, 2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48.
Tokenlar (mavjud nomlar va qiymatlar **o'zgarmaydi**, feature CSS'lar buzilmasin): `--space-0: 0`, `--space-1: 4px`, `--space-2: 8px`, `--space-3: 12px`, `--space-4: 16px`, `--space-5: 24px`, `--space-6: 32px`, `--space-8: 48px`.
Yangi qo'shiladi: `--space-0-5: 2px`, `--space-1-5: 6px`, `--space-4-5: 20px`, `--space-7: 40px`.

Qoida: komponent ichi 4/8/12, komponentlar orasi 8/12/16, bo'limlar orasi 24, sahifa chetlari 24 (telefonda 12).

### 3.5. Radiuslar
`--radius-xs: 4px` (badge, kbd, checkbox), `--radius-sm: 6px` (tugma, maydon, chip, tab-pill, menyu bandi), `--radius-md: 8px` (karta, kanban kartochka, popover, toast), `--radius-lg: 12px` (oyna, drawer, katta panel), `--radius-full`. Hozirgi `--radius-xl: 16px` faqat telefondagi pastki varaq (sheet) yuqori burchaklari uchun.

### 3.6. Soyalar va chegara
- `--border-width: 1px`; `--border-width-strong: 2px` (fokus, tanlangan chiziq).
- `--shadow-xs: 0 1px 2px rgb(16 24 40 / 4%)` (tanlangan segment, menyu bandi).
- `--shadow-card: none` — kartalar soyasiz, faqat chegara (zichlik va xotirjamlik).
- `--shadow-pop: 0 8px 24px -6px rgb(16 24 40 / 16%), 0 2px 4px -2px rgb(16 24 40 / 6%)` (menyu, popover, toast, sudralayotgan kartochka).
- `--shadow-modal: 0 24px 48px -12px rgb(16 24 40 / 24%)`.
- Qorong'ida soyalar `rgb(0 0 0 / 50–70%)`, kartalar va popoverlar chegarasi `--color-border-strong` (soya ko'rinmagani uchun).
- `--focus-ring: 0 0 0 2px var(--color-surface), 0 0 0 4px var(--color-focus)` (ikki qavat: har fonda ko'rinadi).

### 3.7. Harakat
Mavjud qiymatlar saqlanadi: `--duration-fast: 120ms`, `--duration: 160ms`, `--duration-slow: 200ms`, `--ease`, `--ease-exit`. Faqat `opacity`/`transform`; `prefers-reduced-motion` da o'chadi. Hover rang o'zgarishi 120 ms, oyna/drawer 200 ms, kanban sudrash — animatsiyasiz (kutubxona boshqaradi).

### 3.8. O'lchamlar
| Token | Kompyuter | Telefon |
|---|---|---|
| `--control-height` | 32px | 44px |
| `--control-height-sm` | 28px | 36px |
| `--control-height-lg` | 40px | 48px |
| `--touch-target` | 32px (`pointer: coarse` da 44px) | 44px |
| `--icon-size` / `-sm` / `-md` | 16 / 14 / 18 | 20 / 16 / 20 |
| `--topbar-h` | 52px | 52px |
| `--sidebar-w` / `-collapsed` | 232px / 56px | — / 56px |
| `--content-max` | 1600px (jadval va doskada cheklovsiz) | — |
| `--page-pad-x` / `-y` | 24px / 16px | 12px / 12px |
| `--row-height` / `--row-height-dense` | 40px / 36px | 56px (qator-kartochka) |

### 3.9. Eski token → yangi qiymat
| Eski | Yangi |
|---|---|
| `--color-table-head` | `var(--color-surface)` (sarlavha foni yo'q) |
| `--color-side-*` (13 ta) | `--color-sidebar*` ga ishora qiladi; keyingi bosqichda o'chiriladi |
| `--color-primary`, `--color-primary-text` | o'zgarmaydi (urg'uga ishora) |
| `--color-logo-bg` | o'zgarmaydi |
| `--font-size-page` (20px), `--font-size-h3` (15px) | 15px / 13px (sahifa ichida katta sarlavha yo'q, F.1.5) |
| `--shadow-sm` | `--shadow-xs` ga ishora |

---

## 4. Komponentlar

Har komponent `ui/` da; feature CSS ularning ko'rinishini **qayta yozmaydi** (faqat joylashuv: `grid-area`, `flex`, `width`, `margin`). Holatlar: oddiy / hover / fokus (`:focus-visible` → `--focus-ring`) / faol (bosilgan, `aria-pressed`, `aria-selected`, `aria-current`) / o'chiq (`opacity` emas: `--color-surface-3` fon + `--text-3` matn, `cursor: not-allowed`).

### 4.1. Tugma — `Button`
| Turi (`variant`) | Qachon | Oddiy | Hover | Faol |
|---|---|---|---|---|
| `primary` | sahifadagi **bitta** asosiy amal, oyna tasdig'i | `--accent` fon, oq matn | `--accent-hover` | `translateY(0.5px)` |
| `secondary` (standart) | boshqa amallar, yuqori panel «+ Buyurtma» | `--surface` fon, `--border-strong` chegara, `--text` | `--surface-2` fon | `--surface-3` |
| `ghost` | jadval/kartochka ichidagi amal, ikonka tugma | shaffof, `--text-2` | `--surface-2` fon, `--text` | `--surface-3` |
| `danger` | qaytarib bo'lmaydigan amal (faqat tasdiqlash oynasida) | `--danger-solid`, oq | 8% qoraroq | |
| `danger-ghost` | menyu/qatordagi «O'chirish» | shaffof, `--danger` matn | `--danger-soft` fon | |

`soft` va `danger-soft` → `secondary` va `danger-ghost` ga birlashtiriladi (hozirgi «Spam», «+ Qo'shish», «Yangi» och ko'k tugmalari).
O'lchamlar: `sm` 28 px (jadval, kartochka), `md` 32 px (standart), `lg` 40 px (login, telefondagi pastki amal). Gorizontal padding: 8/12/16, ikonka-matn orasi 6 px, ikonka 14/16/16 px. Shrift 13 px/500.
`IconButton`: kvadrat, `sm` 28, `md` 32; `aria-label` majburiy (F.1.5-4), `title` bilan.
`aria-busy` holati: matn o'rnida spinner, kenglik saqlanadi.
Guruh: tugmalar orasi 8 px; oyna pastida `secondary` chapda, `primary` o'ngda.

### 4.2. Input / Select / Textarea
- Balandlik `--control-height`; padding 0 10px; radius `--radius-sm`; chegara `--color-border-control`; fon `--surface`; shrift `--font-size-control`.
- Hover: chegara `--text-3`. Fokus: chegara `--accent` + `--focus-ring`. Xato (`aria-invalid`): chegara `--danger`, fokusda halqa `--danger` 30%. O'chiq: fon `--surface-2`, matn `--text-3`. `readonly`: fon `--surface-2`, chegara `--border`.
- Ichki ikonka (qidiruv lupasi) maydon **ichida**, chapda 10 px, matn 32 px dan boshlanadi. Hozirgi `Buyurtmalar` qidiruvidagi tashqi lupa (`.or-filter`) shu bilan yo'qoladi.
- Select: o'q ikonkasi o'ngda 8 px, `--text-3`. Textarea: min 3 qator, `resize: vertical`, padding 8 px 10 px.
- Checkbox/radio: 16 px, `accent-color: var(--color-accent)`, chegara `--border-control`. Switch: 28×16, yoqilgan — `--accent`.
- Raqam maydoni (summa): `text-align: right`, `tabular-nums`, birlik (`so'm`, `$`) maydon ichida o'ngda `--text-3` (hozirgi alohida qo'shimcha quti o'rniga).

### 4.3. Maydon — `Field`
- Ikki joylashuv: `stack` (standart: yorliq tepada, 4 px oraliq) va `inline` (yorliq chapda 120 px, mijoz kartasi va sozlama qatorlari uchun).
- Yorliq: 12 px/500, `--text-2`. Majburiy belgisi `*` `--danger`.
- Xato: maydon ostida 12 px `--danger`, chapda 14 px ikonka, faqat xato bo'lganda (F.1.5-3). Doimiy `hint` matni ishlatilmaydi; cheklov placeholder'da.
- Formalar orasi: maydonlar 12 px, bo'limlar 24 px. Ikki ustunli forma kompyuterda, telefonda bitta.

### 4.4. Bo'lim — `Section`
Sarlavha 13 px/600 `--text`, o'ngda sanoq (badge) va amallar. Ikonkasiz. Ostida 8 px oraliq. Kartasiz (`flush`) yoki karta ichida. Karta ichida karta qilinmaydi.

### 4.5. Karta — `Card`
`--surface`, 1 px `--border`, `--radius-md`, soyasiz, padding 16 (zich: 12). Faqat mustaqil blok uchun (KPI, sozlama bo'limi, mijoz kartasi paneli). Jadval va ro'yxat kartasiz: ular o'zi sirt.

### 4.6. Sahifa tablari — `PageTabs` (BITTA ko'rinish)
- Qachon: sahifaning bo'limlari (marshrut o'zgaradi): Savdo «Doska | Yangi kelganlar», Vazifalar, Buyurtmalar «Voronka | Ro'yxat», Mijozlar segmentlari, Xodimlar.
- Ko'rinish: PageHeader qatorining chap qismida, balandlik 40 px, tablar orasi 20 px, shrift 13 px/500 `--text-2`, ikonkasiz. Tanlangan: `--text`, 600, ostida 2 px `--accent` chiziq (qatorning pastki 1 px `--border` chizig'i ustida). Hover: `--text`. Sanoq: tab nomidan keyin `Badge size=sm` (neytral; shoshilinch bo'lsa `attention`).
- Ko'p tab (≥ 6) yoki tor ekran: gorizontal aylanadi, sinmaydi; chekkada 16 px shaffoflik niqobi.
- `Tabs` (marshrutsiz, ichki panel) aynan shu ko'rinishda, `size="sm"` da 32 px balandlik, 12 px oraliq (mijoz kartasi paneli).
- Yo'qotiladi: `data-variant="pills"`, `data-framed`, `.or-page-tabs`, `.clients-tabs` ichidagi pill qoidalar, Buyurtmalar tabidagi yon matn «Jarayonda 2» (sanoq badge'ga o'tadi).

### 4.7. Segmentli almashtirgich — `Segmented` (yangi o'ram)
- Qachon: bir sahifada ma'lumot ko'rinishini almashtirish, 2–5 variant, marshrut o'zgarmaydi: «Dona | Optom», «Hammasi | Yangi | Javobsiz | Meniki», «Bugun | 7 kun | Shu oy», mavzu tanlovi.
- Ko'rinish: konteyner `--surface-2`, 1 px `--border`, radius `--radius-sm`, padding 2 px; band 28 px (sm 24), padding 0 10px, 12 px/500 `--text-2`. Tanlangan: `--surface` fon, `--text`, 600, `--shadow-xs`. Qorong'ida tanlangan `--surface-3`.
- ARIA: `role="radiogroup"` + `role="radio"` (hozirgi `Tabs variant=segment` o'rniga; tab emas, chunki panel yo'q). Test: `getByRole('radio', { name })`.

### 4.8. Filtr qatori — `FilterBar` (BITTA naqsh, yangi o'ram)
- Joyi: PageHeader ostida, 12 px oraliq bilan; kartasiz, sahifa fonida.
- Tarkib (chapdan o'ngga, 8 px oraliq): qidiruv (`Input` + lupa, 240–320 px), selectlar (`sm`/`md`, mazmun kengligida, 160–200 px), chiplar (`Chip`), sana oralig'i (`DateRange` bitta maydon). O'ngda: «Tozalash» `ghost sm` — faqat filtr qo'llanganda.
- Yorliq («Filtr», «Holat», «Holati:») yo'q. Ajratgich chiziqlar yo'q.
- Ko'p filtr (To'lovlar, Mahsulotlar): asosiylari qatorda, qolganlari «Filtr» `secondary` tugmasi ortidagi popover'da; tugmada qo'llangan filtrlar soni badge.
- Telefon: qidiruv to'liq kenglikda + «Filtr» ikonka tugma; bosilganda pastdan drawer (`Drawer placement="bottom"`) ichida selectlar va chiplar, pastda «Qo'llash».
- API: `<FilterBar search={…} onClear={…}>{selects, chips}</FilterBar>`; `role="search"`, `aria-label`.

### 4.9. Chip — `Chip`
24 px (telefonda 32), padding 0 8px, radius `--radius-full`, 12 px/500, 1 px `--border`, fon `--surface`. Hover: `--border-strong`. Bosilgan (`aria-pressed=true`): fon `--accent-soft`, matn `--accent-text`, chegara shaffof. Sanoq chip ichida `tabular-nums`, `--text-3` (bosilganda inherit). Ikonka 12 px ixtiyoriy. Qachon: tez filtr (on/off). Variantlar orasidan tanlov uchun Segmented.

### 4.10. Badge
18 px (sm 16), padding 0 6px, radius `--radius-xs`, 11 px/600, `tabular-nums`. Tuslar: `neutral` (`--surface-3`/`--text-2`), `accent`, `success`, `warning`, `danger` (`-soft` fon + rang matni), `attention` (to'ldirilgan `--color-attention`, oq matn — faqat shoshilinch sanoq: menyu, qo'ng'iroq). `dot` varianti: 6 px nuqta + matn, fonsiz (jadvaldagi holat: «● Faol», «● Jarayonda»). `outline` yo'qoladi.
Qoida: jadvaldagi holat — `dot`; kartochkadagi muhim holat — `soft`; sanoq — `neutral`/`attention`.

### 4.11. Jadval — `Table`
- Kartasiz sirt: `--surface`, tashqi 1 px `--border`, `--radius-md`; ichki gorizontal chiziqlar `--border`, vertikal yo'q.
- Sarlavha: 32 px, 12 px/500 `--text-3`, fon sirt bilan bir xil, pastida `--border-strong`. `position: sticky; top: 0`. Saralanadigan ustunda o'q ikonkasi.
- Qator: `--row-height` 40 px (`density="compact"` — 36 px), padding 0 12px, 13 px. Hover: `--surface-2`. Tanlangan: `--accent-soft`. Bosiladigan qator: `cursor: pointer`, butun qator havola (`data-clickable`), klaviaturada Enter.
- Birinchi ustun: asosiy nom 500 `--text`, ostida ikkinchi satr 12 px `--text-3` (ixtiyoriy; qator 48 px bo'ladi).
- Raqam/summa/sana ustunlari: `align: 'end'`, `tabular-nums`; summa valyutasi `--text-3`. Bo'sh qiymat «—» `--text-3`.
- Amal ustuni: o'ngda, `IconButton ghost sm`, kompyuterda qator hover/fokusda ko'rinadi (telefonda doim).
- Bo'sh: `EmptyState inline` tbody ichida 1 qator. Yuklanish: `SkeletonTable` (sarlavha + 8 qator).
- Telefon: `Table` `mobile="cards"` rejimi — har qator kartochka (§6).

### 4.12. Ro'yxat qatori — `ListRow` (yangi)
Suhbatlar ro'yxati, bildirishnomalar, sozlama ro'yxatlari, Yangi kelganlar uchun yagona qator: chapda avatar/ikonka 32 px, o'rtada 2 satr (nom 13 px/600, izoh 12 px `--text-3`, bir qatorda kesiladi), o'ngda meta (vaqt 11 px, badge). Balandlik 56 px (zich 44). Hover `--surface-2`, tanlangan `--accent-soft` + chapda 2 px `--accent`.

### 4.13. Kanban ustuni
- Kenglik 280 px (telefonda ekran − 32 px, scroll-snap). Ustun foni `--surface-2`, chegara yo'q, radius `--radius-md`, padding 8 px, kartochkalar orasi 6 px.
- Sarlavha 40 px, ustunga yopishqoq: bosqich rang nuqtasi 8 px, nom 13 px/600, sanoq badge, o'ngda summa 12 px `tabular-nums` `--text-3` (0 bo'lsa yozilmaydi). Hozirgi 3 px yuqori chiziq va «summa hali yo'q» olib tashlanadi.
- Bo'sh ustun: kartochka joyi 1 qator `EmptyState inline` emas — **hech narsa** (ustunning o'zi bo'shligini ko'rsatadi). Sudrab kelinayotganda ustun foni `--accent-soft`, 1 px punktir `--accent`.

### 4.14. Kanban kartochkasi
- `--surface`, 1 px `--border`, `--radius-md`, padding 10 px 12px, soyasiz; hover `--border-strong`; fokus `--focus-ring`; sudralayotganda `--shadow-pop`, 1° burilish yo'q.
- Tarkib (maks. 3 satr, ajratgich chiziqsiz):
  1. Mijoz nomi 13 px/600 (bir qator, kesiladi) · o'ngda vaqt/taymer badge.
  2. Oxirgi xabar yoki izoh 12 px `--text-2` (1 qator, ixtiyoriy).
  3. Meta 11 px `--text-3`: kanal ikonkasi, mas'ul avatar 16 px, summa `tabular-nums`, raqam `№5` o'ngda.
- «Vazifa yo'q» belgisi yo'q; kartochka hover/fokusda o'ng pastda `+ Vazifa` `ghost sm` (telefonda menyuda). Muddati o'tgan vazifa: vaqt badge `danger`.
- «⋯» menyu tugmasi hover/fokusda; telefonda doim.

### 4.15. Avatar
O'lchamlar 16 / 24 / 32 / 40. Dumaloq. Bosh harflar 2 ta, `--font-size` o'lchamning 40%, 600. Fon foydalanuvchi id'sidan 6 neytral-tus palitradan (`--avatar-1…6`, past to'yinganlik), matn `--text-2`. Rasm `object-fit: cover`. Onlayn nuqtasi 8 px `--success`, 2 px `--surface` halqa. Kanal belgisi: o'ng pastda 14 px doira.

### 4.16. Menyu (dropdown) — `Menu`
Popover: `--surface` (qorong'ida `--surface-2`), 1 px `--border`, `--radius-md`, `--shadow-pop`, padding 4 px, min 200 px. Band 32 px, padding 0 8px, radius `--radius-sm`, ikonka 16 px `--text-3`, 13 px. Hover/fokus `--surface-2`. Xavfli band `--danger`. Ajratgich 1 px, 4 px oraliq. Guruh sarlavhasi 11 px/600 `--text-3`. Tanlangan band o'ngda ✓.

### 4.17. Oyna — `Dialog` / `Drawer`
- Dialog: o'lchamlar `sm` 400, `md` 560, `lg` 800, `xl` 1120 (Yangi buyurtma). `--radius-lg`, `--shadow-modal`, `--surface`. Sarlavha 52 px: nom 15 px/600, o'ngda yopish `IconButton`. Tana padding 20 px. Pastki qator 56 px, chegara bilan: chapda ixtiyoriy jami/holat, o'ngda tugmalar.
- Drawer: o'ngdan, 480 px (keng 720), to'liq balandlik, sarlavha va pastki qator dialog bilan bir xil. Telefonda dialog va drawer — pastdan varaq (`--radius-xl` yuqori burchaklar, maks. 92dvh, tepada 4×36 px tutqich).
- Tasdiqlash oynasi: `sm`, bitta gap (F.1.5-3), `danger` tugma.
- Oyna ichida karta yo'q, raqamli qadam doiralari yo'q.

### 4.18. Chap menyu (qobiq)
- Kenglik 232 px, to'liq balandlik, chetsiz, fon `--color-sidebar`, o'ngda 1 px `--border`. Yig'ilgan: 56 px.
- Yuqorida kompaniya: logo 28 px plitka + nom 13 px/600 + bo'lim 11 px `--text-3` (Dona/Optom). Balandlik 52 px (yuqori panel bilan bir chiziqda).
- Guruh sarlavhasi 11 px/600 `--text-3`, katta harf, `letter-spacing: .04em`, tepasida 16 px.
- Band: 32 px, padding 0 10px, radius `--radius-sm`, ikonka 16 px `--text-3`, matn 13 px/500 `--sidebar-text`. Hover: `--surface-3`. Joriy: `--sidebar-active` fon + `--shadow-xs`, matn `--text` 600, ikonka `--accent`. Chapdagi 2 px chiziq yo'q.
- Sanoq: o'ngda `Badge attention` (shoshilinch) yoki `neutral`.
- Pastda: xodim (avatar 24 + ism) va yig'ish tugmasi.

### 4.19. Yuqori panel
- 52 px, fon `--bg` (sahifa bilan bir), pastki chegara yo'q (kontent scroll bo'lganda 1 px `--border` paydo bo'ladi).
- Chapda: sahifa nomi 15 px/600; ichki sahifada breadcrumb bitta qatorda: ota `--text-3` havola, `/`, joriy `--text`.
- O'ngda (8 px oraliq): qidiruv (280 px, `Ctrl K` kbd ichida), «+ Buyurtma» `secondary`, davomat, tizim belgisi (faqat muammo bo'lsa, `warning` IconButton), qo'ng'iroq `IconButton ghost` + sanoq, avatar 28 px menyu.
- Telefon: nom (kesiladi), o'ngda lupa, «+», qo'ng'iroq, avatar — hammasi 40 px `IconButton ghost`.

### 4.20. Toast
Pastki o'ngda (telefonda pastki markaz, xavfsiz hudud bilan). 360 px, `--surface` (qorong'ida `--surface-3`), 1 px `--border`, `--radius-md`, `--shadow-pop`, padding 10 px 12px. Chapda 16 px holat ikonkasi (success/danger/info rangi), matn 13 px, ixtiyoriy amal `ghost sm` («Qaytarish»), yopish. 4 s (xato 8 s), hover'da to'xtaydi. `role="status"` / xato `role="alert"`.

### 4.21. Bo'sh holat — `EmptyState`
- `size="inline"` (standart): ro'yxat/jadval/panel ichida, 1 satr 13 px `--text-3`, markazda, vertikal padding 24 px, ikonkasiz. Ixtiyoriy bitta amal `ghost sm` («+ Vazifa»).
- `size="page"`: butun sahifa bo'sh yoki birinchi kirish: 32 px ikonka `--text-3` (fonsiz), ostida 14 px/500 `--text-2` satr, ixtiyoriy `primary` amal. Vertikal markaz emas, yuqoridan 20vh.
- Matn: bitta qisqa satr («Murojaat yo'q», «Hech narsa topilmadi»). Tavsif yo'q (F.1.5-2). `description` prop'i o'chiriladi.
- Xato (`ErrorState`): `page` bilan bir xil maket, ikonka `--danger`, satr «Nimadir xato ketdi», `requestId` 11 px mono `--text-3`, «Qayta urinish» `secondary`.

### 4.22. Skeleton
Fon `--surface-3`, radius `--radius-xs`, shimmer 1.2 s (reduced-motion: statik). Shakllar real maket bilan bir xil o'lchamda: `SkeletonTable` (sarlavha + 8 × 40 px qator), `SkeletonList` (56 px qatorlar), `SkeletonCards` (kanban: 4 ustun × 3 kartochka), `SkeletonPage` (PageHeader qatori + FilterBar + jadval). Lazy marshrut va login'da markaziy spinner o'rniga `SkeletonPage`. Spinner faqat tugma ichida va 300 ms dan uzoq kutishda inline.

### 4.23. Chat pufakchalari
- Maks. kenglik 72% (telefonda 85%), padding 8 px 12px, radius 12 px (guruhdagi qo'shni xabarlarda yondosh burchak 4 px), quyruqsiz.
- Kiruvchi: `--color-msg-in` + 1 px `--border`. Chiquvchi: `--color-msg-out`, chegarasiz. Matn 14 px, qator 20 px.
- Meta (vaqt, kanal, ✓✓) pufakcha ichida o'ng pastda 11 px `--text-3`, `tabular-nums`.
- Muallif (bir nechta xodim yozsa): pufakcha tepasida 11 px/600 `--text-3`, faqat guruhning birinchi xabarida.
- Ichki izoh: `--color-note-bg`, chap 2 px `--color-note-line`, punktirsiz; tepasida 11 px/600 «Izoh» + muallif. «ADMIN IZOHI» / «ICHKI IZOH» bitta nom va bitta ko'rinish (farqi ikonka bilan, `title` da).
- Sana ajratgichi: markazda 11 px/600 `--text-3`, katta harfsiz («Bugun»), ikki yonda 1 px chiziq.
- Xabar orasi: bir muallif 2 px, muallif almashsa 12 px.
- Yozish maydoni: `--surface`, 1 px `--border-control`, `--radius-md`, min 40 px, o'zi o'sadi (maks. 40% balandlik); pastki qator: kanal tanlovi, biriktirish, `/` shablonlar, rejim (`Segmented` 3 ta ikonka), o'ngda «Yuborish» `primary` IconButton.

### 4.24. KPI — `StatCard`
`Card` padding 16; yorliq 12 px/500 `--text-3`; qiymat 24 px/650 `tabular-nums`; ostida farq/izoh 12 px (`--success`/`--danger` o'q bilan). Balandlik mazmunga qarab (hozirgi 130 px bo'sh kartalar emas). Qator: `grid-template-columns: repeat(auto-fit, minmax(200px, 1fr))`, 12 px oraliq.

---

## 5. Sahifa maketi

```
┌ sidebar 232 ┬──────────────────────────────────────────────────────────┐
│             │ TopBar 52: Nomi / breadcrumb            qidiruv  + 🔔 👤 │
│             ├──────────────────────────────────────────────────────────┤
│             │ PageHeader 40: [Tab | Tab 3 | Tab]        [Ikkinchi][Asosiy]│
│             │ ─────────────────────────────────────────── (1px chiziq) │
│             │ FilterBar 32: [🔍 qidiruv ][Select▾][Chip][Chip]   Tozalash │
│             │                                                          │
│             │ Asosiy sirt: Table / Kanban / Chat / Forma               │
└─────────────┴──────────────────────────────────────────────────────────┘
```

- **Padding:** kontent 24 px (yuqoridan 8 px — TopBar bilan yopishgan). PageHeader → FilterBar 12 px, FilterBar → sirt 12 px.
- **Kenglik:** jadval, doska, chat — butun kenglik (`--content-max` 1600 px, markazda). Forma sahifalari (Sozlamalar bo'limi, Mening akkauntim) — maks. 880 px, chapga tekislangan.
- **PageHeader** (F.1.5): faqat tablar (chapda) va amallar (o'ngda), bitta qator, 40 px, pastki 1 px `--border` faqat tablar bo'lsa. Sarlavha, ikonka, tavsif yo'q. Tab bo'lmasa va amal ham bo'lmasa — chizilmaydi. Segmented (Dona/Optom, davr) amallardan oldin o'ngda turadi.
- **Panjara:** 12 ustunli emas — CSS grid `auto-fit`. Uch panelli ekranlar (Suhbatlar, mijoz kartasi): `320px | 1fr | 320px`, panellar orasi 1 px `--border` (alohida kartalar va 12 px bo'shliq emas), hammasi bitta sirt. Sozlamalar: `220px | 1fr`.
- **Asosiy sirt balandligi:** doska va chat `calc(100dvh - topbar - pageheader - filterbar - paddings)`, ichki scroll; jadval sahifasi bo'yicha scroll, sarlavha sticky.
- **Bitta sahifada bitta `primary` tugma.**

---

## 6. Telefon ko'rinishi (≤ 680 px, F.14.4)

- **Menyu:** F.12.6 bo'yicha ikonka paneli saqlanadi, lekin 56 px, chetsiz va radiussiz, `--color-sidebar` fonda, ikonka 20 px, band 44×44. (TZ taklifi, loyiha egasi uchun: telefonda pastki 5 bandli tab panel — ekranning 14% ini bo'shatadi. Qaror bo'lmaguncha ikonka paneli.)
- **TopBar:** 52 px, §4.19.
- **PageHeader:** tablar bir qatorda gorizontal aylanadi; amallar — faqat asosiysi ko'rinadi (ikonka + qisqa nom), qolganlari «⋯» menyuda. Hozirgi «Savat», «Excel», «Yangi mijoz» uchta tugma ikki qatorda (`mob-light-clients.png`) → «+ Mijoz» va «⋯».
- **FilterBar:** qidiruv + «Filtr» IconButton (badge bilan), qolgani pastki drawer'da (§4.8). Birinchi ma'lumot qatori ekranning yuqori 200 px ichida bo'lishi shart.
- **Jadval → qator-kartochka:** har qator 1 px `--border` ajratilgan blok, padding 12 px: 1-satr asosiy nom (600) + o'ngda holat badge; 2-satr 2–3 muhim ustun (`--text-2`, `·` bilan); o'ngda summa `tabular-nums`. Gorizontal jadval scroll yo'q. Qaysi ustunlar ko'rinishi `TableColumn.mobile: 'primary' | 'secondary' | 'hidden'` bilan.
- **Doska:** ustun `calc(100vw - 56px - 32px)`, scroll-snap, sudrash o'rniga kartochka menyusi.
- **Mijoz kartasi / chat:** to'liq kenglik, chap panel «ⓘ» bilan pastki varaqda (F.14.4).
- **Oyna/drawer:** pastki varaq (§4.17). «Yangi buyurtma» — to'liq ekran, pastda yopishqoq jami + «Saqlash».
- Touch maqsadlar ≥ 44 px, oraliqlar ≥ 8 px. Hover'ga tayangan amallar (kartochka «+ Vazifa», jadval amallari) telefonda doim ko'rinadi.

---

## 7. Migratsiya rejasi

Qoida: har bosqich alohida PR/commit, `pnpm test` + `pnpm typecheck` + `pnpm lint` yashil; testlar rol va matnga tayanadi (F.15.0.1), shuning uchun markup va klass o'zgarishi testlarni buzmasligi kerak. Buziladigan joylar oldindan belgilangan (§7.3).

### 7.1. Bosqichlar

**B0. Asos (≈0.5 kun).**
- `public/fonts/InterVariable.woff2` (lotin+kirill) + `@font-face` `base.css` da; `index.html` `<link rel="preload">`; CSP `font-src 'self'` allaqachon ruxsat.
- `scripts/contrast-check.mjs` (yoki `apps/web/src/ui/tokens.test.ts`): tokens.css dan juftliklarni o'qib, §3.1–3.2 jadvalidagi kontrastni tekshiradi (≥ 4.5 matn, ≥ 3 boshqaruv chegarasi).
- `index.html` `theme-color` ni ikki `<meta media="(prefers-color-scheme…)">` ga ajratish va inline skriptda yangilash.

**B1. Tokenlar (≈0.5 kun).** `ui/tokens.css`: §3 qiymatlari, yangi nomlar (`--space-0-5`, `--space-1-5`, `--space-4-5`, `--space-7`, `--radius-xs`, `--shadow-xs`, `--border-width*`, `--row-height*`, `--color-sidebar*`, `--color-msg-in`, `--color-note-*`, `--avatar-1…6`), eski nomlar alias (§3.9). Bu bosqich yolg'iz o'zi butun saytni yangi palitraga o'tkazadi; vizual tekshiruv skrinshotlari olinadi.

**B2. `ui/` komponentlari (≈2 kun).**
| Fayl | O'zgarish |
|---|---|
| `ui/base.css` | tugma variantlari (`soft`→`secondary`, `danger-soft`→`danger-ghost`, eski nomlar alias), input chegara/fokus, `accent-color`, `--focus-ring`, field yorlig'i, xato, banner |
| `ui/widgets.css` | Tabs (pills/framed/segment o'chiriladi, `size=sm`), PageTabs (40 px, 13 px), Table (sarlavha, zichlik, raqam ustuni, `mobile=cards`), Badge (`dot`, `outline` o'chiriladi), Chip, Menu, Dialog/Drawer (o'lchamlar, telefonda pastki varaq), Toast, Empty (`inline`/`page`), Skeleton, Card, Section (ikonkasiz), StatCard |
| `ui/Button.tsx` | `variant` turi: `primary | secondary | ghost | danger | danger-ghost` (eski qiymatlar 1 bosqich davomida qabul qilinadi) |
| `ui/Tabs.tsx` | `variant` prop'i o'chiriladi → `size?: 'md' | 'sm'` |
| `ui/PageTabs.tsx` | `count`, `tone` badge; gorizontal scroll niqobi |
| **yangi** `ui/Segmented.tsx` | `role="radiogroup"`, `options`, `value`, `onChange`, `size` |
| **yangi** `ui/FilterBar.tsx` | `search`, `children`, `onClear`, `activeCount`, telefonda drawer |
| **yangi** `ui/Card.tsx` | `padding`, `as` |
| **yangi** `ui/Avatar.tsx` | `name`, `src`, `size`, `online`, `channel` |
| **yangi** `ui/ListRow.tsx` | §4.12 |
| `ui/misc.tsx` | `EmptyState` `size`, `description` olib tashlanadi; `PageHeader` qatori (tablar + amallar + `extra` segment uchun) |
| `ui/Table.tsx` | `density`, `TableColumn.align/mobile`, `mobile="cards"` |
| `ui/Skeleton.tsx` | `SkeletonPage` maketni takrorlaydi |
| `ui/index.ts` | yangi eksportlar |
| `app/layout/shell.css` (1 145 qator) | chap menyu (§4.18), yuqori panel (§4.19), telefon paneli; `--color-side-*` dan `--color-sidebar*` ga |

**B3. Feature'larni `ui/` ga o'tkazish (≈4–5 kun, parallel 3–4 agent, har biri o'z feature'lari).** Har feature uchun: (a) takror stilni o'chirish, (b) `ui` o'ramini ishlatish, (c) `.ui-*` qayta yozishlarini o'chirish, (d) F.1.5 matnlari.

| Naqsh | O'chiriladigan (fayl: klass) | O'rniga |
|---|---|---|
| Sahifa tablari | `features/orders/orders.css`: `.or-page-tabs*` (30–72) + `OrdersPage.tsx:94`; `features/clients/clients.css`: `.clients-tabs .ui-tabs*` (24–35), `.clients-tab-pending`, `.clients-tab-attention`; `features/tasks/tasks.css`: `.tasks-page .ui-tabs` (258); `TasksTabs.tsx` | `PageTabs` |
| Ichki tablar | `features/clients/card/card.css`: `.client-card__info .ui-tabs*` (442–457, 904–930) | `Tabs size="sm"` |
| Segment | `features/conversations/list/conversations.css`: `.inbox-filters__tabs*` + `InboxFilters.tsx:155`; `features/leadSources/leadSources.css`: `.segment-switch .ui-tabs*` (331); `SegmentSwitch.tsx`, `pipeline/components/SegmentTabs.tsx`; analitika davr tugmalari; xodim menyusidagi segmentlar | `Segmented` |
| Filtr qatori | `deals/board/board.css`: `.deal-toolbar*`, `.deal-toolbar-label`, `.deal-toolbar-sep`, `.deal-search`; `tasks/tasks.css`: `.tasks-toolbar*`; `clients/clients.css`: `.clients-filters`, `.clients-search`; `users/users.css`: `.users-filters`; `deals/unsorted/unsorted.css`: `.unsorted-toolbar`; `audit/audit.css`: `.audit-filters`; `conversations/list/conversations.css`: `.inbox-filters`; `products/products.css`: `.pd-filters`; `payments/payments.css`: `.pay-filters`; `orders/orders.css`: `.or-filter` | `FilterBar` |
| Chip | `.deal-chip*` (board.css), `.tasks-chip*` (tasks.css), `.or-chip*` (orders.css), `.pay-chip*` (payments.css), `.cf-chip*` (customFields.css), `.pd-d-chips` (products.css) | `Chip` |
| Xom jadval | `PaymentsPage.tsx`, `OrdersTable.tsx`, `OrderDrawer.tsx`, `CartTable.tsx`, `ProductsTable.tsx`, `ProductDrawer.tsx`, `PayCard.tsx`, `PayDetailsDialog.tsx`, `ScheduleTab.tsx`, `DaysView.tsx`; grid-qatorli `.clients-row*` (clients.css) | `Table` |
| Ro'yxat qatori | `.notif-row*` (notifications.css), `.unsorted-row*`, `.ls-row*` (leadSources.css), `.settings-list__row*`, `.cf-row*`, suhbatlar ro'yxati qatori (conversations.css) | `ListRow` |
| Karta | `.settings-card` (settings.css, 13 joy), `.users-card`, `.tasks-side-card*`, `.pf-card`, `.distribution-mode__card` | `Card` / `Section` |
| Tugma qayta yozishlari | `tasks.css` (`.task-card__edit.ui-button`, `.task-card__open.ui-button`, `.ui-dialog .ui-button:has(> .tk-ico)`, `.deal-main-task .ui-button*`), `notifications.css` (`.notif-bell__button.ui-button`, `.notif-panel__mark.ui-button`, `.notif-row__open.ui-button*`), `auth.css` (`.login-page__submit`, `.account-logout`), `publicForm.css` (`.pf-submit`), `unsorted.css`, `board.css` (`.deal-list-more .ui-button`) | `Button variant/size` |
| Input qayta yozishlari | `card.css` `.client-card__phone .ui-input*` (627–652), `auth.css` `.auth-password > .ui-input`, `.login-page__form .ui-input`, `clients.css` `.clients-search > .ui-input`, `board.css` `.deal-search > .ui-input`, `deals.css` `.deal-input-ico > .ui-input`, `tasks.css` `.tasks-toolbar__search .ui-input` | `Input` (ichki ikonka prop'i: `leading`) |
| Badge qayta yozishlari | `users.css` `.users-status .ui-badge::before`, `tasks.css` `.task-card__meta .ui-badge*`, `notifications.css` `.notif-bell__count .ui-badge` | `Badge dot/size` |
| Kanban | `board.css`: ustun `box-shadow: inset 0 3px` (171), kartochka bloklari `.deal-card*`, `.deal-card-head`, `.deal-task-chip` | §4.13–4.14 (feature'da qoladi, faqat tokenlar) |
| Chat | `chat.css` (1 148 qator, 281 px qiymat): pufakcha, izoh, yozish maydoni, sana ajratgichi | §4.23, `--space-*` tokenlar |
| Sozlamalar | `settings.css`: `.settings-layout__header`, `.settings-head`, `.settings-savebar*`, «Dona bo'limi» yorlig'i | PageHeader + `Segmented`, `SaveBar` |
| Qattiq qiymatlar | 28 ta `font-size: Npx`, 79 ta `border-radius: N` | tokenlar |

F.1.5 matnlari (i18n `uz` va `ru` birga): `payments.json` `emptyText`; `products.json` `emptyText`, `excelLater`; `orders.json` `cartEmpty` («Tovar yo'q» ga), `noResults` («Hech narsa topilmadi»), `saveBlockedEmpty` (doimiy matn emas, faqat bosilganda xato); lid manbalaridagi «Darhol saqlanadi»; Suhbatlar «Suhbatni tanlang» (bo'sh panel — ikonkasiz bo'sh sirt); doska ustuni «summa hali yo'q»; analitika karta nomlari «Voronka — hozir qaysi bosqichda» → «Voronka», «Mijozlar qayerdan keldi» → «Manbalar», «Xulosa va maslahat» → bo'sh bo'lsa blok chizilmaydi; Suhbatlar ro'yxatidagi takror «Suhbatlar» sarlavhasi; Mijozlar ro'yxatidagi «Hamma mijozlar 5» bloki.

**B4. Telefon (≈1.5 kun).** `Table mobile="cards"`, FilterBar drawer, pastki varaq, PageHeader «⋯», chap panel 56 px. Har sahifa 390×844 da tekshiriladi.

**B5. Qorong'i tema va yakuniy tekshiruv (≈1 kun).** Hamma sahifa ikki temada, kontrast skripti, `axe-core` (playwright orqali, faqat dev), skrinshotlar «oldin/keyin».

**Jami taxminan 10–11 ish kuni** (bir kishi); B3 parallel agentlar bilan ≈2 kunga qisqaradi → umumiy ≈6 kun. CSS hajmi kutilmasi: feature CSS 13.3 ming → ≈7–8 ming qator; `ui/` 1.9 ming → ≈2.6 ming.

### 7.2. Tartib sababi
Tokenlar birinchi (eng katta vizual natija, eng kichik xavf) → `ui/` (feature'lar tayanadigan narsa tayyor bo'lsin) → feature'lar (faqat o'chirish va almashtirish) → telefon (ui tayyor komponentlarga tayanadi) → tekshiruv.

### 7.3. Xavflar
| Xavf | Chora |
|---|---|
| `Tabs variant="segment"` → `Segmented` (`role="radio"`) testlarni buzadi: `getByRole('tab', …)` ishlatilgan joylar | `grep -rn "getByRole('tab'" src` bilan topib, segment bo'lganlarini `radio` ga o'zgartirish; shu PR ichida |
| Bo'sh holat `description` o'chirilsa, uni matn bo'yicha qidiradigan testlar yiqiladi | testlarda faqat `title` qidiriladi; F.1.5 bo'yicha matnning o'zi o'chadi |
| `Table mobile="cards"` markupi o'zgaradi (`<table>` o'rniga `<ul>`) | testlar `jsdom` da kompyuter ko'rinishini ishlatadi (`matchMedia` mock `false`); kartochka rejimi `role="table"`/`row`/`cell` ARIA'ni saqlaydi |
| `--space-5/6/8` qiymatlarini o'zgartirish 13 ming qator CSS ni buzadi | nomlar va qiymatlar saqlanadi, yangi qiymatlarga yangi nom (§3.4) |
| Parallel agentlar bir faylga yozishi | B1–B2 bitta agent (faqat `ui/` + `shell.css`); B3 feature bo'yicha bo'linadi, `ui/` ga hech kim yozmaydi |
| Brend rangi almashganda kontrast tushadi | B0 kontrast testi CI'da |
| Inter yuklanishi boshlang'ich byudjetni (≤ 200 KB JS) oshirmaydi, lekin LCP ga ta'sir | `preload` + `font-display: swap`, subset |
| `.ui-*` qayta yozishlar olib tashlanganda joylashuv buziladi | har feature PR'da 1440 va 390 skrinshot (playwright skripti `scripts/` da) |

---

## 8. Qabul qilish ro'yxati (har PR)
- [ ] Feature CSS'da yangi hex/rgb, `font-size: Npx`, `border-radius: N` yo'q (`grep` CI tekshiruvi).
- [ ] Feature CSS `.ui-*` klassini qayta yozmaydi (faqat joylashuv).
- [ ] Tab/filtr/chip/jadval/bo'sh holat faqat `ui/` dan.
- [ ] Sahifada bitta `primary`; PageHeader bitta qator.
- [ ] Har matn: ma'lumot, amal yoki xato (F.1.5-5).
- [ ] Kontrast: matn ≥ 4.5, boshqaruv chegarasi ≥ 3, fokus halqasi har fonda ko'rinadi.
- [ ] 1440×900 va 390×844, yorug' va qorong'i — skrinshot ilova qilingan.
- [ ] `pnpm test`, `pnpm typecheck`, `pnpm lint` yashil.
