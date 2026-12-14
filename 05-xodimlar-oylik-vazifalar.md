# 05 — Xodimlar, davomat, oylik, vazifalar, analitika va xodim nazorati

**Qisqa mazmun**
- «Xodimlar» sahifasi adminda 4 bo‘limdan iborat: Jamoa, Oylik, Davomat, Jadval va stavkalar. Oddiy xodim faqat o‘z oyligi va davomatini ko‘radi (menyuda «Mening oyligim»).
- Davomat asosan **avtomatik**: do‘kon internetidan yoki do‘kon yonidan (GPS) qilingan birinchi harakat — «keldi», oxirgi harakat — «ketdi». Qo‘lda «Ishga keldim / Ketdim» tugmasi ham bor, admin qo‘lda tuzatadi.
- Oylik = oklad + sotuvdan ulush + foydadan ulush − kam ishlangan vaqt − jarimalar (javob kechikishi, vazifa kechikishi, qo‘lda) + usta/kuryer ishlari. Hammasi dollarda hisoblanadi, so‘mga kurs bilan o‘giriladi. Oyni admin «yopadi».
- «Vazifalar» sahifasi — uch ustunli doska (Muddati o‘tgan / Bugun / Keyingi kunlar), qo‘lda va avtomatik (AI va qoidalar) qo‘yilgan vazifalar; avtomatik vazifalar ko‘p hollarda o‘zi yopiladi.
- «Analitika» (faqat admin) — murojaat, sotuv, konversiya, voronka, manbalar, xodimlar, to‘lov usullari, rad etish sabablari. Xodim nazorati: javob tezligi eslatmalari, kunlik/oylik suhbat tahlili (AI ball), Telegram hisobotlar, «Aralashuvlar jurnali».

---

## 1. Rollar va kim nimani ko‘radi

| Rol | Xodimlar sahifasi | Davomat | Oylik | Vazifalar | Analitika |
|---|---|---|---|---|---|
| Admin | 4 bo‘lim, hamma xodim | Hamma xodim, qo‘lda tuzatish | Hamma xodim, jarima qo‘shish, oyni yopish, o‘chirish | Hamma xodim vazifalari, xodim bo‘yicha filtr | Ha |
| Operator (dona) | «Mening oyligim» + «Davomatim» | Faqat o‘ziniki | Faqat o‘ziniki (ko‘radi, o‘zgartira olmaydi) | Faqat o‘z vazifalari | Yo‘q (menyuda ko‘rinmaydi) |
| Optom menejer | Operator bilan bir xil | Faqat o‘ziniki | Faqat o‘ziniki | Faqat o‘ziniki | Yo‘q |
| Usta | CRM’ga kira olmaydi — faqat Telegram bot | Botda «Keldim/Ketdim» (joylashuv bilan) | Botda bugungi ishlar va summa | — | — |
| Kuryer | CRM’ga kira olmaydi — faqat Telegram bot | Botda «Keldim/Ketdim» | Yetkazishlar bo‘yicha | — | — |

Qo‘shimcha cheklovlar (server tomonida majburiy):
- Admin bo‘lmagan xodimga boshqa xodimlarning yopilgan oyliklari, davomat yozuvlari, oylik namunasi yuborilmaydi — faqat o‘ziniki.
- Boshqa xodimlarning ish jadvali (boshlanish/tugash, dam olish) ko‘rinadi (taqsimot uchun kerak), lekin **oklad summasi** faqat o‘ziniki va adminga ko‘rinadi.
- Kuryer zona narxi (kuryer ish haqi) faqat adminga ko‘rinadi.
- «Meta Review» nomli xizmat akkaunti oylik, davomat va ro‘yxatlarda ko‘rsatilmaydi.

Xodimlar ro‘yxati qaysi bo‘limda ishlayotganga bog‘liq: yuqoridagi «Dona / Optom» almashtirgichida «Dona» tanlangan bo‘lsa — faol operatorlar, «Optom» tanlangan bo‘lsa — faol optom menejerlar; ularga qo‘shimcha ravishda faol usta va kuryerlar ham (oylik/davomat uchun) qo‘shiladi.

---

## 2. Xodim qo‘shish va tahrirlash (Sozlamalar → «Xodimlar va loginlar»)

Faqat admin. Jadval ustunlari: **Xodim** (bosh harfli belgi + ism), **Login**, **Rol** (Admin / Optom / 🔧 Usta / 🚚 Kuryer / Operator), **Ichki raqam** (telefoniya, masalan 101–104; bo‘lmasa «—»), **Holat** (● Faol yoki «O‘chirilgan»), amallar: «✎ Tahrirlash», «✕» (o‘chirish; o‘zini o‘chirish tugmasi chiqmaydi).

Pastdagi «Yangi xodim» formasi (tahrirlashda sarlavha «Tahrirlash: login»):
| Maydon | Majburiy | Qoida |
|---|---|---|
| Login | ha | 3–32 belgi: lotin kichik harf, raqam, nuqta, pastki chiziq, defis, probel; katta harf kichikka o‘tkaziladi; band bo‘lsa — «Bu login band» |
| Ism | ha | bo‘sh bo‘lmasin. Ism — tizim bo‘ylab xodimning kaliti (mas’ul, oylik, davomat shu ism bilan bog‘lanadi) |
| Rol | ha | Operator (dona), Optom menejer, Usta (faqat Telegram bot), Kuryer (faqat Telegram bot), Admin |
| Ichki raqam | yo‘q | faqat raqamlar, ko‘pi bilan 6 ta |
| Parol | yangi xodimda ha | kamida 8 belgi; tahrirlashda bo‘sh qoldirilsa o‘zgarmaydi |
| Holat | ha | Faol / O‘chirilgan |

Tugmalar: «Saqlash», «+ Yangi xodim» (formani tozalaydi), «🔑 Parol yaratish» (10 belgili tasodifiy parol yaratib ko‘rsatadi — nusxalab xodimga beriladi).

Qoidalar:
- Admin o‘zini o‘chira olmaydi, o‘zini «O‘chirilgan» qila olmaydi va o‘zidan admin rolini ola olmaydi («O‘zingizni o‘chirib yoki admin’dan chiqarib bo‘lmaydi»).
- Rol o‘zgarsa, xodim «O‘chirilgan» qilinsa yoki paroli o‘zgarsa — uning barcha ochiq seanslari yopiladi (qayta kirishi kerak). Admin o‘z parolini o‘zgartirsa — o‘zi chiqib ketmaydi, boshqa seanslari yopiladi.
- O‘chirish — tasdiq so‘raladi («butunlay o‘chirasizmi? U endi CRM’ga kira olmaydi. Vaqtincha to‘xtatish uchun Holat: O‘chirilgan»). O‘chirilgan xodimning eski kirish kalitlari ishlamaydi.
- Usta va kuryer CRM’ga login qila olmaydi — kirishga urinsa rad etiladi; ular faqat Telegram bot orqali ishlaydi.
- Ombor bilan bog‘lanish bor: login/ism o‘zgarsa yoki xodim o‘chirilsa, Ombor dasturidagi ruxsatlar ham moslanadi.

Xodimni Telegram botga ulash: «📲 Botga ulash» / «📲 Havola» — 15 daqiqa amal qiladigan havola beriladi, xodim bosib «Start» qiladi.

---

## 3. «Xodimlar» sahifasi (admin uchun 4 bo‘lim)

Sahifa tepasida bo‘lim tugmalari: **👥 Jamoa · 💰 Oylik · 🕒 Davomat · ⚙️ Jadval va stavkalar**. «Oylik» va «Davomat» bo‘limlarida o‘ngda **oy tanlagich** (oldingi/keyingi oy tugmalari va ro‘yxat; oxirgi 24 oy + keyingi 3 oy). Standart — joriy oy.

Faol xodim bo‘lmasa: «Faol operator yo‘q» (optomda «Optom bo‘limida faol xodim yo‘q») va «Sozlamalar → Xodimlar va loginlar’da rol bering va Faol qiling» ko‘rsatmasi.

