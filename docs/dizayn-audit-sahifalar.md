# Sahifalar dizayn auditi (23.12.2026)

> Usul: headless Chromium, 1440×900 va 390×844 (isMobile, DPR 2), yorug' tema; qorong'i tema 5 ta sahifada. Kirish `admin`. Ma'lumot kam (5 mijoz, 2 buyurtma).
> Rasmlar: `/tmp/claude-1000/s/609933445632/scratchpad/audit/` (vaqtinchalik). Nom: `{desk|mob}-{light|dark}-{yo'l}.png` (`/` → `_`, bosh sahifa `home`, mijoz kartasi `client`, ochiq suhbat `inbox_open`).
> Taqqoslandi: `docs/dizayn-tizimi.md` (1-tahrir audit) va TZ F.1.5. **Asosiy xulosa: dizayn-tizimi.md dagi 10 ta asosiy muammoning deyarli hammasi hozirgi kodda hali bor** (tablar, filtr qatori, amal tugmasi alohida qator, sidebar, bo'sh holat, telefon). Bu hujjat ularni sahifa bo'yicha aniq element va fayl bilan tasdiqlaydi hamda yangilarini qo'shadi. Kodga tegilmagan.

Umumiy taassurot: ranglar va shrift (Inter) toza, qorong'i tema ishlaydi va izchil. Lekin har sahifa «admin shablon» ko'rinishida: hamma narsa oq karta + 1 px chegara + 12 px radius ichida, kartalar ichida kartalar, har blokda ikonkali sarlavha, har sahifada boshqacha tab/filtr/sarlavha tuzilishi.

---

## 0. Qobiq (hamma sahifada)

Fayllar: `app/layout/TopBar.tsx`, `Sidebar.tsx`, `MobileTabBar.tsx`, `shell.css`, `tabbar.css`, `UserMenu.tsx`.

Kompyuter:
1. **Yuqori panelda 5 ta bir-biriga o'xshash boshqaruv**: qidiruv (`Ctrl K` belgisi bilan), «+ Buyurtma», sariq «⚠ 4» belgisi, qo'ng'iroq, avatar+chevron. Hammasi chegarali/to'ldirilgan har xil: qidiruv va «+ Buyurtma» chegarali, ogohlantirish sariq to'ldirilgan, qo'ng'iroq chegarali kvadrat, avatar kulrang doira. Bir qatorda 4 xil uslub (`desk-light-home.png`). «⚠ 4» nima ekani ko'rinmaydi (matnsiz son), ish stolida bir xil narsa yana «Tizim holati» kartasi sifatida takrorlanadi.
2. **Yuqori panel balandligi sahifaga qarab sakraydi**: oddiy sahifada nom bir qator (`desk-light-tasks.png`), `/deals/unsorted` va `/settings/*` da nom + breadcrumb ikki qator (`desk-light-deals_unsorted.png`, `desk-light-settings_company.png`), natijada sarlavha 10 px yuqoriga siljiydi.
3. **Chap menyuda ikki «SAVDO» yozuvi**: menyu guruhi «SAVDO» va Sozlamalar ichida ham «SAVDO» bo'lim guruhi (`desk-light-settings.png`). Chalkash.
4. Chap menyu faol bandi — oq plitka (yorug'da zo'rg'a ko'rinadi, kontrast past), qorong'ida esa to'q kulrang; yorug' temada ajralib turmaydi (`desk-light-home.png`).
5. Sidebar yaxshi: yorug' temaga ergashadi, to'q ko'k emas (dizayn-tizimi §1.3-7 allaqachon tuzatilgan).

Telefon:
6. **Yuqori panelda qo'ng'iroq tugmasi ramkali kvadrat (44 px), qidiruv va «+» ramkasiz, avatar doira** (`mob-light-home.png`): uch xil o'lcham/uslub (dizayn-tizimi §1.4 «hammasi 40 px ghost» talabi bajarilmagan). Fayl: `TopBarActions.tsx`, `shell.css`.
7. Pastki tab panel (F.16.23) toza: 5 band, faol ko'k, nishon. Lekin **kontent ostiga kirib ketadi**: ro'yxat/forma oxiri tab panel orqasida kesiladi va oxirgi bo'sh joy (padding-bottom) yetishmaydi (`mob-light-products.png`, `mob-light-analytics.png` — pastki element yarmi ko'rinadi). Chat yozish paneli ham kesiladi (pastga qarang).
8. «Ish stoli», «To'lovlar», «Tovar bazasi», «Buyurtmalar» va «Sozlamalar» da «Yana» tabi faol bo'lib turadi (to'g'ri), lekin sahifa nomi bilan tab nomi mos emas; foydalanuvchi qaysi bo'limdaligini faqat yuqoridagi nomdan biladi.
9. Telefonda **hamma matn kattaroq ko'rinadi** (DPR 2 da skrinshot 780 px), lekin asl o'lcham to'g'ri: asosiy muammo — shrift 16 px, boshqaruv 44 px: sahifa ma'lumot sig'dirmaydi (birinchi ekranda 1–2 element). Har sahifa uchun alohida punktlarga qarang.

---

