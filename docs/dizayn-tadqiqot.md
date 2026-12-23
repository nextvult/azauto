# Dizayn tadqiqoti: haqiqiy CRM'lar qanday qiladi va biz nima olamiz

> Holat: **1-tahrir, 23.12.2026.** Muallif: «Tadqiqotchi» agenti. Kod o'zgartirilmagan.
> Asos: `docs/dizayn-tizimi.md` (B0–B2 qilingan), TZ F.1.5, F.12.6, F.14.4, F.16.23 va B2 dan keyingi skrinshotlar
> (`scratchpad/dizayn-b2/after-*`, `m_deals.png`, `m_more.png`).
> Bu hujjat dizayn tizimini **almashtirmaydi**: u qaysi qarorlar bozor amaliyoti bilan tasdiqlanganini, qaysilarini
> o'zgartirish kerakligini va har sahifada aniq nima qilish kerakligini yozadi. Zid joylar §10 da.

## 0. Qanday o'rganildi va ishonchlilik

O'rganilgan mahsulotlar: Pipedrive, HubSpot, Attio, Kommo (amoCRM), Bitrix24, Close, folk, Intercom (inbox etaloni), Linear (sifat etaloni);
platforma qoidalari: Apple HIG (tab bar), Material 3 (navigation bar), NN/g (bottom sheet).

Belgilar:
- **[M]** — rasmiy hujjat yoki changelog'dan olingan fakt (havola bilan).
- **[K]** — mahsulotdagi keng tarqalgan, ko'pchilikka ma'lum ko'rinish; rasmiy hujjat topilmagan (piksel qiymatlari taxminiy, aynan nusxa emas).
- **Qoida** — biz uchun qaror. Hamma o'lchamlar `dizayn-tizimi.md` tokenlariga tayanadi.