Oddiy xodimda faqat ikki bo‘lim: **💰 Mening oyligim · 🕒 Davomatim**.

### 3.1 👥 Jamoa
Har xodimga kartochka:
- Bosh harf belgisi, ism, rol nomi, ichki raqam (bo‘lsa).
- **Bugungi davomat** katakchasi (pastda 4.6 ga qarang).
- Operator/optom uchun 3 raqam (bugun): **javob** — bugun xodim o‘zi yozgan (avtomatik emas) xabar yuborgan turli mijozlar soni; **qo‘ng‘iroq** — gaplashilgan (javobsiz emas) qo‘ng‘iroqlar soni; **sotuv** — bugun «Sotildi» bosqichiga o‘tgan, mas’uli shu xodim bo‘lgan bitimlar soni.
- Usta/kuryer uchun: bugungi ishlar soni, bugungi summa (so‘m), oy bo‘yicha summa.
- Kartochka bosilsa — o‘sha xodimning «Oylik» tafsiloti ochiladi.

### 3.2 💰 Oylik
- Admin uchun tepada jadval «Xodimlar bo‘yicha · oy»: **Xodim · Oklad · Sotuvdan · Foydadan · Kam ishlangan · Jarimalar · Jami** (Jami — $ va pastida so‘m). Qator bosilsa — pastda shu xodim tafsiloti; tanlangan qatorda «tanlangan» belgisi.
- Pastda tanlangan xodimning hisob-kitob kartasi (5-bo‘limga qarang) va «Yopilgan oylar».

### 3.3 🕒 Davomat
Jadval: **Xodim · Bugun · Kunlar** (shu oy kelgan kunlar) **· Ishlagan vaqt · Kechikish · Kam ishlangan · Kelmagan** (kunlar soni) **· «Kunma-kun»** tugmasi. Izoh: «Keldi/ketdi avtomatik: kunning birinchi va oxirgi harakati. 40 daqiqadan uzun pauza ish vaqtiga kirmaydi. Kechikish — 10 daqiqadan keyin hisoblanadi.» Admin uchun: «✍ Qo‘lda belgilash · xodim».

### 3.4 ⚙️ Jadval va stavkalar (faqat admin)
Chapda xodimlar ro‘yxati (har birida: ish vaqti, kunlik me’yor, oklad). O‘ngda tanlangan xodim formasi:
| Maydon | Standart | Ma’nosi |
|---|---|---|
| Boshlanishi | 09:00 | ish boshlanish vaqti (kechikish shundan hisoblanadi) |
| Tugashi | 19:00 | ish tugash vaqti |
| Kunlik me’yor (daqiqa) | bo‘sh | masalan 420 (7 soat). Bo‘sh bo‘lsa: (tugash − boshlanish) − 60 daqiqa (tushlik). Standart jadvalda 600 − 60 = **540 daqiqa** |
| Oklad (so‘m, oyiga) | 0 | faqat raqam |
| Dam olish kuni | — | o‘zgartirib bo‘lmaydi (kulrang): xodim Telegram botda o‘zi belgilaydi; bu yerda faqat ko‘rinadi |

«Saqlash» → jadval saqlanadi va oylik qayta hisoblanadi. Pastda havola: ulushlar va jarima stavkalari — Sozlamalar → «Oylik stavkalari».

### 3.5 Dam olish kunlari
- **Xodim o‘zi** Telegram botda «🌙 Dam olish kuni» → keyingi 14 kundan birini tanlaydi (kun va hafta kuni nomi bilan). «❌ Dam olishni bekor qilish» ham bor. Belgilangan kuni unga yangi murojaat tushmaydi.
- Barcha belgilangan dam olish kunlari tarixda saqlanadi (oxirgi 120 tasi).
- Usta/kuryer botda «Bugun dam olaman» deb yozsa — bugun dam olish kuni bo‘ladi.
- Eski usullar ham hisobga olinadi (agar avval kiritilgan bo‘lsa): haftalik doimiy dam olish kuni va bitta aniq sana. Interfeysda ular endi kiritilmaydi.
- Dam olish kunida: kechikish, kam ishlash, kelmaganlik hisoblanmaydi, javob kechikishi jarimasi yozilmaydi, ertalabki eslatma kelmaydi.

---

## 4. Davomat

### 4.1 «Do‘kon» qayerligi (Sozlamalar → «Davomat (do‘kon IP/GPS)», admin)
- Tepada: «Siz hozir ulangan internet: …» — do‘kon interneti yoki yo‘q.
- **🌐 Do‘kon internetlari (Wi‑Fi)**: ro‘yxat (har birida «✕ o‘chirish», hozirgi internet bo‘lsa «siz shu yerdasiz»), tugma «＋ Hozirgi internetni qo‘shish» (do‘kon Wi‑Fi’siga ulangan holda bosiladi). Ro‘yxatdagi internet bilan **bir tarmoqdagi** (manzilning oxirgi qismi farq qiladigan) internetlar ham do‘kon hisoblanadi — provayder manzilni o‘zgartirib tursa ham ishlaydi.
- **📍 Do‘kon joylashuvlari (GPS)**: bir nechta joy bo‘lishi mumkin (masalan, dona do‘koni va optom ofisi); har birida nom va «Xaritada ko‘rish»; «＋ Turgan joyimni qo‘shish» (nom so‘raladi, telefondan GPS bilan). **Qabul qilish masofasi**: 100 / 200 / 300 / 500 m (standart **200 m**; ichki chegara 50–2000 m).
- Hech narsa sozlanmagan bo‘lsa — har qanday joydagi harakat «ofisda» hisoblanadi (avtomatik keldi uchun), lekin qo‘lda «Ishga keldim» tugmasi «Admin hali do‘kon internetini/joyini belgilamagan» deb rad etadi.

### 4.2 Avtomatik «keldi» (asosiy usul)
- Xodim CRM’da har qanday ish qilsa (fondagi avtomatik yangilanish so‘rovlari hisobga olinmaydi), tizim uni «faol» deb belgilaydi — lekin **faqat ofis zonasida** bo‘lsa:
  - ro‘yxatdagi do‘kon interneti (yoki o‘sha tarmoq), yoki
  - bugun avtomatik aniqlangan ofis interneti (pastga qarang), yoki
  - joylashuvi do‘kon radiusi ichida.
- Admin uchun avtomatik «keldi» yozilmaydi.
- Kunning **birinchi** ofisdagi harakati — avtomatik «keldi» yozuvi (izoh: «Avtomatik — kunning birinchi harakati» / «ofis Wi‑Fi zonasidagi birinchi harakat» / «do‘kon yonidagi birinchi harakat»).
- Agar bugun avtomatik «keldi» allaqachon bor-u, yangi topilgan harakat undan **oldinroq** bo‘lsa — «keldi» vaqti oldinroqqa suriladi.
- Bugun allaqachon keldi-ketdi bo‘lgan bo‘lsa — avtomatik yozuv qo‘shilmaydi.

**Ofis internetini o‘zi aniqlash:** soat 07:00–20:00 oralig‘ida bitta internet manzilidan bir kunda **2 va undan ko‘p xodim kompyuterdan** (telefon emas) kirsa, yoki shu manzildagi kompyuter GPS bilan do‘kon yonida tasdiqlansa — bu manzil shu kun uchun ofis interneti deb olinadi. Shunda shu manzildagi barcha xodimlarga (admindan tashqari) o‘sha manzildagi **birinchi harakat vaqti** bilan «keldi» yoziladi.

**Joylashuv «ping»:** brauzerda joylashuvga ruxsat berilgan bo‘lsa (admin emas), dastur har **10 daqiqada** (birinchi marta 8 soniyadan keyin) jimgina joylashuvni yuboradi; do‘kon radiusida bo‘lsa — ofisdagi harakat hisoblanadi. Ruxsat so‘ralmaydi — faqat avval berilgan bo‘lsa ishlaydi.