## 1. Ish stoli `/` — `desk-light-home.png`, `mob-light-home.png`, `desk-dark-home.png`, `mob-dark-home.png`
Fayl: `features/dashboard/pages/DashboardPage.tsx`, `dashboard.css`.
- 8 ta KPI kartasi ikki qatorda **tekis emas**: 5 + 3, uchinchi qatorda bo'sh joy; birinchi qatordagi kartalar 84 px, ikkinchi qatorda «Bugungi buyurtmalar» 106 px (qo'shimcha summa satri sababli): balandliklar har xil.
- «0» sonlar: 6 ta karta «0», ko'z uchun ma'lumot emas; nol bo'lsa kartani xiraytirish yoki yashirish kerak.
- **«Chekni topish» va «Tizim holati» ikkita pill tugma** KPI va kartalar orasida alohida qatorda, ma'nosi tushunarsiz va sahifada kam o'rin egallaydi. «Chekni topish» qidiruv kabi, lekin shu yerda nima uchun? Yuqori panelda esa tizim holati belgisi bor: takror.
- «Tizim holati» kartasi o'ng ustunda chap «Ochiq murojaatlar» kartasidan boshqa balandlikda **boshlanadi** (chap 326, o'ng 342): ustunlar tekislanmagan (`desk-light-home.png`). Ichida 4 ta qo'ng'ir nuqta bir xil, qaysi biri xato ekani ajratilmaydi; sariq belgi har bir qatorda shovqin.
- «Ochish» havolalari ko'k, har kartada bor: kartaning o'zi bosiladigan bo'lsa yetarli.
- «Jamoa holati» jadvali karta ichida: karta sarlavhasi + jadval o'z chegarasi + ichki ramka = **uch qavat chegara** (jadval atrofida ikkinchi ramka ko'rinadi, `desk-light-home.png` pastki blok).
- «0 so'm · 0» (Sotuv ustuni): ikki qiymat yonma-yon, birlik izohsiz.
- Telefonda: 8 ta KPI **bir ustunda, har biri 90 px**, birinchi ekranda atigi 3 ta; sahifa 8 ekran uzunlikda bo'lib qoladi (`mob-light-home.png`). 2 ustunli kichik kartalar bo'lishi kerak.

## 2. Savdo doskasi `/deals` — `desk-light-deals.png`, `mob-light-deals.png`, `desk-dark-deals.png`, `mob-dark-deals.png`
Fayl: `features/deals/board/` (`BoardPage.tsx`, `BoardToolbar.tsx`, `BoardColumn.tsx`, `DealCardView.tsx`, `board.css`).
- **Tablar (Doska | Yangi kelganlar) + «Yangi murojaat» + filtr kartasi = 3 ta qator** doska ustidan ~130 px oladi. «Yangi murojaat» tablar bilan bir qatorda (to'g'ri), lekin filtr qatori alohida **oq karta ichida** + «Filtr» yorlig'i + vertikal ajratgich: keraksiz ramka va yorliq (dizayn-tizimi §1.3-3).
- **Doska ustunining ustida 3 px to'q kulrang chiziq** (`desk-light-deals.png`, har ustun tepasida) va yana rangli nuqta: bir ma'noni ikki marta beradi; chiziq barcha ustunda bir xil kulrang, ma'nosi yo'q.
- Ustun sarlavhasi ostida «summa hali yo'q» matni (har bo'sh ustunda): yo'riq/tavsif, F.1.5 ga zid. Bo'sh ustun «Murojaat yo'q» matni ham ortiqcha.
- **Kartochka (≈105–140 px) zich emas**: nom, summa, ajratgich chiziq, pastida alohida «№5» qatori. Sariq «⚠ Vazifa yo'q» belgisi **har bir kartada** (4/5) = shovqin, ko'zni charchatadi; qizil vaqt belgisi ham. Kartochkada 3 xil rang urg'usi.
- Kartochka tepa o'ng burchagidagi «···» juda xira (kontrast past), bosish maydoni ~16 px.
- Doska o'ng chetda **kesiladi** (4-ustun «Narx berildi» yarim) — gorizontal aylantirish belgisi yo'q; o'ngdagi «0» soni chetga yopishgan.
- Telefonda: filtr bloki 3 qator (qidiruv, select, chip) ≈ 320 px, birinchi kartochka 730 px dan keyin boshlanadi. «Yangi murojaat» tablar qatoriga siqib kiritilgan, **«Yangi kelganlar» tabi tugma bilan to'qnashib turibdi** (`mob-light-deals.png`, tab matni tugmaga yopishgan). Ustun kengligi ekranning 85% i, keyingi ustun «ko'rinib» turishi yaxshi, lekin filtr kartasi ortiqcha ramka.

## 3. Yangi kelganlar `/deals/unsorted` — `desk-light-deals_unsorted.png`, `mob-light-deals_unsorted.png`
Fayl: `features/deals/unsorted/`.
- Faqat bitta bo'sh karta «Yangi murojaat yo'q» ~116 px balandlikda **ramkali karta ichida** (ichida 1 qator matn): ortiqcha ramka; bo'sh holat sahifa fonida to'g'ridan-to'g'ri yozilishi kerak.
- Yuqori panel breadcrumb bilan ikki qatorli («Savdo › Yangi kelganlar»), «Doska» sahifasida esa bir qatorli → sarlavha sakraydi.
- Ro'yxat bo'sh holatida «Doska» ga qaytish yoki yangi murojaat yaratish amali yo'q.

