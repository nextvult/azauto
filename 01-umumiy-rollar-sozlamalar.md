# 01. CRM umumiy tuzilishi: kirish, rollar, menyu, sozlamalar, telefon ilovalari, zaxira, nazorat

**Qisqa mazmun.** CRM — bitta tizim, brauzerda (kompyuter va telefon) ishlaydi. Xodim login va parol bilan kiradi, uning roliga qarab menyu va ruxsatlar o‘zgaradi. Chap tomonda sahifalar menyusi, tepada qidiruv, til, bildirishnoma va hisob menyusi bor. Admin «Sozlamalar» sahifasida butun tizimni (voronka, avtoxabarlar, oylik stavkalari, kanallar, xodimlar, zaxira va h.k.) boshqaradi. Bundan tashqari: brauzerni «ilova» qilib o‘rnatish, Android uchun ikkita ilova (CRM qobig‘i va SIM-qo‘ng‘iroqlar ilovasi), bildirishnomalar, soatlik zaxira va «Tizim holati» nazorati mavjud.

Bu hujjatda Ombor dasturi yozilmaydi (CRM bilan Ombor o‘rtasida bog‘lanish bor: Ombor xodimlari CRM xodimlari ro‘yxatidan olinadi va CRM’dagi tovar/qoldiq/buyurtma ma’lumotlari Omborga ulanadi).

---

## 1. Kirish, chiqish, sessiya, parol

### 1.1. Kirish sahifasi
- Sahifada ikkita maydon: **Login** va **Parol** (parol yonida «ko‘rsatish/yashirish» tugmasi) va **Kirish** tugmasi. Ikkala maydon majburiy.
- Chap tomonda brend bloki: «Savdo, suhbat va ombor — bitta oynada» shiori va qisqa belgilar ro‘yxati (Suhbatlar, Savdo voronkasi va h.k.). Faqat bezak; bosiladigan narsa emas. Telefonda bu blok qisqaradi.
- Login harflari katta-kichikligiga qaramaydi: kiritilgan login kichik harfga o‘tkaziladi, chekkadagi bo‘shliqlar olib tashlanadi, ichidagi ortiqcha bo‘shliqlar bittaga keltiriladi.
- Kirish tugmasi bosilganda tugma «band» holatga o‘tadi (kutish belgisi), natija kelgach qaytadi.
- Muvaffaqiyatli kirishda xodim bosh sahifaga o‘tadi (oxirgi ochiq sahifa emas, har doim boshlang‘ich).
- Xato xabarlari:
  - Login yoki parol noto‘g‘ri → «Login yoki parol noto‘g‘ri.»
  - Bir tarmoq manzilidan 15 daqiqa ichida 8 marta xato kiritilsa → «Juda ko‘p urinish. 15 daqiqadan keyin qayta urining.» Shu tarmoq manzili 15 daqiqa bloklanadi; muvaffaqiyatli kirish urinishlar hisobini tozalaydi.
  - **Usta** va **Kuryer** rolidagi xodim CRM’ga kira olmaydi (to‘g‘ri parol bilan ham). Ular faqat Telegram bot orqali ishlaydi. Kirish sahifasida bu holat uchun alohida xabar yo‘q — ularga ham «Login yoki parol noto‘g‘ri» ko‘rinadi.
  - Faolsizlantirilgan (o‘chirilgan) xodim kira olmaydi.
- Agar xodim boshqa qurilmadan shu login bilan kirilgani sababli chiqarib yuborilgan bo‘lsa, kirish sahifasi tepasida ogohlantirish chiqadi: «Bu login bilan boshqa kompyuterdan kirildi, shuning uchun bu yerdagi sessiya yopildi. Agar bu siz bo‘lmasangiz — adminga ayting va parolni almashtiring.»
- Kirish sahifasi ham «ilova» sifatida o‘rnatiladi (1.5 va 6-bo‘limga qarang) va kunduzgi/tungi rejimni oxirgi tanlovga ko‘ra ko‘rsatadi.

### 1.2. Sessiya qoidalari
- Kirgandan keyin sessiya **14 kun** amal qiladi (xodim chiqib ketmasa).
- **«Bir login — bitta joy» qoidasi** (admindan tashqari): oddiy xodim bir vaqtda ko‘pi bilan bitta kompyuterdan va bitta telefondan ishlay oladi. Bir turdagi yangi qurilmadan kirsa, eskisi avtomatik chiqib ketadi (eski qurilma kirish sahifasiga o‘tadi va yuqoridagi ogohlantirishni ko‘radi). Qurilma turlari: kompyuter brauzeri, telefon (shu jumladan Android CRM ilovasi), Ombor kompyuter dasturi, Ombor telefon ilovasi. Ombor dasturidan kirish CRM brauzeridagi sessiyani chiqarib yubormaydi — ular alohida hisoblanadi.
- **Admin** istalgan sondagi qurilmadan bir vaqtda ishlay oladi (hech kim chiqarilmaydi).
- Sessiya tugasa yoki bekor qilinsa, istalgan so‘rovda xodim kirish sahifasiga qaytariladi (qayta kirgach, kiritilmay qolgan o‘zgarishlar uchun 3.8-bandga qarang).

### 1.3. Chiqish
- Hisob oynasida (yoki yuqori o‘ngdagi shaxsiy menyuda) **Chiqish** tugmasi bor. Bosilganda shu qurilmadagi sessiya **serverda bekor qilinadi** (faqat brauzer eslab qolgan belgi o‘chib qolmaydi — eski sessiya qayta ishlamaydi) va kirish sahifasi ochiladi. Boshqa qurilmalardagi sessiyalarga ta’sir qilmaydi.

### 1.4. Parol almashtirish («Mening akkauntim»)
- Yuqori o‘ngdagi xodim ismi/avatar menyusidan «Mening akkauntim» ochiladi. Oynada: xodim ismi, login, ichki raqami (agar berilgan bo‘lsa) ko‘rinadi.
- Maydonlar (hammasi majburiy): **Hozirgi parol**, **Yangi parol** (kamida 8 belgi), **Yangi parol (yana bir marta)**.
- Tekshiruvlar: ikki yangi parol bir xil bo‘lishi shart («Yangi parollar bir xil emas»); hozirgi parol noto‘g‘ri bo‘lsa «Hozirgi parol noto‘g‘ri»; yangi parol 8 belgidan qisqa bo‘lsa «Yangi parol kamida 8 belgi bo‘lsin».
- Parol almashgach: **shu xodimning boshqa hamma qurilmalardagi sessiyalari yopiladi**, joriy qurilma ishlashda davom etadi.
- Shu oynada yana: «Ilova qilib o‘rnatish» tugmasi (agar brauzer hali ilova rejimida bo‘lmasa) va **Chiqish** tugmasi.
- Admin boshqa xodimning parolini «Sozlamalar → Xodimlar va loginlar» orqali almashtiradi (1.6 va 4-bo‘lim); o‘sha xodimning barcha sessiyalari yopiladi.
- Parol kamida 8 belgi — yangi xodim qo‘shishda ham, parol almashtirishda ham.

### 1.5. Xodim hisobini yaratish qoidalari
- Xodimlarni faqat **admin** qo‘shadi/tahrirlaydi/o‘chiradi («Sozlamalar → Xodimlar va loginlar»). Birinchi adminni serverda maxsus buyruq bilan yaratish mumkin (faqat o‘rnatishda).
- Login: 3–32 belgi, faqat lotin kichik harf, raqam, nuqta, pastki chiziq, defis, bo‘shliq; takrorlanmas. Ism majburiy.
- O‘zini o‘zi o‘chirish, o‘zini faolsizlantirish yoki o‘z rolini admindan boshqasiga o‘zgartirish mumkin emas («O‘zingizni o‘chirib yoki admin’dan chiqarib bo‘lmaydi»).
- Xodim roli o‘zgarsa, faolsizlantirilsa, paroli almashsa yoki butunlay o‘chirilsa — uning barcha sessiyalari darhol yopiladi. Faolsizlantirilgan xodim qayta yoqilsa ham eski sessiya ishlamaydi.
- Xodim o‘chirilganda Ombor dasturidagi ruxsatlari ham tozalanadi.

---

## 2. Rollar va ruxsatlar

CRM’da **5 ta rol** bor: **Admin**, **Operator** (dona savdo), **Optom menejer**, **Usta**, **Kuryer**.

| Rol | Qayerdan ishlaydi | Qisqa tavsif |
|---|---|---|
| **Admin** | CRM (kompyuter/telefon) | Hamma narsani ko‘radi va o‘zgartiradi: barcha xodimlar mijozlari, sozlamalar, oylik, analitika, zaxira. Dona va Optom bo‘limlari o‘rtasida almashtirib ko‘ra oladi. Davomat belgilamaydi (unga davomat tugmasi chiqmaydi, «keldi/ketdi» hisoblanmaydi). |
| **Operator** | CRM | Dona (chakana) savdo bo‘limi xodimi. O‘z mijozlari va o‘z vazifalari bilan ishlaydi. Admin sahifalari (Sozlamalar, Analitika) yo‘q. |
| **Optom menejer** | CRM | Optom (ulgurji) bo‘limi xodimi. Operator bilan bir xil huquqlar, lekin faqat optom mijozlari, optom voronkasi va optom Telegram raqamlari bilan ishlaydi. |
| **Usta** | Faqat Telegram bot | CRM’ga kirmaydi. Bot orqali «Keldim/Ketdim» (joylashuv bilan), «Dam olish kuni» va bajargan ishini (xizmat ro‘yxatidan) qo‘shadi. Oyligi alohida hisoblanadi (xizmatlar bo‘yicha). |
| **Kuryer** | Faqat Telegram bot | CRM’ga kirmaydi. Bot orqali yetkazish buyurtmalarini oladi/bajaradi; har yetkazish uchun zona narxi to‘lanadi, oklad yo‘q. |

> Foydalanuvchi interfeysida rol nomlari: «Admin», «Operator», «Optom menejer», «🔧 Usta», «🚚 Kuryer».

### 2.1. Dona / Optom bo‘linishi (butun CRM bo‘ylab)
- Har bir mijoz yo **dona**, yo **optom** (ulgurji) hisoblanadi. Operator faqat dona mijozlarni, Optom menejer faqat optom mijozlarni ko‘radi. Mijoz qaysi bo‘limda ekani mijoz kartasida ko‘rinadi va «Optomga o‘tkazish» / «Donaga qaytarish» tugmasi bilan almashtiriladi: dona mijozni optomga operator ham admin ham o‘tkazadi; optom mijozni donaga optom menejer yoki admin qaytaradi.
- **Admin** yuqorida **«Dona | Optom»** almashtirgichiga ega: tanlangan rejimga qarab butun CRM (mijozlar, voronka, xodimlar ro‘yxati, taqsimlash, avtoxabarlar) shu bo‘limga o‘tadi. Tanlov brauzerda eslab qolinadi.
- Telegram akkaunt/raqam ham bo‘limga biriktiriladi (Sozlamalar → Telegram): shu raqamga yozgan yangi mijoz o‘sha bo‘limga tushadi. Telefon ilovasi (SIM) ham bo‘limga biriktiriladi.
- Optom menejer uchun «Pochta hisoblash» sahifasi chiqmaydi (u faqat dona rejimida bor).

### 2.2. Ruxsatlar jadvali (nima ko‘rinadi va nima qilinadi)

«✓» — bor, «—» — yo‘q, «o‘ziniki» — faqat o‘z yozuvlari.