**Usta botidagi har harakat** ham «faol» hisoblanadi.

### 4.3 Qo‘lda «Ishga keldim / Ketdim» (admin bo‘lmagan xodim)
Tepa panelda tugma:
- Ochiq «keldi» bo‘lsa: «● Ishdaman · 09:05 **Ketdim**».
- Bo‘lmasa: «Ishga keldim» (bugun ketgan bo‘lsa — «Qaytib keldim»).
Qoidalar:
- «Ishga keldim» — bugun allaqachon ochiq «keldi» bo‘lsa rad: «Bugun allaqachon “keldim” bosilgan».
- «Ketdim» — tasdiq so‘raladi («Ishni tugatyapsizmi?»); ochiq «keldi» bo‘lmasa rad: «Avval “Ishga keldim” bosing».
- Tekshiruv: do‘kon interneti → qabul (belgi: do‘kon interneti). Aks holda brauzer GPS so‘raydi: masofa ≤ radius + min(GPS aniqligi, 150 m) bo‘lsa qabul; uzoq bo‘lsa «Siz do‘kondan uzoqdasiz (N m)»; GPS berilmasa «Do‘kon internetida emassiz. Telefonda joylashuvga ruxsat bering».
- Yozuvga qurilma turi (telefon/kompyuter) va usul (internet/GPS, GPS’da masofa va joy nomi) saqlanadi.

### 4.4 Avtomatik «ketdi»
- Har **10 daqiqada** (va server yonganidan 20 soniyadan keyin) tekshiriladi: oxirgi yozuvi oldingi kundagi «keldi» bo‘lgan har bir xodimga «ketdi» yoziladi — vaqti: **o‘sha kuni ofis zonasidagi oxirgi harakati** (bo‘lmasa — «keldi» vaqti). Izoh: «Avtomatik — kunning oxirgi harakati».

### 4.5 Telegram bot orqali (usta va kuryer)
- «🟢 Keldim» / «🔴 Ketdim» → bot joylashuv yuborishni so‘raydi → do‘kon radiusida bo‘lsa yoziladi («✅ Keldingiz: 09:03»), uzoq bo‘lsa «❌ Do‘kondan uzoqdasiz (N m)», joy belgilanmagan bo‘lsa «adminga ayting». Bugun allaqachon kelgan bo‘lsa — «Bugun allaqachon HH:MM da keldingiz».
- «Ketdim»da bugungi ishlar soni va summasi ham aytiladi.
- Eslatma: usta/kuryer ish boshlanishidan **15 daqiqa** o‘tib ham «Keldim» bosmasa — o‘ziga eslatma; **60 daqiqa** o‘tsa — adminlarga «hali Keldim bosmadi» (4 soatgacha, kuniga har biri bir marta). Dam olish kunida yo‘q.

### 4.6 Admin qo‘lda tuzatish
- «✍ Qo‘lda belgilash»: **Sana va vaqt** (majburiy), **Turi** (Keldi / Ketdi), **Izoh** (masalan «internet o‘chgan edi», 200 belgigacha). Belgi «qo‘lda» deb saqlanadi, kim kiritgani yoziladi.
- «Kunma-kun» oynasida har kunning «⋯» tafsilotida har bir belgi (keldi/ketdi, vaqt, usul: GPS / do‘kon interneti / qo‘lda / avto) va «✕» — o‘chirish (tasdiq bilan).
- Xodim o‘z davomatini o‘zgartira olmaydi.

### 4.7 «Kunma-kun» oynasi (xodim o‘ziniki, admin hammaniki)
Yuqorida jamlanma: **Ishlagan kunlar · Jami vaqt · Kechikish** (daqiqa + necha kun) **· Kam ishlangan · Kelmagan**. Ish vaqti va kunlik me’yor ko‘rsatiladi.
Jadval (yangisi tepada): **Kun** (sana + hafta kuni qisqartmasi) **· Keldi · Ketdi** (hozir ishda bo‘lsa «…») **· Ishladi · Holat**. Holat belgilari: «🌙 dam olish», «kelmadi», «⏰ kechikdi N», «⬇ kam ishladi N», «● hozir ishda», «✓ to‘liq».

### 4.8 «Bugun» katakchasi
- dam olish kuni → «dam»; kelgan → «● 09:05» (kechikkan bo‘lsa «⏰ kechikdi N»); ketgan → «ketdi 18:40»; aks holda «kelmagan».

### 4.9 Ishlagan vaqt va kechikish hisobi (oylik uchun ishlatiladigan rasmiy hisob)
Har kun uchun «faollik nuqtalari» yig‘iladi:
- xodimning o‘zi yozgan chiqish xabarlari (avtomatik va ichki izoh emas),
- uning qo‘ng‘iroqlari,
- davomat yozuvlari (keldi, ketdi, Ombor dasturidagi faollik belgisi).

Qoidalar (raqamlar bilan):
- **Keldi** = kunning birinchi nuqtasi, **ketdi** = oxirgi nuqtasi.
- **Ishlagan vaqt** = ketma-ket nuqtalar orasidagi oraliqlar yig‘indisi, faqat oraliq **≤ 40 daqiqa** bo‘lsa; 40 daqiqadan uzun pauza (tanaffus, tushlik) hisoblanmaydi. «Ketdi» nuqtasidan keyingi oraliq qo‘shilmaydi. Bugun uchun oxirgi nuqtadan hozirgacha (≤ 40 daq bo‘lsa) ham qo‘shiladi.
- **Kechikish** = birinchi nuqta − jadval boshlanishi; **10 daqiqagacha** (imtiyoz) — 0; 10 dan oshsa — to‘liq daqiqalar. Kechikish **pul bilan jarima emas**, faqat ko‘rsatkich.
- **Kelmagan kun** = dam olish kuni bo‘lmagan, bugundan oldingi, birorta ham nuqta yo‘q kun.
- **Kam ishlangan (daqiqa)**, faqat bugundan oldingi ish kunlari uchun: kelmagan kun → butun kunlik me’yor; kelgan kun → (me’yor − ishlagan) agar bu farq **10 daqiqadan katta** bo‘lsa, aks holda 0.
- Hisob **2026-11-04** dan boshlanadi (undan oldingi kunlar hisoblanmaydi).

Eslatma: sahifada ma’lumot hali yuklanmagan paytda brauzer vaqtincha soddaroq hisob ko‘rsatadi (faqat keldi/ketdi juftliklari bo‘yicha, imtiyoz 5 daqiqa); server hisobi kelgach almashadi.

### 4.10 Avtomatik eslatmalar
- **Operator/optom:** ish boshlanib **5 daqiqa** o‘tgach (va 2 soat ichida) bugun hech qanday faollik (xabar, qo‘ng‘iroq, davomat belgisi) bo‘lmasa — Telegramga: «⏰ Ism, ish soat 09:00 da boshlandi. CRM’ga kiring — ishga kelganingiz birinchi ishingizdan avtomatik belgilanadi.» Kuniga bir marta, dam olish kunida yo‘q.
- **Admin:** har kuni **10:30** da «🌅 Jamoa» Telegram jamlanmasi: kim keldi (vaqti, 10 daqiqadan ortiq kechikkan bo‘lsa «⏰ N daq kech», ketgan bo‘lsa vaqti), kim hali kelmadi (jadval vaqti bilan), kim dam olyapti; yo‘ldagi kuryer buyurtmalari soni. Admin botda «👥 Jamoa bugun» tugmasi bilan istalgan vaqtda ham oladi.

---

## 5. Oylik

### 5.1 Umumiy formula (operator / optom)
Barcha summa **dollarda** (2 xona), so‘mga **kurs** bilan o‘giriladi.

**Jami = Oklad + Sotuvdan ulush + Foydadan ulush − Kam ishlangan vaqt − (Javob kechikishi + Vazifa kechikishi + Qo‘lda jarimalar) + Usta/kuryer ishlari ÷ kurs**

Har bir qism:

