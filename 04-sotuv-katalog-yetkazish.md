# CRM — Sotuv, katalog, yetkazish, to'lov, usta, mobil do'kon

## Qisqa mazmun
Bu qism CRM'ning «pul va tovar» tomonini tasvirlaydi:
- **Sotuv (buyurtmalar):** operator mijozga tovar tanlab buyurtma yaratadi, to'lov turlarini kiritadi; admin «Mijozga berildi» tugmasi bilan buyurtmani yopadi — shu paytda mijoz bitimi «Sotildi» bosqichiga o'tadi va sotuvdan keyingi eslatma vazifasi ochiladi. Optom (ulgurji) uchun alohida: ro'yxat ko'rinishidagi buyurtma, nasiya va 5 bosqichli doska.
- **Katalog (kross-katalog):** kolodka kodlari (FMSI, MONAER, SP, XL, original OE raqam) va mashina bo'yicha qidiruv; chizma rasmlari; xodimlar o'zi kartochka qo'shadi; 1C tovarlari bilan solishtirib qoldiq va narx ko'rsatiladi.
- **Online to'lov (Payme, Click):** buyurtmadan to'lov havolasi yaratiladi, mijozga chatda yuboriladi, to'langach buyurtmaga avtomatik yoziladi.
- **Kuryer va usta:** buyurtma kuryerga Telegram bot orqali beriladi (yetkazildi / qaytdi, naqd pul nazorati, zona narxi bo'yicha ish haqi); usta bajargan ishlarini botga yozadi (oyligi — ishlari yig'indisi).
- **Mijozlar uchun mobil do'kon:** telefonda ochiladigan sayt-ilova (katalog, savatcha, buyurtma, optom mijozga qarz va akt sverka) — hozir test holatida.
- **Ombor bilan bog'lanish:** Ombor dasturi bilan alohida bog'liq (tovar qoldig'i, mijoz qarzi, mobil do'kon buyurtmalari Omborga tushadi) — bu hujjatda yozilmaydi.

Eslatma: 1C bilan almashinuv hozir **o'chirilgan** (tovar, narx, qoldiq oxirgi marta olingan holatida turibdi). Hujjatda «1C» deganda shu tovar bazasi nazarda tutiladi.

---

## 1. «Savdo» bo'limi — umumiy tuzilish
Asosiy menyuda «Savdo» punkti bor. Ichida ikkita yorliq:
- **Voronka** — murojaatdan sotuvgacha bosqichlar bo'yicha kartochkalar taxtasi (bu boshqa bo'lim, shu hujjatga kirmaydi).
- **Buyurtmalar** — buyurtmalar ro'yxati (yorliq yonida «Jarayonda» turgan buyurtmalar soni ko'rsatiladi).

Bo'lim **Dona (chakana)** va **Optom (ulgurji)** rejimida ishlaydi:
- Admin tepadagi «Dona / Optom» almashtirgich bilan ikkalasi o'rtasida o'tadi (tanlov brauzerda eslab qolinadi). O'tganda qisqa belgi chiqadi: «Chakana bo'limiga o'tdingiz» yoki «Optom bo'limiga o'tdingiz».
- «Optom» rolidagi xodim doim faqat optom bo'limni ko'radi («Optom kabineti» yozuvi). Operator va boshqalar faqat dona bo'limni ko'radi.
- Mijoz qaysi bo'limga tegishli ekani mijoz kartasidagi «optom» belgisi bilan aniqlanadi; bundan tashqari mijoz yozgan Telegram akkaunt qaysi bo'limga biriktirilgan bo'lsa, o'sha bo'limda ham ko'rinadi. Bo'lim boshqa mijozlarning buyurtmasini ko'rsatmaydi.