| Imkoniyat | Admin | Operator | Optom menejer | Usta / Kuryer |
|---|---|---|---|---|
| CRM’ga kirish | ✓ | ✓ | ✓ | — (faqat bot) |
| Bir vaqtda bir nechta qurilmadan ishlash | ✓ | — (1 kompyuter + 1 telefon) | — (xuddi shunday) | — |
| Ish stoli, Suhbatlar, Savdo, Vazifalar, Mijozlar, Pochta, To‘lovlar, Kuryer va usta sahifalari | ✓ | ✓ | ✓ | — |
| «Mening oyligim» (Xodimlar sahifasi cheklangan ko‘rinishi) | to‘liq «Xodimlar» | o‘ziniki | o‘ziniki | — |
| Analitika sahifasi | ✓ | — | — | — |
| Sozlamalar sahifasi (butunlay) | ✓ | — | — | — |
| Tizim holati paneli (Ish stolida kartochka, tepada belgi) | ✓ | — | — | — |
| Barcha xodimlarning mijoz/bitim/vazifalarini ko‘rish | ✓ | faqat o‘ziniki (mas’ul bo‘lgan mijozlari); mas’ulsiz yangilar «Yangi kelganlar»da hamma ko‘radi | xuddi shunday (optom bo‘limida) | — |
| Mijozlar sahifasida «mas’ul bo‘yicha» filtr | ✓ | — | — | — |
| Mijozga mas’ul tayinlash/almashtirish (bitta yoki ko‘p tanlab) | ✓ | — | — | — |
| «Yangi kelganlar»dan mijozni xodimga berish | ✓ | — (o‘zi birinchi javob bersa, o‘ziga biriktiriladi) | — | — |
| Mijozlarni savatga yuborish, savatdan tiklash | ✓ | — | — | — |
| Mijozlar ro‘yxatini jadval fayliga yuklab olish, ko‘plab vazifa qo‘yish | ✓ | — | — | — |
| Ikki mijoz kartasini birlashtirish | ✓ | ✓ | ✓ | — |
| Boshqa xodimning mijoziga yozish/uning qo‘ng‘irog‘ini ko‘tarish | ✓ (sababsiz) | ✓ — sabab ko‘rsatish shart (2.3) | ✓ — sabab shart | — |
| Mijoz kartasida «O‘zgarishlar tarixi»ni ko‘rish | ✓ | — | — | — |
| Faqat admin ko‘radigan ichki izohlar | ✓ | — | — | — |
| Buyurtmani «Berildi» deb tasdiqlash / bekor qilish | ✓ | — | — | — |
| Yangi buyurtma yaratish, qo‘lda «Sotildi» belgilash | ✓ | ✓ | ✓ | — |
| Tovarlar tannarxini ko‘rish | ✓ | — (tannarx berilmaydi) | — | — |
| Kuryer zonasi narxlarini ko‘rish | ✓ | — (faqat zona nomi) | — | — |
| Oylik, davomat va oylik namunasi ma’lumotlari | hamma xodimniki | faqat o‘ziniki | faqat o‘ziniki | — |
| Xodimlarning ish jadvalidagi oklad (so‘m) | ✓ | faqat o‘zining | faqat o‘zining | — |
| Jarima qo‘shish/o‘chirish, oy yopish, oylik hisobini tahrirlash | ✓ | — | — | — |
| Davomat: o‘zi «Ishga keldim/Ketdim» bosish | — (admin uchun yo‘q) | ✓ (faqat do‘kon interneti/GPS yaqinida) | ✓ | bot orqali (joylashuv bilan) |
| Davomatni qo‘lda tuzatish/o‘chirish, do‘kon IP/GPS sozlash | ✓ | — | — | — |
| Kolodka katalogi (qidirish) | ✓ | ✓ | ✓ | — |
| Katalogga kartochka qo‘shish/tahrirlash | ✓ | ✓ | ✓ | — |
| Katalogdan kartochka yoki OE bog‘lanishini o‘chirish | ✓ | — | — | — |
| AI yordamchi (javob taklifi, xulosa), ovozni matnga o‘girish | ✓ | ✓ (soatiga limit bor, 2.4) | ✓ | — |
| Pullik AI amallari (katalogga rasm/matn orqali kiritish) | ✓ | ✓ (soatiga limit) | ✓ | — |
| Tayyor prays faylini yuklash | ✓ | — | — | — |
| Telegram bot orqali o‘ziga bog‘lanish havolasini olish | ✓ (istalgan xodim uchun) | faqat o‘zi uchun | faqat o‘zi uchun | — |
| Kanallarni ulash (Telegram, Instagram, WhatsApp, Messenger, SMS, Payme/Click, AI, 1C, Aisha), xodimlar, zaxira, nazorat | ✓ | — | — | — |
| Tayyor javob shablonlarini ishlatish («/» menyusi) | ✓ | ✓ | ✓ | — |
| Shablonlarni yaratish/o‘zgartirish/o‘chirish | ✓ | — | — | — |
| Telefon: mijozga CRM’dan qo‘ng‘iroq qilish | ✓ | ✓ | ✓ | — |
| Telefon ilovasi (SIM) ulash kodini yaratish, telefonni ajratish | ✓ | — | — | — |

**Qo‘shimcha cheklovlar (server tomonida majburlanadi):**
- Operator/optom menejer quyidagilarni saqlay olmaydi (saqlash urinishi jimgina o‘tkazib yuboriladi): sozlamalar, oylik namunalari, ish jadvallari, tovarlar ro‘yxati, oylik hisoblari, davomat yozuvlari (davomatni faqat server o‘zi yozadi).
- Oylik va davomat ma’lumotlari boshqa xodimlarga umuman yuborilmaydi; boshqalarning ish jadvalida faqat ish vaqti va dam olish kunlari qoladi (oklad olib tashlanadi).
- Tovarlar ro‘yxatida admin bo‘lmagan xodimga tannarx (ichki xarid narxi) berilmaydi.
- Bir mijozga bir vaqtda ikki xodim birinchi bo‘lib javob bersa, faqat birinchisi mas’ul bo‘ladi, ikkinchisining yozuvi saqlanmaydi va unga «mijozni boshqa xodim oldi» deb xabar beriladi (3.9).
- Faqat dona mijozlar uchun: xodim boshqa xodimning mijoziga sababsiz xabar yuborsa, yozuv saqlanmaydi.

### 2.3. Boshqa xodimning mijoziga yozish: «sabab» qoidasi
- Operator/optom menejer boshqa xodim mas’ul bo‘lgan mijozga yozmoqchi bo‘lsa yoki uning qo‘ng‘irog‘ini ko‘tarsa, **sabab oynasi** ochiladi (har kuni, har mijoz uchun bir marta so‘raladi). Sabablar: «Mas’ul joyida yo‘q», «Mas’ul ish vaqtida emas», «Mas’ul band», «Mas’ulning iltimosiga ko‘ra», «Mijoz shu xodimni so‘radi», «Boshqa sabab» (izoh bilan). Qo‘ng‘iroq tugagach ham sabab so‘raladi.
- Natija: mas’ul o‘zgarmaydi; **«Aralashuvlar jurnali»**ga yoziladi (Sozlamalar → Aralashuvlar jurnali) va mas’ul xodimga bildirishnoma boradi: «… mijozingizga yozdi / mijozingiz bilan gaplashdi: sabab».
- Admin bu qoidaga bo‘ysunmaydi.

### 2.4. Limitlar
- Bitta xodimga 1 soatda: AI so‘rovlari 300 tagacha, ovozni matnga o‘girish 200 tagacha, katalogga matn orqali kiritish 60 tagacha, rasm orqali kiritish 150 tagacha. Oshsa — «limit» xabari.

---

## 3. Asosiy ekran tuzilishi

### 3.1. Chap menyu
Menyu uchta guruhga bo‘lingan: **Asosiy**, **Savdo**, **Boshqaruv** (admin bo‘lmaganlarga «Shaxsiy» deb ataladi, faqat «Mening oyligim» bor). Menyu tugmalarida ikonka va nom; tugmalarda **sanoq belgisi** ko‘rinadi: Suhbatlar yonida — o‘qilmagan suhbatlar soni; Vazifalar yonida — muddati o‘tgan vazifalar soni (operator uchun faqat o‘zinikilar). Menyuni yig‘ish tugmasi bor (faqat ikonkalar qoladi, ustiga olib borilsa nom chiqadi); tanlov eslab qolinadi. Telefonda (kenglik ≤ 680 px) menyu avtomatik ikonka ko‘rinishida torayadi.

| № | Menyu nomi | Kimga | Nima uchun (qisqa) |
|---|---|---|---|
| 1 | **Ish stoli** | hamma | Bugungi ish bir qarashda: bugungi/muddati o‘tgan vazifalar, ochiq bitimlar, buyurtmalar, jamoa holati (admin), tizim holati kartochkasi (admin). |
| 2 | **Suhbatlar** | hamma | Hamma kanaldagi (Instagram, Telegram, WhatsApp, Messenger, SMS, telefon) yozishmalar bitta joyda; «Yangi kelganlar» alohida ro‘yxat. |
| 3 | **Savdo** | hamma | Murojaatdan sotuvgacha voronka (kanban) va buyurtmalar/to‘lovlar ro‘yxati; «Yangi murojaat» va «Yangi buyurtma» tugmalari. |
| 4 | **Pochta hisoblash** | faqat Dona rejimida | Pochta orqali yuborish narxini og‘irlik bo‘yicha hisoblash (admin narxlarni sozlaydi). |
| 5 | **Katalog (FMSI)** | hamma (menyuda yashirilgan, boshqa joylardan ochiladi) | FMSI, MONAER, SP, XL, OE raqam yoki mashina bo‘yicha kolodka qidirish. |
| 6 | **To‘lovlar** | hamma | Mijozlar chatga tashlagan to‘lov cheklari (AI o‘qigan): summa/ism bo‘yicha qidirish. |
| 7 | **Kuryer va usta** | hamma | Yetkazishlar va usta ishlari ro‘yxati. |
| 8 | **Vazifalar** | hamma | Bugungi vazifalar (muddati o‘tgan / bugun / keyingi kunlar). |
| 9 | **Mijozlar** | hamma | Yagona mijoz bazasi; filtrlar: Hammasi, Xarid qilganlar, Hali olmaganlar, Tovar so‘rovlari, Shikoyatlar. |
| 10 | **Xodimlar** (admin) / **Mening oyligim** (qolganlar) | hamma | Admin: jamoa, oylik, davomat, ish jadvali. Boshqalar: o‘z oyligi va davomati. |
| 11 | **Analitika** | faqat admin | Savdo natijalari, xodimlar bo‘yicha ko‘rsatkichlar. |
| 12 | **Sozlamalar** | faqat admin | Butun tizim sozlamalari (4-bo‘lim). |

Menyuning pastki qismida «KALODKA.UZ CRM» yozuvi va joriy bo‘lim (Dona yoki Optom) ko‘rsatiladi.

Sahifalar ichidagi batafsil funksiyalar boshqa hujjatlarda yoziladi; bu yerda faqat umumiy rol.

### 3.2. Yuqori panel
Chapdan o‘ngga: sahifa nomi, uning ostida yo‘l («guruh › sahifa · Dona/Optom savdo») va quyidagilar:
- **Qidiruv** (hamma sahifada bir xil): «Mijoz, telefon yoki buyurtma qidirish». Klaviatura yorlig‘i **Ctrl+K** (qidiruv maydoniga o‘tadi). Kamida 2 belgi yozilganda mijozlar (ism, ID, telefon, ijtimoiy tarmoq nomlari; kirill/lotin farqsiz) va, agar raqam yozilsa, buyurtma raqamlari bo‘yicha 8 tagacha mijoz va 4 tagacha buyurtma natijasi chiqadi. Natija bosilsa mijoz kartasi ochiladi; Enter — birinchi natija; Esc — tozalash. Operatorga faqat o‘z bo‘limidagi mijozlar chiqadi. Bundan tashqari Suhbatlar, Savdo, Mijozlar, Vazifalar va Sozlamalarda o‘z qidiruv maydoni bor.
- **«+ Buyurtma»** tugmasi — istalgan sahifadan yangi buyurtma boshlaydi.
- **Davomat tugmasi** (admin bo‘lmaganlarga): «Ishga keldim» yoki ishdaligida «Ishdaman · 09:12 · Ketdim». Qoidasi 3.7-bandda.
- **Tizim holati belgisi** (faqat admin, faqat muammo bo‘lsa ko‘rinadi): «⚠ 2» kabi; bosilsa tizim holati oynasi ochiladi (7-bo‘lim).
- **Bildirishnoma qo‘ng‘irog‘i** 🔔 — o‘qilmagan bildirishnomalar soni bilan (99 dan oshsa «99+»). Bosilsa bildirishnomalar oynasi (3.5).
- **Xodim menyusi** (ism va avatar): ochiladigan ro‘yxat:
  - Xodim ismi va roli;
  - **Mening akkauntim** (parol almashtirish, 1.4);
  - **Ko‘rinish**: Savdo turi (Dona | Optom — faqat admin), **Til** (UZ | RU), **Qorong‘i fon** (yoqish/o‘chirish), **Ovozli bildirishnoma** (yoqish/o‘chirish);
  - **Tizim**: tizim holati (admin), «Yangilash» va «Ilova qilib o‘rnatish» tugmalari (kerak bo‘lganda);
  - **Chiqish**.