| Qism | Formula |
|---|---|
| **Kurs** | 1C’dan olingan kurs (1C ulangan bo‘lsa); aks holda Sozlamalardagi «Dollar kursi»; u ham bo‘lmasa 12 100 so‘m |
| **Oklad, $** | xodimning oyligi (so‘m, «Jadval va stavkalar»da) ÷ kurs |
| **Sotuvdan ulush, $** | shu oyda tuzilgan, sotuvchisi shu xodim bo‘lgan, holati «bron» yoki «berildi» bo‘lgan har bir buyurtmaning har bir qatori uchun: miqdor × narx × (to‘langan summa ÷ buyurtma summasi) × tovar brendining foizi ÷ 100 ÷ kurs. Ya’ni ulush faqat **to‘langan qism**dan, brend foizi bo‘yicha. Foizi belgilanmagan brend — 0% |
| **Foydadan ulush, $** | «Foyda (shu oy, qo‘lda)» × foydadan ulush foizi ÷ 100. Foyda summasini admin «✎ Tuzatish» oynasida qo‘lda kiritadi ($) |
| **Kam ishlangan vaqt, $** | kam ishlangan daqiqalar × (oklad $ ÷ oylik me’yor daqiqasi). Oylik me’yor = oydagi ish kunlari soni (dam olish kunlaridan tashqari, butun oy bo‘yicha) × kunlik me’yor. Oklad 0 bo‘lsa — 0 |
| **Javob kechikishi, $** | holatlar soni × **$0.50** (pastga qarang) |
| **Vazifa kechikishi, $** | har vazifa uchun min(**$1.00**, kechikkan to‘liq kunlar × **$0.25**), hammasi yig‘iladi |
| **Qo‘lda jarimalar, $** | admin yozgan jarimalar yig‘indisi |
| **Usta/kuryer ishlari** | usta yoki kuryer bo‘lsa — so‘mdagi summa ÷ kurs |

Bonus/KPI **yo‘q** (KPI bonusi o‘chirilgan, oklad bilan almashtirilgan). Kechikish (kelish) jarima emas. Qo‘shimcha ishlangan vaqt uchun to‘lov yo‘q.

### 5.2 Javob kechikishi jarimasi — aniq qoida
Hisoblanadigan holat:
- mijozning mas’uli shu xodim (o‘z mijozi);
- mijoz yozgan kiruvchi xabar (ichki izoh emas), sanasi 2026-11-04 dan keyin, shu oyda, xodimning dam olish kunida emas;
- xabar **ish vaqtida** kelgan: jadval boshlanishidan **tugashiga 15 daqiqa qolguncha** (masalan 09:00–18:45);
- shu xabardan keyin (shu daqiqadan boshlab) birinchi javob — har qanday chiqish xabari (AI yoki avtomatik javob ham, boshqa xodim javobi ham) yoki gaplashilgan qo‘ng‘iroq — **15 daqiqadan kech** kelgan, yoki umuman javob bo‘lmagan va 15 daqiqa o‘tib bo‘lgan. Forma arizasiga avtomatik ketgan SMS javob hisoblanmaydi.
- **Bir mijoz uchun kuniga ko‘pi bilan 1 marta.**
- Stavka: **$0.50** har holat (Sozlamalarda o‘zgartiriladi).
- «batafsil» oynasi: sana va vaqt, mijoz, necha daqiqada javob berildi yoki «javob berilmagan».

### 5.3 Vazifa kechikishi jarimasi — aniq qoida
Hisoblanadigan vazifalar:
- egasi shu xodim; o‘chirilmagan; muddati bor;
- **faqat qo‘lda (xodim yoki admin) qo‘yilgan vazifalar va «Javobsiz qo‘ng‘iroq» vazifalari**. AI va boshqa avtomatik vazifalar uchun jarima **yo‘q** (shu jumladan «raqam berdi — qo‘ng‘iroq qiling», 15 daqiqa qoidasi, qayta aloqa vazifalari);
- muddati shu oyda va 2026-11-04 dan keyin;
- tizim o‘zi yopgan (bekor qilingan) vazifa hisoblanmaydi; qachon bajarilgani noma’lum bo‘lgan bajarilgan vazifa ham hisoblanmaydi.
- Kechikish kunlari = (bajarilgan vaqt yoki hozir − muddat) ÷ 24 soat, pastga yaxlitlanadi; **1 kundan kam bo‘lsa jarima yo‘q**.
- Summa = min(**$1.00**, kunlar × **$0.25**). Ochiq vazifa ham har kuni o‘sib boradi (eng ko‘pi $1).
- «batafsil»: muddat, mijoz, kechikkan kunlar, «ochiq» belgisi, summa.

### 5.4 Qo‘lda jarima (admin)
- Xodim kartasida «➕ Jarima»: **Summa ($)** (majburiy, > 0, 2 xonagacha yaxlitlanadi), **Sabab** (200 belgigacha). Kim va qachon yozgani saqlanadi. Oy va xodimga bog‘lanadi (tanlangan oyga).
- «batafsil» oynasida ro‘yxat (vaqt, sabab, summa) va admin uchun «✕» — o‘chirish.
- Qo‘lda **bonus** (qo‘shimcha to‘lov) alohida maydon sifatida yo‘q — faqat jarima.

### 5.5 Sozlamalar → «Oylik stavkalari» (admin)
- **Oklad (fiks oylik)** — izoh: har xodimga alohida, Xodimlar → Jadval va stavkalar.
- **Foydadan ulush, %** (0–100, standart 10%).
- **Dollar kursi** (so‘m) — izoh: oylikda 1C kursi avtomatik olinadi, bu raqam 1C ulanmaganda va katalog narxlari uchun.
- **Brend bo‘yicha sotuvdan ulush**: har brendga foiz (0–100, 0.1 qadam). Boshlang‘ich namunada: MONAER 3%, FBR 2%, MOBIS 1%. «＋ Brend qo‘shish», «✕» o‘chirish (tasdiq bilan).
- **Jarimalar**: nom va $ stavka. Haqiqatda hisobda ishlatiladiganlari uchta: «Javob 15 daqiqadan kech (har mijoz, kuniga 1 marta)» — $0.5; «Vazifa kechikishi (har kuni)» — $0.25; «Bitta vazifa uchun eng ko‘pi» — $1. «＋ Jarima qo‘shish» bilan yangi nom/summa qo‘shish mumkin, lekin yangi qo‘shilgan jarima **avtomatik hisobga kirmaydi** (ehtimol ishlatilmaydi).
- Pastdagi eslatma «kam ishlangan har daqiqa −$0,20, qo‘shimcha +$0,05» — eski qoidadan qolgan matn; hozirgi hisob bu stavkalarni ishlatmaydi (ehtimol eskirgan matn).
- «Saqlash».

### 5.6 Xodim oylik kartasi (tafsilot)
Sarlavha: «Ism · oy». Admin uchun tugmalar: «✎ Tuzatish» (foyda summasini kiritish), «🔒 Oyni yopish».
Qatorlar (har biri $, minuslar qizil):
1. Oklad — izohda so‘mdagi summa (kiritilmagan bo‘lsa adminga «kiritilmagan — Jadval va stavkalar’da yozing»).
2. Sotuvdan ulush — «to‘lov summasidan, brend foizi bo‘yicha».
3. Foydadan ulush.
4. Kam ishlangan vaqt — «N soat M daq × so‘m/daq».
5. Javob kechikishi (15+ daq) — «N ta mijoz · batafsil».
6. Vazifa kechikishi — «N ta vazifa · batafsil».
7. Qo‘lda jarimalar — «N ta · batafsil · ➕ Jarima» (admin).
Pastda **Jami oylik** ($) va so‘mdagi qiymati. Jami manfiy bo‘lsa: «Manfiy summa avtomatik to‘lovga o‘tmaydi».
Keyin «Ulush qaysi buyurtmalardan» jadvali: **Buyurtma** (raqam va sana) **· To‘langan · Brend foizi** (har brend va foizi) **· Ulush ($)**; qator bosilsa — buyurtma ochiladi. Buyurtma bo‘lmasa: «Bu oyda ulush tushgan buyurtma yo‘q».