Kim nimani ko'radi:
| Rol | Dona buyurtmalar | Optom buyurtmalar |
|---|---|---|
| Admin | hammasini | hammasini |
| Operator | faqat o'zi sotganini (sotuvchi sifatida yozilganini) | ko'rmaydi (bo'lim yopiq) |
| Optom | — | optom bo'limdagi hammasini |
| Usta, kuryer | CRM'ga umuman kirmaydi (faqat Telegram bot) | — |

---

## 2. Dona buyurtma (chakana sotuv)

### 2.1. Ro'yxat sahifasi («Buyurtmalar»)
- Tepada: yorliqlar «Voronka | Buyurtmalar», o'ng tomonda katta tugma **«+ Yangi buyurtma»**.
- Filtr yorliqlari (har birida soni): **Hammasi**, **Jarayonda**, **Berildi**. «Jarayonda» ichiga «Yuborilmadi» (internet yo'qligidan serverga ketmagan) ham kiradi.
- Ro'yxat ustunlari: **Buyurtma** (raqami Z1234 ko'rinishida, sanasi, bo'lsa 1C raqami va ombor nomi), **Mijoz** (ism va sotuvchi; sotuvchi yo'q bo'lsa «Do'kon»), **Tovarlar** (nomi va soni, vergul bilan), **Summa** (so'mda; ostida dollardagi ekvivalenti — buyurtma yaratilgan kursda), **To'lov** (qaysi turda qancha to'langani; summa to'lovdan katta bo'lsa pastida «chegirma — farq»), **Holat** (rangli belgi).
- Qator ustiga bosilsa buyurtma oynasi ochiladi. Uzun ro'yxat bo'laklab yuklanadi.
- O'chirilgan mijozning buyurtmalari ko'rinmaydi.
- Buyurtma raqami: har yangi buyurtmaga server **ketma-ket qisqa raqam** beradi (Z1, Z2 …); bir marta berilgan raqam o'zgarmaydi, takrorlanmaydi. Eski buyurtmalar yaratilgan sanasi tartibida raqamlangan.

### 2.2. Yangi buyurtma yaratish (qadamlar)
Buyurtma oynasini uch joydan ochish mumkin: «+ Yangi buyurtma» tugmasi; mijoz kartasidagi tovar ro'yxatidan «+ Buyurtma»; saqlangan taklifdan «Buyurtmaga o'tkazish».

1. **Mijozni tanlash.** Qidiruv: ism, telefon yoki ID bo'yicha (eng ko'pi 5 ta natija); yoki «+ Yangi» bilan yangi mijoz yaratiladi. Mijoz kartasidan ochilsa mijoz oldindan tanlangan va o'zgartirib bo'lmaydi. **Mijozda telefon raqami bo'lishi shart**.
2. **Mashinani tanlash.** Mijozda bir nechta mashina bo'lsa ro'yxatdan tanlanadi, bittasi bo'lsa shu ko'rsatiladi. Mashina bo'yicha tovarlar saralanadi: avval shu mashinaga **mos** tovarlar («Mos» yashil belgi), keyin qolganlari; omborda borlari yuqorida.
   - Qo'shimcha «mashina tanlagich»: Marka → Model plitkalari (rasm bilan, har modelda nechta tovar borligi ko'rsatiladi). Mijoz mashinasi kartada yozilgan bo'lsa tanlagich uni o'zi taxmin qilib tanlaydi. «Barcha tovarlar» tugmasi bilan mashina cheklovi o'chiriladi. Qidiruv yozilsa mashina cheklovi ishlamaydi.
3. **Tovar qidirish:** qidiruv maydoni — model, kod yoki katalog raqami bo'yicha (tovar nomi, brend, kod, katalog raqami va mos mashinalar nomi ichidan qidiradi). Ikkita filtr: **brend** va **sifat (partiya)**.
4. **Tovar qatori:** nomi, brend, mos mashinalar ro'yxati, omborlar bo'yicha qoldiq (Magazin, Indeks, Sklad, Yunusobod — nol bo'lsa xira), narx. Tugma: «+ Qo'shish»; qo'shilgach «−  son  +». Qoldiq tugagan tovar xira va «Qolmagan» deb yoziladi, qo'shib bo'lmaydi.
   - **Soni** mavjud qoldiqdan (jami qoldiq minus bron qilingani) ko'p bo'la olmaydi; oshirishga urinilsa «Qoldiq yetmaydi» xabari chiqadi.
   - **Narx** — tovarning chakana narxi (1C chegirmali narx bergan bo'lsa — arzoni; ro'yxatda eski narx chizilgan va «−N%» yashil belgi). Buyurtmaga tushgan narx shu paytdagi narx sifatida qotib qoladi.
5. **Ombor tanlash:** pastda «Ombor» ro'yxati (standart «Magazin»; Magazin, Indeks, Sklad, Yunusobod).
6. **Kurs:** «Kurs (1C): 1 $ = … so'm» yozuvi ko'rinadi (faqat ma'lumot; o'zgartirib bo'lmaydi). Buyurtma shu kursda saqlanadi.
7. **To'lov kiritish.** 6 ta maydon: **Dollar ($)**, **Naqd (so'm)**, **Plastik (so'm)**, **Click (so'm)**, **O'tkazma (so'm)**, **Firma orqali (so'm)**. Bir buyurtmada bir nechta tur aralash bo'lishi mumkin.
   - Hech narsa tegilmasa «Naqd» avtomatik **to'liq summaga** to'ladi. Boshqa maydonga son yozilsa, naqd qismi qolgan summaga avtomatik moslanadi (naqd maydoniga qo'lda tegilsa avtomatik moslash to'xtaydi).
   - «Firma orqali» summa yozilsa — «Qaysi firma orqali» ro'yxati paydo bo'ladi (ALIF, UZUM, UZUM NASIYA, BTS, MONAER BRAKE SYSTEM MCHJ); firmani tanlash **majburiy**.
   - Dollar to'lovi so'mga buyurtma kursi bo'yicha aylantirib hisoblanadi.
   - Qator ostida jonli xulosa: «✓ To'liq to'landi» (to'lov = summa); «To'landi X · chegirma Y» (to'lov kam — farq **chegirma** deb hisoblanadi, qarz emas); qizil «To'lov jamidan ko'p» (ko'p bo'lsa saqlab bo'lmaydi).
8. Pastda: nechta tovar, **Jami** (so'm va $), tugma **«Buyurtmani 1C'ga yuborish»** (tovar tanlanmaguncha o'chiq).

**Saqlashdagi tekshiruvlar:** to'lov firma tanlanmay qolmasin; to'lov summadan ko'p bo'lmasin; to'lov summasi **nolga teng bo'lmasin** («To'lov summasini kiriting»); mijoz, telefon va kamida bitta tovar bo'lsin; har bir qator soni qoldiqdan oshmasin. Bir xil so'rov takror yuborilsa (ikki marta bosish) ikkinchi buyurtma yaratilmaydi.

**Saqlangach nima bo'ladi:**
- Buyurtma yaratiladi: holat **«Jarayonda»** (internet bo'lmasa «Yuborilmadi» — aloqa tiklangach qayta yuboriladi).
- Sotuvchi: kim yaratgan bo'lsa shu xodim; agar xodimlar ro'yxatida bo'lmasa — mijozning mas'uli.
- Mijozning ochiq bitimi bo'lmasa, **yangi bitim** ochiladi (birinchi bosqichda); bitim summasi buyurtma summasiga tenglanadi.
- Mijoz tarixiga yozuv qo'shiladi, buyurtma oynasi darhol ochiladi.
- **Bu bosqichda tovar qoldig'i hali kamaymaydi, bron ham qilinmaydi** — faqat «Mijozga berildi» bosilganda (2.4-bo'lim).

### 2.3. Buyurtma oynasi
- Tepada ikki qadamli chiziq: **Yaratildi → Berildi** (berilgan bo'lsa ikkinchisi ham belgilanadi). Bekor qilingan buyurtmada qadam o'rniga «Bekor qilindi» ogohlantirishi.
- Bo'lsa: 1C raqami («ЗАЯВКА ТОВАР № …»), ombor, kurs.
- «Yuborilmadi» holatida: «Internet yo'qligi sababli yuborilmadi, aloqa tiklanganda qayta yuboriladi» ogohlantirishi.
- Mijoz ismi, mashinasi, sana, sotuvchi.
- Tovarlar jadvali: nomi, soni, summasi.
- Jami bloki: **Jami**, har to'lov turi bo'yicha summa (firma bo'lsa firma nomi bilan; dollar — dollarda), kam to'langan bo'lsa **Chegirma** qatori.
- **Online to'lov bloki** (2.5 va 4-bo'lim).
- **Kuryer bloki** (yetkazish yozuvlari, 5-bo'lim) — kamida bitta kuryer xodim bo'lsa chiqadi.
- Tugma **«✓ Mijozga berildi»** — faqat admin uchun va faqat buyurtma hali berilmagan bo'lsa.

### 2.4. Buyurtma holatlari va ular qanday almashadi
| Holat (ekranda) | Ichki ma'nosi | Qachon |
|---|---|---|
| Yuborilmadi | internet yo'q edi | yaratilganda aloqa bo'lmasa; aloqa tiklangach «Jarayonda» ga o'tadi |
| Jarayonda | yangi, tasdiqlanmagan | yaratilganda |
| Jarayonda | tasdiqlangan, bron qilingan | «Mijozga berildi» bosilganda qisqa vaqt (alohida ko'rinmaydi) |
| Berildi | mijozga topshirilgan | «Mijozga berildi» tugagach |
| Bekor qilindi | rad etilgan | **CRM'da bunday tugma yo'q** — holat faqat boshqa tizimdan kelganda ko'rinadi, ro'yxatlarda va tahlilda hisobga olinmaydi |

**«Mijozga berildi» tugmasi (faqat admin) bosilganda ketma-ket ikki ish bajariladi:**
1. **Tasdiqlash:** har tovar bo'yicha qoldiq qayta tekshiriladi — qoldiq yetmasa «Qoldiq o'zgardi — tekshiruv rad etildi» xabari chiqadi va hech narsa o'zgarmaydi. Qoldiq yetsa:
   - to'langan summa «qabul qilingan» deb belgilanadi;
   - tovarlar **bron** qilinadi;
   - mijozning ochiq bitimi **«Sotildi» (5-bosqich)** ga o'tadi, «javob kutyapti/o'qilmagan» belgilari o'chadi;
   - shu bitimdagi ochiq «javob berish» va «aloqa» vazifalari **bekor qilib yopiladi**;
   - **sotuvdan keyingi vazifa** ochiladi: «Kalodka holatini so'rash», mijoz mas'uliga; muddat — sotuvdan keyin Sozlamalarda belgilangan kun soni o'tgach, soat 10:00 (benzinli mashina uchun standart, elektromobil va gibrid uchun alohida kun soni; gibrid uchun belgilanmasa 200 kun). Bir buyurtmaga bu vazifa faqat bir marta ochiladi.
2. **Berish:** buyurtma «Berildi» bo'ladi, berilgan sana yoziladi; bron olib tashlanadi; **tanlangan ombordagi qoldiq va tovarning jami qoldig'i sotilgan songa kamayadi** (nolgacha).
   Natijada «Buyurtma berildi deb belgilandi» xabari chiqadi, oyna yopiladi.

Qo'shimcha avtomatik ishlar «Berildi» ga o'tgach:
- Agar Sozlamalarda «buyurtma berildi» avto-SMS yoqilgan bo'lsa — mijozga SMS ketadi (faqat yoqilgandan keyin yaratilgan buyurtmalarga, har buyurtmaga bir marta). Standart matn: mijozga murojaat + «{buyurtma} raqamli buyurtmangiz tayyor» + do'kon telefoni; matnda {ism}, {buyurtma}, {summa} o'rniga qiymat qo'yiladi. SMS mijoz chatida «SMS (avto)» muallifi bilan ko'rinadi.
- Kunlik va oylik «murabbiy» hisobotlarida «Berildi / tasdiqlangan» buyurtmalar mas'ul xodimlar bo'yicha sotuv deb sanaladi.
- Kunlik hisobotda **svecha qo'shib sotish** statistikasi: xodim bo'yicha kunlik buyurtmalar soni va ichida svecha bor buyurtmalar soni (qator nomida «svecha» so'zi bor tovar).
- Mijoz kartasidagi «Xaridlar» yorlig'i mijozning barcha buyurtmalarini (raqami, holati, sanasi, tovarlari, summasi, to'langani) va saqlangan takliflarini ko'rsatadi.

### 2.5. To'lov chekini (to'lovlar bo'limi) buyurtma bilan bog'lash
(To'lovlar sahifasi to'liq ko'rinishi boshqa hujjatda bo'lishi mumkin; bu yerda faqat sotuvga aloqador qismi.)
- Mijoz chatga to'lov cheki (rasm yoki PDF) tashlasa, tizim chekdan summa, sana, kimdan/kimga ekanini o'qiydi va **«To'lovlar»** sahifasida qator qiladi.
- Har chek qatorida mos **buyurtma** ko'rsatiladi: chek summasi buyurtma summasiga yoki buyurtmaning qolgan (to'lanmagan) qismiga ±1% (kamida 1000 so'm) aniqlik bilan teng bo'lsa, avtomatik bog'lanadi; bog'lanmasa «buyurtma mos emas» yoki «buyurtma ochilmagan» ogohlantirishi. Bir buyurtma ikkita chekka bog'lanmaydi.
- «✅ Tasdiqlash» bosilsa: chek tasdiqlanadi, mijoz tarixiga yozuv tushadi va mijozga avtomatik xabar ketadi («To'lovingiz qabul qilindi… buyurtmangizni jo'natishga tayyorlayapmiz», mijoz tiliga qarab o'zbekcha yoki ruscha). Tasdiqni bekor qilish ham mumkin.
- Chop etiladigan sotuv cheki (kassa cheki) CRM'da **topilmadi** — «chek» deganda faqat mijoz tashlagan to'lov cheki tushuniladi.

### 2.6. Takliflar (buyurtma emas)
- Mijoz kartasidagi tovar ro'yxatidan tovarlarni «tanlangan tovarlar»ga qo'shish mumkin; tugma «Taklif» — oynada: tovarlar, soni (qoldiqdan oshmaydi), jami summa va ogohlantirish: «Taklifni saqlash bron yaratmaydi; narx va qoldiq buyurtmada qayta tekshiriladi».
- Ikki tugma: **«Taklifni saqlash»** (mijozga biriktirilib saqlanadi) va **«Matnni chatga qo'shish»** (tovar — soni — summa ro'yxati yozish maydoniga tushadi, xodim ko'rib yuboradi).
- Saqlangan taklif mijozning «Xaridlar» yorlig'ida turadi; **«Buyurtmaga o'tkazish»** bosilsa shu tovarlar bilan yangi buyurtma oynasi ochiladi.
- Yakka tovar uchun «Chatga» tugmasi: brend, nom va narx yozish maydoniga qo'shiladi.

### 2.7. Prays-list (mijozga narxlar jadvali)
Mijoz kartasidan 1C tovarlaridan **PDF yoki Excel prays-list** tayyorlanadi va mijoz chatiga ilova qilib qo'shiladi (xodim «Yuborish» ni bosadi).
- Sozlamalar: fayl turi (PDF — telefonda qulay; Excel — saralash/hisoblash uchun), **narx turi** (Optom, Chakana va tovarlardagi boshqa narx turlari; mijozning o'z narx turi avtomatik tanlanadi), brend, sifat, qidiruv (mashina yoki katalog raqami), belgilar: «faqat omborda borlari», «$ narxini ham ko'rsatish» (optomda avtomatik yoqiladi), «qoldiq sonini ko'rsatish», «mos mashinalar».
- Jadval ustunlari: katalog raqami, nom, sifat, brend, mashinalar, narx (so'm), narx ($), qoldiq. Sarlavhada sana, narx turi, mijoz nomi va kurs yoziladi. Tayyorlashdan oldin nechta tovar tushishi ko'rsatiladi (nol bo'lsa tugma o'chiq).
- Oldin tayyorlangan fayllar ro'yxatiga qaytish mumkin.

### 2.8. Svecha taklifi (sotuv yordamchisi)
Kolodka sotilayotgan **dona mijozning** mashinasi kartada yozilgan bo'lsa va oxirgi 30 kunda unga svecha taklif qilinmagan bo'lsa, yozish oynasi ustida **«Svecha taklif qiling»** paneli chiqadi: mashinaga mos, omborda bor 2 tagacha svecha (4 dona komplekt narxi bilan). Tugma bosilsa mijozga tayyor matn (o'zbekcha yoki ruscha — mijoz tiliga qarab) yozish maydoniga qo'shiladi: «Kolodka bilan birga olsangiz — dostavka BEPUL». Ya'ni svecha olgan mijozga yetkazish bepul.

---

## 3. Optom sotuv

### 3.1. Optom buyurtma ro'yxati yaratish
Tugma «+ Yangi ro'yxat». Oyna:
1. **Optom mijoz** qidiriladi (do'kon nomi, ism yoki telefon) yoki yangi optom mijoz yaratiladi (do'kon nomi, narx turi tanlanadi). Mijoz kartasida ko'rinadi: do'kon, ism, telefon, narx turi, qarzi bo'lsa qizil «qarzi …».
2. **Tovar qo'shish** (dona bilan farqlari):
   - Bitta qidiruv qatori: katalog raqami, kod yoki nom (masalan M1203); natijalarda tovar rasmi, katalog raqami, sifat, brend, jami qoldiq, omborlar bo'yicha qoldiq, mijozga tegishli narx, **soni kiritiladigan maydon** va «+ Qo'shish». Enter bosilsa birinchi natija qo'shiladi. Qoldiq cheklovi **yo'q** (katta partiyaga buyurtma berish mumkin).
   - **«🚗 Marka bo'yicha»**: Marka → Model tanlanadi, shu mashinaga mos hamma tovar chiqadi (omborda borlari yuqorida). Bu faqat qidiruv uchun, mijoz mashinasiga yozilmaydi.
   - **«📋 Ro'yxatni qo'yish»**: mijoz yuborgan ro'yxatni matn qilib tashlash yoki rasmini (skrinshot yoki chatdagi oxirgi 8 rasmdan) qo'shish mumkin. Ikki rejim: **«✨ AI bilan tushunish»** — sun'iy intellekt erkin yozilgan ro'yxatni ham o'qiydi («Cobalt old kalodka 10 ta, Gentraga orqa 5»); har qator uchun natija: ✅ (bitta mos tovar), ❓ (bir nechta variant — ro'yxatdan tanlanadi yoki «qo'shmaslik»), ❌ (topilmadi); sonini tuzatish mumkin; «Topilganlarni qo'shish». **«Oddiy qo'shish»** — faqat katalog raqamlari bo'yicha (raqam va soni), topilmaganlar alohida ko'rsatiladi.
3. **Narx:** mijozning narx turi (masalan Optom yoki boshqa turdagi narx) bo'yicha; shu tur tovarda yo'q bo'lsa — optom narx; u ham yo'q bo'lsa — chakana narx. Chakana narxdan farq qilsa, qatorda «chakana …» ham yoziladi.
4. **To'lov** (ixtiyoriy): dona dagi 6 ta maydon (dollar, naqd, plastik, Click, o'tkazma, firma). To'lanmagan qism **nasiya (qarzga)** hisoblanadi (qizil yozuv «Nasiya (qarzga): …»); to'lov jamidan oshsa «Ortiqcha to'lov» va saqlab bo'lmaydi. Firma tanlanadi (to'lov bo'lsa).
5. **Izoh** (masalan «ertaga 10:00 da olib ketadi»).
6. Tugma **«📝 Ro'yxatni saqlash»**.

Saqlangach: buyurtma «Jarayonda» holatida yaratiladi, **optom doskasida «Ro'yxat keldi»** ustuniga tushadi; ombor — «Sklad»; sotuvchi — yaratgan xodim; to'langan qism darhol «qabul qilingan» hisoblanadi; mijozning bitimi optom bosqichlaridan biriga qo'yiladi. Optom buyurtmada tovar qoldig'i CRM tomonida kamaytirilmaydi.

### 3.2. Optom doskasi («Optom buyurtmalar»)
- 5 ustun (tartib bilan): **📝 Ro'yxat keldi → 📦 Yig'ilmoqda → ✅ Tayyor → 🚚 Jo'natildi → 💰 To'landi**. Har ustun sarlavhasida buyurtmalar soni va jami summa.
- «To'landi» ustuni standart holda **yashirin**; «To'langanlar (soni)» tugmasi ochib-yopadi.
- Qidiruv: buyurtma raqami, mijoz ismi, do'kon nomi, telefon bo'yicha.
- Kartochka: do'kon (va mijoz ismi), raqam, sana, dona soni, summa, to'lanmagan qism bo'lsa qizil «qoldi …» (to'langan ustunda ko'rsatilmaydi), bosqichga o'tgan vaqt. Ustiga bosilsa buyurtma oynasi ochiladi.
- Kartochka tugmalari: **←** (orqaga) va **keyingi bosqich nomi bilan →** (oldinga). Bosqichni o'tkazib yuborib bo'lmaydi, faqat ketma-ket.
- **«Tayyor» ga o'tkazish** alohida oyna ochadi: «Yuk tayyor — mijozga xabar». Mijozda yozish kanali bo'lsa tayyor matn ko'rsatiladi («{raqam} raqamli buyurtmangiz tayyor ✅ Jami: …, olib ketishingiz yoki jo'natib berishimiz mumkin») va xodim uni tahrirlay oladi; ikki tugma: **«✅ Tayyor + xabar yuborish»** va **«Faqat holatni o'zgartirish»**. Kanal bo'lmasa faqat holat o'zgaradi.
- **«To'landi» ga o'tkazish:** to'lanmagan qoldiq bo'lsa tasdiq so'raladi («To'landi deb belgilaysizmi? Qoldiq: …»); tasdiqlansa to'langan summa to'liq summaga tenglanadi va buyurtma «Berildi» holatiga o'tadi.
- Orqaga yurilganda ham holat o'zgaradi, har o'tish mijoz tarixiga yoziladi.
- Eski (bosqichi belgilanmagan) buyurtma bosqichi: «Berildi» va to'liq to'langan bo'lsa — «To'landi», aks holda — «Ro'yxat keldi».

---

## 4. Online to'lov (Payme va Click)

### 4.1. Mijozga to'lov havolasi berish (xodim tomoni)
- Buyurtma oynasida **«💳 Online to'lov havolasi · qoldiq summa»** tugmasi (bekor qilingan buyurtmada yo'q). Oynada oldin to'langan online to'lovlar ro'yxati («✅ Payme/Click · summa · vaqt») ko'rinadi.
- Tugma bosilsa **«To'lov havolasi»** oynasi: tushuntirish «Mijoz Payme yoki Click orqali to'laydi — to'langach buyurtmaga avtomatik yoziladi va chatda belgi chiqadi». **Summa (so'm)** maydoni — standart qiymati buyurtmaning to'lanmagan qismi (to'liq to'langan bo'lsa buyurtmaning butun summasi); xodim o'zgartira oladi. Eng kam summa — 1 000 so'm.
- **«Havola yaratish»**: yaratilgan har bir xizmat uchun (Payme va/yoki Click — qaysilari sozlangan bo'lsa) havola qatori chiqadi (nusxalash tugmasi bilan). Hech biri sozlanmagan bo'lsa «Payme/Click ulanmagan — Sozlamalar → Online to'lov» xabari. Buyurtma serverda topilmasa «sahifani yangilang» xabari.
- **«💬 Mijozga chatda yuborish»**: mijoz chatiga tayyor matn tushadi (buyurtma raqami, summa, havolalar) — xodim **o'zi «Yuborish» ni bosadi** (avtomatik ketmaydi).
- Har havola alohida «hisob-faktura» yozuvi bo'ladi: kim yaratgani, buyurtma, mijoz, summa, yaratilgan vaqt.

### 4.2. Hisob (havola) holatlari
| Holat | Ma'nosi |
|---|---|
| Yangi | havola yaratilgan, hali to'lanmagan |
| Kutilmoqda | mijoz to'lov tizimida to'lashni boshladi (tranzaksiya ochilgan) |
| To'langan | to'lov muvaffaqiyatli o'tdi |
| Bekor qilingan | to'lov bekor qilingan / qaytarilgan |

### 4.3. To'lov o'tganda avtomatik nima bo'ladi
- Buyurtmaning «qabul qilingan summa» qismiga to'langan summa qo'shiladi; buyurtma oynasida «✅ Payme (yoki Click) · summa · vaqt» qatori paydo bo'ladi; qolgan to'lanmagan summa tugmada yangilanadi.
- Mijoz chatiga **ichki (faqat xodimlar ko'radigan)** yozuv tushadi: «✅ Payme orqali … so'm to'landi · buyurtma …».
- **Buyurtma holati o'zgarmaydi** — «Berildi»ga admin o'zi o'tkazadi.
- To'lov tizimi tomonidan to'lov **bekor qilinsa/qaytarilsa**: qabul qilingan summa shuncha kamayadi, online to'lov yozuvi buyurtmadan olib tashlanadi, chatga «↩ … so'm qaytarildi» yozuvi tushadi, hisob «Bekor qilingan» bo'ladi.
- Bir xil to'lov ikki marta o'tmaydi («allaqachon to'langan» deb javob beriladi). Summa havoladagidan farq qilsa to'lov rad etiladi. Payme'da to'lov boshlangach 12 soat ichida tugatilmasa eskiradi; bir hisobga bir vaqtda faqat bitta kutilayotgan to'lov bo'lishi mumkin.

### 4.4. Sozlamalar → Online to'lov (faqat admin)
Ikkita bo'lim:
- **Payme:** do'kon identifikatori, maxfiy kalit (kiritilgach ko'rsatilmaydi, faqat «saqlangan» belgisi), «sinov rejimi» belgisi; to'lov tizimi kabinetiga kiritiladigan **qabul manzili** ko'rsatiladi.
- **Click:** xizmat, do'kon, foydalanuvchi identifikatorlari va maxfiy kalit; ikkita qabul manzili (tayyorlash va yakunlash) ko'rsatiladi.
- Ulangan yoki ulanmaganligi belgilanadi (kalitlar to'liq kiritilsa «ulangan»). **Oxirgi 15 ta to'lov** ro'yxati: buyurtma, summa, holat, kim, to'langan vaqt.
- Kalit va identifikatorlarni faqat egasi shu yerga kiritadi (bu hujjatda ular yozilmaydi).

---

## 5. Kuryer (yetkazish)

### 5.1. Sozlamalar → Yetkazib berish (faqat admin)
- **Zonalar va narxlari:** ro'yxat «zona nomi — narx (so'm)». Standart namuna: 🟢 Yaqin (5 km gacha), 🟡 O'rta (Toshkent ichi), 🔴 Uzoq (chekka/viloyat). Zona qo'shish/o'chirish mumkin; nomsiz zona saqlanmaydi.
- **«Mijoz olmasa (qaytgan yetkazish) — narxning N %»**: kuryerga qaytgan yetkazish uchun zona narxining necha foizi to'lanadi (standart **50 %**, 0–100 oralig'ida).
- Kuryer qo'shish: Sozlamalar → Xodimlar va loginlar → rol «🚚 Kuryer»; so'ng Xodimlar → kuryer → «📲 Botga ulash» (havola kuryerga Telegram'da yuboriladi; u «Start» bosganda bot ulanadi).
- Kuryer faqat Telegram bot orqali ishlaydi — **CRM'ga kirolmaydi**.

### 5.2. Buyurtmani kuryerga berish
Buyurtma oynasidagi **«🚚 Kuryerga berish»** (kamida bitta kuryer va bitta zona bo'lishi shart; zona yo'q bo'lsa «Avval Sozlamalar → Yetkazib berish'da zonalarni kiriting» xabari). Oyna maydonlari:
- **Kuryer** (ro'yxatdan), **Zona** (narxi bilan), **Telefon** (mijozning birinchi raqami, o'zgartirsa bo'ladi), **Olinadigan pul (so'm)** — standart buyurtmaning kiritilgan to'lov summasi; to'langan bo'lsa **0** yoziladi, **Manzil** (mijoz kartasidagi birinchi manzil; mijoz joylashuv yuborgan bo'lsa u ham kuryerga xarita havolasi bilan boradi), **Izoh** (masalan «14:00 dan keyin»).
- Belgi: **«Mijozga «Buyurtmangiz yo'lda» xabari yuborilsin»** (standart yoqiq).
- «Yuborish» bosilganda yetkazish yozuvi (qisqa kod bilan, masalan D4F2A) yaratiladi, holati **«Yo'lda»**; kuryerga botda yetkazish kartochkasi keladi: mijoz ismi, telefon, manzil, xarita havolasi, tovarlar ro'yxati, olinadigan pul (yoki «Pul olinmaydi (to'langan)»), zona va narxi, izoh; tugmalar «✅ Yetkazildi #kod», «❌ Qaytdi #kod». Agar kuryer botga ulanmagan bo'lsa «Saqlandi, lekin kuryer botga ulanmagan!» deb ogohlantiriladi.
- Mijozga (oxirgi yozishgan kanali — Instagram, Telegram, WhatsApp yoki Messenger orqali; faqat telefon raqami bo'lsa **yuborilmaydi**) xabar ketadi: «Buyurtmangiz yo'lga chiqdi! Kuryer: …».

### 5.3. Holatlar
| Holat | Ma'nosi |
|---|---|
| Yo'lda | kuryerga berildi, hali yopilmagan |
| Yetkazildi | kuryer botda «Yetkazildi» bosdi |
| Qaytdi | kuryer «Qaytdi» bosdi (sabab bilan) |
| Bekor qilindi | xodim bekor qildi |

- **Bekor qilish** — buyurtma oynasidagi kuryer blokida, faqat «Yo'lda» yozuvda: admin yoki shu yetkazishni yaratgan xodim qila oladi; tasdiq so'raladi; kuryerga «🚫 #kod bekor qilindi, olib bormang» xabari ketadi.
- Bitta buyurtmaga bir necha yetkazish yozuvi bo'lishi mumkin (qaytgandan keyin qayta berilsa); hammasi oynada ro'yxat bo'lib turadi: kuryer, holat, zona, vaqt, olingan naqd, qaytish sababi.

### 5.4. Kuryer boti (kuryer ko'rgani)
Pastki tugmalar: **📦 Buyurtmalarim**, **🟢 Keldim / 🔴 Ketdim** (joylashuv yuborib), **💵 Qo'limdagi pul**, **📊 Bugun**, **🌙 Dam olish kuni**, **❓ Yordam**.
- **Buyurtmalarim** — yo'ldagi (8 tagacha) yetkazishlar kartochkalari va har biri ostida ✅/❌ tugmalari. Yo'ldagi buyurtma bo'lmasa «Hozir sizda yetkaziladigan buyurtma yo'q».
- **✅ Yetkazildi:** agar olinadigan pul **yo'q** bo'lsa darhol yopiladi. Pul olinishi kerak bo'lsa bot so'raydi «Mijozdan qancha naqd oldingiz?» va tugmalar: «💵 … — to'liq oldim», «💳 Naqd olmadim (o'tkazma)», «✏️ Boshqa summa yozaman» (son yoziladi; faqat raqam qabul qilinadi).
- **❌ Qaytdi:** sabab so'raladi — «Mijoz javob bermadi», «Mijoz rad etdi», «Manzil topilmadi», «Tovar mos kelmadi» tugmalari yoki o'zi yozgan sabab.
- Allaqachon yopilgan yetkazish qayta yopilmaydi («allaqachon yopilgan»).
- Yopilgach bot qisqa hisobot beradi: bugun nechta yetkazish va shu kunlik ish haqi, qo'lidagi pul.
- **💵 Qo'limdagi pul:** qo'lidagi topshirilmagan naqd; topshirgach admin CRM'da «Qabul qildim» bosadi.
- **📊 Bugun:** «Keldim» bosganmi (va vaqti), nechta yetkazdi/qaytdi, bugungi ish haqi, kutilayotgan buyurtmalar soni, qo'lidagi pul.
- Kuryer yetkazish tugatganda ish kuni davomatiga ham faollik yoziladi (ish vaqti hisobi uchun).
- Kuryer ish boshlanib 15 daqiqada «Keldim» bosmasa — botdan eslatma; 1 soatda ham bosmasa — adminlarga xabar (dam olish kuni belgilangan bo'lsa jim).

### 5.5. Xabarnomalar
- **Yetkazildi:** mijozga «✅ Buyurtmangiz yetkazildi. Xaridingiz uchun rahmat!» xabari ketadi (yozish kanali bor bo'lsa). Yuboruvchi xodimga Telegram'da «✅ kuryer yetkazdi: mijoz · naqd olingan/olinishi kerak»; naqd **kam** olingan bo'lsa «⚠️ kam» belgisi bilan barcha adminlarga ham yuboriladi (yuboruvchi admin bo'lsa va naqd to'liq bo'lsa unga alohida xabar bormaydi).
- **Qaytdi:** barcha adminlarga va yuboruvchi xodimga «❌ #kod qaytdi — mijoz. Sabab: …».

### 5.6. «Kuryer va usta» sahifasi (menyuda)
Yorliqlar: **🚚 Yetkazishlar** va (faqat admin, usta bor bo'lsa) **🔧 Usta ishlari**; «↻ Yangilash».
**Yetkazishlar yorlig'i:**
- Kuryer yo'q bo'lsa tushuntirish (qanday kuryer qo'shish).
- Ko'rsatkichlar: **Yo'lda** (soni), **Bugun yetkazildi**, **Bugun qaytdi**, **Kuryerlar qo'lidagi naqd** (jami).
- Har kuryer uchun kartochka: ismi, bugungi davomat holati, yo'ldagilar soni, bugun yetkazgani, qo'lidagi pul; ustiga bosilsa shu kuryerning oylik sahifasi ochiladi.
- **Yo'lda** jadvali: vaqt, kuryer, mijoz va manzil, zona, pul (olinadigan summa), buyurtma raqami (bosilsa buyurtma oynasi ochiladi).
- **Yakunlangan** jadvali: davr filtri (**Bugun / 7 kun / Shu oy**) va kuryer filtri (hammasi yoki bittasi); qator — yetkazildi yoki qaytdi, olingan naqd, qaytish sababi.
- Admin bo'lmagan xodim (operator, optom) kuryerning **ish haqini (zona narxi)** ko'rmaydi; qolgan hamma narsani (holat, zona, mijoz, naqd) ko'radi.

### 5.7. Kuryer oyligi va naqd nazorati (xodimlar sahifasidagi kuryer kartasi)
- **Oklad yo'q.** Har **yetkazilgan** buyurtma uchun zona narxining **to'liq** summasi, **qaytgan** uchun narxning belgilangan foizi (standart 50 %) to'lanadi; bekor qilingan va yo'ldagilar hisobga olinmaydi. Oy yetkazish sanasi bo'yicha aniqlanadi.
- Kartada: «Qo'lidagi naqd pul» (qizg'ish bo'lsa — qarz bor) va **«💵 Pul qabul qildim»** tugmasi (admin; qancha qabul qilingani so'raladi, qo'ldagi summa standart sifatida beriladi). Kuryerga botda «💵 … so'm topshirildi. Qo'lingizda qoldi: …» xabari ketadi. Ro'yxatda **«Topshirilgan pul»** yozuvlari (sana, summa, kim qabul qildi); har birini admin o'chira oladi.
- Naqd qoldig'i = yetkazilgan buyurtmalarda **olingan naqd yig'indisi − topshirilgan pul yig'indisi**.
- Yetkazishlar ro'yxati: sana, buyurtma (mijoz, raqam, zona, qaytgan bo'lsa sabab), olingan naqd, ish haqi.
- Oylik jamiga qo'lda **jarimalar** ham ta'sir qiladi («➕ Jarima» — admin). Oyni «🔒 Oyni yopish» bilan admin yopadi. «📲 Botga ulash» ham shu yerda.
- Kuryer kechiktirilgan javob va vazifa jarimalariga tushmaydi (ularda mijoz yozishmasi yo'q).

### 5.8. Kuryer va kunlik jamlanma
Kunning 19:30 jamlanmasida adminlarga: har kuryer bo'yicha bugun nechta yetkazdi/qaytdi, ish haqi, qo'lidagi pul; yo'lda qolgan yetkazishlar soni.

---

## 6. Usta ishlari

### 6.1. Xizmatlar ro'yxati (Sozlamalar → Xizmatlar va narxlari, admin)
Ro'yxat «xizmat nomi — narx (so'm)» (masalan: «Old kolodka almashtirish»). Qo'shish/o'chirish mumkin; nomsiz qator saqlanmaydi. Ikki joyda ishlatiladi:
- **Operatorlar chatda** yozish panelidagi «🔧» tugmasi (xizmat bo'lsa ko'rinadi) — xizmat tanlansa «🔧 xizmat — narx» matni yozish maydoniga qo'shiladi, mijozga narx tez yuboriladi.
- **Usta botida** bajargan ishini shu ro'yxatdan tanlaydi.

### 6.2. Usta boti
Pastki tugmalar: **🟢 Keldim / 🔴 Ketdim** (joylashuv yuborib tasdiqlanadi — do'konda ekani tekshiriladi), **🔧 Ish qo'shish**, **📊 Bugun**, **🌙 Dam olish kuni**, **❓ Yordam**.
- **Ish qo'shish:** ro'yxatdagi xizmatlar tugma bo'lib chiqadi (narxi bilan); tanlansa ish darhol yoziladi va oyligiga **avtomatik qo'shiladi**. Yoki **«✏️ Boshqa ish (summa yozaman)»** — ish nomi va summa yoziladi (masalan «Old kolodka almashtirish 50000»); bunday erkin ish **admin tasdiqlamaguncha oylikka kirmaydi** (botda «⏳ Admin tasdiqlagach oylikka qo'shiladi» deyiladi). Xizmatlar ro'yxati bo'sh bo'lsa faqat erkin ish yoziladi.
- Har ish yozilgach bot «Bugun: N ta ish · summa» deb javob beradi.
- **Bugun:** «Keldim/Ketdim» vaqti, bugungi ishlar ro'yxati (vaqt, nom, summa), jami.
- Kelmagan ustaga eslatma xuddi kuryerdagidek (15 daqiqa — botdan, 1 soat — adminlarga).
- Usta CRM'ga kirolmaydi.

### 6.3. Admin tomoni
- «Kuryer va usta» sahifasidagi **«🔧 Usta ishlari»** yorlig'i: har usta uchun: bugun nechta ish va summa, oy bo'yicha jami; **«➕ Ish qo'shish»** (ish nomi — xizmatlar ro'yxatidan taklif qilinadi, narxi avtomatik, summa, sana tanlanadi), **«💰 Oyligi»**; bugungi ishlar jadvali (vaqt, ish, summa, ✕ o'chirish).
- Xodimlar sahifasidagi usta kartasi: «Bajarilgan xizmatlar» soni va jami (hammasi ustaning o'ziga — **100 %**), alohida qator «⏳ Tasdiq kutayotgan» (soni, summasi — oylikka kirmagan), jarimalar, **jami oylik**; ishlar ro'yxati (sana, ish, summa, kim qo'shgani, tasdiq kutilayotgani belgisi); har kutilayotgan ishda admin «tasdiqlash» tugmasi; ✕ o'chirish; «📲 Botga ulash»; «🔒 Oyni yopish»; «➕ Jarima».
- Kunning 19:30 jamlanmasida har usta: nechta ish va qancha so'm.

---

## 7. Katalog sahifasi (kross-katalog)
Menyuda «Katalog» sahifasi. Sarlavha tagida: «FMSI, MONAER, SP, XL, OE raqam yoki mashina bo'yicha qidirish». Maqsad — mijoz aytgan raqam yoki mashina bo'yicha qaysi kolodka mos kelishini topish va 1C dagi tovar/qoldiq/narxni ko'rsatish.

### 7.1. Ma'lumot manbalari
- **Zavod katalogi** (bir marta yuklangan jadval): har qatorda FMSI kodi (D…), MONAER kodi (M…), SP kodi, XL kodi, mashina (marka va model — xitoycha nom bo'lsa tizim ularni bir marta lotin yozuviga o'giradi), old/orqa/ruchnoy joyi, **chizma rasmi**.
- **Bizning kartochkalar:** xodimlar o'zi qo'shgan kolodka kartochkalari.
- **1C tovarlari:** tovar bazasi (katalog raqami bo'yicha bog'lanadi).
- **OE bog'lanishlari:** xodimlar o'rgatgan «original raqam → FMSI/brend kodi» juftliklari.

### 7.2. Qidiruv
Bitta qidiruv qatori (namuna: D1660 · M2220 · SP1166 · XL001 · 58101-1MA00 · Cobalt · Jetour X70); yozish to'xtagach ~0,3 soniyada natija chiqadi. Qidiruv bo'sh joy, tire, nuqta, katta-kichik harf farqiga e'tibor bermaydi. Natijalar muvofiqlik darajasi bo'yicha saralanadi:
1. Kiritilgan raqam OE bog'lanishida bor bo'lsa — eng yuqori daraja;
2. Kod aynan mos (FMSI, MONAER, SP yoki XL; «D» belgisiz yozilsa ham) — yuqori;
3. Raqamli qismi mos (harfsiz) — o'rta;
4. Kod boshi mos (kamida 3 belgi) — past;
5. So'zlar bo'yicha: yozilgan hamma so'z mashina nomida, lotincha tarjimasida yoki 1C da shu kodga biriktirilgan mashinalar ro'yxatida bo'lsa — eng past.
- Zavod katalogidan ko'pi bilan **80 ta**, xodimlar kartochkasidan **40 ta**, 1C tovarlaridan **40 ta** natija chiqadi.
- Agar xodimlar kartochkasi zavod qatorini «o'rniga» yozgan bo'lsa (asosiga bog'langan), zavod qatori o'rniga kartochka chiqadi; kartochkadagi FMSI bo'yicha zavod qatorlari ham qo'shiladi.
- 17 belgili qidiruv **VIN raqam** deb tushuniladi: raqam avtomatik nusxalanadi, «Autopoisk'da OE raqamni oling va shu yerga yozing» deb yo'l ko'rsatiladi; bu VIN mijozlarda bo'lsa shu mijozlar havolasi chiqadi.

### 7.3. Natija bo'limlari
Natijalar uch guruhga bo'lingan:
- **📒 Bizning katalog** — xodimlar qo'shgan kartochkalar.
- **🏭 Zavod katalogi (FMSI)** — zavod qatorlari.
- **🗂 1C tovarlari** — katalogda kodi yo'q, lekin shu so'rovga mos 1C tovarlari (masalan C-kodlar, OE kodli tovarlar).
- Bo'sh natijada: «Hech narsa topilmadi». Agar so'rov kamida 5 belgili va OE raqamga o'xshasa — **«Bu raqam katalogda yo'q»** bloki: «Katalogga qo'shish» tugmasi va **«🔎 Nagamochi»** tugmasi (raqam nusxalanadi va tashqi katalog sayti ochiladi — u yerdan FMSI topiladi). Keyingi safar shu OE raqam yozilsa darhol chiqadi.
- Yuqorida ma'lumot qatori: topilganlar soni, katalogda jami nechta qator borligi, mashina nomlari lotinga o'girilish jarayoni (N/M), OE bog'lanishi bo'lsa «OE … → … (kim kiritgan)».
- Katalog serverga hali yuklanmagan bo'lsa: «Katalog hali serverga yuklanmagan».

### 7.4. Kartochka ko'rinishi
**Zavod kartochkasi:** chizma rasmi (bosilsa kattalashadi), kod belgilari (FMSI, MONAER, SP, XL — har biri bosilsa nusxalanadi), joyi (Old / Orqa / Ruchnoy), mashina nomi (lotincha) va asl nomi, mos 1C tovarlari (har birida: katalog raqami, partiya/nom, mos mashinalar (4 tagacha), narx so'mda, omborda soni yoki «Qolmagan»); tovar bo'lmasa «1C da bu kod bo'yicha tovar yo'q». Tugma **«✎ O'zgartirish / qo'shimcha»**.
**Bizning kartochka:** bir yoki bir nechta rasm (asosiy + kichiklari), zavod nomi (asoslangan bo'lsa), kodlar (FMSI va brend kodlari), joyi, mos mashinalar (teglar), OE raqamlar, izoh, 1C tovarlari, kim va qachon qo'shgani; tugma **«✎ Tahrirlash»**.
**1C tovar kartochkasi:** rasmi, brend + katalog raqami (nusxalanadi), nomi, partiya va model, mashinalar, narx va qoldiq.

«Mijoz uchun» rejimi: mijoz chatidan katalogga o'tilsa tepada «Mijoz uchun: ism» chiqadi va kod yonida **«💬»** tugmasi paydo bo'ladi — bosilsa mijoz chatiga tayyor matn yoziladi: «MONAER {kod} — old/orqa tormoz kolodkasi (mashina). Narxi: … Omborda bor ✅ / Hozircha qolmagan, buyurtma bilan olib beramiz» (xodim ko'rib yuboradi).

### 7.5. Kartochka qo'shish / tahrirlash / o'chirish
Tugma **«➕ Kolodka qo'shish»** (yoki OE topilmaganda). Maydonlar:
- **FMSI** (D va 2–5 raqam, oxirida harf bo'lishi mumkin; masalan D1234; noto'g'ri formatda xato);
- **Brend kodlari** — bir nechta «brend — kod» qatorlari (eng ko'pi 30);
- **Mos mashinalar** — teglar bilan kiritiladi (vergul/nuqta-vergul bilan bir nechta; mashina tanlash ro'yxatida 1C dagi mashinalar nomi ham taklif qilinadi; eng ko'pi 200);
- **OE raqamlar** (eng ko'pi 50);
- **Joyi** (Old, Orqa, Ruchnoy);
- **Izoh** (300 belgigacha);
- **Rasmlar** (12 tagacha; brauzer rasmni avtomatik siqib yuboradi; 6 MB gacha; faqat webp/jpg/png);
- Zavod qatoriga asoslanib tahrirlanganda zavod rasmi ham qoladi.
- Saqlash uchun **FMSI yoki kamida bitta brend kodi** bo'lishi shart.
**✨ AI bilan to'ldirish:** boshqa katalog saytidan nusxa olingan kross-jadval matni yoki skrinshot rasm qo'yiladi; sun'iy intellekt uni ajratib beradi: asosiy FMSI, boshqa FMSI lar, mashina ishlab chiqaruvchilarining original raqamlari (OE), ishlab chiqaruvchi nomlari, brend kodlari (Bendix, Kashiyama, NiBK, Brembo, TRW, Textar va b.). Natija maydonlarga tushadi, xodim tekshirib saqlaydi. AI chaqirig'iga xodim uchun cheklov bor (limitdan oshsa rad etiladi).
**O'chirish:** «Bu kolodka katalogdan o'chirilsinmi?» tasdig'i bilan — **faqat admin** qila oladi.
Tahrirlash/qo'shish uchun usta va kuryer roli ruxsat etilmaydi (ular CRM'ga umuman kirmaydi).

### 7.6. OE raqamlar
- Katalogda yo'q OE raqam uchun xodim «bu raqam = qaysi kod» deb bog'laydi: turi (**FMSI**, **MONAER**, **SP**, **XL** yoki **boshqa brend** — brend nomi so'raladi), kod, mashina izohi (80 belgigacha). OE raqam kamida 4 belgidan iborat; kod bo'sh yuborilsa bog'lanish o'chiriladi (**o'chirish — faqat admin**).
- **«OE raqamlar» ro'yxati** (modal): xodimlar kartochkalaridagi OE lar, qo'lda bog'langanlar va 1C tovarlaridagi OE ga o'xshash katalog raqamlari; qidiruv (OE, kod yoki mashina); har qatorda: OE, FMSI/brend kodlari, mashinalar, kim kiritgani (yoki «1C — omborda N / qolmagan»), qidirish tugmasi 🔎 (shu raqamni katalogda qidiradi).

### 7.7. «📚 Barcha ma'lumotlar»
Katalogning hamma qatorini bitta jadvalda ko'rsatadi (zavod qatorlari, bizning kartochkalar, 1C tovarlari, OE bog'lanishlari) — qidiruv va filtrlar bilan: har qanday kod (D, M, SP, XL, OE, brend kodi), mashina yoki so'z bo'yicha; turini tanlab ko'rish mumkin.

---

## 8. Tovar bazasi (1C tovarlari)

### 8.1. Qanday keladi
- Tovarlar, narxlar va qoldiq 1C dan **faqat o'qish** yo'li bilan olinadi (1C ga hech narsa yozilmaydi). Avval har 15 daqiqada yangilanardi; **hozir almashinuv o'chirilgan** (qayta yoqish — faqat serverda alohida sozlama bilan). Shuning uchun mavjud tovar bazasi, mashina daraxti va dollar kursi oxirgi olingan holatida qoladi.
- Mashina bo'yicha moslik (marka → model → tovarlar daraxti) 6 soatda bir yangilanardi; u ham shu tarzda qotib turibdi.
- 1C dan olingan tovarlarning demo (namuna) tovarlari — buyurtmada ishlatilmagan bo'lsa olib tashlanadi; qo'lda yoki boshqa manbadan qo'shilgan tovar sinxronda o'chirilmaydi.
- 1C dan o'chib ketgan tovar CRM bazasidan ham o'chiriladi (yangilash yoqiq bo'lganda).

### 8.2. Tovar maydonlari
Nomi, katalog raqami, kod, brend, sifat/partiya, tovar turi, o'lchov birligi, ishlab chiqaruvchi, izoh, rangi, xarakteristika, to'liq nomi, model, rasm; **narxlar**: chakana narx (so'm), chegirmali chakana narx (bo'lsa arzoni asosiy narx bo'ladi, eskisi «chizilgan» ko'rinadi, chegirma foizi), dollardagi ekvivalent (kurs bo'yicha), optom narx ($) va uning so'mdagi qiymati, **boshqa narx turlari** (masalan Optom, Chakana va boshqa nomlar); **qoldiq** — jami va 4 ombor bo'yicha (Magazin, Indeks, Sklad, Yunusobod); bron qilingan soni; mos mashinalar ro'yxati; «yashirin» belgisi (yashirin tovar hech qayerda chiqmaydi).
- Tovar bazasini faqat admin o'zgartira oladi (boshqa rollar uchun yozish yopiq).
- Sozlamalar → «1C katalog» (admin): holat (ulangan/ulanmagan), tovarlar soni, kurs, oxirgi yangilanish vaqti, mashina modellari soni, xato bo'lsa ogohlantirish, tovar turlari; 1C manzili, login va parol (parol kiritilgach ko'rsatilmaydi); «Sinash», «Hozir yangilash», «Mashinalarni yangilash» tugmalari — 1C o'chiq bo'lgani uchun ular «1C ajratilgan» xabari bilan to'xtaydi.

### 8.3. Tovarni ko'rsatish qoidalari
- **Mijoz kartasidagi «Tovarlar» paneli:** mijoz mashinasiga mos tovarlar yuqorida (yashil «Mos»), omborda borlari oldin; har tovarda: nomi, brend, kod, birligi, mos mashinalar, omborlar bo'yicha qoldiq, narx, tugmalar **«Chatga»** (narx matni), **«+ Buyurtma»**, taklifga qo'shish.
- Narx ko'rinishi: chakana rejimda so'mdagi narx (chegirma bo'lsa eski narx chizilgan va −N %), optom rejimida optom narx.
- Qoldiq ko'rsatkichi: har ombor nomi va soni, nol bo'lsa xira.
- Sotishga yaroqli qoldiq = jami qoldiq − bron.

---

## 9. Hisob-kitob qoidalari (yig'ma)
- **Buyurtma summasi** = har qator (soni × buyurtma yaratilgandagi narxi) yig'indisi, so'mda.
- **Dollar ekvivalenti** = summa ÷ buyurtma kursi (kurs buyurtmada saqlanadi, keyin o'zgarmaydi).
- **To'lov yig'indisi** = so'm turlari yig'indisi + dollar × kurs. Dona: to'lov ≤ summa, to'lov > 0; **farq = chegirma**. Optom: to'lov ≤ summa; **farq = nasiya (qarz)**.
- **To'lanmagan qism** (online to'lov uchun) = buyurtma summasi − qabul qilingan summa.
- **Qabul qilingan summa:** dona buyurtmada «Mijozga berildi»da kiritilgan to'lovga tenglanadi; optomda saqlashda to'langan qismga tenglanadi; online to'lov o'tganda unga qo'shiladi, qaytarilganda ayriladi (nolgacha).
- **Chegirma** CRM'da alohida maydon emas: summadan kam to'lov deb ifodalanadi.
- **Qoldiq:** buyurtma yaratishda hech narsa kamaymaydi; «Berildi»da tanlangan ombor va jami qoldiq kamayadi. Bron: tasdiqlashda +, berishda −.
- **Kuryer haqi** = zona narxi (yetkazilgan) yoki zona narxi × qaytish foizi (qaytgan).
- **Kuryer qo'lidagi naqd** = Σ olingan naqd (yetkazilganlar) − Σ topshirilgan pul.
- **Usta oyligi** = tasdiqlangan ishlar summasi (100 %) − jarimalar.
- **Sotuvdan keyingi vazifa muddati** = berilgan sana + mashina turiga qarab kun soni (soat 10:00).
- (Xodim oyligi hisobi — 05-xodimlar-oylik-vazifalar.md da. Sotuvchi shu oyda «bron» yoki «berildi» holatidagi o'z buyurtmalaridan ulush oladi: faqat to'langan qismdan, tovar brendining foizi bo'yicha.)

---

## 10. Mijozlar uchun mobil do'kon (hozir to'xtatilgan, testda)
Telefonda brauzerda ochiladigan, ilova kabi o'rnatsa bo'ladigan sayt («KALODKA.UZ — tormoz kolodkalari va disklar»). Hozircha **sinov rejimida**: buyurtmalar «sinov» deb belgilanadi.

### 10.1. Kirish
- **Dona mijoz:** telefon raqam → **SMS kod** (4 xonali, 5 daqiqa amal qiladi) → ismini yozadi → kiradi; birinchi marta kirsa mijoz **avtomatik yaratiladi** (Omborda «Mijozlar»ga va CRM'da «Ilovada yangi mijoz» lid sifatida tushadi). Cheklovlar: bir raqamga bir daqiqada 1 ta SMS, soatda 5 ta; bir qurilmadan soatda 20 ta; kodni 5 martadan ko'p xato kiritib bo'lmaydi (kodni qayta yuborish kerak).
- **Optom mijoz:** login va parol (admin Omborda mijoz kartasida beradi) bilan kiradi; 15 daqiqada 10 martagacha urinish. Kirish yopilgan (bloklangan) mijozga kirish yo'q.
- «Chiqish» tugmasi, ism va manzilni o'zgartirish mumkin.

### 10.2. Katalog
- Bosh sahifa: qidiruv («Katalog raqami, mashina yoki nomi…»), **«Mashinangizni tanlang»**, **«Turi bo'yicha»** (kolodka, disk va h.k.), **«Tavsiya etamiz»** (rasmli tovarlardan 8 tagacha), reklama bannerlari (admin yuklaydi, bosilsa tegishli qidiruv ochiladi), aloqa tugmalari («📞 Qo'ng'iroq qilish», «✈️ Telegram'da yozish»).
- Qidiruv: yozilgan hamma so'z tovar kodi, nomi, mashina nomlarida bo'lishi kerak; filtrlar: mashina, tur, brend, sifat; «Yana ko'rsatish» (bo'laklab).
- Tovar kartochkasi: rasm, katalog raqami, mos mashinalar, brend va partiya, ishlab chiqarilgan joyi, tavsif, narx, qoldiq.
- **Dona mijozga:** narx so'mda (chegirma bo'lsa eski narx chizilgan, 100 so'mgacha yaxlitlanadi); qoldiq so'z bilan: «Mavjud» (3 tadan ko'p), «Kam qoldi» (1–3), «Buyurtmaga» (yo'q). **Optom mijozga:** narx dollarda (so'mdagi taxminiy qiymati kurs bo'yicha), aniq qoldiq soni («Omborda: N» / «Tugagan»). Kirmagan mehmon chakana narxni ko'radi.
- Katalog har 60 soniyada yangilanadi; bu CRM tovar bazasi emas, **Ombor dasturidagi tovar, narx va qoldiq** ma'lumotidan olinadi (yashirin tovarlar chiqmaydi).

### 10.3. Savatcha va buyurtma
- «Savatchaga qo'shish», son o'zgartirish. Buyurtma uchun kirish kerak.
- **«Qanday olasiz?»:** 🏪 do'kondan olib ketaman; 🚕 Toshkent bo'ylab yetkazish (Yandex); 📦 Viloyatga — pochta, 24 soatda eshikkacha. Yetkazish tanlansa **manzil majburiy**. **Izoh** (ixtiyoriy, masalan mashina yili).
- «Buyurtma berish» (soatiga 10 tagacha): savatchadagi tovarlar narxi shu paytdagi narx bilan hisoblanadi (dona — so'mda, optom — dollarda). Natijada:
  - Omborda **«Mijoz buyurtmasi»** yaratiladi (holat «Yangi», ombor — asosiy do'kon ombori, tartib raqam bilan).
  - CRM'da «Ilovadan buyurtma» nomli **lid** ochiladi (mijoz, telefon va buyurtma tarkibi izoh sifatida); xodimlarga Telegram'da xabar: buyurtma raqami, mijoz, tovarlar, summa, yetkazish usuli (adminlarga va dona buyurtmada operatorlarga, optomda optom xodimlarga).
  - Mijozga: «Xodimimiz tez orada siz bilan bog'lanadi».
- Holatlar mijozga ko'rinadigan nomi: **Yangi, Tasdiqlandi, Tayyor, Yuborildi, Yakunlandi, Bekor qilindi**.

### 10.4. Mijoz kabineti
- **Buyurtmalarim:** oxirgi 50 buyurtma (raqam, sana, holat, summa, tovarlar, yetkazish). Holati «Yangi» bo'lgan buyurtmani mijoz **o'zi bekor qila oladi**; qabul qilingach «bekor qilish uchun qo'ng'iroq qiling».
- **Hisob qoldig'i** (optom mijoz): Ombordagi qarz/qoldiq; «Qarz» yoki ortiqcha ko'rsatiladi. **Keshbek** (bo'lsa) alohida kartochkada.
- **Akt sverka** (faqat optom): davr (standart — shu oyning boshidan bugungacha) bo'yicha jadval: sana, hujjat (boshlang'ich qoldiq, xarid, qaytarish, to'lov), plyus/minus, qoldiq; «Bu davrda harakat yo'q» holati.
- Telefon raqamini o'zgartirish tugmasi, aloqa telefoni ko'rsatiladi.
- Mijoz kirmagan bo'lsa «Buyurtmalaringizni ko'rish uchun kiring».
- Internet yo'q bo'lsa «Internet yo'q. Qayta urinib ko'ring.».

### 10.5. Ombor dasturi bilan bog'liqligi (admin tomoni)
Rasmlar va bannerlar Ombor dasturidan yuklanadi (3 MB gacha, JPG/PNG/WEBP); optom mijozning login/paroli Ombor kartasida beriladi; mijoz buyurtmalari Omborda ishlov oladi.

---

## 11. Ombor bilan bog'lanish (bir qator)
CRM tovar qoldig'i, mijoz qarzi va mobil do'kon buyurtmalari Ombor dasturi bilan bog'liq; Ombor hujjatlari CRM brauzeriga yuborilmaydi (faqat Ombor dasturi o'zi ishlaydi) — tafsiloti shu hujjatga kirmaydi.

---

## Aniq bo'lmay qolgan / ehtimol ishlatilmaydigan joylar
- **Bekor qilingan (rad etilgan) dona buyurtma:** holat nomi bor, lekin CRM interfeysida buyurtmani bekor qilish tugmasi topilmadi — ehtimol ishlatilmaydi yoki faqat boshqa tizimdan keladi.
- **Kuryer yozuvining holatini admin CRM orqali qo'lda o'zgartirishi** (yetkazildi/qaytdi va olingan naqd) serverda ruxsat etilgan, lekin interfeysda tugma ko'rinmadi — (ehtimol ishlatilmaydi).
- **«Buyurtmani 1C'ga yuborish»** yozuvi va 1C buyurtma raqami/«ЗАЯВКА ТОВАР» belgisi: 1C bilan almashinuv o'chirilgan, haqiqatda 1C'ga hech narsa yuborilmaydi — yozuvlar eski nom bilan qolgan.
- **Buyurtma qoldig'ini kamaytirish va «Mijozga berildi» 1C tasdig'i** mijoz tomonidan «modellashtirilgan» (mockup nomli) mantiq: tasdiqlash 1C dan javob olish emas, CRM ichida qoldiq tekshiruvidir.
- **Qo'lda tovar qo'shish/o'chirish:** CRM interfeysida tovarni qo'lda qo'shish yoki o'chirish oynasi **topilmadi**; tovarlar faqat 1C dan (yoki boshqa tizim — hamkor tovarlari — orqali serverga) keladi. Faqat kross-katalogda kartochka qo'shish/o'chirish mavjud.
- **Chop etiladigan sotuv cheki** (kassa cheki/nakladnoy) topilmadi.
- **Sotuvdan keyingi vazifa muddatidagi kun sonlari** (benzin, elektromobil, gibrid) Sozlamalarda; ularning aniq qiymati bu hujjatda keltirilmadi (gibrid — belgilanmasa 200 kun).
- **Mobil do'kon** hozir to'xtatilgan; «sinov» belgisi bilan ishlaydi.