- Davomat tugmasi, tizim holati belgisi va yangilash tugmasi menyuning o‘zida yoki panelda joylashishi ekran kengligiga qarab o‘zgaradi.

### 3.3. Til almashtirish (uz / ru)
- Interfeys **o‘zbek (lotin)** va **rus** tillarida. Almashtirgich: xodim menyusida «UZ | RU». Almashtirilganda hamma matn, sarlavha, tugma va xabarlar o‘sha zahoti o‘zgaradi. Tanlov **shu brauzerda** eslab qolinadi (boshqa qurilmaga o‘tmaydi); standart — o‘zbekcha.
- Bu interfeys tili. Mijozga yuboriladigan xabar tili alohida (mijozning afzal tili; avtoxabarlar va shablonlar har ikki tilda yoziladi, mijozning tiliga qarab tanlanadi).
- Chat yozish maydonida ruscha lotin/kirill farqsiz qidiruv ishlaydi (to‘lov cheklarini topishda ham).

### 3.4. Qorong‘i/yorug‘ rejim va ovoz
- Standart — qorong‘i rejim. Menyudagi «Qorong‘i fon» tugmasi yorug‘ ↔ qorong‘i almashtiradi (brauzerda eslab qolinadi; kirish sahifasi ham shuni hisobga oladi).
- «Ovozli bildirishnoma»: yoqiq bo‘lsa, ekran ochiq paytda yangi xabar kelganda qisqa signal chaladi (xabar uchun — ikki ohangli; o‘tkazib yuborilgan qo‘ng‘iroq va xodimga tegishli ogohlantirish uchun — boshqa signal; forma arizasi — qo‘ng‘iroq ohangi). Yoqilganda brauzer ekran bildirishnomasiga ruxsat so‘raydi; sahifa orqa fonda bo‘lsa, kompyuter bildirishnomasi chiqadi (bosilsa o‘sha mijoz ochiladi).
- Operatorga faqat o‘zining (yoki mas’ulsiz) mijozlari bo‘yicha signal beriladi; admin hammasini eshitadi.

### 3.5. Bildirishnomalar (qo‘ng‘iroq belgisi)
- Bosilganda oyna ochiladi: eng yangisi tepada; har qatorda matn, takrorlangan bo‘lsa «× n», vaqt, mijoz ismi va **Ochish** tugmasi (mijoz kartasini ochadi va bildirishnomani o‘qilgan deb belgilaydi). Tepada **«Hammasini o‘qildi»** tugmasi. Bildirishnoma bo‘lmasa «Bildirishnoma yo‘q».
- Bir mijoz bo‘yicha bir turdagi o‘qilmagan bildirishnoma takrorlansa, yangisi qo‘shilmay, soni oshiriladi.
- Turlari: yangi xabar, javobsiz qo‘ng‘iroq, forma arizasi («5 daqiqa ichida qo‘ng‘iroq qiling»), «javob yo‘q — tekshiring», yangi murojaat («kim birinchi javob bersa, o‘sha oladi» yoki «sizga biriktirildi»), mijoz boshqa xodimga yozganda mas’ulga «mijozingizga yozdi/gaplashdi: sabab», eslatma (@ bilan chaqirish), xabar yuborilmay qolgani, shikoyat, tovar so‘rovi.
- Admin bo‘lmagan xodim boshqa xodimlarga mo‘ljallangan «mas’ulga/chaqiruv» turidagi bildirishnomalarni ko‘rmaydi — faqat o‘ziga qaratilganlarini.
- Bundan tashqari **tizimdan tashqari bildirishnomalar** (telefon/kompyuter ekraniga, ilova yopiq bo‘lsa ham) — 6-bo‘lim.

### 3.6. Oflayn va aloqa holati
- **Internet uzilsa:** sahifa tepasida «⚠ Internet aloqasi yo‘q. Xabarlar aloqa tiklangach yuboriladi.» chiziqchasi chiqadi, aloqa tiklangach yo‘qoladi.
- **Server bilan aloqa yo‘q (saqlash muvaffaqiyatsiz):** «Server bilan aloqa yo‘q. O‘zgarishlar aloqa tiklanganda saqlanadi.» xabari; har 5 soniyada qayta uriniladi; tiklanganda «Aloqa tiklandi — saqlandi».
- **Sekin aloqa:** so‘rov 0,3 soniyadan uzoq cho‘zilsa, sahifa sarlavhasi yonida aylanuvchi belgi va tepada yupqa qizil chiziq chiqadi; 4 soniyadan oshsa pastda «Aloqa sekin — kutilmoqda…», javob umuman bo‘lmasa «Server javob bermadi. Internetni tekshiring.» va **Qayta urinish** tugmasi. So‘rovni boshlagan tugma javob kelguncha band turadi (ikki marta bosilmasin).
- **Brauzer ilovasi (o‘rnatilgan CRM)** internet yo‘q paytda oddiy «Internet aloqasi yo‘q — aloqa tiklangach o‘zi ochiladi» sahifasini ko‘rsatadi; ma’lumotlar oflayn saqlanmaydi (CRM doim serverdan yangi ma’lumot oladi).
- **Telefon CRM ilovasi (Android):** aloqa yo‘q bo‘lsa «Internet aloqasi yo‘q» sahifasi va «Qayta urinish» tugmasi; har 5 soniyada tekshirib, aloqa tiklansa CRM’ni o‘zi ochadi.

### 3.7. Davomat tugmasi (yuqorida)
- Admin bo‘lmagan xodimga ko‘rinadi: «**Ishga keldim**» → bosilgach «**Ishdaman · HH:MM  Ketdim**»; tugatilgan kundan keyin «Qaytib keldim».
- Faqat **do‘kon interneti** (admin belgilagan Wi‑Fi) yoki **do‘kon yonida (GPS)** qabul qilinadi. Birinchi urinish internet bo‘yicha; qabul bo‘lmasa, joylashuv so‘raladi (telefonda GPS ruxsati kerak). Xabarlar: «Bugun allaqachon “keldim” bosilgan», «Avval “Ishga keldim” bosing», «Siz do‘kondan uzoqdasiz (N m)», «Do‘kon internetida emassiz. Telefonda joylashuvga (GPS) ruxsat bering.», «Admin hali do‘kon internetini/joyini belgilamagan».
- «Ketdim» bosilganda tasdiq so‘raladi.
- **Avtomatik:** xodim «Ishga keldim»ni bosmasa ham, kunning birinchi harakati (CRM’da biror amal) do‘kon zonasida bo‘lsa avtomatik «keldi» deb yoziladi; kun oxirida «ketdi» = o‘sha kuni do‘kon zonasidagi oxirgi harakat vaqti (ertasi kuni avtomatik yopiladi). Joylashuvga ruxsat berilgan telefon har 10 daqiqada jimgina tekshiriladi — do‘kon radiusida bo‘lsa «ofisda» hisoblanadi.
- Ofis internetini tizim o‘zi ham o‘rganadi: bir kunda bitta tarmoqdan 2 va undan ko‘p xodim kompyuterdan kirsa yoki shu tarmoqdan kimdir GPS bilan do‘kon yonida tasdiqlansa, u tarmoq «ofis» deb qabul qilinadi (ish vaqti 07:00–20:00 oralig‘ida), va xodimlarning «keldi» vaqti ularning shu tarmoqdagi birinchi harakatiga qo‘yiladi. Provayder o‘zgartirsa ham bir xil kichik tarmoq (oxirgi raqamigacha bir xil) ofis hisoblanadi.
- Xodimning boshqa qurilmasidan faqat telefon/Telegram bot orqali ham «Keldim/Ketdim» qabul qilinadi (usta uchun asosiy usul).
- Davomat va ish jadvali natijalari oylikka ta’sir qiladi (kechikish, kam ishlangan vaqt, kelmagan kun) — «Xodimlar» sahifasi hujjatida batafsil.

### 3.8. Ma’lumot yuklanishi va saqlanish
- CRM ochilganda avval **asosiy (yengil) holat** yuklanadi — sahifa tez ochiladi; katta ro‘yxatlar (mijozlar, murojaatlar, xabarlar, vazifalar, qo‘ng‘iroqlar, fayllar) **orqa fonda bo‘lak-bo‘lak** to‘ldiriladi. Shu paytda pastki chap burchakda «Ma’lumot yuklanmoqda…» belgisi turadi; yuklanishda xato bo‘lsa «Ma’lumot to‘liq yuklanmadi — qayta urinilmoqda…». Agar qidiruv yuklanish tugamasdan ishlatilsa, belgi «Qidiruv to‘liq emas — ma’lumot yuklanmoqda…» deb ogohlantiradi.
- Eski xabarlar va tarix hamma vaqt yuklanmaydi: oxirgi **45 kunlik** yozishma va tarix ochiladi; mijoz kartasi ochilganda uning to‘liq tarixi (yuqoriga aylantirilganda «eski xabarlar») alohida yuklanadi.
- **Avtomatik saqlash:** har bir o‘zgarish ~0,4 soniyadan keyin serverga yuboriladi (alohida «Saqlash» tugmasi kerak emas — faqat Sozlamalar ichidagi ayrim formalarda «Saqlash» bor). Brauzer oynasi yopilsa ham yuborilmay qolgan o‘zgarishlar saqlanishga harakat qiladi.
- **Jonli yangilanish:** har 4 soniyada server o‘zgarishlari (boshqa xodimlar, kanallardan kelgan xabarlar) olinadi va ekran avtomatik yangilanadi; yozish paytida qiymatni buzmaslik uchun ochiq oyna/forma qayta chizilmaydi (sahifa fon holatidan qaytganda yangilanadi).
- **Boshqa xodim hozir qaysi mijozni ochgan/yozayotgani** boshqa xodimlarga ko‘rinadi (mijoz kartasida «shu mijoz bilan … ishlayapti/yozyapti» ko‘rsatkichi).
- **Yangi versiya:** CRM yangilanganda sahifa pastida «✨ Yangi versiya bor — Yangilash» paneli chiqadi. Agar eski sahifa yangi server bilan mos kelmay qolsa (o‘zgarishlar saqlanmasligi mumkin), panel qizil bo‘ladi: «Yangilash kerak — CRM yangi versiyasi qo‘yilgan, o‘zgarishlar saqlanmayapti» (yopib bo‘lmaydi).
- Server ochiq-yopiq eski sessiyani aniqlasa (boshqa qurilma kirdi) — sahifa kirish oynasiga o‘tadi (1.2).

### 3.9. Mijoz bir vaqtning o‘zida ikki xodimga tushmasligi
- Yangi lid qabul qilinganda «kim oldi»ni faqat server hal qiladi: birinchi bo‘lib «Qabul qilish» yoki javob yozgan xodim mas’ul bo‘ladi, ikkinchi xodimga «mijozni boshqa xodim oldi» deb ko‘rsatiladi va uning yozgan xabari yuborilmaydi.
- Mas’ulsiz dona mijozga xodim birinchi bo‘lib xabar yozsa, u **avtomatik mas’ul bo‘ladi** (tarixda «birinchi yozdi — avtomatik biriktirildi»).