### 5.7 Usta oyligi
- Usta bajargan har bir xizmat summasi **100% o‘ziniki**.
- Usta Telegram botda «🔧 Ish qo‘shish» → Sozlamalardagi xizmatlar ro‘yxatidan tanlaydi (narx avtomatik) yoki «✏️ Boshqa ish» — nom va summani o‘zi yozadi. **O‘zi yozgan summa admin tasdiqlamaguncha oylikka kirmaydi** («⏳ Admin tasdiqlagach oylikka qo‘shiladi»). Ro‘yxatdagi xizmat darhol kiradi.
- Admin CRM’da: «➕ Ish qo‘shish» (Ish — ro‘yxatdan yoki erkin, Summa so‘m, Sana), «✓ Tasdiqlash» (kutayotganlar uchun), «✕» o‘chirish, «📲 Botga ulash», «🔒 Oyni yopish».
- Karta: Bajarilgan xizmatlar (soni, summa), ⏳ Tasdiq kutayotgan (soni, summa — oylikka kirmagan), Oklad (bo‘lsa), Qo‘lda jarimalar (so‘mda), **Jami oylik (so‘m)**, ishlar ro‘yxati (sana-vaqt, ish, kim qo‘shgan, summa).
- Usta uchun javob va vazifa jarimalari hisoblanmaydi.
- Sozlamalar → «Xizmatlar (usta narxlari)»: xizmat nomi + narx (so‘m); operatorlar chatda «🔧» tugmasi bilan narxni matnga qo‘yadi.

### 5.8 Kuryer oyligi
- Har yetkazish uchun **zona narxi**; mijoz olmasa (qaytgan) — zona narxining **standart 50%** i (foiz Sozlamalar → Yetkazib berish’da o‘zgaradi). Bekor qilingan yetkazish — 0. Oklad yo‘q (lekin kiritilsa qo‘shiladi).
- Oy — yetkazish yakunlangan sana bo‘yicha.
- Karta: **Qo‘lidagi naqd pul** (yetkazilganda olgan naqd − topshirgan pul), admin uchun «💵 Pul qabul qildim» (summa so‘raladi), Yetkazishlar (✅ yetkazildi, ❌ qaytdi, 🚚 yo‘lda soni) va summa, Qo‘lda jarimalar, **Jami oylik (so‘m)**, yetkazishlar ro‘yxati (sana, buyurtma/zona, naqd olindi, ish haqi), topshirilgan pullar ro‘yxati (sana, summa, kim qabul qildi, «✕»).
- Javob va vazifa jarimalari hisoblanmaydi.

### 5.9 Oyni yopish
- Admin «🔒 Oyni yopish» → shu xodim va shu oy uchun hozirgi hisob (barcha qismlar, kurs, sozlamalar nusxasi, qo‘lda kiritilgan qiymatlar, avtomatik hisob tafsiloti) **qotirib saqlanadi**. Shu oy uchun avvalgi yopilgan yozuv bo‘lsa — almashtiriladi.
- «Yopilgan oylar» ro‘yxati: oy, Jami $ va so‘m; «Ochish» — saqlangan sana, $ va so‘m, kurs, CSV yuklab olish (ism, oy, versiya, USD, UZS); admin uchun «O‘chirish» — ikki bosqichli tasdiq (birinchi bosishda «Ha, o‘chirish» ga aylanadi, 4 soniya ichida yana bosish kerak), o‘chirilgani tarixga yoziladi.
- Xodim o‘z yopilgan oylarini ko‘radi, o‘chira olmaydi.
- Yopilmagan oy — doim joriy (taxminiy) hisob.
- Ombor dasturi ham shu oylik hisobini (yopilgan/taxminiy, berilgan to‘lovlar) o‘qiydi — Ombor bilan bog‘lanish bor.

### 5.10 Qachon qayta hisoblanadi
Hisob har ochilganda serverdan olinadi (oy bo‘yicha saqlanadi); jadval, jarima, usta ishi, kuryer puli o‘zgarsa — darhol qayta olinadi.

---

## 6. Vazifalar sahifasi

### 6.1 Ko‘rinish
- Sarlavha osti: «Bugungi ish shu yerda». Menyuda «Vazifalar» yonida **muddati o‘tgan vazifalar soni** (admin — hammaniki, xodim — o‘ziniki).
- Uskunalar qatori:
  - **Qidiruv** («Mijoz yoki vazifa») — mijoz ismi, mijoz raqami (ID) yoki vazifa matni bo‘yicha (yozayotganda kichik kechikish bilan).
  - **Xodim tanlash** (faqat admin): «Barcha xodimlar» yoki bitta xodim.
  - «✨ Avtomatik vazifalar N» — faqat AI qo‘ygan vazifalar (yoqish/o‘chirish).
  - «🔁 Qayta aloqa N» — faqat qayta aloqa vazifalari (vazifa «qayta aloqa» deb belgilangan yoki bitim nomida «qayta/повтор» bo‘lgan ochiq bosqichda turibdi).
  - «✓ Bajarilganlar N» — bajarilgan vazifalar (tizim bekor qilganlar kirmaydi), yangisi tepada.
- Ko‘rinmaydigan vazifalar: o‘chirilgan mijozniki, boshqa bo‘lim (dona/optom) mijoziniki.
- Xodim — faqat **o‘zi egasi bo‘lgan** vazifalarni ko‘radi.
- Asosiy doska — 3 ustun, muddat bo‘yicha saralangan:
  - **Muddati o‘tgan** — bajarilmagan va muddati hozirdan oldin.
  - **Bugun** — muddati bugun va hali kelmagan.
  - **Keyingi kunlar** — muddati ertadan keyin.
  - Har ustunda soni; ko‘p bo‘lsa «Yana ko‘rsatish (N)».

### 6.2 Vazifa kartochkasi
- Mijoz ismi; «⏰ bugun 14:00» / «ertaga 10:00» / «dd.mm hh:mm»; admin uchun egasi.
- Matn (yoki «Mijoz javob bermadi — tekshiring» yoki vazifa turi nomi).
- Muddati o‘tgan — qizil ajratilgan.
- Tugmalar (ochiq vazifada):
  - «📝 Tayyor xabar» — AI tayyorlagan xabar bo‘lsa: mijoz chati ochiladi, xabar yozish maydoniga qo‘yiladi (xodim tekshirib yuboradi; yuborgach vazifa o‘zi yopiladi).
  - «Ko‘chirish» — vazifa oynasi (muddat/egani o‘zgartirish).
  - «❌ Sotilmadi» — «3 marta javob bermadi» vazifalarida: bitimni «Sotilmadi» qilish oynasi.
  - «✓ Bajarildi» — natija oynasi.
- Bajarilgan kartada: «✓ izoh» belgisi.
- Kartaga bosilsa — mijoz oynasi (bitimi bilan) ochiladi.

### 6.3 Vazifa yaratish / tahrirlash oynasi («Vazifa va keyingi aloqa»)
Mijoz oynasidan, xabardan («xabardan vazifa» — xabar matni bilan), kartadagi «Ko‘chirish» tugmasidan ochiladi.
| Maydon | Majburiy | Qiymatlar |
|---|---|---|
| Vazifa turi | ha | Keyingi aloqa · Javob berish · Tekshirib javob berish · Shikoyat · Xariddan keyingi aloqa · Tovar keldi · Mahsulot topish |
| Nima qilish kerak | yo‘q | matn |
| Sana / vaqt | **ha** («Sanani tanlang») | standart — bugun 14:00 |
| Mas’ul | ha | faol xodimlar; standart — mijozning mas’uli |
Izoh: «Qo‘lda belgilangan sana ustun. Keyingi aloqa uchun mavjud vazifa yangilanadi.»