## 4. Suhbatlar `/inbox`, `/inbox/:id` — `desk-light-inbox.png`, `desk-light-inbox_open.png`, `mob-light-inbox.png`, `mob-light-inbox_open.png`
Fayl: `features/conversations/list/` (`ConversationsPage.tsx`, `ConversationList.tsx`, `InboxFilters.tsx`, `ClientAside.tsx`), `chat/`, `conversations.css`.
- **3 ta alohida karta** (ro'yxat, chat, mijoz paneli), har biri o'z ramkasi va 8 px oraliq bilan, ichida yana sarlavha qatori: «Suhbatlar» ikonka+matn (yuqori panelda sahifa nomi allaqachon bor — **takror**, F.1.5-1), «Mijoz haqida» sarlavhasi.
- **«Mijoz haqida / ID 2» sarlavhasi tepadan kesilgan** (matn karta chetiga qirqilgan, `desk-light-inbox_open.png`, o'ng panel): `padding-top` yo'q, ikonka bilan matn tekislanmagan.
- «Hammasi / Yangi / Javobsiz / Meniki / ★» filtri juda mayda chiplar (≈22 px balandlik): kichik bosish maydoni; «Hammasi» faol chipi faqat ko'k matn, fon deyarli ko'rinmaydi.
- Ro'yxat elementida avatar ustida mayda kanal belgisi (10 px) va o'ng pastda avatar-«A» doirasi: ma'nosi tushunarsiz, tekislanish noto'g'ri (vaqt va «A» turli o'qda).
- Ikki suhbat **bir xil nom «Sinov Mijoz»**, ajratish faqat vaqt bo'yicha: bu ma'lumot muammosi, lekin ro'yxat elementida ajratuvchi (telefon/№) yo'q.
- Chat: izoh pufakchalari **sariq punktir ramka** + katta harfli sarlavha («ADMIN IZOHI», «ICHKI IZOH») + ichida yana ism «Admin»: ortiqcha qavat, juda ko'zga tashlanadi; oddiy xabardan ko'ra e'tibor tortadi. Chiquvchi xabar pufakchasi ichida ism «Admin» ham takror (o'zimiz yozgan xabarda ism kerakmas).
- Yozish paneli: «Xabar / Izoh / Admin izohi» segmenti + «Test ˅» kanal tanlash + skrepka + «/» + «Yuborish»: bir qatorda 5 ta element, 4 xil uslub. «Yuborish» o'chirilgan holatda xira kulrang va asosiy amal ekani bilinmaydi.
- Bo'sh tanlanmagan holat (`desk-light-inbox.png`): markazda matn.
- **Telefonda yozish paneli kesilgan**: matn maydoni va yuborish tugmasi pastki tab panel orqasiga kirib ketgan, «Yuborish» ko'rinmaydi (`mob-light-inbox_open.png`, `mob-light-client.png` pastki qism). **Jiddiy**: telefonda xabar yuborib bo'lmasligi mumkin. Sabab: chat konteyner balandligi `100dvh − tab panel` hisobga olinmagan (`conversations.css`, `chat/*.css`, `tabbar.css`).
- Telefonda xabar pufakchasida har birida «⋮» tugmasi doim ko'rinadi (kompyuterda hover) — shovqin.
- Chap/o'ng panel kartalari orasida va chat atrofida ramka ko'p; telefonda to'liq ekran karta + ichida ramka.