Asosiy manbalar:
- Pipedrive: [deal kartochkasini sozlash](https://support.pipedrive.com/en/article/deal-card-customization-sorting), [kartochkadagi rangli faollik belgilari va tartib](https://support.pipedrive.com/en/article/how-are-deals-ordered-in-the-pipeline-view), [«rotting» (qotib qolgan bitim)](https://support.pipedrive.com/en/article/the-rotting-feature), [bosqich summasi](https://support.pipedrive.com/en/article/how-can-i-see-the-total-value-of-my-deals-by-stage-or-pipeline), [faollik sanog'i](https://support.pipedrive.com/en/article/what-is-the-red-number-on-the-activities-icon), [mobil «Focus» ko'rinishi](https://support.pipedrive.com/article/focus-view-in-the-mobile-app)
- HubSpot: [yozuv sahifasi maketi](https://knowledge.hubspot.com/records/understand-the-default-record-layout)
- Attio: [yozuv sahifasi qayta dizayni (2026 changelog)](https://attio.com/changelog/2026/record-page-redesign), [kanban ko'rinishlari](https://attio.com/help/reference/managing-your-data/views/create-and-manage-kanban-views), [ko'rinishlar, filtr va saralash](https://attio.com/help/reference/managing-your-data/views/filter-and-sort-views)
- Kommo: [interfeys](https://support.kommo.com/docs/kommo-interface), [chat inbox](https://support.kommo.com/docs/chat-inbox-overview)
- Bitrix24: [kanban kartochka maydonlari va faollik sanog'i](https://helpdesk.bitrix24.com/open/18354186)
- Close: [Inbox](https://help.close.com/docs/inbox), [klaviatura yorliqlari](https://help.close.com/docs/keyboard-shortcuts)
- Intercom: [Inbox tushuntirmasi](https://www.intercom.com/help/en/articles/6258745-the-inbox-explained)
- Linear: [How we redesigned the Linear UI](https://linear.app/now/how-we-redesigned-the-linear-ui), [tokenlar tahlili (uchinchi tomon)](https://www.buildmvpfast.com/blog/linear-aesthetic-tokens-density-keyboard-first-ux-2026)
- Platforma: [Apple HIG — Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars), [NN/g — Bottom sheets](https://www.nngroup.com/articles/bottom-sheet/), [KPI kartalar — NHS playbook](https://nhsbsa.github.io/nhsbsa-digital-playbook/data/data-visualisation/kpi-cards)

---

## 1. Umumiy xulosa: yaxshi CRM'larni «shablon»dan nima ajratadi

1. **Bitta sirt, kam ramka.** Linear va Attio'da chuqurlik soya bilan emas, fon yorqinligi pog'onalari bilan beriladi [M: Linear]; urg'u rangi faqat asosiy tugma, fokus va tanlangan holatda [K: Linear]. Shablon CRM'larda har blok — alohida oq karta + soya. **Bizda hozir ham** filtr qatori, jadval, «Hamma mijozlar» bloki, sozlama ro'yxati — har biri alohida karta (skrinshot `after-desk-light_clients.png`, `after-desk-light_settings.png`).
2. **Ma'lumot zich, lekin ierarxiya aniq.** Linear: asosiy matn 13 px, qator 32–36 px, 4 px setka [K]. Ierarxiya o'lcham + og'irlik + kulrang darajasi bilan, rang bilan emas.
3. **Signal faqat istisnoda.** Pipedrive kartochkada bitta rangli belgi: qizil — muddati o'tgan, yashil — bugun, sariq ⚠ — faollik yo'q, kulrang — kelajakda [M]. Ya'ni **har kartochkada bitta** holat belgisi, va u tartibni ham belgilaydi (qizillar tepada). Ko'p belgili kartochka — shovqin.
4. **Sahifa nomi bir joyda, amallar bitta qatorda.** Attio 2026 qayta dizaynida nom, asosiy ma'lumot va asosiy amallar **yuqori chapda bitta joyga** yig'ildi: «amal uchun ekranni qidirmaslik» [M]. Bu bizning F.1.5 bilan mos.
5. **Yon panel — xususiyatlar, markaz — faoliyat.** HubSpot: sarlavha + markazda tablar (Overview / Activities) + o'ngda bog'liq yozuvlar kartalari [M]. Attio: xususiyatlar paneli **chapga** ko'chirildi, «birinchi ko'rinadigan narsa — atributlar» [M]. Kommo: chapda mijoz maydonlari, o'ngda lenta + pastda yozish maydoni [M].
6. **Avtomatik shovqin yig'iladi.** Attio timeline'da avtomatika hodisalari sukut bo'yicha yig'ilgan [M]. HubSpot timeline tepasida tez filtrlar (Email, Eslatma…) va boshqa faoliyatlar qisqartirilgan holatda [M].
7. **Saqlangan ko'rinish — asosiy navigatsiya.** Attio va Kommo'da filtrlar ko'rinish bilan saqlanadi [M]; Pipedrive'da kartochka tarkibi xodim va voronka bo'yicha sozlanadi [M]. Bizda manbada yo'q — qo'shmaymiz, lekin tablar (Hammasi/Xarid qilganlar…) aynan shu vazifani bajaradi, demak ular «saqlangan ko'rinish» kabi ko'rinishi kerak (pill guruh emas, oddiy tab).
8. **Telefon — alohida mahsulot, kichraytirilgan veb emas.** Pipedrive mobil ilovasi «Focus» ekranidan ochiladi: muddati o'tganlar + bugungi ishlar [M]. HubSpot mobil: pastki nav + «More» overflow [K, eski maqola]. Apple: 3–5 tab, tab — navigatsiya, amal emas; badge kam ishlatiladi [K: HIG].

---

## 2. Kanban doska

### Ular nima qiladi
- **Pipedrive** [M]: kartochka sukut bo'yicha — nom, kontakt/tashkilot, summa, yorliq, egasi; qo'shimcha maks. 7 maydon. O'ngda bitta faollik belgisi (qizil/yashil/sariq ⚠/kulrang). Tartib — keyingi faollik ustuvorligi bo'yicha (qizillar tepada). Qotib qolgan bitim («rotting») — kartochka qizil tusda; kunlar soni har bosqichga alohida. Bosqich summasi — nom ustiga olib borganda (hover) yoki pastki xulosa qutisida.
- **Attio** [M]: kartochkada tanlangan atributlar, bo'shlari yashiriladi («Hide empty attributes»); hover'da «Edit / Preview», kartochka pastida «Create task / note / comment». Yig'ilgan ustun — faqat rang, nom, son. Hisob (summa) ustun **pastida**, ixtiyoriy.
- **Bitrix24** [M]: kartochkada faollik sanog'i; muddati o'tgan yoki 15 daqiqadan kam qolgan rejalashtirilgan ishda «yonadi», kiruvchi so'rov — yashil sanoq.
- **Kommo** [K]: ustun sarlavhasida bosqich nomi, ostida «N ta bitim: X so'm»; kartochkada nom, summa, mijoz, oxirgi xabar va o'ng tepada vaqt; javob kutayotgan chatda belgi.
- **Linear board** [K]: ustunlar fonsiz, sarlavha 1 qator (ikonka + nom + son + «+»), kartochka 1 px chegara, hover'da faqat chegara kuchayadi.

### Biz uchun qoida
| Element | Qoida |
|---|---|
| Ustun | 280 px; fon `--surface-2`, **tepadagi rangli chiziq yo'q** (hozir hali bor — skrinshot), radius 8, padding 8, kartochkalar orasi 6 |
| Sarlavha | **bitta qator, 36 px**: 8 px rang nuqta · nom 13/600 · son `--text-3` 12 px (badge emas, oddiy raqam) · o'ngda summa 12 px `tabular-nums` `--text-2`. Summa 0 bo'lsa — hech narsa. Ikki qatorli sarlavha (hozirgi 64 px) olib tashlanadi |
| Kartochka balandligi | 2 qator ≈ 56 px, 3 qator ≈ 72 px. Ajratgich chiziq va alohida «№5» qatori yo'q |
| 1-qator | mijoz ismi 13/600 (kesiladi) · o'ngda **bitta** holat belgisi (quyida) |
| 2-qator | oxirgi kiruvchi xabar 12 px `--text-2`, 1 qator (bo'lmasa qator yo'q) |
| 3-qator (meta) | 11–12 px `--text-3`: kanal ikonkasi 14 px + vaqt · summa `tabular-nums` (bo'lsa) · o'ng chekkada `№5` |
| Holat belgisi (bitta, ustuvorlik tartibida) | muddati o'tgan vazifa → qizil `⏰ 13:52` (`danger` soft); bugungi → `⏰ 14:30` neytral; vazifa yo'q → **faqat 14 px sariq ⚠ ikonka** (`title`="Vazifa yo'q"), pill emas. Manba (02, 2.2) «⚠ Vazifa yo'q» ni talab qiladi, Pipedrive ham xuddi shu sariq ⚠ ni ishlatadi — shuning uchun olib tashlanmaydi, faqat kichrayadi |
| «Javob kerak» | ism oldida 8 px `--color-attention` nuqta (manba 2.2). Bu kartochkadagi yagona qizil element bo'lishi kerak, qizil vaqt bilan birga bo'lsa ham |
| Hover | chegara `--border-strong`, o'ng tepada «⋯»; tez amal «+ Vazifa» hover'da (Attio uslubi) |
| Bo'sh ustun | hech qanday matn yo'q (hozir «Murojaat yo'q» bor). Sudrashda ustun `--accent-soft` + punktir |
| Sudrash | kartochka `--shadow-pop`, burilishsiz; qabul qiluvchi ustun yoritiladi |
| Eski (30+ kun) | ustun pastida 32 px yig'ilgan qator «Eski · 12», ghost (manba 2.2) |
| Filtr qatori | kartasiz (hozir oq karta ichida, «Filtr» yorlig'i bilan) — `FilterBar` |

---

## 3. Suhbatlar (inbox)

### Ular nima qiladi
- **Kommo** [M]: hamma kanal bitta inbox'da; saralash — eng yangi, eng uzoq kutayotgan, yulduzli; filtr — kanal, mas'ul, o'qilmagan, bosqich. Chat yonida lid ma'lumotlari: mas'ulni almashtirish, bosqichni ko'chirish, teg, tovar. Yozish maydonida kanal tanlash, ichki izoh, vazifa. WhatsApp'da 24 soatlik oyna qolgan vaqti ikonkada.
- **Intercom** [M]: qator tanlanganda o'ngda ko'rinish (preview); bulk amallar paneli (tayinlash, kechiktirish, yopish); `A` — tayinlash. 
- **Close** [M]: Inbox — bajariladigan ishlar ro'yxati (kiruvchi SMS, vazifalar), «Done» ga o'tadi; har elementdan to'g'ridan qo'ng'iroq/xat.
- **Umumiy naqsh** [K: Intercom, Front, Telegram, WhatsApp Business]: qator 2 satr — chapda avatar 32–40 px va **avatar burchagida kanal belgisi**; 1-satr: ism (o'qilmagan — qalin) + o'ngda vaqt; 2-satr: oxirgi xabar oldindan ko'rinishi (o'zimizniki bo'lsa «Siz: ») + o'ngda o'qilmaganlar soni (to'ldirilgan doira). Tanlangan qator — och urg'u fon. Bo'sh o'ng panel — bo'sh sirt yoki juda xira ikonka.

### Biz uchun qoida
| Element | Qoida |
|---|---|
| Maket | `340px | 1fr | 320px`, panellar orasi 1 px chiziq, **bitta sirt** (hozir ikki alohida karta, 12 px bo'shliq bilan) |
| Ro'yxat tepasi | «Suhbatlar» sarlavhasi + ikonka **o'chiriladi** (yuqori panelda bor, F.1.5). Tepada: qidiruv (to'liq kenglik, 32 px) + filtr ikonka tugma; ostida `Segmented` «Hammasi · Yangi · Javobsiz · Meniki» + ☆ (hozirgi alohida pill'lar o'rniga) |
| Qator | 64 px: avatar 36 px + kanal belgisi 14 px o'ng pastda (Telegram/Instagram/WhatsApp rangli brend ikonkasi — bu ruxsat etilgan yagona «begona» rang). 1-satr: ism 13 px (o'qilmagan → 600, aks holda 500) + vaqt 11 px `--text-3` (o'qilmaganda `--accent-text`). 2-satr: preview 12 px `--text-3` + o'ngda o'qilmagan sanoq (18 px doira, `--accent` to'ldirilgan, oq raqam) **yoki** mas'ul avatar 16 px |
| Javobsiz kutish | 15 daqiqadan oshsa vaqt `--warning`; 1 soatdan oshsa `--danger` (Kommo «eng uzoq kutayotgan» g'oyasi, bizda saralash yo'q — rang bilan) |
| Tanlangan | `--accent-soft`, chap 2 px `--accent` |
| Bo'sh o'ng panel | matnsiz bo'sh sirt («Suhbatni tanlang» olib tashlanadi, F.1.5) |
| Chat sarlavhasi | 52 px: avatar 32 + ism 14/600 + 2-satr 12 px `--text-3` (bosqich nuqtasi + bosqich nomi · mas'ul). O'ngda: bosqich select, mas'ul, «⋯» (Spam, yopish). «ⓘ» faqat panel yashirin bo'lganda |
| O'ng panel (mijoz) | Kommo/HubSpot naqshi: tepada ism + telefon (nusxa tugmasi), keyin `dl` 2 ustun (yorliq 12 px `--text-3`, qiymat 13 px): bosqich, summa, mas'ul, manba, mashina; keyin «Keyingi qadam» (vazifa) bloki; keyin «Xaridlar» qisqa. Har blok sarlavhasi 12/600, orasi 20 px, **kartasiz** |
| Pufakchalar | dizayn-tizimi §4.23 to'g'ri; ichki izoh — sariq fon, chap 2 px chiziq |
| Yozish maydoni | pastda yopishqoq; chapda kanal tanlovi (agar bir nechta), biriktirish, `/` shablon; o'ngda «Yuborish». Izoh rejimi tanlanganda maydon foni `--color-note-bg` (Intercom/Front naqshi: rejim fon bilan ko'rinadi, yozuvsiz) |

---

## 4. Mijoz kartasi (deal/kontakt)

### Ular nima qiladi
- **HubSpot** [M]: sarlavhada 5 tagacha xususiyat, 2 ta tez faollik tugmasi + «+», «Actions» menyusi (birlashtirish, o'chirish); markazda tablar (Overview, Activities…); timeline tepasida tez filtrlar va qidiruv; o'ng panelda bog'liq yozuvlar kartalari (ro'yxat yoki chip ko'rinishida).
- **Attio 2026** [M]: atributlar paneli **chapda**, kengligi sudrab o'zgaradi; nom + asosiy ma'lumot + amallar **yuqori chapda**; atributlarni nomi bo'yicha qidirish; avtomatika hodisalari yig'ilgan.
- **Pipedrive** [K]: chapda xususiyatlar bloklari, o'ngda tepada bosqich chizig'i (bosqichlar ketma-ket, joriysi rangli, bosilsa o'tadi) va «Won/Lost» tugmalari, ostida faoliyat yozish tablari (Eslatma, Faollik, Qo'ng'iroq…) va tarix.
- **Kommo** [M]: chapda maydonlar, o'ngda lenta (xabar, vazifa, eslatma bitta oqimda), pastda yozish maydoni.

### Biz uchun qoida
| Element | Qoida |
|---|---|
| Maket | `320px | 1fr` (chap: ma'lumot, o'ng: chat/lenta). Attio va Kommo bir xil yo'nalishda — bizning hozirgi yo'nalish to'g'ri |
| Sarlavha (chap panel tepasi) | ism 16/600, ostida telefon 13 px + nusxa ikonka; o'ngda «⋯». Ikkinchi qatorda **bosqich chizig'i**: bosqichlar segmentlar ko'rinishida (har biri 6 px balandlik, orasi 2 px, joriy va o'tganlar bosqich rangida, keyingilari `--surface-3`), ostida joriy bosqich nomi select sifatida. Pipedrive naqshi, bosqich holati bir qarashda |
| Asosiy maydonlar | `Field layout=inline` (yorliq 104 px chapda, `--text-3`), qator 32 px, hover'da fon `--surface-2` va joyida tahrirlash (Attio). Bo'sh qiymat — «—» `--text-3`, bosilsa maydon ochiladi; «Telefon» uchun bo'sh 60 px ramka yo'q |
| Raqamlar | «Xaridlar soni / summasi / oxirgi xarid» — bitta qator 3 ustun: qiymat 15/600 `tabular-nums`, ostida yorliq 11 px |
| Keyingi qadam | maydonlar ustida alohida 1 qator: ⏰ sana + vazifa matni + «✓» va «Ko'chirish» ghost (manba 03, 4-band). Vazifa yo'q bo'lsa — «+ Vazifa» ghost tugma (doimiy tushuntirish matnisiz) |
| Tablar | `Tabs size=sm` 32 px, gorizontal aylanadi, sinmaydi; tablar soni 6 dan oshsa oxirgilari «⋯» ga |
| Lenta | xabar, izoh, vazifa, bosqich o'zgarishi — bitta oqim. Tizim hodisalari («Savdo bosqichi: A → B») 12 px `--text-3` bitta qator, ikonka 14 px, pufakchasiz; ketma-ket 3+ tizim hodisasi «N ta o'zgarish» bilan yig'iladi (Attio) |

---

## 5. Jadval ro'yxatlari (mijozlar, buyurtmalar, to'lovlar, xodimlar)

### Ular nima qiladi
- **Attio / folk / Linear** [K, Attio M]: jadval sahifa fonida, tashqi karta yo'q yoki juda yengil; sarlavha 12 px kulrang, fonsiz; qator 36–40 px; vertikal chiziqlar yo'q; birinchi ustun yopishqoq. Filtrlar — «Filter» tugmasi ortida, qo'llanganlari jadval ustida chip ko'rinishida (`Holat: Faol ×`). Ko'rinishlar (views) — jadval ustida tablar/dropdown, filtrlar ko'rinish bilan saqlanadi [M].
- **Pipedrive** [M]: ro'yxat ko'rinishida jami summa va son xulosa qutisida; filtr qo'llansa jami ham o'zgaradi.
- **Intercom** [M]: belgilash katakchalari tanlansa — bulk amallar paneli chiqadi (tayinlash, teg, yopish).

### Biz uchun qoida
| Element | Qoida |
|---|---|
| Sirt | jadval — yagona karta (1 px `--border`, radius 8). Uning ustida **boshqa karta yo'q**: «Hamma mijozlar 5» bloki o'chiriladi (son tabda bor) |
| Tablar | `PageTabs` (chiziq ostida), pill guruh emas. Son — tab nomidan keyin 12 px `--text-3` raqam; 0 bo'lsa ham ko'rinadi, lekin xira |
| Filtr | `FilterBar` kartasiz: qidiruv 320 px + 1–3 select + chiplar; qo'shimcha filtrlar «Filtr» tugmasi popover'ida, tugmada son badge |
| Sarlavha | 32 px, 12/500 `--text-3`, fonsiz, sticky |
| Qator | 44 px (ikki satrli birinchi ustun bilan 48), hover `--surface-2`, butun qator bosiladi |
| Birinchi ustun | avatar 28 + ism 13/500 + ostida 12 px `--text-3` (telefon). «ID 2» — ism yonida emas, 2-satrda telefon bilan `·` orqali yoki alohida ustunda |
| Raqam ustunlari | o'ngga, `tabular-nums`; «Xarid yo'q» o'rniga «—» (matn emas, chiziqcha; F.1.5 ruhida) |
| Bulk amallar | katakcha tanlansa jadval ustida (filtr qatori o'rnida) 40 px panel: «3 ta tanlandi · Mas'ul · Savatga · ✕». Doimiy «Savat», «Excel» tugmalari PageHeader'da `secondary`, telefonda «⋯» ichida |
| Pastki satr | «5 ta ko'rsatilmoqda, jami 5 ta» fonli satr o'chiriladi; faqat sahifalash bo'lsa — 40 px, fonsiz, o'ngda «← 1/4 →» |
| Jami (buyurtma/to'lov) | Pipedrive xulosasi kabi: FilterBar o'ng chekkasida «Jami: 12 · 4 500 000 so'm» 12 px `--text-2` (filtrga bog'liq) |

---

## 6. Ish stoli va analitika (dashboard)

### Ular nima qiladi
- **Pipedrive mobil «Focus»** [M]: birinchi blok — muddati o'tgan bitim va faolliklar, keyin bugun va keyingi hafta. Ya'ni «ish stoli» = **mening navbatim**, grafik emas.
- **KPI amaliyoti** [M: NHS playbook]: sahifada 4 tagacha KPI karta; asosiy qiymat eng katta shriftda, trend kichikroq, belgi + rang bilan; davr/filtr kartada emas, sahifa tepasida. 8–12 karta bir-biri bilan raqobatlashadi.
- **HubSpot/Pipedrive hisobotlari** [K]: bitta grafik — bitta savol; o'q chiziqlari xira, gridline 1 px; tushuntirish matni yo'q, faqat sarlavha.

### Biz uchun qoida
| Element | Qoida |
|---|---|
| Ish stoli tartibi | 1) «Bugun» ro'yxati: muddati o'tgan vazifalar (qizil son) + bugungilar + javobsiz suhbatlar — har biri `ListRow` 44 px, bosilsa o'sha joyga; 2) 4 ta KPI (bugungi murojaatlar, javobsizlar, sotuv summasi, konversiya); 3) grafiklar faqat admin uchun pastda |
| KPI karta | padding 16, yorliq 12/500 `--text-3`, qiymat 24/650, farq 12 px `↑ 12%` yashil/qizil; balandlik ≈ 88 px; maks. 4 ta bir qatorda |
| Davr | sahifa tepasida bitta `Segmented` «Bugun · 7 kun · Oy · Oraliq», hamma kartaga ta'sir qiladi |
| Grafik | sarlavha 13/600 bitta so'z («Voronka», «Manbalar»), tavsifsiz; ranglar `--color-chart-1…5`, birinchi — urg'u; gridline `--border`, o'q yozuvlari 11 px `--text-3`; legenda faqat 2+ seriya bo'lsa; tooltip `--shadow-pop` |
| Voronka | gorizontal barlar (bosqich nomi chapda 12 px, bar, o'ngda son va % `tabular-nums`) — dumaloq diagramma emas |
| Bo'sh | ma'lumot yo'q blok chizilmaydi (hozirgi 270 px «Maslahat yo'q» o'rniga) |

---

## 7. Sozlamalar

### Ular nima qiladi
- **Linear, Attio, HubSpot, Pipedrive** [K]: chapda 200–240 px guruhlangan ro'yxat (fon sahifa bilan bir, kartasiz), guruh sarlavhasi 11–12 px kulrang; o'ngda forma maks. ≈ 640–720 px, bo'limlar orasida chiziq yoki 32 px bo'shliq; har sozlama qatori: chapda nom (+ juda qisqa izoh Linear'da), o'ngda boshqaruv. Saqlash: Linear — darhol (toast'siz), HubSpot — pastda yopishqoq «Save / Cancel» faqat o'zgarish bo'lsa.

### Biz uchun qoida
| Element | Qoida |
|---|---|
| Chap ro'yxat | 220 px, **kartasiz** (hozir oq karta), fon `--bg`; guruh sarlavhasi 11/600 `--text-3` katta harf; guruh sonlari («7», «5», «10») olib tashlanadi — ma'lumot emas; band 32 px, joriy `--surface-3` fon, chapdagi ko'k chiziq yo'q |
| Ikonkalar | hammasi bir xil «⚙» bo'lgan bandlar — ikonka umuman olib tashlanadi (yoki har biriga ma'noli ikonka). Hozirgi aralash holat eng yomoni |
| Sarlavha | breadcrumb yuqori panelda bitta qatorda (hozir 2 qator). «Dona bo'limi» yorlig'i o'chiriladi; «Qaysi savdo uchun:» yorlig'i o'chiriladi, `Segmented` Dona/Optom PageHeader o'ngida |
| Forma | maks. 880 px; bo'lim sarlavhasi 13/600 ikonkasiz; jadvalli bo'limlarda (bosqichlar) qator 44 px, input'lar `sm` 28 px, tartiblash — chapda ⋮⋮ sudrash tutqichi (↑↓ tugmalar o'rniga, ular hover'da qoladi) |
| Saqlash | forma bo'limlari: pastki yopishqoq `SaveBar` **faqat o'zgarish bo'lganda** (hozir doim ko'rinadi, o'chiq tugmalar bilan); ro'yxat bo'limlari: darhol saqlanadi + toast |
| Bloklangan qatorlar | «O'zgartirilmaydi» pill o'rniga faqat 🔒 ikonka (`title` bilan) va `--text-2` matn |

---

## 8. Telefon

### Ular nima qiladi
- **Apple HIG** [K]: tab bar'da 3–5 band, har birida ikonka + qisqa yorliq; tab bar navigatsiya uchun, amal («+ Qo'shish») uchun emas; badge kam; tab bar yashirilmaydi (vaqtinchalik to'liq ekran holatlardan tashqari). Ko'p bo'lim — «More».
- **Material 3** [K]: navigation bar 80 dp (Expressive'da ixcham ≈ 64 dp), ikonka 24, tanlangan band ostida «pill» indikator, badge — son yoki nuqta.
- **HubSpot mobil** [K]: pastki nav + o'ng chekkada «More» overflow. **Pipedrive mobil** [M]: bosh ekran — «Focus» (muddati o'tganlar, bugun).
- **NN/g bottom sheet** [M]: aniq «✕» yopish tugmasi bo'lsin (tutqich yetarli emas), tizim «Orqaga» sheet'ni yopsin, sheet ustiga sheet qo'yilmasin, uzun/murakkab kontent uchun emas, sahifa o'rnini bosmasin.
- **Telegram/WhatsApp** [K]: chat ro'yxati to'liq kenglikda, qator 72 px, avatar 48–54; operatorlarimiz shu ko'rinishga o'rgangan.

### Biz uchun qoida
| Element | Qoida |
|---|---|
| Pastki tab panel (F.16.23) | balandlik 56 px + `safe-area-inset-bottom`; 5 band (4 bo'lim + «Yana»), ikonka 24 px, yorliq 11/500; tanlangan: ikonka `--accent`, ostida 56×28 px `--accent-soft` pill indikator (hozir faqat rang o'zgaradi); fon `--surface`, tepada 1 px `--border`. Badge — ikonka o'ng tepasida 16 px |
| «Yana» | hozir **markazdagi oyna** (skrinshot `m_more.png`) → **pastki varaq**: yuqori burchak 16 px, tutqich 4×36, tepada «Yana» 15/600 + «✕» (NN/g), bandlar 48 px, ikonka 20; xodim (avatar + ism + rol) va «Chiqish» shu varaq pastida. Sheet tab panel ustidan ochiladi, tab panel ko'rinib turadi |
| Yuqori panel | 52 px: nom 17/600; o'ngda faqat 2 ta 40 px ghost ikonka: qidiruv, qo'ng'iroq. «+» va avatar olib tashlanadi (avatar «Yana» ichida; «+» — FAB yoki sahifa amali). Qo'ng'iroq atrofidagi ramka olib tashlanadi |
| Sahifa amali | asosiy amal («Yangi murojaat», «Yangi mijoz») — **FAB** 56 px, o'ng pastda tab panel ustida 16 px, `--accent`, `--shadow-pop`, faqat ikonka + `aria-label`. Hozirgi 44 px to'liq tugma tablar qatorida joy olib, tablarni siqadi |
| Tablar | 44 px, gorizontal aylanadi, chiziq ostida; tugmalarsiz |
| Filtr | qidiruv to'liq kenglik 44 px + o'ngda «Filtr» ikonka tugma (son badge); select va chiplar pastki varaqda. Filtr kartasi yo'q. Birinchi ma'lumot ekran tepasidan ≤ 200 px |
| Doska | ustun `100vw − 32px`, scroll-snap; ustun sarlavhasi yopishqoq; tepada bosqichlar bo'yicha kichik indikator (nuqtalar yoki «2/6») — qaysi ustunda ekanligini ko'rsatadi; sudrash o'rniga kartochka «⋯» → «Bosqichni o'zgartirish» pastki varaq |
| Ro'yxat qatorlari | suhbat 72 px (avatar 44), mijoz/buyurtma qator-kartochka 64–72 px, ajratgich 1 px chiziq (karta emas) |
| Chat | tab panel chat ichida **yashiriladi** (yozish maydoni klaviatura ustida; Apple «vaqtinchalik to'liq ekran» istisnosi); tepada «←» bilan qaytish |
| Varaqlar | maks. 92dvh, bitta varaq (ustma-ust yo'q), «✕» doim, Orqaga tugmasi yopadi |

---

## 9. Umumiy: tipografiya, bo'shliq, rang, ikonka, chegara, qorong'i tema

| Mavzu | Ular | Biz uchun qoida |
|---|---|---|
| Shrift | Linear: Inter (sarlavhada Inter Display) [M]; asosiy 13 px [K]. Attio: Inter, 14 px [K, tasdiqlanmagan] | Inter Variable (B0 da qilingan). Shkala dizayn-tizimidagidek: 11/12/13/14/15/18/24. Yangi o'lcham qo'shilmaydi |
| Og'irlik | 400/500/600 | 3 ta og'irlik; 650 faqat KPI. Qalinlik bilan ajratiladigan narsa ekranda ≤ 20% |
| Raqamlar | hammasida `tabular-nums` jadval va summalarda | summa formati `600 000 so'm`: raqam `--text`, «so'm» `--text-3` (hozir to'g'ri) |
| Bo'shliq | 4 px setka [K: Linear] | dizayn-tizimi §3.4; bloklar orasi 12–16, bo'limlar 24 |
| Urg'u | Linear: urg'u faqat brend, fokus, asosiy tugma; tema generatori 3 kirish (fon, urg'u, kontrast), LCH [M] | bizda ham bitta `--color-accent` + OKLCH hosilalari (to'g'ri yo'l). Bir ekranda urg'u rangli elementlar ≤ 3 (asosiy tugma, joriy menyu, tanlangan tab) |
| Status ranglari | Pipedrive: qizil/yashil/sariq/kulrang — faqat faollik holati [M] | qizil = muddati o'tgan / javob kerak / xavfli amal; sariq = ogohlantirish (vazifa yo'q, uzoq kutish); yashil = sotildi/to'langan; ko'k = urg'u. Bosqich ranglari — faqat 8 px nuqta |
| Ikonkalar | chiziqli, 1.5 px, 16/20 px [K] | bitta to'plam, 16 px (telefonda 20–24), `--text-3`; matnli tugmada ikonka faqat ma'no qo'shsa. Bir xil ikonka (⚙) ko'p bandda takrorlanmaydi |
| Chegara va soya | Linear: chuqurlik fon pog'onasi bilan, soyasiz [K] | kartalar soyasiz; soya faqat suzuvchi qatlamlarda (menyu, popover, toast, FAB, sudralayotgan kartochka) |
| Qorong'i tema | Linear: matn va neytral ikonkalar yorug'da to'qroq, qorong'ida yorqinroq qilingan [M]; eng xira matn 3.6:1 — AA dan past [K] | dizayn-tizimidagi qiymatlar to'g'ri; `--text-3` 4.5:1 dan pastga tushmaydi (Linear xatosini takrorlamaslik); qorong'ida kartalar soya o'rniga `--border-strong` |

---

## 10. `docs/dizayn-tizimi.md` bilan zid joylar (o'zgartirilmadi, qaror loyiha egasida)

1. **§4.14 «Vazifa yo'q» belgisi yo'q** — manba (02, 2.2) «⚠ Vazifa yo'q» ni aniq talab qiladi, Pipedrive ham sariq ⚠ ishlatadi. Taklif: olib tashlamaslik, faqat 14 px ikonkaga kichraytirish (§2). CLAUDE.md «manbada qanday bo'lsa» qoidasiga ham shu mos.
2. **§6 «Menyu: ikonka paneli 56 px saqlanadi»** — F.16.23 (23.12) bilan eskirgan: telefonda pastki tab panel. §6 va §7.1 B4 dagi «chap panel 56 px» yangilanishi kerak.
3. **§4.13 ustun sarlavhasi 40 px + sanoq badge** — tadqiqot bitta qatorli 36 px sarlavhani va sanoqni oddiy kulrang raqam sifatida taklif qiladi (badge ko'p joyda takrorlanib shovqin beradi). Kichik farq.
4. **§4.10 Badge `attention` menyuda** — telefondagi tab panelda ham shu; mos. Lekin kanban sarlavhasidagi sanoqni badge emas, raqam qilish (3-band).
5. **§4.17 telefonda dialog → pastki varaq** — to'g'ri, lekin hozirgi «Yana» markaziy oyna sifatida qilingan; bu dizayn-tizimiga emas, koddagi og'ish.
6. **§6 PageHeader telefonda «asosiy amal ikonka + qisqa nom»** — tadqiqot FAB taklif qiladi (tablar qatorini bo'shatadi, bir qo'l bilan yetiladi). Qaror kerak.
7. **§4.19 telefonda yuqori panelda «+» va avatar** — tab panel kelgach ortiqcha: avatar «Yana» ichiga, «+» FAB ga.

---

## 11. Bizning sahifalar bo'yicha o'zgarishlar ro'yxati

Ustuvorlik: **P1** — eng ko'p ko'rinadigan, «shablon» taassurotini beradigan; **P2** — sifat; **P3** — sayqal.

### Doska (Savdo)
- P1: Filtr qatorini kartadan chiqarish, «Filtr» yorlig'i va vertikal ajratgichni o'chirish (`FilterBar`).
- P1: Ustun tepasidagi 3 px to'q chiziqni o'chirish; sarlavha bitta qator 36 px: nuqta · nom · son · summa (o'ngda). «summa hali yo'q» o'chiriladi.
- P1: Kartochka: ajratgich chiziq va alohida «№5» qatori yo'q; «Vazifa yo'q» pill → 14 px sariq ⚠ ikonka; 3 qatordan oshmaydi (≈ 56–72 px, hozir 106–130 px).
- P1: Bo'sh ustunda «Murojaat yo'q» matni o'chiriladi.
- P2: «Javob kerak» qizil nuqta ism oldida (manba 2.2) — mavjudligini tekshirish.
- P2: Hover'da «⋯» va «+ Vazifa»; doimiy «⋯» faqat telefonda.
- P3: Ustun pastida «Eski · N» yig'ilgan qator ko'rinishi.

### Suhbatlar (inbox)
- P1: Ro'yxat va chatni bitta sirtga birlashtirish (1 px ajratgich, kartalar va 12 px bo'shliq yo'q).
- P1: Ro'yxat tepasidagi «Suhbatlar» sarlavhasi + ikonkani o'chirish.
- P1: Pill'lar → `Segmented`; o'qilmagan sanoq doira, o'qilmagan ism 600.
- P1: «Suhbatni tanlang» matnini o'chirish.
- P2: Avatar 36 px + kanal brend belgisi 14 px; kutish vaqti rangi (15 daq → sariq, 1 soat → qizil).
- P2: Izoh rejimida yozish maydoni foni `--color-note-bg`.
- P3: Qatorga hover'da tez amallar (tayinlash, yulduz).

### Mijoz kartasi
- P1: Chap panel tepasida bosqich chizig'i (segmentlar) + bosqich select.
- P1: «Keyingi qadam» qatori maydonlar ustida; «+ Vazifa» ghost.
- P2: Maydonlar `inline` 32 px, joyida tahrirlash, bo'sh qiymat «—».
- P2: Xaridlar 3 ta mini-karta → bitta 3 ustunli qator.
- P2: Lentada tizim hodisalari bir qatorli, 3+ ketma-ket yig'iladi.
- P3: Tablar 6 dan oshsa «⋯».

### Vazifalar
- P1: Har guruh alohida karta emas — bitta ro'yxat, guruh sarlavhasi 28 px yopishqoq qator («Muddati o'tgan · 2» qizil raqam bilan, «Bugun · 5», «Ertaga», «Keyin»); bo'sh guruh chizilmaydi.
- P1: Vazifa qatori 44 px: ☐ katakcha · matn 13 px · mijoz nomi `--text-3` · o'ngda vaqt (muddati o'tgan — qizil).
- P2: Katakcha bosilsa qator xiralashib 300 ms da yo'qoladi + toast «Qaytarish».

### Buyurtmalar
- P1: `or-page-tabs` → `PageTabs`; «Jarayonda 2» yon matni → tab soni.
- P1: Xom jadval → `Table`; raqam ustunlari o'ngda; to'lov ustuniga sarlavha.
- P2: FilterBar o'ng chekkasida jami (son · summa).
- P2: «Yangi buyurtma» oynasi: raqamli qadam doiralari yo'q, karta ichida karta yo'q, natijalar popover'da; pastda yopishqoq jami + «Saqlash».

### To'lovlar
- P1: 3 qatorli filtr → bitta FilterBar + «Filtr» popover; «Holati:», «Buyurtma:» yorliqlari yo'q.
- P1: Jadval konteyner kengligida (hozir 1 080 px da to'xtaydi).
- P2: Holat `Badge dot` («● To'langan» yashil, «● Kutilmoqda» sariq); jami FilterBar o'ngida.

### Mijozlar
- P1: «Hamma mijozlar 5» bloki va pastki «5 ta ko'rsatilmoqda…» satrini o'chirish.
- P1: Pill tab guruh → `PageTabs`; filtr kartasi → FilterBar.
- P1: «Savat» va «Excel» → `secondary` yoki «⋯»; bitta `primary` «Yangi mijoz».
- P2: «ID 2» ism yonidan 2-satrga; «Xarid yo'q» → «—».
- P2: Katakcha tanlanganda bulk panel.

### Xodimlar (jadval, davomat, oylik)
- P1: Xom jadvallar (`ScheduleTab`, `DaysView`) → `Table`; davomat holati `Badge dot`.
- P2: Davomat kalendari: katak 32 px, holat rangli nuqta, bugun — urg'u chegara; legenda doimiy emas (`title` da).
- P2: «Mening oyligim»: tepada 3 KPI (hisoblangan, to'langan, qoldiq), ostida jadval.

### Analitika
- P1: Bo'sh bloklar chizilmaydi; karta nomlari bitta so'z.
- P1: Davr `Segmented` sahifa tepasida; KPI ≤ 4 ta bir qatorda.
- P2: Voronka gorizontal barlar; grafik ranglari `--color-chart-*`, legenda faqat 2+ seriya.

### Ish stoli
- P1: Tepada «Bugun» navbati (muddati o'tgan / bugungi vazifalar, javobsiz suhbatlar) `ListRow` bilan — Pipedrive «Focus» naqshi; KPI undan keyin.
- P2: Admin uchun grafiklar pastda, xodim uchun yashirin.

### Sozlamalar
- P1: Chap ro'yxatni kartadan chiqarish; guruh sonlarini va bir xil «⚙» ikonkalarni o'chirish.
- P1: «Dona bo'limi» va «Qaysi savdo uchun:» yorliqlarini o'chirish; Dona/Optom `Segmented` PageHeader'da; breadcrumb bitta qatorda.
- P1: `SaveBar` faqat o'zgarish bo'lsa (hozir o'chiq tugmalar bilan doim turibdi).
- P2: Bosqichlar jadvalida ⋮⋮ sudrash tutqichi; «O'zgartirilmaydi» → 🔒 ikonka.

### Kirish sahifasi
- P1: Markazda 360 px forma, logo 40 px plitka + kompaniya nomi (`company.name`), olti burchakli naqsh yo'q, fon `--bg`.
- P2: Maydonlar 40 px (`lg`), «Kirish» `primary lg` to'liq kenglik; xato — forma tepasida bitta qizil satr.
- P3: Telefonda forma vertikal markazda, tepadagi 260 px bo'shliq yo'q.

### Telefon (umumiy qobiq)
- P1: «Yana» markaziy oyna → pastki varaq (tutqich, «✕», xodim va «Chiqish» shu yerda).
- P1: Yuqori panel: faqat qidiruv va qo'ng'iroq (ramkasiz, 40 px ghost); «+» va avatar olib tashlanadi.
- P1: Sahifa asosiy amali → FAB 56 px (Doska, Mijozlar, Vazifalar); tablar qatoridagi katta tugma o'chiriladi.
- P1: Filtr kartasi → qidiruv + «Filtr» ikonka, qolgani pastki varaqda.
- P2: Tab panelda tanlangan band pill indikatori; chat ochilganda tab panel yashiriladi.
- P2: Doskada ustun indikatori («2/6» yoki nuqtalar) va «Bosqichni o'zgartirish» varag'i.
- P3: Ro'yxatlarda chapga surish (swipe) tez amallari — keyinroq, faqat kerak bo'lsa.