Saqlash qoidalari:
- «Keyingi aloqa» yoki «Javob berish» turi va mijozning ochiq bitimi bo‘lsa — **bitimga bitta** shunday vazifa bo‘ladi: mavjudi yangilanadi, ortiqchalari «takror — olib tashlandi» deb yopiladi. Mijoz shu sanagacha «pauza»ga qo‘yiladi (sabab: «Kelishilgan aloqa sanasi»).
- Boshqa turlar — yangi vazifa yaratiladi (yoki tahrirlanayotgani yangilanadi).
- Qo‘lda qo‘yilgan deb belgilanadi (→ kechiksa jarimaga kiradi, 5.3). Muddat o‘zgarishi mijoz tarixiga yoziladi.

### 6.4 Bajarildi (natija oynasi)
- **Natija**: Gaplashdim · Yozdim — javob kutilmoqda · Qo‘ng‘iroq qildim — javob bermadi · Masala hal qilindi · Keyinroq bog‘lanaman.
- **Natija izohi** — ixtiyoriy (bo‘sh bo‘lsa tanlangan natija nomi yoziladi).
- **Keyingi sana** — ixtiyoriy.
- Saqlanganda: vazifa bajarilgan, kim va qachon yopgani yoziladi; mijoz chatiga ichki izoh «Vazifa turi · izoh»; «Mahsulot topish» turida mijozning kutayotgan so‘rovlari bajarildi qilinadi.
- Keyingi sana berilsa: «Keyingi aloqa/Javob berish» va bitim ochiq bo‘lsa — keyingi aloqa vazifasi shu sanaga qo‘yiladi va mijoz pauzaga olinadi; boshqa turlarda — xuddi shunday yangi vazifa yaratiladi.
- «Mijoz javob bermasa ham bajarilgan harakat va natija saqlanadi.»

### 6.5 Takroriy vazifa
Avtomatik takrorlanadigan (har kuni/har hafta) vazifa funksiyasi **yo‘q**. Takrorlash faqat: (a) bajarishda «Keyingi sana» berish orqali; (b) avtomatik zanjirlar (15 daqiqa qoidasi, qayta aloqa) orqali.

### 6.6 Ommaviy vazifa (admin)
Mijozlar ro‘yxatida bir nechta mijoz tanlanib, bitta matn va sana bilan ularning ochiq bitimlariga «Keyingi aloqa» vazifasi qo‘yiladi.

### 6.7 Avtomatik vazifalar (kim qo‘yadi va qachon)
| Vazifa | Qachon | Muddat | Qanday yopiladi |
|---|---|---|---|
| «💬 Mijoz yozgan va javob kutyapti — javob bering» (AI) | ochiq bitim, mijozning oxirgi xabari kiruvchi va **15 daqiqadan** beri javobsiz, mijozda boshqa ochiq vazifa yo‘q; optom/bloklangan emas; bir o‘tishda ko‘pi bilan 15 ta; shu xabar uchun avval yopilgan bo‘lsa qayta qo‘yilmaydi. AI sozlamasida o‘chirib qo‘yish mumkin | hozir (ish vaqti 09:00–20:00 tashqarisida — keyingi 10:00) | xodim yozsa/gaplashsa o‘zi yopiladi |
| «📞 Mijoz raqamini berdi — qo‘ng‘iroq qiling (15 daqiqa ichida)» | mijoz chatda telefon raqamini yozganda, oxirgi 7 kunda gaplashilmagan bo‘lsa | +15 daqiqa (ish vaqtida), aks holda keyingi 10:00 | faqat **gaplashilgan qo‘ng‘iroq** bilan (chatga yozish yetmaydi). Mas’ulga Telegram xabar |
| «Javobsiz qo‘ng‘iroq — qayta qo‘ng‘iroq qiling» | mijoz qo‘ng‘iroq qilgan, javob berilmagan (oxirgi 3 soat), keyin gaplashilmagan | hozir | gaplashilgan qo‘ng‘iroq bilan. Mas’ul(lar)ga (3 tagacha) Telegram xabar. **Kechiksa jarima bor** |
| 15 daqiqa qoidasi (faqat dona, ish vaqti 09:00–20:00): «⏰ Mijoz 15 daqiqa javob bermadi — taklif bilan yana yozing» → «🔁 Qayta aloqa — 3-marta yozing» (ertasi 10:00, bitim «Qayta aloqa» bosqichiga) → «❌ Mijoz 3 marta javob bermadi — Sotilmadi’ga o‘tkazing» | xodim yozgan, mijoz 15 daqiqa jim; mijoz yozsa yoki gaplashilsa hisob boshidan; kelishilgan sana bor mijozga qo‘yilmaydi | yuqoridagicha | xodim harakati bilan |
| Lid zanjiri (sozlamada yoqilsa, standart o‘chiq): 3 marta yozish → «Qayta aloqa» 2 kun, har kuni 10:00 da «yozing» (raqam bo‘lsa «yozing + qo‘ng‘iroq qiling») → 2 kundan keyin bitim avtomatik «Sotilmadi» | | | |
| Forma arizasi (sozlamada yoqilsa): «📞 Forma arizasi — 5 daqiqa ichida qo‘ng‘iroq qiling» | reklama formasidan ariza | darhol | gaplashilgan qo‘ng‘iroq bilan |
| Keyingi aloqa (avtomatik) | bitimda aloqa vazifasi kerak bo‘lganda | hozir + **12 soat** (sozlama) | — |

Umumiy avtomatik qoidalar:
- Avtomatik vazifa xodim mijozga yozsa yoki gaplashsa (vazifa yaratilgandan keyin) **o‘zi «bajarildi»** bo‘ladi («Avto: xodim mijoz bilan bog‘landi»).
- **30 kundan** beri yozishmasi yo‘q mijozning avtomatik vazifasi yopiladi.
- Bir mijozda bir nechta avtomatik vazifa bo‘lsa — **bittasi qoladi** (qo‘ng‘iroq vazifasi ustun, keyin eng erta muddatli), matnlar birlashtiriladi, qolganlari yopiladi.
- Mijoz mas’uli o‘zgarsa, uning ochiq avtomatik vazifalari ham yangi mas’ulga o‘tadi.
- Vazifa muddatidan **15 daqiqa** o‘tib bajarilmasa (15 daqiqa qoidasi va «javob kutyapti» vazifalari) — adminlarga Telegram: «⚠️ 15 daqiqada bajarilmagan vazifalar» (xodim bo‘yicha, har vazifa bir marta).
- Vazifa vaqti kelganda — egasiga brauzer/telefon bildirishnomasi «⏰ Vazifa vaqti: mijoz» (bosilsa mijoz ochiladi).
- Ertalab Telegram botda bugungi va muddati o‘tgan vazifalar ro‘yxati (7.3).
- «Xariddan keyingi aloqa» vazifalari uchun SMS kanali yoqilgan bo‘lsa — mijoz oynasida «📨 SMS eslatma» (kolodka almashtirish eslatmasi), yuborilgach «📨 SMS yuborilgan».

---

## 7. Xodim nazorati (monitoring)

### 7.1 Ish stoli — xodimlar jadvali (admin)
Ustunlar: **Xodim · Bugun** (davomat katakchasi) **· Javob** (bugun javob berilgan turli mijozlar) **· Qo‘ng‘.** (bugun gaplashilgan qo‘ng‘iroqlar) **· Mijozlar** (xodimga tegishli bitimlar soni) **· Kechikkan** (muddati o‘tgan ochiq vazifalar — qizil belgi, bosilsa shu xodimning vazifalari ochiladi) **· Sotuv** (bugungi buyurtmalar summasi va soni). Qator bosilsa — xodimning oylik sahifasi.