## 5. Vazifalar `/tasks` — `desk-light-tasks.png`, `mob-light-tasks.png`
Fayl: `features/tasks/pages/`, `components/`, `tasks.css`.
- **«Yangi vazifa» tugmasi tablardan oldin alohida qatorda** (o'ngda, tablarning tepasida): F.1.5-1 «amal tugmasi tablar bilan bitta qatorda» ga zid; ~48 px bo'sh joy yo'qotadi (`desk-light-tasks.png`).
- Tablar: «Vazifalar 2 / Bajarilganlar 3 / Xodimlar bo'yicha» — sonlar: biri qizil to'ldirilgan, ikkinchisi kulrang: ikki xil badge.
- Filtr qatori kartasi (qidiruv, select, 2 ta chip «Avtomatik vazifalar 2», «Qayta aloqa 0»): kartasi ortiqcha; chiplar 0 bo'lsa ham ko'rinadi.
- **Har bo'lim (Muddati o'tgan / Bugun / Keyingi kunlar) alohida karta**, har birida kvadrat ikonka + sarlavha + badge + **rangli 4 px chap chiziq** (qizil/ko'k/kulrang). Bo'sh bo'lim 126 px balandlikda «Vazifa yo'q» bilan. Natijada 3 ta katta karta, ichida 2 qator ma'lumot: zichlik juda past. Bo'sh bo'lim bitta 32 px qator bo'lishi kerak.
- Chap rangli chiziq karta radiusi bilan **noto'g'ri kesilgan** (burchakda chiziq egilgan, ikkinchi qator ostida 1 px «uzilish» ko'rinadi, `desk-light-tasks.png` x≈260,y≈355).
- Qator: «Jimlik (1)» sarlavha ma'nosiz (matn «#4 Sinov Mijoz • Tekshirib javob berish • Avtomatik»): 3 ta ma'lumot bir qatorda, **«Avtomatik» belgisi** kulrang chip; o'ngda vaqt qizil 2 qator, avatar «A», soat va qalam ikonkasi 3 ta mayda ikonka (bosish maydoni ≈16 px, tooltip yo'q).
- Telefonda: tablar o'ngga kesilgan («Xodimlar bo'y…», gorizontal aylanish belgisi yo'q); filtr kartasi 330 px; birinchi vazifa 720 px dan keyin; vazifa qatori 5 qatorga cho'zilgan; amal ikonkalari kichik.

## 6. Mijozlar `/clients` — `desk-light-clients.png`, `mob-light-clients.png`, `desk-dark-clients.png`, `mob-dark-clients.png`
Fayl: `features/clients/list/ClientsPage.tsx`, `ClientsTable.tsx`, `clients.css`.
- **Uch tugma («Savat», «Excel», «Yangi mijoz») tablardan oldingi alohida qatorda**, o'ngda (F.1.5-1 ga zid).
- Tablar: «Hammasi 5 / Xarid qilganlar 0 / Hali olmaganlar 5 / Tovar so'rovlari 0 / Shikoyatlar 0» — **pill-guruh ramka ichida**, boshqa sahifalardagi line-tabdan farq qiladi (Savdo/Vazifalar line, bu yerda pill, Buyurtmalar line). Tab uslubi 3 xil (dizayn-tizimi §1.3-1).
- Filtr kartasi ichida bitta qidiruv + bitta select, ortiqcha karta.
- **«Hamma mijozlar 5» sarlavha bloki jadval ustida** — «Hammasi 5» tabi bilan bir xil ma'lumot takrorlanadi (F.1.5-1 ga zid) + ikonka qutisi.
- Jadval: «Xaridlar» ustuni o'ngga tekislangan, lekin sarlavhasi «Xaridlar» o'ngda, «Oxirgi aloqa» chapda: yonma-yon turgan ikki ustun turli tekislanishda; «Xarid yo'q» har qatorda kulrang matn = shovqin; «—» 4 ta ustunda takrorlanadi.
- Pastki «5 ta ko'rsatilmoqda, jami 5 ta mijoz» **kulrang fonli satr** — ortiqcha (sanoq tabda bor).
- Telefonda: **tablar 3 qatorga sinadi** (≈250 px), keyin filtr kartasi 235 px, keyin «Hamma mijozlar» sarlavhasi: birinchi mijoz 980 px dan keyin (`mob-light-clients.png`). 3 tugma ekran kengligiga zo'rg'a sig'adi, «Yangi mijoz» to'g'ri, lekin tugmalar chapga bo'sh joy bilan siljigan. Jadval «Mijoz / Oxirgi aloqa» ikki ustunga qisqargan, bu yaxshi, ammo avtomobil/kanal/mas'ul yo'qoladi; qator chiqishi 114 px; checkbox har qatorda 32 px.
- Qorong'i tema: «Hammasi» faol tab fon kontrasti past (`mob-dark-clients.png`).

## 7. Mijoz kartasi `/clients/:id` — `desk-light-client.png`, `mob-light-client.png`
Fayl: `features/clients/card/ClientCard.tsx`, `components/`, `card.css`.
- **Uch ustunli maket zich emas**, lekin chap ustun juda uzun (forma) va o'z scroll'iga ega; o'ng ustunda «Xaridlar soni / summasi / Oxirgi xarid» **3 ta alohida chegarali kichik karta** ichida karta (ikkinchi qatorda yolg'iz) + «Buyurtmalar» sarlavhasi va bo'sh «Hali buyurtma yo'q» (`desk-light-client.png`).
- Chap ustun yuqorisida «Murojaat va mijoz» sarlavhasi + ikonka qutisi, keyin «Murojaat M2», «Ochiq», sana: ichma-ich 4 blok, har biri o'z fon/chegarasi.
- **«Yangi so'rov» select + 5 segmentli ko'rsatkich + «Yangi so'rov 1/5 Qayta aloqa» + «Spam» (qizil) + «O'qilmagan qilish» kabi tugmalar** bir blokda: «Spam» qizil matn havola kabi, xavfli amal ekani va oddiy amal bilan farqi ko'rinmaydi.
- **Tablar ikki qatorga sinadi** («Mijoz Avtomobil Xaridlar Shikoyatlar / So'rovlar Tarix»): 300 px panelga 6 tab sig'maydi (dizayn-tizimi §1.4 da yozilgan, tuzatilmagan).
- «Telefon» maydoni: **yorliq ramka ichida**, bo'sh 60 px qutida, boshqa maydonlarda esa yorliq chapda: ikki xil forma tartibi («Ism *» chapda yorliq, «Telefon» ramka ichida, «Telegram» chapda yorliq). Maydon balandliklari mos emas.
- «+ Raqam qo'shish» matn-tugma, ko'k emas, qora: havola ekani bilinmaydi.
- Yuqori sarlavhada «So'rov» (qidiruv ikonka), telefon ikonkali kulrang kvadrat va «Qo'ng'iroq natijasi» **bir-biriga yopishgan** (tugmalar orasida 0–2 px oraliq, `desk-light-client.png` yuqori o'ng): tekislash xatosi.
- O'rta ustun: ichida yana «Yozishma» sarlavhasi + «Murojaat» select + «⋮», izoh pufakchalari sariq punktir (suhbatlar sahifasidagi muammo).
- Telefonda: **yagona ustun**; yuqori blokda tugmalar uch qatorga o'ralgan («So'rov», telefon, «Qo'ng'iroq natijasi», «Ma'lumot»), telefon kvadrati qo'shni tugmaga yopishgan; keyin vazifa chipi; keyin chat 800 px balandlikda **o'z ichida scroll** (sahifa ichida ikkinchi scroll = klaviatura/barmoq bilan chalkash), yozish paneli tab panel ostida kesilgan. Mijoz ma'lumotlariga («Ma'lumot» tugmasi) yetib borish yashirin.

## 8. Buyurtmalar `/orders` — `desk-light-orders.png`, `mob-light-orders.png`, `desk-dark-orders.png`
Fayl: `features/orders/pages/OrdersPage.tsx`, `components/OrdersTable.tsx`, `orders.css`.
- **Tablar (Voronka | Buyurtmalar «Jarayonda 2») yuqorida; «Yangi buyurtma» tab chizig'idan 10 px pastga tushgan** (chiziq y=105, tugma markazi y=91, tablar markazi y=83): uch element bir o'qda emas. Shuningdek yuqori panelda «+ Buyurtma» **va** sahifada «+ Yangi buyurtma» — bir amal ikki joyda, ikki xil nom (F.1.5; dizayn-tizimi §1.4).
- «Jarayonda 2» badge tab ichida va filtr chipida «Jarayonda 2» — **takror**.
- Filtr kartasi: «Holat» yorlig'i + vertikal ajratgich + chiplar; **qidiruv lupasi maydondan tashqarida** (`desk-light-orders.png` x≈1185: ikonka maydondan chapga chiqib ketgan), maydon o'ngga siqilgan.
- Jadval: **«Summa» ustuni (300 000 / $24.79) o'ngga tekis, lekin «To'lov» ustunida «Naqd» chapda, summa (300 000) o'ng chetda sarlavhasiz**: ustun sarlavhasi «To'lov» faqat chap tomonni qoplaydi, o'ng son sarlavhasiz osilib turadi. Ikkita 300 000 yonma-yon chalkash.
- «Holat» belgisi ko'k «● Jarayonda» pill: yaxshi, lekin tab/chip/badge bilan 4-marta takror.
- Pastki «2 ta buyurtma ko'rsatilmoqda» kulrang qator: ortiqcha.
- Telefonda: jadval **o'ngga kesiladi** («Tovarlar» ustuni yarim «Kolo…»), gorizontal scroll belgisi yo'q; «Summa», «To'lov», «Holat» ko'rinmaydi: eng muhim ustunlar telefonda yo'q. Filtr kartasi 330 px, lupa maydondan tashqarida (`mob-light-orders.png`). Qator-kartochka ko'rinishi kerak.

## 9. To'lovlar `/payments` — `desk-light-payments.png`, `mob-light-payments.png`
Fayl: `features/payments/pages/PaymentsPage.tsx`, `payments.css`, `components/`.
- **«Chekni topish» tugmasi alohida qatorda o'ngda**, ostida filtr kartasi: tugma o'rnida yuqori panelda yoki jadval boshida bo'lishi kerak; tablari yo'q sahifada ham 48 px yo'qotiladi.
- **Filtr kartasi 3 qator**: (1) «Filtr» yorlig'i + qidiruv + «Summa» + 2 ta sana «kk.oo.yyyy — kk.oo.yyyy»; (2) «Holati:» + 3 chip; (3) «Buyurtma:» + 4 chip. Qatorlar orasida gorizontal chiziqlar; **ikki nuqtali yorliqlar** boshqa filtrlarda yo'q (Buyurtmalarda «Holat» ikki nuqtasiz). 150 px filtr uchun, natija esa bo'sh.
- Sana maydonlari brauzer standarti `kk.oo.yyyy` shaklida, qolgan maydonlardan 3 px past/baland.
- **Jadval 823 px (karta kengligining 70%)da to'xtaydi**, sahifa kengligi 1160 px: o'ng tomonda 340 px bo'sh joy (`desk-light-payments.png`). Jadval sarlavhalari «Summa (AI) / To'lovchi · karta / Mijoz / Holat · buyurtma» — 4 ta sarlavha, ikki nuqtali tarkibli («·») sarlavhalar tushunarsiz.
- Bo'sh holat: ikonka qutisi + qalin «Chek topilmadi» + **«Qidiruv yoki filtr shartlarini o'zgartiring.»** yo'riqnoma (F.1.5-2 ga zid).
- Telefonda: filtr kartasi ≈ 400 px (hamma maydon alohida qatorda, «Summa» maydoni yarim kenglikda yolg'iz), birinchi natija 520 px dan keyin; sana maydonlari ikkita to'liq qator. «Filtr» tugmasi bilan pastdan ochiladigan panel bo'lishi kerak.

## 10. Tovar bazasi `/products` — `desk-light-products.png`, `mob-light-products.png`
Fayl: `features/products/`.
- **«Namuna ma'lumot» sariq belgisi + «Eksport» + «Import»** alohida qatorda; «Namuna ma'lumot» ham ogohlantirish, ham tugma bilan bir qatorda, kichik va xira: kimga mo'ljallangani tushunarsiz (F.1.5: ko'rsatma/ogohlantirish matni).
- **4 ta KPI kartasi** (Jami tovar 4 218, Qoldig'i tugagan 312, Dollar kursi, Oxirgi sinxronlash) har biri ikonka qutisi + sarlavha + katta son: 120 px balandlik, jadvaldan oldin ekranning 25% i. «Oxirgi sinxronlash» ichida **sariq «Almashinuv o'chiq»** belgisi, «Dollar kursi» sozlama ma'lumoti: tovar sahifasida emas, sozlamalarda bo'lishi kerak. KPI kartalari qiymatlarida kattaligi 28 px, jadval matnidan 2 baravar katta: ierarxiya buzilgan.
- Filtr kartasi: «Filtr» yorlig'i + qidiruv + 2 select + «Qoldiqda bor» toggle (kartada ramka).
- Jadval yaxshi zich (34 px qator), raqamlar o'ngga tekis, «Kod» qalin, bu sahifaning eng yaxshi qismi. Kamchilik: «Katalog raqami» ustunida **ikki ko'rinish** (kulrang «🔗 D1660» chip va «Bog'lanmagan» chegarali belgi), «Qoldiq» sariq/qizil nuqtali badge, ammo «Yangilangan» sanasi o'ng chetda tekislanmagan; faol (tanlangan) birinchi qator ko'k fon — nima uchun tanlanganligi ko'rinmaydi.
- Jadval o'ng chetda **kesilishi** (1440 px da «Yangilangan» ustuni yopishib turibdi, o'ng padding yo'q).
- Telefonda: 4 KPI **to'rt ustunli emas, bir ustunda** (har biri 200 px) — birinchi ekranda faqat KPI, jadval 2000 px dan pastda. Eng yomon zichlik.

## 11. Xodimlar `/staff`, `/staff/payroll` — `desk-light-staff.png`, `desk-light-staff_payroll.png`, `mob-light-staff.png`, `mob-light-staff_payroll.png`
Fayl: `features/staff/pages/StaffPage.tsx`, `MyPayrollPage.tsx`, `staff.css`.
- `/staff`: tablar «Jamoa / Oylik / Davomat / Jadval va stavkalar» **boshqa tab uslubi** (ingichka, ikonkasiz, faol — qora chiziq) — Savdo/Vazifalarda ikonkali ko'k chiziq. Tab uslubi yana boshqacha (4-xil).
- Xodim kartalari: ikki karta 280 px kenglikda **sahifa chap qismida to'plangan, o'ng 600 px bo'sh** (`desk-light-staff.png`). Karta ichi tekislanmagan: ism «Dilnoza F8» **ikki qatorga sinadi** (karta tor), holat «● 14:33 · 333 daq kechikdi» ismdan o'ngda siqilgan, «Operator · ichki 101» ham sinadi; ikkinchi kartada «Kelmagan» qizil pill va boshqacha tekislangan: ikki karta ichki tuzilishi farq qiladi, balandliklar 138 va 138 bo'lsa-da kontent boshqa o'qlarda.
- Kartadagi «0 javob 0 qo'ng'iroq 0 sotuv» – 3 ta nol ko'rsatkich, bo'sh ma'lumotga o'xshaydi.
- `/staff/payroll`: admin uchun **«Ruxsat yo'q» sahifasi** (lock ikonka, «Bosh sahifaga» tugmasi) — `payroll.readOwn` ruxsati faqat oddiy xodimlarda. Chap menyuda esa «Xodimlar» faol ko'rinadi. Admin uchun marshrut shunchaki yashirin bo'lishi yoki `/staff` Oylik tabiga yo'naltirilishi kerak. Operator ko'rinishi tekshirilmadi (parol yo'q).
- Telefonda: tekshirildi (`mob-light-staff.png`), kartalar bir ustun, tablar sig'adi; lekin gorizontal scroll bor-yo'qligi aniq emas.

## 12. Analitika `/analytics` — `desk-light-analytics.png`, `mob-light-analytics.png`
Fayl: `features/analytics/components/`, `analytics.css`.
- **Filtr qatori** (Bugun, 7 kun, Shu oy chiplari + 2 sana + select + «Yangilangan: 23.12.2026 15:52» + «Qayta hisoblash») **bitta qatorda 9 element**, sanalar brauzer standarti `12/01/2026` (AQSh formati, qolgan joylarda `23.12.2026`): format nomuvofiq; «Yangilangan» matni — texnik tafsilot.
- 4 ta KPI kartasi har birida **pastda 40 px bo'sh joy**: «Murojaatlar 5» kartasi 107 px, ichida faqat 2 qator; «Savdo summasi» boshqalardan farqli ikki qator.
- **«Xulosa va maslahat» kartasi ≈150 px, ichida «Maslahat yo'q»**: ortiqcha bo'sh karta; ma'lumot bo'lmasa umuman chiqmasligi kerak.
- «Voronka — hozir qaysi bosqichda» kartasi sarlavhasi tavsifli (F.1.5-2 ga zid, «hozir qaysi bosqichda» tushuntirish). «Mijozlar qayerdan keldi» ham savol shaklidagi sarlavha. Chap va o'ng kartalar balandligi turlicha va **yuqori chetlari tekislanmagan** (chap 416, o'ng 432).
- Voronka: «Avtomobil aniqlanmo…» **kesilgan nom** (…), ko'k chiziq faqat bitta bosqichda (100%), qolgan 7 qator «0 · 0%» — qora matn; ma'lumot kam bo'lganda grafik ma'nosiz.
- «Mijozlar qayerdan keldi»: har manbada 2 qatorli blok: nom, chiziq (och ko'k, deyarli ko'rinmaydi, 1-qatorda deyarli to'liq, 2-qatorda 65%), «sotildi 0 · 0% · 600 000 so'm» juda mayda va kulrang.
- Pastki «Xodimlar» jadvali karta ichida sahifa pastidan **kesilgan** (`desk-light-analytics.png` y=895): sahifa oxirida padding yo'q.
- Telefonda: filtr 5 qator (`mob-light-analytics.png`): chiplar + sanalar ikki qatorda «—» bilan, select, «Yangilangan» matni, tugma — birinchi KPI 465 px dan keyin; KPI har biri bir ustunda; sanalar AQSh formati.

## 13. Sozlamalar `/settings` va ichki sahifalar — `desk-light-settings.png`, `desk-light-settings_company.png`, `desk-light-settings_pipeline.png`, `desk-light-settings_users.png`, `desk-light-settings_channels_telegram.png`, `desk-dark-settings_company.png`, `mob-light-settings.png`, `mob-light-settings_company.png`
Fayl: `features/settings/components/SettingsLayout.tsx`, `SettingsCard.tsx`, `SettingsForm.tsx`, `SectionLinks.tsx`, `settings.css`, `pages/`.
- **Ikki ustunli maket**: chap 260 px ichki menyu + chap 232 px asosiy menyu = ekranning 34% i. Ichki menyu **karta ichida** (ramka + soya) + qidiruv + 3 guruh + 22 band, hech qaysi guruh yig'ilmaydi; pastga 880 px dan chiqib ketadi (yuqori «Kanallar va AI» 10 band, ostida yana 6 band ko'rinmaydi).
- Ichki menyuda **13 ta bandda bir xil «⚙» ikonka** (Avtoxabarlar, Eslatma va smena, Mobil do'kon, Davomat, Oylik stavkalari, Telegram, WhatsApp, Instagram, Messenger, SMS…): ikonka ma'no bermaydi, faqat shovqin (`sectionIcons.ts`, `settings/sections.ts`). Kanal bandlariga brend ikonkalari yoki ikonkasiz.
- «SAVDO» (menyu guruhi ismi) asosiy menyu bilan to'qnashadi; guruh sonlari («7», «5», «10») ma'nosiz.
- **Kompaniya**: har blok (Asosiy, Vaqt, Savdo bo'limlari, Til va valyuta) **alohida karta + ikonka + sarlavha + ajratgich chiziq** = 4 ta karta, ichida 1–3 maydon; sahifa 740 px balandlikda 11 maydon uchun. Bloklarni 2 ustunli bitta forma kartasiga birlashtirish mumkin. Maydon chegarasi (qora-kulrang) kuchli, lekin ichki matn «CRM»; «Logotip havolasi» bo'sh.
- **Pastki «Bekor qilish / Saqlash» paneli doim ko'rinadi** (o'zgarish bo'lmasa ham, soya bilan «suzuvchi» karta, `desk-light-settings_pipeline.png`, `…_company.png`): ikkala tugma o'chirilgan; o'zgarish bo'lganda chiqishi kerak (dizayn-tizimi §1.4). Oq fon kartaning o'zi yarim sahifa kenglikda bo'sh.
- **Voronka bosqichlari**: «Dona bo'limi» ko'k belgisi + «Qaysi savdo uchun: [Dona | Optom]» segmenti **tepada alohida qatorda o'ngda** (kontentni 50 px suradi, boshqa sahifalarda yo'q). Jadval-forma ichida **har qatorda 3 ta maydon + 2 strelka + o'chirish = 7 boshqaruv**, 51 px qator, ko'p chegara. «Sotildi / Olmadi» qatorlari kulrang + «O'zgartirilmaydi» pill (qulf + yozuv ikki marta).
- **Xodimlar va loginlar**: «Yangi xodim» tugmasi alohida qatorda yuqorida (karta tashqarisida), «Xodimlar ro'yxati 3» karta sarlavhasi (sahifa nomi bilan takror), 3 ta filtr (qidiruv + 2 select) karta ichida; jadval yaxshi, lekin amal ikonkalari 3 ta (qalam, kompyuter-qulf, axlat) mayda va tooltipsiz. Sahifa nomi «Sozlamalar › Xodimlar va loginlar» (breadcrumb) va karta «Xodimlar ro'yxati» — 3 ta takror nom.
- **Telegram**: ichma-ich 3 karta; «Bot» kartasida «● Ulanmagan» holati o'ngda juda mayda; «Ulash» tugmasi o'chirilgan kulrang holatda **maydon ostida 16 px siljigan** (chapdan 16 px chetga chiqqan — forma maydoni chegarasi bilan tekislanmagan: tugma x=559, maydon x=543); «Saqlash» ham shunday. «Ulangan akkauntlar» jadvali bo'sh bo'lsa ham sarlavhalar (Akkaunt, Faol, Javob huquqi, Bo'lim, Asosiy, Faol) 6 ustun, «Faol» **ikki marta**. «Akkaunt yo'q» chapga tekis bo'sh holat.
- Qorong'i tema: shu sahifalar yaxshi o'qiladi, lekin kiritish maydoni chegarasi xira (`desk-dark-settings_company.png`), kontrast ~2:1 (WCAG 1.4.11 ga zid).
- **Telefonda**: sozlamalar ro'yxati — alohida to'liq ekran sahifa (yaxshi), ammo **bo'lim ichida yuqori panelda «Kompaniya» + ostida orqaga tugma + ostida «Kompaniya» ochiluvchi blok = nomi 3 marta** (`mob-light-settings_company.png`). Orqaga tugmasi sahifaning o'zida alohida qatorda (60 px bo'sh joy). Sozlamalar ro'yxati bandlari 44 px balandlikda — yaxshi, lekin birinchi ekranda faqat 11 band.
- Forma yorliq-maydon masofasi telefonda yaxshi, lekin vaqt maydonlari AQSh formatida «09:00 AM / 08:00 PM» (o'zbek foydalanuvchiga 24 soatli format kerak).

## 14. Kirish `/login` — `desk-light-login.png`, `mob-light-login.png`
Fayl: `features/auth/` (`LoginPage.tsx`, `auth.css`, `app/layout/AuthLayout.tsx`).
- Kompyuter: **chap yarmi to'q ko'k, olti burchakli naqshli «shablon» fon + dumaloq chiziqlar** (`auth.css:75`, `.login-page__pattern`) — eng «shablon admin» ko'rinishdagi element; logo «CRM» oq plitkada va pastida yana «CRM» kichik yozuvi (takror); chap panelda boshqa hech narsa (shior, rasm) yo'q.
- Forma o'ng yarimning markazida, lekin **vertikal markazdan pastroq** (y≈575 / 900), sarlavha «Tizimga kirish» juda katta; forma kengligi 380 px, uz/ru va tema tugmalari o'ng yuqori burchakda mayda (≈24 px).
- Maydon chegarasi kulrang, «masalan, jasur.karimov» placeholder (misol shaxs ismi — kompaniyaga xos emas, lekin shablon uchun ortiqcha).
- Telefonda: logo **faqat matn «CRM»**, plitkasiz, formaning chap chetidan 20 px ichkarida (maydonlar chetidan siljigan: x=60 va x=40); tepada ≈260 px bo'sh joy; forma markazlashmagan, pastda 450 px bo'sh; «UZ/RU» tugmasi va tema tugmasi 32 px (kichik bosish maydoni). Avtofokus tufayli «Login» maydoni ko'k halqali (yaxshi emas telefonda: klaviatura darhol chiqadi).

---

## Dizayn-tizimi / F.1.5 ga zid joylar (qisqacha)
- F.1.5-1 (sahifa ichida takror sarlavha, amal tugmasi tablar bilan bir qatorda): **Vazifalar, Mijozlar, To'lovlar, Tovar bazasi, Xodimlar ro'yxati** (alohida qator); **Mijozlar «Hamma mijozlar 5»**, **Suhbatlar «Suhbatlar»**, **Sozlamalar «Xodimlar ro'yxati»**, **mobil «Kompaniya» ×3**.
- F.1.5-2 (tavsif/yo'riq): «summa hali yo'q» (Savdo ustunlari), «Qidiruv yoki filtr shartlarini o'zgartiring.» (To'lovlar), «Namuna ma'lumot» (Tovar bazasi), «Voronka — hozir qaysi bosqichda» (Analitika), «Yangilangan: …» (Analitika).
- Dizayn-tizimi §4 komponentlari (`PageHeader`, bitta `PageTabs`, bitta `FilterBar`, `Segmented`, `SaveBar`) kodda yo'q yoki qo'llanmagan; `ui/PageTabs.tsx`, `ui/FilterBar.tsx`, `ui/Segmented.tsx` fayllari mavjud, lekin sahifalarda har biri o'z nusxasini ishlatadi (3 xil tab, 5 xil filtr qatori).

## Eng muhim 15 ta muammo (ustuvorlik bo'yicha)

1. **Telefonda chat yozish paneli pastki tab panel orqasida kesilgan** (Suhbatlar, mijoz kartasi): xabar yuborib bo'lmaydi. `conversations.css`, `chat/*.css`, `tabbar.css`. `mob-light-inbox_open.png`, `mob-light-client.png`.
2. **Telefonda jadvallar o'ngga kesiladi, scroll belgisi yo'q** (Buyurtmalar: Summa/To'lov/Holat ko'rinmaydi): jadval → qator-kartochka. `OrdersTable.tsx`, `ClientsTable.tsx`. `mob-light-orders.png`.
3. **Telefonda birinchi ekranda ma'lumot yo'q**: filtr kartalari 230–400 px (Mijozlar, To'lovlar, Tovar, Analitika, Vazifalar), 3 qatorga sinadigan tablar, KPI bir ustunda. «Filtr» tugmasi + pastdan ochiladigan panel, tablar gorizontal aylanadi, KPI 2 ustun. `mob-light-clients.png`, `mob-light-payments.png`, `mob-light-products.png`, `mob-light-home.png`.
4. **Tab uslubi 4–5 xil** (Savdo ikonkali line, Mijozlar pill-ramka, Xodimlar ingichka qora chiziq, Buyurtmalar line+badge, Vazifalar line+badge): bitta `PageTabs`. `ui/PageTabs.tsx`, `ui/Tabs.tsx`, `deals.css`, `tasks.css`, `clients.css`, `orders.css`, `staff.css`.
5. **Amal tugmasi tablar bilan bir qatorda emas**: Vazifalar, Mijozlar, To'lovlar, Tovar bazasi, Sozlamalar/Xodimlar (alohida 48 px qator); Buyurtmalarda tab chizig'idan siljigan. Bitta `PageHeader` qatori. `TasksPage`, `ClientsPage.tsx`, `PaymentsPage.tsx`, `OrdersPage.tsx`.
6. **Filtr qatori har sahifada boshqacha va kartada**: «Filtr» yorlig'i, ajratgich, ikki nuqtali yorliqlar, lupa maydondan tashqarida (Buyurtmalar), 3 qatorli (To'lovlar). Bitta kartasiz `FilterBar`. `ui/FilterBar.tsx`, `BoardToolbar.tsx`, `payments.css`, `orders.css`.
7. **Karta ichida karta, ortiqcha ramkalar**: har blok ramka + radius + ikonka qutisi (Vazifalar 3 katta karta, Mijoz kartasi KPI, Kompaniya 4 forma kartasi, Analitika, Telegram). Sahifa fonida bitta asosiy sirt; qolganlari chegarasiz. `ui/Card.tsx`, `settings.css`, `tasks.css`, `card.css`.
8. **Takror sarlavha/ma'lumot (F.1.5-1)**: «Hamma mijozlar 5» + «Hammasi 5» tabi, «Suhbatlar» ro'yxat sarlavhasi, «Xodimlar ro'yxati 3», «Jarayonda 2» tab+chip, mobil «Kompaniya» ×3, yuqori «+ Buyurtma» va «Yangi buyurtma». Olib tashlash.
9. **Vazifalar: bo'sh bo'limlar katta kartalarda** (126 px, «Vazifa yo'q»), rangli chap chiziq radiusda sinadi. Bo'sh bo'lim = bitta qator. `tasks.css`.
10. **Savdo doskasi kartochkalari zich emas va shovqinli**: har kartada sariq «Vazifa yo'q», ajratgich chiziq, alohida «№» qatori; ustun tepasida 3 px chiziq + nuqta; «summa hali yo'q». Kartochka ≈72 px, sariq belgi faqat hover/fokusda. `DealCardView.tsx`, `board.css`.
11. **Ish stoli**: 5+3 notekis KPI, «0» lar, «Chekni topish / Tizim holati» pill-tugmalar, tizim holati yuqori paneldagi «⚠ 4» bilan takror, ikki ustun yuqori chegarasi tekislanmagan, jadval atrofida uch qavat chegara. `DashboardPage.tsx`, `dashboard.css`.
12. **Sozlamalar**: doim ko'rinadigan o'chirilgan «Bekor qilish/Saqlash» paneli; 13 ta bir xil «⚙» ikonka; ichki menyu karta ichida va ekranning 34% i; tugma maydonga nisbatan 16 px siljigan (Telegram). `SettingsForm.tsx`, `sectionIcons.ts`, `SettingsLayout.tsx`, `settings.css`.
13. **Tovar bazasi va Analitika KPI kartalari** katta, ierarxiya buzilgan (son jadvaldan 2 baravar katta), bo'sh «Xulosa va maslahat» kartasi, sozlama ma'lumoti (dollar kursi) sahifada, AQSh sana/soat formati (`12/01/2026`, `09:00 AM`). `features/products/`, `analytics/components/`.
14. **Suhbat chat dizayni**: sariq punktir izoh pufakchalari + katta harfli sarlavha + ichida ism, «Mijoz haqida» sarlavhasi kesilgan, 3 alohida karta, yozish panelida 5 element 4 xil uslubda, filtr chiplari 22 px. `chat/*.css`, `conversations.css`, `ClientAside.tsx`.
15. **Login «shablon» ko'rinishi**: olti burchakli naqsh + dumaloq chiziqlar chap panelda, takror «CRM», telefonda logo plitkasiz va forma chetdan siljigan; forma vertikal markazda emas. `auth.css:75`, `AuthLayout.tsx`, `LoginPage.tsx`.

Qo'shimcha kichik: yuqori panel balandligi sahifaga qarab sakraydi (breadcrumb), telefonda qo'ng'iroq tugmasi boshqalardan farqli, «Mijoz kartasi» tablari ikki qatorga sinadi, ikonka tugmalar (soat/qalam/axlat) 16 px va tooltipsiz, kiritish maydoni chegarasi qorong'i temada 2:1, `/staff/payroll` admin uchun «Ruxsat yo'q» sahifasi.