### 3.10. Telefon (mobil) ko‘rinishi
- Kenglik ≤ 680 px: menyu torayadi (faqat ikonkalar), mijoz kartasida chap panel ochiladigan «ⓘ» tugmasi bilan, chat ekrani butun kenglikda, xabarga bosganda javob/nusxa tugmalari chiqadi, yozish maydoni o‘zi kattalashadi; klaviatura ochilganda chat sakramaydi.
- Telefonda **kompyuterga xos Sozlamalar bo‘limlari yashiriladi**: Telegram, Telegram akkaunt, WhatsApp, Instagram, Messenger, SMS, AI yordamchi, Ovoz→matn, Zaxira va tarix, Onlayn to‘lov. Qolgan sozlamalar ochiladi.

### 3.11. Klaviatura qisqartmalari va qulayliklar
- **Ctrl+K** — qidiruv; **Esc** — ochiq oyna/chat/qidiruvni yopish; **/** (chatda) — tayyor javoblar menyusi (yuqori/pastga strelka bilan tanlash, Enter — qo‘yish, Esc — yopish); **Ctrl+V** (chat ochiq) — nusxalangan rasm/skrinshotni chatga fayl sifatida qo‘shadi.
- Mijozga yuborishda har safar «Yuborish» bosiladi; shablon matni yozish maydoniga qo‘yiladi va yuqorida «Shablon: … Matnni tekshiring, kerak bo‘lsa o‘zgartiring va “Yuborish”ni bosing» eslatmasi chiqadi (Bekor qilish tugmasi bilan).

---

## 4. Sozlamalar sahifasi (faqat admin)

Sahifa tepasida: «Boshqaruv sozlamalari» va «O‘zgarishlar serverga saqlanadi». Chap tomonda bo‘limlar ro‘yxati (yuqorida qidiruv maydoni: «Sozlama qidirish…» — bo‘lim nomi bo‘yicha ro‘yxatni filtrlaydi), o‘ngda tanlangan bo‘lim. **Dona | Optom** almashtirgichi bu sahifaning ham yuqorisida: Voronka, Taqsimlash va Avtoxabarlar bo‘limlari tanlangan bo‘lim (Dona yoki Optom) uchun alohida.

Bo‘limlar ro‘yxati va guruhlari (menyuda shu tartibda): 

**Savdo:** Voronka bosqichlari · Murojaatlarni taqsimlash · Lid manbalari · Avtoxabarlar · Tayyor javoblar (/) · Eslatma va smena · Onlayn to‘lov (Payme/Click).
**Mijozlar va jamoa:** Mijoz maydonlari · Xodimlar va loginlar · Oylik stavkalari · Xizmatlar (usta narxlari) · Yetkazib berish (kuryer) · Aralashuvlar jurnali.
**Kanallar va AI:** Telegram · Telegram akkaunt · WhatsApp · Instagram · Messenger · SMS (Eskiz) · Telefon ilovasi (Android) · Davomat (do‘kon IP/GPS) · AI yordamchi · Ovoz → matn (Aisha) · Suhbat murabbiyi (bot).
**Tizim:** Tizim holati · Zaxira va tarix.

(Kodda «1C ma’lumotlari», «Dasturchi uchun qoidalar», «Sinov rejimi», «1C katalogi (ulash)» bo‘limlari ham mavjud, lekin ro‘yxatda ko‘rinmaydi — «(ehtimol ishlatilmaydi)»: 4.20-bandga qarang.)

### 4.1. Voronka bosqichlari
- Tanlangan bo‘lim (Dona yoki Optom) voronkasi bosqichlarini tahrirlash. Har bosqich qatori: tartib raqami, **rang tanlagich**, nomi **o‘zbekcha** va **ruscha** (ikkalasi majburiy: «Har bir bosqichga nom yozing»), bosqichdagi bitimlar soni, **↑ ↓** (tartibni almashtirish), **✕** (o‘chirish).
- Ichida bitim bor bosqichni o‘chirib bo‘lmaydi («Avval bitimlarni boshqa bosqichga o‘tkazing»); kamida 1 ta bosqich qolishi shart.
- Qo‘shimcha doimiy (o‘zgartirilmaydigan) ikki bosqich: **Sotildi/Buyurtma berildi** («buyurtma berilganda avtomatik») va **Sotilmadi** («sabab tanlab yopiladi»).
- **+ Bosqich qo‘shish** yangi bosqich qo‘shadi (standart nomi «Yangi bosqich», kulrang), **Saqlash** — saqlaydi (o‘zgarishlar tarixiga yoziladi), **Bekor qilish** — qoralamani tashlaydi.

### 4.2. Murojaatlarni taqsimlash
- Yangi mijoz yozganda yoki qo‘ng‘iroq qilganda murojaat kimga tushishi.
- **1. Qanday taqsimlansin** (ikki rejim, bittasi tanlanadi):
  - **Navbat bilan (avtomatik)** — har yangi murojaat smenadagi operatorlarga navbatma-navbat beriladi, hamma teng ish oladi. Dam olish kunidagi xodimga berilmaydi; smenada hech kim bo‘lmasa murojaat «Yangi kelganlar»ga tushadi.
  - **Kim birinchi javob bersa** — murojaat «Yangi kelganlar»da turadi; birinchi yozgan operatorga biriktiriladi.
- **2. Operatorlar, smena va dam olish kunlari** — har operator uchun kartochka: ish vaqti (boshlanish–tugash) va kunlik me’yor; «Murojaat oladi / Murojaat olmaydi» tumbleri (taqsimotda qatnashish); holat: «✓ Bugun ishda» / «🌙 Bugun dam olish kuni» / «Taqsimotdan chiqarilgan»; bugungi davomat; keyingi dam olish kunlari (4 tagacha). Dam olish kunini xodimning o‘zi Telegram botda «🌙 Dam olish kuni» tugmasi bilan belgilaydi. Ish vaqti va me’yor — «Xodimlar → Jadval va stavkalar» da; «Ochish →» havolasi o‘sha yerga o‘tkazadi.
- Operator yo‘q bo‘lsa — «Xodimlar va loginlar»ga o‘tish tugmasi.
- Dona va Optom uchun alohida sozlanadi (Optom uchun yangi qo‘shilgan menejer avtomatik taqsimotga qo‘shiladi).
- Rejim o‘zgartirilishi va tumbler darhol saqlanadi.

### 4.3. Avtoxabarlar (har bosqichning o‘z xabari)
- Yuqorida bosqichlar tugmalari (voronka bosqichlari + «Sotildi» + «Sotilmadi»); tanlangan bosqich uchun:
  - **Avtoxabar yoqilgan** (belgi).
  - **Necha soatdan keyin yuborilsin** (soat; 0 — darhol).
  - **Bir mijozga necha marta** (limit, kamida 1).
  - **Yuborish boshlanishi / tugashi** (vaqt oralig‘i, Toshkent vaqti).
  - **Matn: Русский va O‘zbekcha** (mijoz tiliga qarab tanlanadi).
  - **Rasm yoki fayl** (2 MB gacha), «Faylni olib tashlash».
- Qoidalar (sahifadagi izoh): mijoz javob yozsa yoki bosqich o‘zgarsa eski taymer bekor qilinadi; qo‘lda qo‘yilgan sana ustun; bot vazifani yopmaydi.
- Server qoidalari: faqat **oxirgi xabar bizniki** (mijoz javob bermagan), qoida yoqilgan, belgilangan soat o‘tgan, yuborish oralig‘ida bo‘lsa yuboriladi; yangi qoida eski suhbatlarga birdan yopirilmaydi — faqat muddati endi kelganlarga (muddatdan keyin 24 soat ichida); Instagram/Messenger/WhatsApp’da mijoz oxirgi marta 23 soatdan oldin yozgan bo‘lsa yuborilmaydi (Meta 24 soat qoidasi); qaytgan/bloklangan/pauzadagi mijozga, qo‘lda belgilangan sanali vazifasi borga va yopilgan bitimga yuborilmaydi.
- **Shu bosqichni saqlash** tugmasi.

### 4.4. Tayyor javoblar (/)
- Chatda «/» yozilganda chiqadigan shablonlar ro‘yxati. Ro‘yxat: «/buyruq · nom» va matnning boshi; har birida **Tahrirlash** va **✕**.
- **+ Shablon** → oyna: **Buyruq** («/» belgisiz; takrorlanmasligi shart), **Nomi**, **Русский** matn, **O‘zbekcha** matn. Matnda `{client}` (mijoz ismi) va `{operator}` (xodim ismi) o‘rniga qiymat qo‘yiladi.
- Buyruq va nom majburiy; takror buyruq rad etiladi («Buyruq va nomni tekshiring: takror bo‘lmasin»).
- Boshlang‘ich shablonlar: Salomlashish («salom»), Avtomobil («avto») va boshqalar; qo‘shimcha ichki shablonlar (masalan, Telegram havolasini SMS qilish) ham bor.

### 4.5. Eslatma va smena (avtomatika)
- **Kolodka almashtirish eslatmasi:** mijozga buyurtma berilgach, CRM shuncha kundan keyin mas’ul operatorga «Mijozga qo‘ng‘iroq qiling — kolodka almashtirish vaqti keldi» vazifasini o‘zi qo‘yadi. Kunlar **mashina turiga** (Benzin, Gibrid, Elektr va admin qo‘shgan boshqa turlar, masalan Gaz/metan, Taksi) va **sotilgan mahsulotga** (kalodka, apornik, disk…) qarab olinadi.
  - Har tur kartochkasi: tur nomi (tahrirlanadi), mahsulotlar ro‘yxati (mahsulot nomi + necha kun), **+ Mahsulot qo‘shish**, mahsulotni o‘chirish (kamida 1 ta qolishi shart), turni o‘chirish (kamida 1 tur qolishi shart, tasdiq bilan), **＋ Yangi tur qo‘shish**. Yangi tur mijoz kartasidagi «Mashina turi» ro‘yxatida ham paydo bo‘ladi.
  - Standart (taxminan): benzin 100 kun, elektr 300 kun (sozlanadi).
- **Kiruvchi qo‘ng‘iroqda mas’ul operatorga ustunlik:** bazada bor mijoz qo‘ng‘iroq qilsa, telefon avval faqat uning mas’ul operatorida jiringlaydi; u belgilangan soniya ichida ko‘tarmasa, hamma operatorlarda. Yangi (notanish) raqam darhol hammaga. Qiymat: **soniya** (0–60; 0 = har doim hammaga; standart 15).
- **Smena va dam olish kunlari** — bu bo‘lim «Murojaatlarni taqsimlash»ga yo‘naltiradi.
- **Saqlash** tugmasi.

### 4.6. Oylik stavkalari
Operator oyligi shu qoidalar bo‘yicha hisoblanadi (faqat admin o‘zgartiradi, «Saqlash» bosiladi):
- **Asosiy:** Oklad (fiks oylik) — bu yerda emas, har xodimga alohida «Xodimlar → Jadval va stavkalar»da; **Foydadan ulush** (%, operator olib kelgan foydadan); **Dollar kursi** (so‘m; oylik hisobida 1C kursi avtomatik olinadi, bu raqam 1C ulanmagan holat va katalog narxlari uchun).
- **Brend bo‘yicha sotuvdan ulush:** har brend (masalan MONAER, FBR, MOBIS) uchun foiz (0–100), **✕** brendni o‘chirish, **＋ Brend qo‘shish** (nom katta harfga o‘tkaziladi).
- **Jarimalar (oylikdan ushlanadi):** har jarima turi uchun nomi (tahrirlanadi) va summa ($). Standart turlar: «Javob 5–15 daqiqa kechikdi», «15+ daqiqa javob berilmadi», «Vazifa kechiktirildi», «Tasdiqlangan xato», «Holat haqida xabar bermadi». **＋ Jarima qo‘shish**, **✕** o‘chirish.
- Doimiy (o‘zgarmas) vaqt stavkalari: kam ishlangan har daqiqa −$0,20, qo‘shimcha ishlangan har daqiqa +$0,05. Bitta xato uchun ham KPI kamayib, ham jarima solinmaydi.
- Oylik hisobi qoidalari (CRM «Xodimlar» sahifasida qo‘llanadi): oklad so‘mda, har xodimga; kelish/ketish CRM faolligidan; imtiyoz 10 daqiqa; javob kechikishi (15 daqiqada javob berilmagan mijoz uchun kuniga bir marta jarima); vazifa kechikishi; kam ishlangan vaqt (oklad ÷ oylik me’yor daqiqasi bo‘yicha). Batafsil formula «Xodimlar» sahifasi hujjatida.

### 4.7. Zaxira va tarix («Ma’lumot va tiklash»)
- Tugmalar: **Zaxira nusxasini yuklab olish** (butun CRM ma’lumoti bitta fayl bo‘lib kompyuterga tushadi), **zaxira faylini tanlash** (tiklash), **Mijozlar ro‘yxatini jadval faylga yuklab olish**, **Savat** (o‘chirilgan mijozlarni tiklash oynasi).
- Server zaxirasi holati (oxirgi zaxira vaqti, hajmi, tashqi joyda ekani yoki «faqat serverda», xato bo‘lsa sababi, tiklashdan oldingi nusxalar nomlari) va **Hozir zaxira olish** tugmasi — batafsil 6-bo‘lim.
- **Oxirgi o‘zgarishlar** — oxirgi 30 ta tarix yozuvi (hodisa, eski → yangi qiymat, kim, qachon).
- Faqat kompyuter ko‘rinishida (telefonda yashirin).

### 4.8. Aralashuvlar jurnali
- Boshqa xodimning mijoziga kim, qachon, qaysi sabab bilan yozgani yoki qo‘ng‘iroqni ko‘targani (oxirgi 300 ta). Ustunlar: vaqt, xodim, harakat (💬 Yozdi / 📞 Qo‘ng‘iroq), mijoz, mas’ul, sabab, nima yozdi/gaplashdi (matn yoki qo‘ng‘iroq davomiyligi). Qator bosilsa mijoz kartasi ochiladi. Mas’ul o‘zgarmaydi.

### 4.9. Lid manbalari
- Mijozlar qayerdan kelishi va yangi murojaat qayerga (qaysi bosqichga, kimga) tushishi.
- **Umumiy tumblerlar:**
  - **Saralanmagan:** yoqilgan bo‘lsa yangi murojaat avval «Saralanmagan»ga (Yangi kelganlar) tushadi, xodim qabul qilgach voronkaga o‘tadi; o‘chirilsa darhol birinchi bosqichga.
  - **Dublikat nazorati:** arizadagi telefon bazada bor bo‘lsa, yangi mijoz ochilmaydi — ariza mavjud mijoz kartasiga qo‘shiladi.
- **Kanallar** (Telegram, Instagram, WhatsApp, Messenger, Telefon qo‘ng‘iroqlari): har kartochkada ulanish holati («✓ ulangan» yoki «Ulanmagan»), qaysi bosqichga tushishi va mas’ul. Kartochka bosilsa «Manba sozlamasi» oynasi: «Yangi mijoz yozganda / qo‘ng‘iroq qilganda» — **Qaysi bosqichga tushsin** («Umumiy qoida bo‘yicha» yoki aniq bosqich yoki «Saralanmagan») va **Mas’ul** («Taqsimot bo‘yicha (avtomatik)» yoki aniq xodim); ulash/token — tegishli kanal sozlamasida.
- **Formalar va reklama:** ariza formalari (o‘z formamiz — havola orqali; Facebook Lead Ads; OLX/Uzum kabi tashqi manbalar). Har kartochka: nomi, turi, kelgan arizalar soni, oxirgi ariza vaqti, qaysi bosqichga/kimga tushishi, 🔗 havolani nusxalash, ▶/❚❚ yoqish-to‘xtatish, ✎ tahrirlash.
  - **＋ Manba qo‘shish / Forma qo‘shish** — turi: «Forma konstruktori» (sayt, Instagram bio, kanal uchun; e’lon uchun forma; mahsulot uchun forma) yoki «Facebook Lead Ads forma» (sahifa Messenger bo‘limida ulangan bo‘lsa, reklama formalari arizalari o‘zi ro‘yxatga qo‘shiladi; yoki forma ID kiritiladi).
  - **Forma tahriri:** forma nomi; qaysi bosqichga tushsin; mas’ul; **forma maydonlari** (har biri: mijoz ko‘radigan savol, CRM’da qayerga yoziladi — Ism, Telefon, Mashina, Viloyat, Izoh yoki qo‘shimcha; turi — Matn / Telefon / Katta matn; Majburiy belgisi; **Savol qo‘shish**); **Forma ko‘rinishi** (sarlavha, qisqa matn, «Yuborish» tugmasi matni — standart «Raqamingizni qoldiring — operatorimiz 5 daqiqada qo‘ng‘iroq qiladi»); Facebook formasi uchun «Maydonlarni moslashtirish» jadvali (chapda Facebook savoli — birinchi ariza kelganda o‘zi to‘ladi, o‘ngda CRM maydoni, «Qator qo‘shish»); **Nusxalash**, **Ochish ↗**, **O‘chirish** (kelgan arizalar o‘chmaydi), **Saqlash**.
  - Forma ochiq sahifa sifatida ishlaydi (mijoz ro‘yxatdan o‘tmay to‘ldiradi); botlardan himoya (yashirin maydon) va bir tarmoq manzilidan 10 daqiqada 15 tagacha ariza cheklovi bor.

### 4.10. Mijoz maydonlari
- Mijoz kartasiga admin o‘ziga kerakli qo‘shimcha maydonlarni qo‘shadi; operator har mijoz uchun to‘ldiradi.
- Maydon turlari: **Matn, Raqam, Sana, Tanlash (variantlar ro‘yxati), Telefon, Ha/Yo‘q**. Har maydon: nomi, turi, (Tanlash uchun) variantlar qo‘shish (vergul bilan yoki Enter), **↑ ↓** tartib, **✕** o‘chirish (ogohlantirish: mijozlarga yozilgan qiymatlar ham ketadi — tasdiq bilan).
- Tez qo‘shish g‘oyalari: Shahar/tuman, Mashina yili, VIN, Davlat raqami, Tug‘ilgan kun, Qo‘shimcha telefon, Doimiy mijoz.
- O‘ngda «Kartada shunday ko‘rinadi» namunasi. **Saqlash** — nomsiz maydonlar olib tashlanadi.

### 4.11. Xodimlar va loginlar
- Jadval: xodim (avatar bilan), login, rol (belgi: Admin / Optom / 🔧 Usta / 🚚 Kuryer / Operator), ichki raqam (☎), holat (● Faol / O‘chirilgan), **✎ Tahrirlash**, **✕** (o‘chirish; o‘zingiz uchun ko‘rinmaydi).
- Forma («Yangi xodim» yoki «Tahrirlash: login»): **Login**, **Ism**, **Rol** (Operator (dona) / Optom menejer / Usta (faqat Telegram bot) / Kuryer (faqat Telegram bot) / Admin), **Ichki raqam** (telefoniya uchun, odatda 101–104), **Parol** (kamida 8 belgi; tahrirlashda bo‘sh qoldirilsa o‘zgarmaydi), **Holat** (Faol/O‘chirilgan). Tugmalar: **Saqlash**, **+ Yangi xodim**, **🔑 Parol yaratish** (tasodifiy 10 belgili parol yaratadi va ko‘rsatadi — nusxalab xodimga berish kerak).
- «Butunlay o‘chirish» tasdiq so‘raydi va xodimni CRM’ga kirishdan mahrum qiladi; vaqtincha to‘xtatish uchun Holat «O‘chirilgan». Xato xabarlari: parol qisqa, login band, o‘zini o‘chirib/admin’dan chiqarib bo‘lmaydi, login/ism noto‘g‘ri.
- Usta/Kuryer qo‘shilgandan so‘ng «Xodimlar → xodim → 📲 Botga ulash» orqali Telegram botga ulanadi (havola).

### 4.12–4.18. Kanallar (ulanish sozlamalari)
Har kanal sahifasida: holat («✓ Ulangan» / «Ulanmagan»), oxirgi xabar vaqti, Yangilash tugmasi. Kalit va tokenlar **kiritilgandan keyin qayta ko‘rsatilmaydi** («saqlangan» deb turadi). Mijozlar yozgan xabarlar «Suhbatlar»ga tushadi, javob o‘sha kanal orqali ketadi.

- **4.12. Telegram (xodimning o‘z raqami, «Telegram Business»):** mijozlar kompaniya Telegram raqamiga yozadi → CRM «Suhbatlar»ga; javob o‘sha raqamdan ketadi (Telegram Premium → «Telegram для бизнеса» → «Чат-боты»). Maydon: **bot tokeni** (BotFather’dan; «Ulash»). Jadval: ulangan akkauntlar (nomi/@nomi, faol/o‘chirilgan, javob berish ruxsati bor-yo‘qligi, **Bo‘lim: Dona/Optom** tanlagich, sana). Optom raqami alohida ulanadi va «Optom» qilinadi — shu raqamga yozgan yangi mijoz to‘g‘ridan-to‘g‘ri Optom bo‘limiga tushadi. Bot botdan telefonda ulanishi bo‘yicha 3 qadamli ko‘rsatma bor. Xatolar: token noto‘g‘ri; Business Mode yoqilmagan; CRM domen orqali ochilmagan.
- **4.13. Telegram akkaunt (raqam bo‘yicha birinchi yozish):** kompaniya Telegram raqamlari to‘g‘ridan-to‘g‘ri ulanadi; mijoz hali yozmagan bo‘lsa ham CRM’dan birinchi bo‘lib yozish mumkin. Ulash: bir marta **API ID** va **API hash** (Telegram dasturchilar saytidan), so‘ng **Telegram raqami**, **Bo‘lim** (Optom/Dona), **Kod yuborish** → raqamning Telegram ilovasiga kelgan **kod**ni kiritish (kerak bo‘lsa «ikki bosqichli tasdiqlash paroli»). Jadval: raqam, holat, bo‘lim tanlagichi, **Uzish**. Bir nechta raqam ulansa, yozish joyida «Qaysi raqamdan» tanlanadi. Ommaviy tarqatma uchun ishlatilmaydi.
- **4.14. WhatsApp (Cloud xizmati):** mijozlar kompaniya WhatsApp raqamiga yozadi; qo‘ng‘iroqlar bilan bitta mijoz kartasida birlashadi; javob muddati — mijoz oxirgi yozganidan 24 soat. Maydonlar: **Phone number ID**, **App Secret**, **doimiy access token (System user)**, **PIN (6 raqam, raqamni ro‘yxatdan o‘tkazish uchun)**; Meta’ga kiritiladigan webhook manzili va verify kodi, «akkaunt ilovaga obuna qilingan» belgisi.
- **4.15. Instagram (Direct):** mijozlar Instagram Direct’ga yozadi; javob shu akkauntdan ketadi (24 soat oynasi). Bir nechta akkaunt (masalan ikki brend akkaunti) ulanishi mumkin — mijozga u yozgan akkauntdan javob ketadi. Ulash: **«Facebook bilan ulash»** tugmasi (Meta oynasi orqali sahifa va unga bog‘langan Instagram akkauntlar avtomatik ulanadi; Messenger ham) yoki qo‘lda: **App Secret**, **access token**, **Login configuration ID**; Messenger sahifasi allaqachon ulangan bo‘lsa «Messenger sahifasidan ulash». Jadvalda akkauntlar (@nom, token sanasi, **O‘chirish**). **Meta App Review** bloki: har ruxsat bo‘yicha sinov chaqiruvi natijasi (kuniga avtomatik) va **Hozir tekshirish**.
- **4.16. Messenger (Facebook sahifa):** sahifa xabarlari «Suhbatlar»ga, javob sahifa nomidan (24 soat). **Sahifa tokeni** bilan yangi sahifa qo‘shiladi (App Secret WhatsApp’dagi bilan bir xil); jadval: sahifa, ulangan sana, **O‘chirish**. Facebook reklama formalaridan (Lead Ads) kelgan arizalar ham shu ulanish orqali olinadi; xatosi «Tizim holati»da ko‘rinadi.
- **4.17. SMS (Eskiz):** mijoz kartasida telefon yonidagi SMS tugmasi yoki «Qayerga yuboriladi: SMS» orqali oddiy SMS ketadi. Hisob: **Eskiz email**, **parol**, **Jo‘natuvchi nomi (nik)** (umumiy raqam yoki «KALODKA» nomi — Eskiz’da tasdiqlanadi; har matn shablonini Eskiz oldindan tasdiqlaydi). Holat bloklari: Eskiz balansi (so‘m), bu oy yuborilgani, jo‘natuvchi. **Avtomatik SMS turlari** (har biri alohida yoqiladi, matni sozlanadi):
  - **Buyurtma berilganda** (o‘zgaruvchilar: {ism}, {buyurtma}, {summa});
  - **Kolodka almashtirish eslatmasi** — sotuvdan keyin «Eslatma va smena»da belgilangan kun o‘tganda, soat 10:00–19:00 oralig‘ida, mijozga SMS ketadi va chatda ko‘rinadi; vazifa xodimda ham qoladi ({ism}, {mashina});
  - **Forma arizasiga** (sayt, Facebook/Instagram Lead Ads orqali telefon qoldirgan yangi lidga 1 marta; kunlik limit oshsa SMS ketmaydi, chatda eslatma chiqadi; 30 daqiqadan kech kelgan arizaga ketmaydi; «Kunduzi» va «Kechqurun» matnlari — kechki soatlar «AI yordamchi» avtojavob soatlari bilan bir xil).
  - **Sinov SMS:** telefon va matn kiritib yuboriladi (Eskiz test rejimida faqat «Bu Eskiz dan test» matniga ruxsat). Tugmalar: Saqlash, Ulanishni tekshirish. Yetkazish holati Eskiz’dan qaytib keladi. Matn Eskiz’dagi tasdiqlangan shablon bilan aynan bir xil bo‘lishi kerak.
- **4.18. Onlayn to‘lov (Payme / Click):** buyurtma oynasida «💳 Onlayn to‘lov havolasi» mijozga chatda yuboriladi → mijoz Payme yoki Click’da to‘laydi → to‘lov buyurtmaga avtomatik yoziladi. **Payme:** Merchant ID (Kassa ID), kalit (Key), «Test rejimi». **Click:** Service ID, Merchant ID, Merchant User ID, Secret key. Har tizim uchun «Ulangan/Ulanmagan» belgisi va Payme/Click kabinetiga kiritiladigan manzillar ko‘rsatiladi. **Oxirgi havolalar** jadvali: sana, buyurtma, summa, holat (Kutilmoqda / Jarayonda / To‘langan / Bekor). To‘lov holatlari kabinetdan avtomatik keladi.

### 4.19. AI yordamchi (Claude)
- AI mijozlarga javob yozishda, yozishmani xulosalashda va kartochkani to‘ldirishda yordam beradi; shuningdek ish vaqtidan keyin avtojavob beradi. Holat paneli: ulanish holati, bu oy so‘rovlar soni, taxminiy xarajat ($), model, oxirgi xato.
- **Ulanish:** Anthropic API kaliti (saqlangandan keyin ko‘rsatilmaydi; «sk-ant-» bilan boshlanishi kerak), **Model** nomi.
- **Kompaniya haqida ma’lumot:** katta matn maydoni (narxlar, manzil, ish vaqti, yetkazib berish, kafolat). AI faqat shu yerdagi ma’lumot bilan javob beradi, yozilmagan narsani o‘ylab topmaydi.
- **🌙 Ish vaqtidan keyin avtojavob:** yoqish tumbleri; «soat … dan … gacha» (vaqt oralig‘i); qaysi kanallarda ishlashi (WhatsApp, Telegram, Instagram, Messenger — belgilanadi). Bitta mijozga 14 soatda ko‘pi bilan 1 marta javob beradi; xodim yoki Meta avtojavobi yozgan bo‘lsa jim turadi; AI xabarlari kartochkada «AI» deb ko‘rinadi.
- **🔎 Kartochkani avtomatik to‘ldirish:** (a) «Mijoz 15 daqiqa javob olmasa — mas’ulga “💬 javob bering” vazifasi qo‘yiladi» tumbleri; (b) «Yangi xabarlardan ism, mashina, viloyat va telefonni kartochkaga yozish» tumbleri.
- **Lid nazorati** (standart O‘CHIQ; faqat yoqilgan kundan keyingi lidlar uchun): 
  - **Forma signali** — forma arizasi kelishi bilan operatorga signal: vazifa «📞 Forma arizasi — 5 daqiqa ichida qo‘ng‘iroq qiling»; ish vaqtida (09:00–20:00) Telegram’da mas’ulga (bo‘lmasa smenadagi operatorlarga); 5 daqiqada qo‘ng‘iroq bo‘lmasa — eslatma, 15 daqiqada — adminga; kechasi jim, 09:00 da jamlanma. Telegram botga ulanmagan operatorlar faqat CRM ichida signal oladi.
  - **Lid zanjiri** — mijoz jim bo‘lsa 15 daqiqadan 3 marta yozish → «Qayta aloqa»da 2 kun har kuni bitta vazifa («yozing», raqam bo‘lsa «yozing + qo‘ng‘iroq qiling») → javob bo‘lmasa bitim «Sotilmadi» bo‘lib yopiladi. Mijoz yozsa yoki bosqich o‘zgarsa — to‘xtaydi. O‘chiq bo‘lsa eski tartib.
- Tugmalar: **Saqlash**, **⚡ Ulanishni tekshirish**.
- Ish stolida/vazifalarda admin uchun «AI hozir vazifa qo‘ysin» tugmasi bor (bitimlarga AI yozishmani o‘qib vazifa qo‘yadi; tasdiq so‘raydi).

### 4.20. Ovoz → matn (Aisha AI)
- Qo‘ng‘iroq yozuvlari va mijozlarning ovozli xabarlari o‘zbekcha matnga o‘giriladi, keyin AI qisqa tahlil yozadi (mijoz nima istaydi, nima kelishildi, keyingi qadam); mashina va viloyat mijoz kartasiga o‘zi yoziladi.
- Holat: ulanish, shu oy o‘girilgan soni/daqiqasi, taxminiy balans, AI tahlil (AI kaliti yo‘q bo‘lsa — tahlil ishlamaydi). Maydonlar: **Aisha API kaliti** (ro‘yxatdan o‘tib olinadi; «Nutqdan matnga» ruxsati bo‘lishi shart), **Asosiy til**. Har daqiqa ovoz uchun Aisha balansidan pul yechiladi.
- **Avtomatik o‘girish** (yangi ovoz kelishi bilan): ikki tumbler — qo‘ng‘iroq yozuvlari; Telegram/WhatsApp ovozli xabarlari. Avtomatik o‘chiq bo‘lsa ham har ovoz yonida «📝 Matnga o‘girish» tugmasi turadi.
- **Kunlik limit (paketni tejash):** kuniga ko‘pi bilan (daqiqa), faqat shundan uzun qo‘ng‘iroqlar (soniya), har xodimdan kuniga (ta); bugun o‘girilgani ko‘rsatiladi. Limit tugasa o‘sha kuni avtomatik o‘girish to‘xtaydi (qo‘lda bosish ishlayveradi); 0 — limitsiz.
- **Balans va to‘lov:** Aisha balansni avtomatik bermaydi, shuning uchun admin kabinetda to‘ldirgach, shu yerga hozirgi kredit sonini yozadi; CRM har o‘girishning narxini o‘zi hisoblab ayirib boradi. Maydonlar: 1 daqiqa narxi (kredit), kiritilgan balans, shundan beri sarflangani, shu oy sarfi, hozirgi balans, ogohlantirish chegarasi. Balans kamaysa yoki tugasa — «Tizim holati»da ko‘rinadi va adminlarga bildirishnoma boradi. Kalitni o‘chirish tugmasi bor.

### 4.21. Tizim holati (nazorat sozlamasi)
- Reklama to‘lovi, SMS va Aisha balansi, server, Telegram, Instagram, WhatsApp, Facebook lidlari, 1C va disk — hammasi bir joyda; muammo bo‘lsa telefonga bildirishnoma keladi. Batafsil — 7-bo‘lim. Sozlamalar: **SMS balansi chegarasi** (so‘m; standart 30 000) va **DigitalOcean API tokeni** (faqat o‘qish; server to‘lovini kuzatish uchun). Tugmalar: Saqlash, **↻ Hozir tekshirish**.

### 4.22. Suhbat murabbiyi (Telegram bot)
- Operatorlar suhbatlarini baholab boradigan tizim. Xodimning Telegram’iga boradi: bugungi vazifalar, qo‘ng‘iroq bahosi (90 soniyadan uzun suhbatlar, kuniga ~12 daqiqa), kunlik hisobot va maslahat. Ulanmagan xodim yonidagi «📲 Havola» tugmasi bosiladi va havola xodimga yuboriladi (15 daqiqa amal qiladi); «O‘zimni Telegram’ga ulash» tugmasi ham bor. AI krediti tugasa baholash to‘xtaydi.
- Sahifadagi ko‘rsatkichlar (oy bo‘yicha): xodim, «Qo‘ng‘iroqlarning necha foizida gaplashildi», suhbat vaqti, ball (100 dan: 80+ yaxshi, 60 dan past — zaif; faqat baholangan suhbatlardan), baholangan xabarlar soni va sotuv bo‘yicha ohang/aniqlik. **✨ AI** tugmasi har xodimning eng ko‘p takrorlanadigan 3 ta xatosini topadi; «Oylik jamlanma» va «AI: takrorlanuvchi xatolar» bloklari. «Suhbatlar tahlilini ochish» tugmasi operatorning Ish stolida ham bor (o‘z tahlili).
- Chat ichida: baholangan qo‘ng‘iroq ostida «🎯» tugmasi (admin va qo‘ng‘iroqni qilgan xodim uchun) — suhbat tahlilini ochadi; AI taklif qilgan xabar chatga qo‘yiladi — xodim tekshirib yuboradi, yuborgach vazifa o‘zi yopiladi.

### 4.23. Telefon ilovasi (Android) — sozlama bo‘limi
- SIM-kartadagi qo‘ng‘iroqlar va ularning yozuvi CRM’ga tushishi, CRM’dan bosilgan qo‘ng‘iroq telefondan ketishi uchun. Batafsil — 5.2.
- Bo‘limda: ilova faylini yuklab olish tugmasi (agar ilova fayli serverga yig‘ilmagan bo‘lsa ogohlantirish chiqadi); ulangan telefonlar ro‘yxati (xodim, liniya/raqam, telefon modeli, **oxirgi aloqa** — «hozir/n daqiqa oldin/n soat oldin», **Ajratish**); yangi telefon ulash formasi: **Xodim**, **Liniya (raqam)**, **Bo‘lim (Optom/Dona)**, **Ulash kodi olish** → 6 xonali kod (15 daqiqa amal qiladi) va qisqa ko‘rsatma.

### 4.24. Davomat (do‘kon IP/GPS)
- Xodim «keldi» deb hisoblanadigan joylar: **Do‘kon internetlari (Wi‑Fi)** (ro‘yxat; «Hozirgi internetni qo‘shish» tugmasi — do‘konda turib bosiladi; yuqorida «Siz hozir ulangan internet: … — do‘kon interneti / do‘kon interneti emas» ko‘rsatkichi; **✕** o‘chirish) va **Do‘kon joylashuvlari (GPS)** («Turgan joyimni qo‘shish» — telefondan do‘konda turib; xaritada ko‘rish havolasi; ✕; **Qabul qilish masofasi** 100 / 200 / 300 / 500 m, standart 200 m). Bir nechta joy (masalan dona do‘koni va optom ofisi) qo‘shish mumkin — istalgan biriga yaqin bo‘lsa qabul qilinadi.
- Qo‘shimcha: admin xodim davomatini «Xodimlar» sahifasida qo‘lda tuzatadi (internet o‘chgan kun uchun «Qo‘lda belgilash») yoki belgini o‘chiradi.

### 4.25. Xizmatlar (usta narxlari)
- Ustaning xizmatlari va narxlari ro‘yxati: nom (masalan «Old kolodka almashtirish») va narx (so‘m); qatorlarni qo‘shish/o‘chirish, **Saqlash**. Operatorlar chatda «🔧» tugmasi bilan narxni mijozga tez yuboradi (matnga qo‘shiladi, keyin «Yuborish»); usta botda bajargan ishini shu ro‘yxatdan tanlaydi.
- Ustaning oyi «Kuryer va usta» sahifasida yuritiladi (ish qo‘shish, tasdiqlash, oyni yopish, oklad, qo‘lda jarimalar).

### 4.26. Yetkazib berish (kuryer)
- Kuryerga har yetkazish uchun **zona narxi** to‘lanadi, oklad yo‘q. Zonalar ro‘yxati: zona nomi + narx (so‘m); **➕ Zona qo‘shish**, ✕ o‘chirish. Boshlang‘ich namunalar: «🟢 Yaqin (5 km gacha)», «🟡 O‘rta (Toshkent ichi)», «🔴 Uzoq (chekka / viloyat)».
- **Mijoz olmasa (qaytgan yetkazish):** kuryerga zona narxining necha foizi to‘lanadi (standart 50%).
- Buyurtmani kuryerga berishda zona tanlanadi. Zona **narxi** faqat adminga ko‘rinadi (operatorga zona nomi).
- Kuryer qo‘shish: «Xodimlar va loginlar» → rol «Kuryer»; so‘ng «Xodimlar → kuryer → Botga ulash».

### 4.27. Ko‘rinmaydigan/ishlatilmaydigan bo‘limlar (ehtimol ishlatilmaydi)
- **1C ma’lumotlari** (faqat ko‘rish: dollar kursi, tovarlar soni, mashina modellari soni, omborlar qoldig‘i, to‘lov firmalari) va **1C katalogi ulash** (1C manzili, login, parol, «Saqlash va tekshirish», «Hozir yangilash», «Mashinalarni yangilash» — katalog har 15 daqiqada, mashinalar har 6 soatda yangilanadi; 1C’ga hech narsa yozilmaydi) — kodda mavjud, lekin hozirgi menyuda tugmasi yo‘q.
- **Dasturchi uchun qoidalar** (kelishilgan ish qoidalari ro‘yxati, chop etish) va **Sinov rejimi** (xabar/12–24 soat/qo‘ng‘iroq/tovar kelishini namoyish qilish va «internet uzilishini sinash») — menyuda ko‘rinmaydi.
- «amo» bo‘limi (eski CRM’dan ko‘chirish) nomi ro‘yxatlarda uchraydi, lekin sahifasi yo‘q.

---

## 5. Telefon va Android ilovalari, brauzer ilovasi, bildirishnomalar

### 5.1. «KALODKA CRM» Android ilovasi (CRM qobig‘i)
- Telefonda **kalodkacrm.uz** saytini alohida ilova ichida ochadi (ikonka, to‘liq ekran, status paneli tungi rangda). Xodim shu ilovada CRM’ning **butun brauzer versiyasi bilan** ishlaydi (kirish, menyu, suhbatlar — hammasi bir xil). Ilova faqat shu manzilni ochadi; boshqa saytlar havolasi bosilsa telefonning tashqi ilovasida (brauzer, Instagram, xarita) ochiladi.
- **Ruxsatlar:** fayl tanlash (chatga rasm/hujjat), mikrofon (ovozli xabar yozish), kamera (rasm/video), joylashuv (davomat uchun), bildirishnoma (Android 13+), fonda ishlash, telefon qayta yoqilganda o‘zi ishga tushish, batareya cheklovini o‘chirish so‘rovi.
- **Fon bildirishnomalari:** ilova ichida doimiy «KALODKA CRM — Yangi xabarlar kuzatilmoqda» belgisi turadi. Fon xizmati har **20 soniyada** CRM’dan yangi bildirishnomalarni so‘rab oladi (xodim kirgan bo‘lsa). Bildirishnoma turlari: yangi kiruvchi xabar (barcha kanallar, SMS ham), o‘tkazib yuborilgan qo‘ng‘iroq, vazifa vaqti kelgani, forma arizasi, tizim ogohlantirishlari (adminga). Ilova ochiq va ko‘rinib turgan paytda ekran bildirishnomasi chiqmaydi (CRM’ning o‘zida ovoz/belgi yetarli). Bildirishnoma bosilsa ilova ochiladi va **o‘sha mijoz suhbati** ochiladi.
- **Orqaga tugmasi:** avval ochiq oynani/chatni yopadi, keyin Ish stoliga qaytadi, shundan keyingina ilovani orqaga yuboradi.
- **Yuklab olish:** CRM’dan fayl yuklab olinsa (jadval, hujjat) telefonning «Yuklamalar» papkasiga tushadi.
- **Aloqa yo‘q:** «Internet aloqasi yo‘q» sahifasi va «Qayta urinish»; har 5 soniyada tekshiradi, tiklansa o‘zi ochadi.
- Ilova faylini admin serverda yig‘adi va u kalodkacrm.uz manzilidan yuklab olinadi (telefonga o‘rnatish uchun).
- Sessiya qoidasi: Android ilovasi «telefon» turidagi qurilma hisoblanadi — shu loginda ikkinchi telefondan kirilsa, birinchisi chiqib ketadi.

### 5.2. «KALODKA Telefon» Android ilovasi (SIM qo‘ng‘iroqlari → CRM)
Alohida ilova. Vazifasi: xodim telefonidagi (SIM-kartadagi) qo‘ng‘iroqlarni va ularning yozuvini CRM’ga yuborish hamda CRM’dan «Qo‘ng‘iroq qilish» bosilganda telefonning o‘zi raqam terishi.
- **Ulash:** admin «Sozlamalar → Telefon ilovasi (Android)» da xodim, liniya (raqam) va bo‘limni tanlab **6 xonali ulash kodi** oladi (15 daqiqa amal qiladi). Xodim telefonda ilovani o‘rnatib, ruxsatlarni beradi va kodni kiritadi → «✓ Ulangan: xodim · liniya». Kodni topishga urinishdan himoya: bitta tarmoq manzilidan 10 ta noto‘g‘ri kod → 15 daqiqa bloklanadi; hammasidan 100 ta noto‘g‘ri kod bo‘lsa amaldagi barcha kodlar bekor qilinadi va 15 daqiqa ulash yopiladi (admin keyin yangi kod oladi). Xato xabarlari: «Kod noto‘g‘ri yoki eskirgan — CRM’da yangi kod oling», «Internet yo‘q yoki server topilmadi».
- **Ilova ekrani:** ulanish holati («🟢 CRM bilan aloqa bor» / «🔴 CRM bilan aloqa yo‘q», oxirgi aloqa vaqti, bugun CRM’ga yuborilgan qo‘ng‘iroq va yozuvlar soni, kutilayotganlar soni, yozuvi topilmagan suhbatlar haqida ogohlantirish); **Qo‘ng‘iroq qilish** (raqam kiritib 📞 bosiladi; 9 raqamli raqamga mamlakat kodi qo‘shiladi); **SIM-karta tanlash** («CRM’ga qaysi SIM qo‘ng‘iroqlari ketsin?» — bitta SIM yoki hammasi); **Hozir yuborish**; **Sozlamalar**: batareya cheklovini o‘chirish (muhim), ruxsatlarni berish (qo‘ng‘iroqlar jurnali, telefon, musiqa va audio), «Fonda doim ishlashi» ko‘rsatmasi (telefon ishlab chiqaruvchisiga qarab: batareya «Cheklanmagan», avtozapusk yoqish); **Telefonni CRM’dan ajratish**.
- **Qo‘ng‘iroq tugagach:** jurnal yozuvi (raqam, yo‘nalish: kiruvchi/chiquvchi/o‘tkazib yuborilgan/rad etilgan, davomiylik, vaqt) va telefon yozib olgan audio fayl CRM’ga yuboriladi. CRM mijozni telefon raqami bo‘yicha topadi (yo‘q bo‘lsa yangi kartani ochadi), qo‘ng‘iroqni suhbatga yozadi, yozuvni biriktiradi. Telefonning o‘zida qo‘ng‘iroqlarni avtomatik yozib olish yoqilgan bo‘lishi kerak. Kiruvchi/o‘tkazib yuborilgan qo‘ng‘iroqlar dona/optom bo‘limiga ulash vaqtida tanlangan bo‘limga qarab tushadi.
- **CRM’dan qo‘ng‘iroq:** xodim mijoz kartasida raqamni bosadi → agar uning telefoni ulangan bo‘lsa (va kompyuterda MicroSIP ichki raqami bo‘lmasa yoki xodim telefondan ishlayotgan bo‘lsa) — telefon 45 soniya ichida buyruqni oladi va tanlangan SIM’dan o‘zi raqam teradi («📱 Telefoningiz raqam termoqda — telefonni oling»). Aks holda kompyuterda MicroSIP dasturi raqamni o‘zi teradi.
- **Nazorat:** telefon ish vaqtida (09:30–19:00) 30 daqiqadan beri aloqa qilmasa «Tizim holati»da ogohlantirish chiqadi (7-bo‘lim).
- Ulangan telefonni admin istalgan vaqtda «Ajratish» bilan uzadi.

### 5.3. Brauzer «ilova»si (PWA) va yangilanishlar
- CRM kompyuter va telefonda **alohida ilova** sifatida o‘rnatiladi («Mening akkauntim» yoki menyudagi «Ilova qilib o‘rnatish»; faqat hali o‘rnatilmagan bo‘lsa ko‘rinadi). O‘rnatilgan ilovada «↻ Yangilash» tugmasi bor. Ilova yorliqlari: «Suhbatlar» va «Savdo» (bosh ekrandagi uzoq bosish menyusi).
- Internet yo‘q paytida — oddiy «Internet aloqasi yo‘q» sahifasi (ma’lumotlar keshlanmaydi).

### 5.4. Bildirishnomalar (push)
- CRM ochilgandan taxminan 4 soniya keyin (brauzer qo‘llasa va ruxsat berilmagan bo‘lsa) pastda taklif chiqadi: «🔔 Yangi xabar va qo‘ng‘iroqlar telefoningizga bildirishnoma bo‘lib kelsinmi? [Yoqish] [Keyin]». «Keyin» bosilsa 3 kun qayta so‘ralmaydi; ruxsat rad etilgan bo‘lsa so‘ralmaydi. Yoqilsa qurilma ro‘yxatga olinadi (bir xodimda bir nechta qurilma bo‘lishi mumkin; yaroqsiz bo‘lganlari avtomatik o‘chadi).
- **Kimga boradi:** mijozning mas’ul xodimiga; mas’ul bo‘lmasa shu bo‘limning (dona yoki optom) barcha xodimlariga; ular bo‘lmasa adminlarga.
- **Nima uchun:** yangi kiruvchi xabar (barcha kanallar, shu jumladan SMS; forma arizasi «📝 … · Forma arizasi» belgisi bilan; sarlavhada kanal belgisi va mijoz ismi, matn 180 belgigacha, fayl/lokatsiya/stiker bo‘lsa shu haqida), o‘tkazib yuborilgan qo‘ng‘iroq (liniya bilan), **vazifa vaqti keldi** (⏰ Vazifa vaqti: mijoz — mas’ulga, vaqti kelgan daqiqada bir marta), tizim ogohlantirishlari (adminlarga, 7-bo‘lim).
- Telefon qulflangan bo‘lsa ham keladi. CRM ochiq va ko‘rinib turgan bo‘lsa — bildirishnoma chiqmaydi (CRM ichida ovoz/belgi). Bosilsa CRM ochiladi va tegishli mijoz suhbatiga o‘tadi.

---

## 6. Zaxira (foydalanuvchi ko‘radigan qism)

Admin «Sozlamalar → Zaxira va tarix» sahifasida ko‘radi:

1. **Zaxira nusxasini yuklab olish** — joriy butun CRM ma’lumoti (mijozlar, bitimlar, xabarlar, vazifalar, buyurtmalar, sozlamalar, xodim ma’lumotlari…) bitta fayl bo‘lib kompyuterga tushadi.
2. **Zaxiradan tiklash** — zaxira faylini tanlash. Tasdiq so‘raladi («CRM ma’lumoti shu fayldagi holatga qaytariladi (hamma xodimda). Oldin serverda joriy holat zaxirasi olinadi. Davom etilsinmi?»). Qoidalar:
   - Faqat admin bajaradi; avval **serverda joriy holat zaxirasi olinadi** («tiklashdan oldingi nusxa»), olinmasa tiklash bajarilmaydi.
   - Fayl shu tizimning zaxira fayli bo‘lishi shart («Bu mos zaxira fayli emas» — aks holda rad etiladi).
   - Fayldagi yozuvlar qo‘shiladi/yangilanadi; fayl ichida bo‘lmagan yozuvlar **o‘chirilmaydi, «yashiriladi»** (ma’lumot saqlanadi, qaytarish mumkin). Xabarlar, tarix va bildirishnomalar faylda to‘liq bo‘lmagani uchun (faqat oxirgi 45 kun) bu uch turdagi yozuvlar hech qachon yashirilmaydi. Ombor ma’lumotlari bu fayl bilan tegilmaydi.
   - Tugagach sahifa 1,5 soniyadan keyin avtomatik yangilanadi; xabar: «Tiklandi: N yozuv».
3. **Mijozlar ro‘yxatini jadval faylga** yuklash (ID, ism, telefonlar, mas’ul, mashinalar).
4. **Savat:** admin o‘chirgan mijozlar (nomi, qachon va kim o‘chirgani) va **tiklash** tugmasi.
5. **Server zaxirasi holati** (tugma ostidagi blok): «Oxirgi zaxira: vaqt · hajm · tashqi joyda ✓ / tashqi joyga YUBORILMADI / faqat serverda»; zaxira yoqilmagan bo‘lsa — ogohlantirish (ko‘rsatma: Deploy papkasidagi «Zaxira» fayllari); «Zaxira hali olinmagan»; xato bo‘lsa sababi; «Tiklashdan oldingi nusxalar» nomlari. Tugma: **Hozir zaxira olish** (zaxira ishlayotgan paytda bosilmaydi; natija: «Zaxira olindi» yoki sabab).

**Serverda avtomatik ishlaydigan zaxira (foydalanuvchi sozlamaydi, sozlama serverdagi fayl orqali):**
- **Soatlik zaxira:** standart har 60 daqiqada (eng kamida 5) butun baza (bitta tekshirilgan nusxa) olinadi va siqiladi; mahalliy nusxa oxirgi 24 ta saqlanadi (soniga qarab sozlanadi). Bundan tashqari fayllar (chatdagi rasm/ovoz, qo‘ng‘iroq yozuvlari, katalog va ilova rasmlari, ilova kaliti) zaxiralanadi (faqat yangi/o‘zgarganlari yuboriladi; Telegram stiker keshi olinmaydi; katta fayllar 300 MB gacha).
- **Tashqi joy** (bulutli saqlash — DigitalOcean Spaces, S3 turi) sozlangan bo‘lsa nusxalar **parol bilan shifrlanib** tashqariga yuboriladi (shifr paroli kamida 16 belgi; kalitlar kodda va bazada saqlanmaydi). Tashqi joyda saqlash: oxirgi 2 kunda — hammasi; undan eski (standart 30 kungacha) — har kunning birinchisi va «tiklashdan oldingi» nusxalar; 30 kundan eskilari o‘chiriladi. Fayllar tashqarida o‘chirilmaydi.
- Mahalliy «tiklashdan oldingi» nusxalar oxirgi 10 ta saqlanadi.
- Zaxira olish og‘ir ish — CRM’ni qotirmaslik uchun alohida jarayonda, past ustuvorlik bilan bajariladi; bir vaqtda faqat bitta zaxira ishlaydi.
- Zaxira standart holatda **o‘chiq**: serverda sozlama fayli yoqilmaguncha soatlik zaxira olinmaydi (zaxiradan tiklashdan oldingi nusxa baribir olinadi) — Tizim holati buni ogohlantiradi.
- Tiklash (serverda, texnik buyruq bilan): yuklab olish, shifrni ochish, bazaning butunligini tekshirish — administrator serverda bajaradi (CRM interfeysidan emas).
- Yangilashdan (yangi versiya yuklashdan) oldin serverda ham zaxira olinadi; qo‘shimcha ravishda DigitalOcean’ning haftalik zaxirasi va serverdagi kunlik nusxa mavjud.

---

## 7. Monitoring — «Tizim holati»

**Nima:** admin uchun nazorat paneli — pul tugashi, reklama o‘chishi, ulanishlar uzilishi darhol ko‘rinadi.
**Qayerda ko‘rinadi:** (1) Ish stolidagi «Tizim holati» kartochkasi (✅ hammasi joyida yoki 🔴/🟡 «e’tibor kerak» + muammolar ro‘yxati; bosilsa Sozlamalar → Tizim holati ochiladi); (2) tepada muammo bo‘lsa «⚠ n» belgisi (faqat muammo bo‘lsa); (3) Sozlamalar → Tizim holati sahifasi.
**Qachon tekshiradi:** server ishga tushgandan 1 daqiqa keyin va keyin har **20 daqiqada**; brauzer ham har 10 daqiqada yangilab turadi; «Hozir tekshirish» tugmasi bilan darhol.
**Qanday xabar beradi:** yangi jiddiy (qizil) muammo chiqsa — barcha adminlarga bildirishnoma (telefon/kompyuter ekraniga) boradi; bir muammo uchun 12 soatda 1 marta; muammo hal bo‘lsa qaytadan kuzatiladi. Zaxira muammosi bo‘lsa adminning Telegram’iga ham yoziladi.

**Tekshiriladigan narsalar** (har biri: ✅ yaxshi / 🟡 ogohlantirish / 🔴 jiddiy):
1. **SMS (Eskiz) balansi** — chegaradan kam bo‘lsa 🟡 (standart chegara 30 000 so‘m, sozlanadi), nolga tushsa 🔴; balansni olib bo‘lmasa 🟡.
2. **Meta reklama akkauntlari** — akkaunt holati: to‘lov o‘tmagan/o‘chirilgan/yopilgan/yopilish arafasida/tekshiruvda/to‘lov kutilmoqda → 🔴 (reklama to‘xtagan → lid kelmaydi), qarz summasi va to‘lash joyi ko‘rsatiladi; ruxsat yo‘q bo‘lsa «Instagram → Facebook bilan ulash»ni qayta bosish ko‘rsatmasi.
3. **Server hisobi (DigitalOcean)** — token kiritilgan bo‘lsa: hisob holati faol emas → 🔴; shu oy sarfi va to‘lanmagan summa ko‘rsatiladi; token yaroqsiz bo‘lsa 🟡.
4. **Telegram akkauntlar** — har ulangan raqam: ulangan ✅ / uzilgan 🔴 («Telegram akkaunt’da qayta ulang»).
5. **Facebook forma lidlari** — olib bo‘lmayotgan bo‘lsa 🟡.
6. **Instagram** — 24 soatdan beri xabar kelmasa 🟡. **WhatsApp** — 48 soatdan beri xabar kelmasa 🟡.
7. **1C katalogi** — yangilanmayotgan bo‘lsa 🟡.
8. **AI yordamchi hisobi** — mablag‘ tugagan bo‘lsa 🔴.
9. **Aisha (ovoz→matn)** — kalit ishlamasa/ruxsat yo‘q 🟡; balans tugagan 🔴; kam 🟡 (qolgan kredit va daqiqa ko‘rsatiladi).
10. **Telefon ilovalari (SIM)** — ish vaqtida (09:30–19:00) 30 daqiqadan beri aloqa yo‘q 🟡; aks holda ✅.
11. **Zaxira** — yoqilmagan 🟡; 3 soatdan (yoki zaxira oralig‘ining 3 baravaridan) beri olinmagan 🔴; tashqi joy sozlanmagan 🟡; tashqi joyga yuborilmayapti 🔴; fayllar zaxirasida xato 🟡.
12. **Server diski** — bo‘sh joy 20% dan kam 🟡, 10% dan kam 🔴.

**Sahifadagi imkoniyatlar:** oxirgi tekshiruv vaqti; qatorlar muhimligi bo‘yicha (qizil → sariq → yaxshi); ba’zi qatorlarda **«Kuzatmaslik»** tugmasi (ishlatilmaydigan reklama akkaunti, telefon, Instagram, WhatsApp, 1C uchun — shu ogohlantirish yashiriladi va «kuzatilmaydi» deb belgilanadi; **«Kuzatishni yoqish»** bilan qaytariladi); sozlamalar (SMS chegarasi, DigitalOcean tokeni); Saqlash va Hozir tekshirish.

**Boshqa avtomatik nazorat xabarlari** (Telegram orqali xodim/adminga; boshqa hujjatlarda batafsil): birinchi javob tezligi (15 daqiqada xodimga eslatma, 30 daqiqada adminga jamlanma), kunlik 19:30 jamlanma, javobsiz qo‘ng‘iroq va kutayotgan mijoz eslatmalari. Server «tirik/o‘chiq» ekanini tashqaridan tekshirish uchun ochiq tekshiruv manzili ham mavjud.

---

## 8. Aniq bo‘lmay qolgan va tekshirilishi kerak joylar

- Operatorga «Suhbatlar» va «Savdo» sahifasida qaysi mijozlar aynan ko‘rinishi (faqat o‘ziniki yoki mas’ulsizlar ham) — umumiy qoida shu hujjatda berilgan, aniq filtr tafsiloti Suhbatlar/Savdo hujjatlarida.
- «Katalog (FMSI)» sahifasi yangi menyuda yashirilgan; u faqat boshqa joylardan ochiladimi yoki o‘zgartirilgan menyuda unutilganmi — aniq emas.
- Foydalanuvchi interfeysida «Kuryer va usta» sahifasi hamma rollarga ko‘rinadi, lekin ichidagi amallarning admin/operator chegarasi o‘sha sahifa hujjatida.
- Telefon ilovalari (CRM qobig‘i va SIM) uchun iOS versiyasi yo‘q; faqat Android. Brauzer ilovasi (PWA) iOS’da ham ishlaydi.
- «Dasturchi uchun qoidalar», «Sinov rejimi», «1C ma’lumotlari/katalogi ulash», «amo» bo‘limlari hozirgi menyuda ko‘rinmaydi (ehtimol ishlatilmaydi).
- Sessiya «bir login — bitta joy» qoidasi usta/kuryerga tegishli emas (ular CRM’ga kirmaydi).
- Admin tomonidan Telegram akkaunt ulashda kerak bo‘ladigan texnik qiymatlar (API ID/hash, tokenlar) bu hujjatda yozilmagan (xavfsizlik).