### 7.2 Javob tezligi nazorati (avtomatik, faqat dona, ish vaqti 09:00–20:00)
- Mijoz **15 daqiqadan** beri javob kutyapti (oxirgi xabar uniki) → mas’ul xodimga Telegram: «⏰ Mijoz N daqiqadan beri javob kutyapti (kanal): «xabar matni». Iltimos, hoziroq javob bering.» Har mijoz kuniga bir marta; 24 soatdan eski kutishlar hisobga olinmaydi.
- Mijoz **30 daqiqadan** ortiq javobsiz (oxirgi 12 soat ichidagi) → mas’ul(lar)ga (2 tagacha) jamlangan ro‘yxat «⏳ Javob kutayotgan mijozlar» (10 tagacha, «… yana N ta»). Har xabar bir marta.
- Xodim bo‘yicha javob statistikasi (kunlik): javoblar soni, o‘rtacha javob vaqti (daqiqa), 15 daqiqadan kech javoblar soni (mijoz yozdi → xodimning keyingi o‘zi yozgan javobi).
- **19:30 adminga «📋 Kun yakuni»**: yangi lid, sotildi; bugun yozib javob olmaganlar va jami javobsizlar; «Yangi kelganlar»da olinmaganlar; lid zanjiri jamlanmasi; har xodim: «javob N ta, o‘rtacha M daq (K tasi 15+ daq) · sotuv N · svecha X/Y» (svecha — shu kungi buyurtmalardan nechtasida svecha bor); kuryer (yetkazildi/qaytdi, ish haqi, qo‘lidagi pul, yo‘lda qolgan) va usta (ishlar soni, summa) qatorlari.
- «Kelmagan xodim» (10:00 va 14:00 da CRM’da ishlamagan xodimning kutayotgan mijozlarini boshqa xodimga o‘tkazish) — kodda bor, lekin **o‘chirib qo‘yilgan** (ishlatilmaydi).

### 7.3 Suhbat murabbiyi (AI) va Telegram hisobotlar
**Qo‘ng‘iroq bahosi:** qo‘ng‘iroq ovozdan matnga o‘girilgach (kamida **25 soniya** va matn yetarlicha uzun bo‘lsa, oxirgi 3 kun, har 2 daqiqada 4 tagacha) AI baholaydi: **umumiy ball** (0–100), **ovoz ohangi**, **nutq aniqligi**, **muloqot balansi** (xodim % / mijoz %), **natija** (sotildi / kelishildi / o‘ylab ko‘radi / rad etdi / ma’lumot berildi / aniqlanmadi), 1–3 **yaxshi tomon**, 1–3 **yaxshilash kerak** (misol bilan), 2–3 gaplik xulosa. Mezonlar: salomlashish va tanishtirish, ehtiyojni aniqlash (mashina, yil, old/orqa), brend afzalliklari, narxni asoslash, e’tirozlarga javob, keyingi qadam, xushmuomalalik. Kartada yoki oldingi yozishmada mashina allaqachon ma’lum bo‘lsa, qayta so‘ramagani kamchilik hisoblanmaydi. Natija xodim Telegramiga darhol yuboriladi; mijoz chatidagi qo‘ng‘iroq ostida «🎯 Suhbat bahosi» bloki chiqadi (80+ yashil, 60 dan past qizil). Baholanmagan (lekin matni bor) qo‘ng‘iroqda xodimning o‘zi yoki admin «🎯 Suhbatni baholash» tugmasini bosishi mumkin. Murabbiyni butunlay o‘chirish sozlamasi bor.

**Kunlik ko‘rsatkichlar (har xodim, har kun):** yozgan xabarlar; sotuvlar (shu kungi «bron/berildi/sotildi» buyurtmalar, mijoz mas’uli bo‘yicha) va summasi; muddati o‘tgan vazifalar; qo‘ng‘iroqlar (chiquvchi/kiruvchi); yetib borilmagan (chiquvchi, davomiyligi 0); **bog‘lanish darajasi** = (chiquvchi − yetib borilmagan) ÷ chiquvchi × 100; umumiy suhbat vaqti; o‘rtacha ball, ohang, aniqlik; har bir baholangan suhbat (vaqt, ball, natija); tahlilga kirmaganlar soni; eng yaxshi suhbat.

**Kun bahosi:**
- «Yaxshi»: o‘rtacha ball ≥ 80, yoki sotuv ≥ 2 (va bog‘lanish ≥ 60% yoki noma’lum), yoki qo‘ng‘iroqlar jamoa o‘rtachasidan ≥ 1.2 barobar va muddati o‘tgan vazifa ≤ 5.
- «Past»: o‘rtacha ball < 60, yoki chiquvchi ≥ 5 va bog‘lanish < 40%, yoki muddati o‘tgan vazifa > 20, yoki (xabar + qo‘ng‘iroq) jamoa o‘rtachasining yarmidan kam.
- «Yaxshi» va «past» emas → «Yaxshi», «past» bo‘lsa → «Past», aks holda «O‘rtacha».

**Kunlik reja (maqsad):** har xodimga ertangi kun uchun: «javob berilgan mijozlar» = max(5, oxirgi 7 ish kuni o‘rtachasi × 1.1, yuqoriga yaxlit) va «gaplashilgan qo‘ng‘iroqlar» = max(3, o‘rtacha × 1.1). Ish kuni — oxirgi 14 kundagi (javob + qo‘ng‘iroq) ≥ 3 bo‘lgan kunlar. Bajarilish belgisi: ✅ reja bajarilgan, 🟡 ≥ 70%, ⚠️ kam.

**Avtomatik Telegram xabarlari:**
- **09:00–11:00** (kuniga bir marta) har operatorga: «☀️ Xayrli tong» + bugungi reja (va o‘rtacha natija), dushanba kuni — o‘tgan hafta va undan oldingi hafta solishtirmasi (%), **«🧭 Bugungi strategiya»** (AI 2–3 aniq harakat + mijozga aytish uchun tayyor gap; AI bo‘lmasa standart maslahatlar), bugungi vazifalar (8 tagacha), muddati o‘tganlar (5 tagacha), javob kutayotgan mijozlar (5 tagacha).
- **19:30** har xodimga «📊 Bugungi suhbatlaringiz» — kunlik ko‘rsatkichlar, baho, reja bajarilishi, AI maslahati (3–4 gap, ertangi reja bilan). Xodim va adminlarga qisqa bildirishnoma ham.

**Xodim botidagi tugmalar:** 📋 Vazifalarim · 📊 Bugun (hozirgacha) · 📅 Kecha · 🎧 Oxirgi suhbatlar (7 kun, 5 ta; admin — 10 ta, hamma xodim) · 💡 Maslahat (7 kunlik kamchiliklar bo‘yicha 3 ta tayyor gap namunasi + motivatsiya) · 🌙 Dam olish kuni.
**Admin botidagi tugmalar:** 👥 Jamoa bugun · 🚚 Kuryerlar · 🔧 Usta · 📊 Bugungi savdo (yangi murojaat, sotildi, buyurtmalar soni/summasi, olinmagan) · 📋 Vazifalar (hamma xodimning ochiq ishlari) · 🎧 Oxirgi suhbatlar.

**CRM’dagi ko‘rinish (Sozlamalar → «Suhbat murabbiyi (bot)», admin):**
- Ma’lumot bloklari (09:00 bugungi vazifalar, qo‘ng‘iroq bahosi, 19:30 kunlik hisobot), «📊 Suhbatlar tahlilini ochish», «📲 O‘zimni Telegram’ga ulash», botga ulangan xodimlar ro‘yxati (✅/⚪, «N/M»), ulanmaganlarga «📲 Havola».
- «Suhbatlar tahlili» oynasi: sana tanlagich; har xodim kartasi — baho, Xabarlar, Sotuvlar, Muddati o‘tgan vazifa (20 dan ko‘p bo‘lsa qizil), Qo‘ng‘iroqlar (chiquvchi/kiruvchi), Yetib borilmagan, Bog‘lanish darajasi, Suhbat vaqti, Ohang/aniqlik (nechta baholangan), har bir suhbat ro‘yxati, maslahat, «⭐ Eng yaxshi suhbat» (mijozni ochadi).
- **«📅 Oylik jamlanma»** (oy tanlagich): jadval **Xodim · Qo‘ng‘iroq** (↗chiquvchi ↙kiruvchi) **· Gaplashildi** (%: ≥ 60 yashil, < 40 qizil) **· Suhbat vaqti · Ball (100 dan) · Baholangan** (soni, 🟢 yaxshi ≥ 80, 🔴 zaif < 60) **· Xabar · Sotuv** (soni va summa). «✨ AI: takrorlanuvchi xatolar» — har xodimning eng ko‘p takrorlanadigan 3 ta kamchiligi (×soni) (natija 6 soat saqlanadi).
- Eslatma: sozlama matnida «90 soniyadan uzun suhbatlar» deyilgan, haqiqiy chegara esa 25 soniya — matn eskirgan bo‘lishi mumkin.

### 7.4 Aralashuvlar jurnali (Sozlamalar, admin)
Operator boshqa xodimning mijoziga yozmoqchi bo‘lsa yoki uning qo‘ng‘irog‘ini ko‘tarsa — sabab tanlashi shart: Mas’ul joyida yo‘q · Mas’ul ish vaqtida emas · Mas’ul band · Mas’ulning iltimosiga ko‘ra · Mijoz shu xodimni so‘radi · Boshqa sabab (+ izoh). Mas’ul o‘zgarmaydi, mas’ulga bildirishnoma boradi. Jurnal jadvali (oxirgi 300 ta): **Vaqt · Xodim · Harakat** (📞 Qo‘ng‘iroq / 💬 Yozdi) **· Mijoz · Mas’ul · Sabab · Nima yozdi / gaplashdi**; qator bosilsa mijoz ochiladi.

---

## 8. Analitika sahifasi (faqat admin)

Sarlavha osti: «Savdo natijalari».

### 8.1 Filtrlar
- Tayyor davrlar: **Bugun · 7 kun** (bugun va oldingi 6 kun) **· Shu oy** (1-sanadan oy oxirigacha; standart).
- Ixtiyoriy sana oralig‘i: «dan» — «gacha» (noto‘g‘ri bo‘lsa «Sana oralig‘ini tekshiring»).
- Xodim: «Barcha xodimlar» yoki bitta xodim.
- Qaysi ma’lumot kiradi:
  - **Murojaatlar (bitimlar):** sanasi davr ichida, mijozi o‘chirilmagan, arxivlanmagan bosqichda emas, joriy bo‘lim (dona/optom); xodim tanlansa — mijozning mas’uli shu xodim.
  - **Buyurtmalar:** sanasi davr ichida, mijozi ko‘rinadigan, «rad etilgan» emas; xodim tanlansa — sotuvchisi shu xodim.

### 8.2 Asosiy ko‘rsatkichlar (4 karta)
| Ko‘rsatkich | Hisob |
|---|---|
| Murojaatlar | davrdagi bitimlar soni |
| Sotildi | ulardan hozir «Sotildi» bosqichidagilar soni |
| Konversiya | Sotildi ÷ Murojaatlar × 100 |
| Savdo summasi | davrdagi buyurtmalar summasi (so‘m); izohda buyurtmalar soni va o‘rtacha chek = summa ÷ buyurtmalar soni |

Foiz ko‘rinishi: 0 dan katta va 10% dan kichik bo‘lsa 1 xona (masalan 0,3%), aks holda butun son; bo‘luvchi 0 bo‘lsa «—».

### 8.3 💡 Xulosa va maslahat (avtomatik)
- Kamida 10 ta (yoki umumiy sonning 5%i) murojaati bor manbalar orasida eng yaxshi va eng yomon konversiyali manba: «X eng yaxshi sotadi (N%). Y — K ta murojaat, lekin M% sotuv: javob sifati va tezligini tekshiring».
- «Qayta aloqa» bosqichida murojaatlarning 20% dan ko‘pi turgan bo‘lsa: «N ta mijoz Qayta aloqada (%) — har kuni ertalab 20–30 tasiga qo‘ng‘iroq qilish rejasini qo‘ying».
- «Yangi kelganlar»da olinmagan murojaat bo‘lsa — soni va «5 daqiqada javob olsa sotuv 2–3 barobar ko‘p bo‘ladi».
- Rad etilganlar ≥ 5 bo‘lsa — asosiy sabab va %; sabab narx/qimmat bo‘lsa «arzonroq muqobil taklif skripti», javob bermadi bo‘lsa «birinchi javobni tezlashtiring, 2-kuni eslatma», boshqa bo‘lsa «shu sabab bo‘yicha skript ustida ishlang».
- Birinchi javobi sekin xodimlar (kamida 5 holat, mediana > 30 daq) — «maqsad 5 daqiqagacha».

### 8.4 Bo‘limlar
1. **Voronka — «hozir qaysi bosqichda»**: har bir savdo bosqichi + «Sotildi» + «Olmadi»; har birida shu bosqichdagi murojaatlar soni va umumiy ulushi (%).
2. **Mijozlar qayerdan keldi**: manbalar birlashtirib guruhlanadi — Instagram izoh, Instagram, Facebook (Messenger), Telegram, WhatsApp, Qo‘ng‘iroq (telefon/chiquvchi), Reklama formasi (lid), Eski baza (amoCRM), OLX, Uzum, Tavsiya, Noma’lum; qolganlari o‘z nomi bilan. Har biri: murojaatlar soni (chiziq), ichida sotilgan qism, izoh «sotildi N · % · summa» (summa — shu manba mijozlarining davrdagi buyurtmalari).
3. **Xodimlar** jadvali: **Xodim · Murojaat** (mas’ul bo‘yicha) **· Sotildi · Konversiya · Birinchi javob · Summa** (sotuvchi bo‘yicha buyurtmalar). **Birinchi javob** = har murojaatda bitim sanasidan keyingi birinchi mijoz xabaridan (avtomatik emas) xodimning birinchi qo‘lda yozgan javobigacha yoki gaplashilgan qo‘ng‘iroqqacha daqiqalar; xodim bo‘yicha **mediana**. ≤ 5 daq — yaxshi, > 30 daq — qizil.
4. **To‘lov usullari**: har usul bo‘yicha so‘mdagi summa (dollar to‘lovlari buyurtma kursi bilan so‘mga; firma orqali to‘lovlar firma nomi bilan alohida), kattasidan kichigiga; pastda **chegirmalar jami** = har buyurtmada max(0, buyurtma summasi − to‘langan) yig‘indisi, va joriy kurs. To‘lov bo‘lmasa: «Bu davrda to‘lov yo‘q».
5. **Nega olmadi**: «Olmadi» bosqichidagi murojaatlar sabablari bo‘yicha (tanlangan sabab nomi yoki yozilgan matn; yo‘q bo‘lsa «Sabab yozilmagan»), soni va %. Bo‘lmasa: «✓ Bu davrda rad etilgan murojaat yo‘q».

---

## 9. Aniq bo‘lmay qolgan / e’tibor berish kerak bo‘lgan joylar
- Sozlamalardagi «Jarima qo‘shish» bilan qo‘shilgan yangi jarima turlari avtomatik hisobga kirmaydi; faqat uchta stavka ishlaydi.
- «Oylik stavkalari»dagi «−$0,20 / +$0,05 daqiqa» matni — eski qoidadan qolgan, hisobda ishlatilmaydi.
- Qo‘lda bonus kiritish maydoni yo‘q (faqat jarima); foyda summasi admin tomonidan qo‘lda kiritiladi.
- Brauzerdagi zaxira davomat hisobida imtiyoz 5 daqiqa, serverda 10 daqiqa (asosiy — server).
- Ombor dasturidan keladigan faollik belgisi davomatda «oxirgi yozuv» bo‘lib qolsa, xodimning qo‘lda «Ketdim» tugmasi ishlamasligi mumkin (ma’lum muammo sifatida qayd etilgan).
- Murabbiy sozlamasidagi «90 soniya» matni bilan haqiqiy 25 soniya chegarasi farq qiladi.
- «Takroriy vazifa» alohida funksiya sifatida yo‘q.
