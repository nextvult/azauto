# 2. Lidlar (murojaatlar) va mijozlar

**Qisqa mazmun.**
- CRM'da har bir odam — **mijoz kartasi**, uning har bir xarid urinishi — **murojaat (bitim, lid)**. Bir mijozda bir vaqtda faqat bitta ochiq murojaat bo'ladi; yopilgan (Sotildi/Olmadi) murojaatdan keyin mijoz yana yozsa — yangi murojaat ochiladi.
- Lidlar kanallardan avtomatik tushadi: Telegram, Instagram (Direct va post/reels izohlari), Facebook Messenger, WhatsApp, telefon qo'ng'irog'i, o'z forma sahifalarimiz (sayt, OLX, Uzum, Instagram bio), Facebook/Instagram reklama formalari (Lead Ads), mobil ilova buyurtmasi. Telefon/ID bo'yicha dublikat tekshiriladi va bir xil odam kartalari birlashtiriladi.
- Yangi lid avval «Saralanmagan» (= «Yangi kelganlar» navbati)ga tushadi yoki darhol operatorga navbat bilan beriladi. Keyin «Savdo» doskasida bosqichdan bosqichga o'tadi: qo'lda (sudrab yoki ro'yxatdan) va avtomatik (AI va vaqt qoidalari bo'yicha).
- Ko'p avtomatik qoidalar bor: 15 daqiqa jimlik qoidasi, «Qayta aloqa» zanjiri, 7+2 kunlik eski lid yopish, javob kutayotgan mijoz eslatmalari, javobsiz qo'ng'iroq vazifasi, forma arizasi signali, bosqich avtoxabarlari.
- Hammasi ikki bo'limga bo'lingan: **Dona** (chakana) va **Optom** — har birining o'z voronkasi, o'z xodimlari va o'z taqsimoti bor.

---

## 1. Asosiy tushunchalar

### 1.1. Mijoz va murojaat
- **Mijoz** — bitta odam/do'kon: ism, telefonlar, kanallar (Telegram, Instagram va h.k. profillari), mashinalar, viloyat, manba, mas'ul xodim, bo'lim (dona/optom), qo'shimcha maydonlar, manzillar, xaridlar, shikoyatlar.
- **Murojaat (bitim, lid)** — mijozning bitta savdo jarayoni: bosqich, summa, sana, tanlangan mashina, «javob kerak» belgisi, yopilgan bo'lsa — sababi va izohi.
- Har murojaatga server qisqa tartib raqami beradi: **M1, M2, M3…** (kartada «Murojaat M123»). Raqam o'zgarmaydi, takrorlanmaydi. Raqam hali berilmagan eski yozuvda ichki identifikator ko'rsatiladi.
- Bir mijozda bir nechta murojaat bo'lishi mumkin (vaqt o'tishi bilan), lekin ochig'i bitta. Yangi xabar mijozning eng yangi ochiq murojaatiga bog'lanadi. «Ochiq» deganda Sotildi va Olmadi bo'lmagan murojaat tushuniladi — **Spam** murojaat ham «ochiq» hisoblanadi, shuning uchun spam deb yopilgan mijoz yana yozsa, xabar o'sha spam murojaatga tushadi va doskada ko'rinmaydi (faqat admin qayta ochishi mumkin).

### 1.2. Bo'limlar: Dona va Optom
- Mijoz kartasida «Bo'lim: Dona / Optom» belgisi bor.
- **Admin** yuqori panelda «Dona | Optom» almashtirgichi bilan bo'limni tanlaydi (tanlov brauzerda eslab qolinadi). **Optom menejer** roli doim faqat Optomda ishlaydi («Optom kabineti» yozuvi). **Operator** doim faqat Donada.
- Tanlangan bo'limga tegishli bo'lmagan mijozlar hamma sahifada «yo'qdek» ko'rinmaydi (doska, mijozlar, suhbatlar). Istisno: mijoz shu bo'limga biriktirilgan Telegram akkauntiga yozgan bo'lsa — u ham ko'rinadi.
- Kartada «Optomga o'tkazish» / «Donaga qaytarish» tugmasi:
  - Optomga o'tkazishni admin yoki dona xodimi qiladi; Donaga qaytarishni admin yoki optom menejer qiladi. Tasdiq so'raladi («Dona operatorlari uni boshqa ko'rmaydi»).
  - Optomga o'tganda: faol optom menejer bitta bo'lsa — u mas'ul bo'ladi; aks holda eski mas'ul optom xodimi bo'lsa qoladi, bo'lmasa mas'ul bo'shatiladi. Donaga qaytganda mas'ul optom xodimi bo'lsa — bo'shatiladi.
  - Ochiq murojaatlar yangi bo'lim voronkasida yo'q bosqichda bo'lsa — yangi voronkaning 1-bosqichiga o'tadi. Ochiq vazifalar yangi mas'ulga o'tadi. Chatga ichki izoh yoziladi («🏬 Optom bo'limiga o'tkazildi (kim)» yoki «🛒 Dona bo'limiga qaytarildi») va tarixga yoziladi.
- Server qoidasi: optom mijozning murojaati dona bosqichlaridan birida (dona voronkasining 1–5 o'rinlari) saqlansa — avtomatik optom voronkasining 1-bosqichiga o'tkaziladi.
- Optom mijozlarga AI (avtojavob, ma'lumot ajratish, AI vazifalari), 15 daqiqa qoidasi, «Qayta aloqa» zanjiri, eski lidlarni yopish, forma signali va forma SMS'i **qo'llanmaydi**.

### 1.3. Rollar (bu bo'limga tegishli)
| Rol | Nimani ko'radi / qiladi |
|---|---|
| Admin | Hamma mijoz va murojaat, xodim filtri, mas'ulni almashtirish, savatga yuborish va tiklash, Excel eksport, sozlamalar (voronka, taqsimot, manbalar, maydonlar, avtoxabarlar), spam murojaatni qayta ochish, «AI vazifa qo'ysin», o'zgarishlar tarixi |
| Operator (dona) | Savdo doskasida faqat o'zi mas'ul bo'lgan mijozlarning murojaatlari; Mijozlar sahifasida ro'yxat cheklanmagan; yangi lidni qabul qiladi; boshqa xodim mijoziga yozsa — sabab so'raladi |
| Optom menejer | Xuddi operatordek, lekin faqat Optom bo'limida |
| Usta, kuryer | Lid qabul qila olmaydi (server rad etadi) |

---

## 2. «Savdo» sahifasi — lid voronkasi (doska)

Menyuda ikkinchi o'rinda («Ish stoli»dan keyin). Sarlavha osti: «Murojaatdan sotuvgacha». Tanlangan bo'limning (Dona yoki Optom) voronkasi ko'rsatiladi.

### 2.1. Bosqichlar (ustunlar)
**Dona voronkasi (standart):**
| № | Bosqich | Ma'nosi (ustun sarlavhasidagi ⓘ maslahati) |
|---|---|---|
| 1 | **Yangi so'rov** | Birinchi marta yozdi yoki qo'ng'iroq qildi. 15 daqiqada javob bering (salom, savol shablonlari). Javob bersa, mashinasi noma'lum → «Avtomobil aniqlanmoqda». |
| 2 | **Avtomobil aniqlanmoqda** | Mashina rusumi, yili, yoqilg'isi so'raladi va kartochkaga yoziladi. Mashina aniq → «Qiziqmoqda». Mashina noma'lum bo'lsa narx bermang. |
| 3 | **Qiziqmoqda** | Mashina ma'lum, mahsulot so'rayapti. Taklif yuboring, savollarga shablon bilan javob bering. Aniq narx aytildi → «Narx berildi». |
| 4 | **Narx berildi** | Narx yuborildi, mijoz o'ylayapti. Albatta ertaga vazifa qo'ying. «Olaman» desa → + Buyurtma. 1–2 kun jim → «Qayta aloqa». |
| 5 | **Qayta aloqa** | Eslatma shabloni bilan eslating, qo'ng'iroq qiling, javob bo'lmasa SMS. Qaytsa → «Narx berildi» yoki Buyurtma. 3 urinishda javob yo'q → yopish (sababi bilan). |
| — | **Sotildi** (doimiy, o'chirilmaydi) | Buyurtma rasmiylashtirildi; yetkazish, «rahmat» xabari; almashtirish eslatmasi o'zi qo'yiladi. |
| — | **Olmadi** (doimiy) | Sababi albatta tanlanadi. Qayta yozsa — yangi bitim ochiladi. |
| — | **Saralanmagan** (yashirin bosqich) | Hali hech kim qabul qilmagan yangi murojaat («Yangi kelganlar» navbati). Doskada ustun sifatida ko'rinmaydi. |
| — | **Spam / Mavzuga aloqasiz** (yashirin) | Doskada ko'rinmaydi. |

**Optom voronkasi (standart):** Yangi so'rov → Prays yuborildi → Sinov buyurtma → Doimiy mijoz (+ Sotildi, Olmadi).

- Ustun sarlavhasi: rangli nuqta, bosqich nomi, ⓘ maslahat (nomda «yangi», «avtomobil/aniqlan», «qiziq», «narx», «qayta», «sotil», «olmadi/yopil» so'zlari bo'lsa), murojaatlar soni va summalari yig'indisi (so'mda).
- Avtomatik qoidalar bosqichlarni **nomi bo'yicha** taniydi: nomida «qiziq» → «Qiziqmoqda», «narx» → «Narx berildi», «qayta» → «Qayta aloqa», «avtomobil/mashina» → «Avtomobil aniqlanmoqda». Bosqich nomi o'zgartirilsa va bu so'z yo'qolsa — tegishli avtomatik qoida o'chib qoladi.

### 2.2. Ustun ichidagi kartochkalar
- Har ustunda **oxirgi 30 kun** ichida faol bo'lgan murojaatlar ko'rinadi (faollik = murojaat sanasi yoki mijozning oxirgi xabari sanasi). Avval 20 ta, pastga aylantirganda keyingi 20 ta o'zi qo'shiladi.
- 30 kundan eski murojaatlar ustun pastida yig'ilgan blokda: «▸ Eski (30+ kun): N» — bosilsa ochiladi/yopiladi (ichida ham 20 tadan).
- **Kartochkada ko'rinadi:**
  - mijoz ismi;
  - qizil nuqta «Javob kerak» — murojaat o'qilmagan (mijoz yozgan, xodim hali javob bermagan);
  - summa (bo'lsa);
  - mijozning oxirgi kiruvchi xabari matni (qisqa);
  - pastda: kanal belgisi va nomi (oxirgi kiruvchi xabar kanali; bo'lmasa telefondan boshqa birinchi kanal yoki manba), mijozning oxirgi xabari vaqti;
  - o'ngda: asosiy vazifa muddati «⏰ 14:30» (bugun bo'lsa soat, aks holda kun.oy); muddati o'tgan bo'lsa qizil; vazifa bo'lmasa «⚠ Vazifa yo'q».
  - «Asosiy vazifa» — shu murojaatning bajarilmagan «Keyingi aloqa», «Javob berish» yoki «Tekshirib javob berish» turidagi vazifasi.
- Kartochka bosilsa — mijoz kartasi (katta oyna) shu murojaat bilan ochiladi.

### 2.3. Ko'chirish (bosqich almashtirish)
- Kartochkani boshqa ustunga **sudrab tashlash** yoki mijoz kartasidagi bosqich ro'yxatidan tanlash.
- Oddiy bosqichga o'tkazilsa: bosqich almashadi, shu bosqich avtoxabari hisoblagichi nolga tushadi, tarixga «Savdo bosqichi: eski → yangi» yoziladi. Yangi vazifa avtomatik qo'yilmaydi.
- **«Olmadi»** tanlansa — «Olmadi — sabab» oynasi chiqadi (4.2-band).
- **«Spam»** (kartadagi «🚫 Spam» tugmasi yoki «Yangi kelganlar» oynasidan) — «Spam / Mavzuga aloqasiz» oynasi.
- **«Sotildi»**:
  - sozlamada «Sotildi faqat 1C tasdig'idan» yoqilgan bo'lsa — qo'lda o'tkazib bo'lmaydi («Sotildi 1C tasdig'idan keladi. Buyurtma yuboring.»);
  - aks holda (hozirgi holat) — «Sotildi deb belgilash» oynasi: summa (so'm, ixtiyoriy, qadam 1 000). Saqlansa: bosqich «Sotildi», sotilgan vaqt yoziladi, «javob kerak» belgisi o'chadi, ochiq aloqa vazifalari yopiladi; summa yozilgan bo'lsa mijozning «Xaridlar»iga qo'lda kiritilgan buyurtma qo'shiladi (naqd, berilgan, sotuvchi — mas'ul) va savdo hisobotiga kiradi. Tarixga «(qo'lda)» belgisi bilan yoziladi.
  - Ombor bilan bog'lanish bor: Omborda buyurtma tasdiqlansa yoki bajarilsa, unga bog'langan ochiq murojaat avtomatik «Sotildi»ga o'tadi.
- Doskada «Yopilganlar» ustunlari faqat filtr yoqilganda ko'rinadi.

### 2.4. Doska tepasidagi tugmalar va filtrlar
- **«Yangi kelganlar N»** (qizil son) — Saralanmagan murojaatlar bor bo'lsa chiqadi; bosilsa navbat oynasi (3.5-band).
- **«+ Yangi murojaat»** — yangi mijoz oynasi (5.4-band). Optom bo'limida — optom mijoz oynasi.
- **Qidiruv** — ism, telefon, mijoz ID yoki profil nomi (@username) bo'yicha; yozish to'xtagandan 150 ms keyin qidiradi.
- **Xodim filtri** (faqat admin): «Barcha xodimlar» yoki aniq xodim (mijozning mas'uli bo'yicha).
- **«⚠ Vazifa qo'yilmaganlar N»** — ochiq bosqichdagi, asosiy vazifasi yo'q murojaatlarni ko'rsatadi/yashiradi.
- **«✨ AI vazifa qo'ysin»** (faqat admin, vazifasiz bitim bo'lsa chiqadi) — tasdiq so'raydi («N ta bitimga AI yozishmani o'qib vazifa qo'yadi»). Amalda server faqat **oxirgi xabari mijozdan bo'lgan va 15+ daqiqa javob kutayotgan** ochiq murojaatlarga «💬 Mijoz yozgan va javob kutyapti — javob bering» vazifasini qo'yadi (bu tugma bilan cheklovsiz; oddiy fon ishida bir o'tishda 15 tagacha).
- **«Yopilganlar: Sotildi N · Olmadi N»** — Sotildi va Olmadi ustunlarini qo'shadi/olib tashlaydi.
- **Kim nimani ko'radi:** admin — hamma murojaatlarni; operator/optom menejer — faqat o'zi mas'ul bo'lgan mijozlarning murojaatlarini. O'chirilgan mijozlar va Spam murojaatlar hech kimga ko'rinmaydi.

---

## 3. Lidlar qayerdan va qanday tushadi

### 3.1. Umumiy qoida (har kanal uchun)
1. Kelgan xabar/ariza bo'yicha mavjud mijoz qidiriladi (kanal ID, telefon — 3.3-band).
2. Topilmasa — yangi mijoz kartasi ochiladi: ism (profil nomi yoki telefon), kanal, profil, manba, bugungi sana, til «uz», aloqa vaqti 09:00–19:00, mas'ul — kanal sozlamasidagi «Mas'ul» (bo'sh bo'lsa — mas'ulsiz).
3. Mijozning ochiq murojaati bo'lmasa — yangi murojaat ochiladi:
   - mijozning mas'uli bor bo'lsa — darhol voronkaning 1-bosqichiga;
   - mas'ulsiz bo'lsa — kanal sozlamasidagi bosqichga; u ko'rsatilmagan bo'lsa: «Saralanmagan» rejimi yoqiq (standart) → «Saralanmagan», o'chiq → 1-bosqich.
4. Mijoz yozgan har xabarda murojaat «javob kerak» (qizil nuqta) bo'ladi, «kutish» belgisi olinadi, bildirishnoma «Yangi xabar (kanal)» yaratiladi.
5. Xodim javob yozsa (yoki telefonda gaplashsa) — shu mijozning **barcha** murojaatlaridagi qizil belgi va o'qilmagan xabarlar belgisi o'chadi.

### 3.2. Kanallar bo'yicha
| Kanal | Qanday tushadi | Xususiyatlar |
|---|---|---|
| **Telegram (Business)** | Kompaniya Telegram'iga yozilgan xabarlar | Optom akkauntiga yozgan yangi mijoz — optom mijoz sifatida (mas'ulsiz) ochiladi. Kartadagi «Telegram'da yozish» tugmasi bosilgan mijoz 20 daqiqa ichida o'sha raqamdan yozsa — yangi karta ochilmaydi, shu kartaga ulanadi. Xodim telefondan yozgan xabarlar ham chatga «Telefon (Telegram)» muallifi bilan tushadi. Mijoz xabarni tahrirlasa — «✎», o'chirsa — «(mijoz o'chirdi)». |
| **Telegram (shaxsiy akkauntlar)** | Ulangan bir nechta raqam; har biri Dona yoki Optomga biriktiriladi | Mijoz qaysi akkauntga yozganini karta eslab qoladi; javob shu akkauntdan ketadi. |
| **Instagram Direct** | Ulangan akkaunt(lar)ga yozilgan xabarlar | Profil nomi, @username va rasm olinadi; manba «Instagram (@akkaunt)». Reklama/tovar kartochkasidan yozsa — kartochka sarlavhasi, rasmi, havolasi saqlanadi. Mijoz xabarni o'chirsa — «🗑 Mijoz bu xabarni o'chirdi». Instagram'ning o'z avtojavobi «Instagram avtojavob» deb belgilanadi (xodim yozgani hisoblanmaydi). |
| **Instagram izohlari** | Post/Reels ostidagi izoh | Izoh yozgan odamga karta ochiladi (avval @username bo'yicha mavjud karta qidiriladi); manba «Instagram izoh»; chatga «💬 Izoh (post/reels ostida): …» + post havolasi. Keyin u Direct'ga yozsa — o'sha kartaga ulanadi. AI izohlarga avtojavob yozmaydi. |
| **Facebook Messenger** | Ulangan sahifaga yozilgan xabarlar | Manba «Facebook (sahifa nomi)». |
| **WhatsApp** | Ulangan raqamga yozilgan xabarlar | WhatsApp ID yoki telefon bo'yicha mavjud mijoz topiladi va unga WhatsApp kanali qo'shiladi; yo'q bo'lsa yangi karta (ism yoki telefon). |
| **Telefon qo'ng'irog'i** | Ofis telefoniyasi va telefon ilovasi | Yangi raqam → karta (ismi — raqamning o'zi), manba «Qo'ng'iroq» / «Chiquvchi qo'ng'iroq». Kiruvchi qo'ng'iroqda murojaat **har doim to'g'ridan voronkaning 1-bosqichiga** ochiladi (Saralanmaganga emas); Saralanmaganda turgan bo'lsa — 1-bosqichga o'tadi. Javob berilmagan bo'lsa murojaat «javob kerak». Ko'targan xodim (admin emas, bo'limi mos) mijozda mas'ul bo'lmasa — mas'ul bo'ladi; chiquvchi qo'ng'iroq qilgan xodim ham shunday. Yashirin/qisqa raqamlar bitta umumiy «Yashirin / noma'lum raqamlar» kartasiga tushadi (avtomatik qoidalar unga tegmaydi). Optom liniyasiga dona mijoz qo'ng'iroq qilsa — faqat tarixga yoziladi, dona murojaatga tegilmaydi. |
| **O'z formamiz** | Ochiq forma sahifasi (havola) yoki tashqi saytdan yuborilgan ariza | 3.4-band. Chatga «📝 Yangi ariza: manba nomi» + barcha javoblar; kanal «Forma». |
| **Facebook/Instagram Lead Ads** | Reklama formasi | Webhook orqali va har daqiqada qo'shimcha tekshiruv bilan (lid yo'qolmasligi uchun; bir lid ikki marta tushmaydi). Birinchi arizada manba avtomatik yaratiladi (forma nomi, maydonlar avtomatik moslanadi). Chatga «📝 Facebook Lead Ads (e'lon nomi): …»; kanal «Facebook». |
| **Mobil ilova** | Mijoz ilovadan buyurtma bersa | «Mobil ilova» manbasi orqali ariza: ism, telefon, buyurtma raqami, tovarlar, jami. |

### 3.3. Dublikat tekshiruvi va kartalarni birlashtirish
- **Formalarda:** «Dublikat nazorati» yoqiq (standart) bo'lsa — arizadagi telefon (oxirgi 9 raqam) bazada bor bo'lsa yangi mijoz ochilmaydi, ariza o'sha kartaga qo'shiladi: viloyat bo'sh bo'lsa to'ldiriladi, yangi mashina qo'shiladi, qo'shimcha maydonlar yangilanadi, qo'shimcha telefonlar qo'shiladi.
- **WhatsApp va telefon:** raqam bo'yicha mavjud mijoz topiladi.
- **Qo'lda yangi mijoz:** shu raqam bazada bo'lsa — mavjud karta ochiladi («Mavjud mijoz topildi»).
- **Kartani tahrirlashda:** telefon boshqa kartada bo'lsa saqlanmaydi («Raqam boshqa kartada: …»).
- **Reklama formasi + Instagram:** Instagram reklamasidagi formani to'ldirgan odam nomidan Instagram'ga ham xabar keladi. Agar Instagram mijoz oxirgi 3 soatda formadagi telefonni yozgan bo'lsa — telefon unga qo'shiladi va forma lidi o'sha mijozga tushadi. Teskari holat: Instagram'da yozilgan xabarda telefon bo'lsa va oxirgi 3 soatda shu telefon bilan reklama formasi kelgan (Instagram/Facebook bog'lanmagan) karta bo'lsa — o'sha forma kartasi Instagram kartasiga qo'shiladi (xabarlar, murojaatlar, vazifalar, fayllar, buyurtmalar, shikoyatlar, tarix ko'chadi; ikkita ochiq murojaat bo'lib qolsa — bosqichi yuqorisi qoladi, qolgani o'chiriladi va xabarlari ko'chadi).
- **Fon birlashtirish (har 2 daqiqada):**
  - bir xil Instagram yoki Facebook ID bilan 2+ karta bo'lsa — birlashtiriladi; asosiy karta: mas'uli borida → xabari ko'pida → eskisida;
  - bir xil telefon (9 raqam) 2+ kartada bo'lsa (kompaniyaning o'z raqamlari bundan mustasno) — birlashtiriladi, agar hammasi bir bo'limda (dona yoki optom) bo'lsa va ikki xil Instagram/Facebook odam bo'lmasa; asosiy karta — «boyrog'i» (messenjer ID bor, mas'ul bor, telefondan boshqa kanal bor), keyin xabari ko'pi; tarixga «bir xil telefon raqami — birlashtirildi»;
  - bitta kartada bir raqam ikki xil yozuvda turgan bo'lsa — bittasi qoladi.
- **Qo'lda birlashtirish** — Mijozlar sahifasida 2 ta karta belgilanib «Birlashtirish» (5.5-band).
- Birlashtirishda mas'ul: mijoz bilan **birinchi bog'langan** xodim (birinchi yozgan yoki qo'ng'iroqni ko'targan, roli bo'limga mos) mas'ul bo'ladi; uning ochiq vazifalari ham o'tadi.

### 3.4. Forma sahifasi (havola)
- Har forma manbasining o'z havolasi bor (Sozlamalar → Lid manbalarida «🔗 Nusxalash» / «Ochish ↗»).
- Sahifa: KALODKA.UZ logotipi, sarlavha (standart «Ariza qoldiring» yoki sozlangan), qisqa matn (standart «Operatorimiz tez orada siz bilan bog'lanadi.»), maydonlar (majburiylari * bilan), tugma (standart «Yuborish»). Telefon maydoni «+998 » bilan boshlanadi.
- Yuborilgach: «✅ Rahmat! Arizangiz qabul qilindi. Tez orada qo'ng'iroq qilamiz.»; xato bo'lsa «Yuborilmadi, qayta urinib ko'ring».
- Himoya: yashirin «bot tuzog'i» maydoni (to'ldirilsa ariza jim tashlanadi); bitta manzildan 10 daqiqada 15 tadan ortiq ariza qabul qilinmaydi.
- Tashqi sayt ham shu manzilga ariza yubora oladi (oddiy forma yoki JSON).
- O'chirilgan yoki to'xtatilgan (❚❚) manba arizani qabul qilmaydi; sahifa «Forma topilmadi».
- Ariza maydonlari manbadagi moslashtirish bo'yicha yoziladi: Ism → mijoz ismi (bir nechta bo'lsa qo'shiladi), Telefon → birinchisi asosiy, qolganlari qo'shimcha raqam, Mashina → mijoz mashinasi, Viloyat → mijoz viloyati, qo'shimcha maydon → kartadagi maydon, «Saqlamaslik» → yozilmaydi, qolgani → murojaat izohi (chatdagi ariza matnida). Moslashtirilmagan maydon nomidan taxmin qilinadi (ism/name, phone/telefon/raqam, city/shahar/viloyat, avto/mashina/car/model, qolgani izoh).
- Yangi mijoz ismi bo'lmasa — telefon yoki «Ariza (manba nomi)». Manbaning arizalar soni va oxirgi ariza vaqti yangilanadi. Bildirishnoma «Yangi ariza: manba nomi».
- Forma arizasi «Saralanmagan»ga tushishi kerak bo'lsa-yu, mijozning mas'uli bor bo'lsa — to'g'ridan mas'ulning voronkasi 1-bosqichiga qo'yiladi.
- Forma arizasidan keyin avtomatik: forma SMS (yoqilgan bo'lsa, 3.7-band) va operator signali (yoqilgan bo'lsa, 7.6-band).

### 3.5. Operatorga taqsimlash
Sozlamalar → **«Murojaatlarni taqsimlash»** (har bo'lim uchun alohida). Ikki rejim:

**A) «🔁 Navbat bilan (avtomatik)»** — har 2 daqiqada server:
- Bo'lim xodimlari: dona — «operator» roli, optom — «optom menejer» roli; faqat taqsimot ro'yxatida belgilangan, faol va **hozir smenada** bo'lganlar. Smena: xodim jadvalidagi ish vaqti (standart 09:00–19:00), dam olish kuni (haftalik kun, belgilangan sana yoki sanalar ro'yxati) bo'lsa — smenada emas.
- Navbatdagilar: «Saralanmagan» murojaatlar va mas'ulsiz mijozlarning ochiq murojaatlari. Eng uzoq kutganidan boshlab (oxirgi xabar vaqti bo'yicha).
- Oxirgi xabari 3 kundan eski bo'lganlar avtomatik berilmaydi.
- Mijozning mas'uli allaqachon bor bo'lsa — murojaat shunchaki 1-bosqichga o'tadi (yangi odam berilmaydi).
- Aks holda navbatdagi xodim (aylanma; oxirgi berilgan joy eslab qolinadi) mas'ul bo'ladi, murojaat 1-bosqichga o'tadi, tarixga «navbat bilan → xodim».
- Har xodimga Telegram: «📥 Sizga N ta yangi murojaat biriktirildi: • ism … (10 tagacha, «… yana N ta») CRM → Suhbatlar».
- Smenada hech kim bo'lmasa — murojaat navbatda turadi, smena boshlanganda beriladi.

**B) «⚡ Kim birinchi javob bersa»** — murojaat «Yangi kelganlar»da turadi:
- Operator «Qabul qilish» tugmasini bossa — server tekshiradi: mas'ul bo'sh yoki o'zi bo'lsa — oladi (mas'ul = u, Saralanmagan murojaatlar 1-bosqichga, «javob kerak» o'chadi, tarixga «qabul qildi»). Boshqa xodim allaqachon olgan bo'lsa — «⚠ Boshqa operator oldi: ism» va o'sha xodimning nusxasi qaytariladi. Server javob bermasa — «Qabul qilinmadi… Qayta bosing».
- «Qabul qilish» esdan chiqsa ham: mas'ulsiz dona mijozga **birinchi bo'lib xabar yozgan** xodim (admin emas) avtomatik mas'ul bo'ladi (tarix: «birinchi yozdi — avtomatik biriktirildi»).
- Xodim yozgan yoki gaplashgan Saralanmagan murojaat (murojaat sanasidan keyin) 2 daqiqada o'zi 1-bosqichga o'tadi; mas'ul bo'lmasa — o'sha xodim (admin va optom bo'lmasa) mas'ul bo'ladi (tarix: «… javob berdi — navbatdan olindi»).

**Poyga himoyasi:** bir necha operator bitta yangi lidni bir vaqtda «qabul qilsa» — faqat birinchisi oladi. Operator brauzerdagi eskirgan nusxa bilan boshqa xodimga allaqachon biriktirilgan dona mijozga yozsa (va «boshqa xodim mijozi» sababini bermagan bo'lsa) — bu xabar mijozga **ketmaydi**, shu mijozga tegishli murojaat/vazifa o'zgarishlari saqlanmaydi, xodimga kim olgani qaytariladi. Mas'ul eskirgan nusxa bilan o'chirib yuborilmaydi.

**Taqsimot sozlamasi oynasi:**
- «1. Qanday taqsimlansin» — ikki rejimdan biri.
- «2. Operatorlar, smena va dam olish kunlari» — har xodim kartochkasi: ism, ish vaqti, kunlik me'yor; «Murojaat oladi / olmaydi» almashtirgichi; holat: «✓ Bugun ishda» (yashil), «🌙 Bugun dam olish kuni» (sariq), «Taqsimotdan chiqarilgan» (kulrang); bugungi davomat; keyingi 4 ta dam olish kuni.
- Dam olish kunini xodim o'zi CRM botida «🌙 Dam olish kuni» tugmasi bilan belgilaydi; ish vaqti — Xodimlar sahifasida.
- Yangi qo'shilgan faol operator avtomatik taqsimotga kiradi. CRM'da yo'q yoki o'chirilgan xodimlar ro'yxatdan avtomatik olib tashlanadi. Optom xodimlari dona taqsimotidan chiqariladi.

**«Yangi kelganlar» navbati:**
- Doskada «Yangi kelganlar N» tugmasi va Suhbatlar sahifasida katta qizil «📥 Yangi kelganlar N · Qabul qilish →» paneli.
- Ro'yxatga mas'ulsiz, kanali bor, Saralanmagan murojaati bor va hali hech bir xodim javob bermagan mijozlar kiradi.
- Doskadagi oyna: har mijoz — kanal belgisi, ism, oxirgi xabar vaqti va matni; tugmalar: «Ochish va yozish» (Suhbatlarda chat ochiladi), admin uchun «Xodimga berish…» ro'yxati (tanlansa mas'ul bo'ladi, murojaat 1-bosqichga, xodimga bildirishnoma), «Spam». Bo'sh bo'lsa «✓ Yangi murojaat yo'q».
- Suhbatlarda navbat rejimida chat tepasida katta «Qabul qilish» tugmasi; qabul qilingan mijoz navbatdan chiqib «Hammasi/Meniki»ga o'tadi.

### 3.6. Mas'ulni qo'lda o'zgartirish
- Faqat admin: kartadagi «Mas'ul: … o'zgartirish» yoki Mijozlar sahifasida bir nechtasini belgilab «Mas'ulni o'zgartirish».
- Oyna: tanlangan mijozlar soni, yangi mas'ul (xodimlar ro'yxati), **sabab — majburiy**. Ochiq vazifalar yangi mas'ulga o'tadi; oldingi sotuvlar egasi o'zgarmaydi. Tarixga «Mas'ul o'zgardi: eski → yangi · sabab».

### 3.7. Forma arizasiga avtomatik SMS
- Sozlamada yoqilgan bo'lsa, forma arizasi kelishi bilan mijozga SMS ketadi: kunduzi bir matn, avtojavob soatlarida (standart 20:00–09:00) — kechki matn.
- Yuborilmaydi (sababi kunlik hisobga yoziladi): SMS xizmati ulanmagan; mijoz bloklangan/o'chirilgan; optom; shu murojaatga allaqachon yuborilgan; ariza 30 daqiqadan eski (kechikkan reklama lidi); telefon yo'q/noto'g'ri; shu murojaatga 14 kun yoki shu telefonga 24 soat ichida yuborilgan; kunlik limit (**150 ta**) tugagan (bunda chatga ichki ogohlantirish yoziladi); xizmat rad etdi. Mobil ilova arizasiga yuborilmaydi.

---

## 4. Murojaat holatlari va yopish

### 4.1. Holatlar
- **Saralanmagan** → **ochiq bosqichlar** (voronka) → **Sotildi** / **Olmadi** / **Spam**.
- «Javob kerak» (qizil nuqta) — murojaatning alohida belgisi: mijoz yozganda yoqiladi, xodim yozganda/gaplashganda yoki «Sotildi/Olmadi»da o'chadi. Suhbatda «● O'qilmagan» tugmasi bilan xodim uni qo'lda qayta yoqishi mumkin (keyinroq javob berish uchun).

### 4.2. «Olmadi — sabab» oynasi
- **Sabab** (ro'yxat, majburiy tanlov):
  1. Javob bermadi
  2. O'ylab ko'raman dedi
  3. Narxi to'g'ri kelmadi
  4. Hozir kerak emas ekan
  5. Shartlari mos kelmadi
  6. Boshqa joydan oldi
  7. Tovar yo'q edi — tanlansa qo'shimcha maydon «Mahsulot yoki avtomobil va kerakli detal» **majburiy**
  8. Shunchaki narx so'radi
  9. Boshqa sabab — izoh **majburiy**
- **Izoh** (matn).
- Ogohlantirish: «Savdo botlari va qayta aloqa to'xtaydi. Shikoyat va tekshirish vazifalari qoladi.»
- «Yopish» bosilsa: bosqich «Olmadi», sabab va izoh saqlanadi, «javob kerak» o'chadi, ochiq «Keyingi aloqa»/«Javob berish» vazifalari bekor qilinadi. «Tovar yo'q edi» bo'lsa — kutilayotgan **tovar so'rovi** yaratiladi (Mijozlar → «Tovar so'rovlari»), mijozga «tovar kutyapti» belgisi. Tarixga «Xarid bo'lmadi: sabab izoh».
- Avtomatik yopilganda sabab matni: «Javob bermadi (avto, 9 kun)» yoki «Javob bermadi (avto, Qayta aloqa 2 kun)».

### 4.3. «Spam / Mavzuga aloqasiz» oynasi
- Sabab: «Reklama / spam» yoki «Adashib yozgan»; izoh. Natija — bosqich «Spam», doskadan yo'qoladi; tarixga «Aloqasiz murojaat».

### 4.4. Qayta ochish
- Yopilgan (Sotildi/Olmadi/Spam) murojaat kartasida «Qayta ochish». Spam'ni faqat admin ochadi.
- Oyna: sabab (majburiy). Natija: murojaat voronkaning 1-bosqichiga, «javob kerak» yoqiladi, tarixga «Qayta ochildi: eski bosqich → sabab».

---

## 5. «Mijozlar» sahifasi

Sarlavha osti: «Yagona mijoz bazasi».

### 5.1. Tablar (yuqorida, har birida son)
- **Hammasi**
- **Xarid qilganlar** — kamida bitta buyurtmasi bor
- **Hali olmaganlar** — buyurtmasi yo'q
- **Tovar so'rovlari** — kichik tablar: «🔎 Kutmoqda» (kutilayotgan so'rovi bor) va «✓ Topildi» (hal qilingan so'rovi bor); qatorda so'rov matni ko'rinadi
- **Shikoyatlar** — kichik tablar: «⚠ Ochiq» va «✓ Hal qilingan»; qatorda shikoyat matni ko'rinadi

### 5.2. Asboblar paneli
- «+ Yangi mijoz» tugmasi.
- Qidiruv: ism, ID, telefon, @profil, mashina modeli yoki davlat raqami (150 ms kechikish bilan).
- Admin: mas'ul filtri («Barcha mas'ullar» / xodim), «↓ Excel» (joriy filtr bo'yicha CSV fayl: ID, ism, telefonlar, mas'ul, mashinalar), «Savat».
- Belgilash paneli (biror qator belgilansa chiqadi): «N ta tanlandi», «Mas'ulni o'zgartirish» (admin), «Birlashtirish» (hamma rolga), «Savatga» (admin), «✕» (tanlovni bekor qilish).

### 5.3. Jadval ustunlari
| Ustun | Mazmuni |
|---|---|
| ☐ | Belgilash katagi |
| Mijoz | Avatar (profil rasmi yoki bosh harf), ism, ★ (shu xodim muhim deb belgilagan bo'lsa), asosiy telefon («Telefon yo'q») · viloyat; shikoyat/so'rov tabida — matnlari |
| Avtomobil | Birinchi mashina (model · yil), ko'p bo'lsa «+N» |
| Kanal | Telefondan boshqa birinchi kanal belgisi (yo'q bo'lsa manba) |
| Mas'ul | Ism yoki «—» |
| Xaridlar | Buyurtmalar summasi (so'm) |
| Oxirgi aloqa | Oxirgi xabar vaqti |

- Ro'yxat 20 tadan ko'rsatiladi, pastga aylantirganda keyingi 20 ta o'zi qo'shiladi. Sanoq va filtr butun ro'yxat bo'yicha.
- Qatorni bosish — mijoz kartasi ochiladi.

### 5.4. «Yangi mijoz» oynasi
- Maydonlar: **Ism** (majburiy), **Telefon** (majburiy, kamida 9 raqam), Avtomobil modeli (tayyor ro'yxatdan taklif), Turi (eslatma turlari: standart Benzin/Gibrid/Elektr).
- «Bu raqam bazada bo'lsa, mavjud mijoz kartasi ochiladi.»
- Saqlansa: mijoz (kanallar: Telefon, Telegram; manba «Telefon»; mas'ul — operator o'zi, admin yaratsa — mas'ulsiz; optom bo'limida — optom mijoz), murojaat 1-bosqichda, tarixga «Mijoz yaratildi», karta ochiladi.

### 5.5. Birlashtirish, savat
- **Birlashtirish:** aynan 2 ta karta belgilanadi («Birlashtirish uchun 2 ta karta tanlang»). Oyna: ikkala karta, «Asosiy karta — ID saqlanadi» tanlovi. Telefonlar (takrorsiz), kanallar, profillar, mashinalar, Telegram/Instagram/WhatsApp/Facebook bog'lanishlari, rasm, viloyat, qo'shimcha maydonlar, mas'ul (asosiyda bo'lmasa), ism (asosiyning ismi raqam bo'lsa) birlashadi; yozishma, buyurtmalar, takliflar, vazifalar, murojaatlar, fayllar, so'rovlar, qo'ng'iroqlar, bildirishnomalar, shikoyatlar asosiy kartaga ko'chadi. Ikkinchi karta savatga tushadi. Ortiqcha ochiq aloqa vazifalari bekor qilinadi. «Birlashtirildi — endi bitta karta».
- **Savatga yuborish** (admin): tasdiq «N ta mijoz. Qayta tiklash mumkin.» → karta yashirinadi, tarixga «Savatga yuborildi».
- **Savat** (admin): o'chirilgan mijozlar ro'yxati, «Tiklash». Savatdagi «kim, qachon o'chirdi» yozuvi 30 kundan keyin avtomatik tozalanadi (mijoz kartasi yashirin holda qoladi).

---

## 6. Mijoz kartasi (katta oyna)

Doska, Mijozlar, Suhbatlar, Vazifalar, Buyurtmalardan ochiladi. Ochilgan kartalar ro'yxati eslab qolinadi. Yozilgan, lekin yuborilmagan matn (qoralama) har xodim va mijoz uchun alohida saqlanadi.

### 6.1. Sarlavha qatori
- Telefonda chap tepada «←» (orqaga).
- Avatar (profil rasmi yoki bosh harf), mijoz ismi; admin uchun ostida «O'zgarishlar tarixi» havolasi.
- O'ng tomonda tugmalar:
  - «ⓘ» (telefonda chap ustunni ochadi/yopadi);
  - ☆/★ «Muhim suhbat» — har xodimning o'zi uchun (boshqalar ko'rmaydi);
  - «📄 Prays» (faqat Optom) — prays-list PDF/Excel;
  - «🔎 So'rov» — tovar topishga so'rov;
  - «🚫 Spam» — murojaat bo'lsa;
  - «▦ Tovarlar» — o'ng panel;
  - «+ Buyurtma» — yangi buyurtma oynasi;
  - «✕» yopish (yoki oyna tashqarisini bosish).
- Uch ustun: chapda — ma'lumotlar, o'rtada — yozishma va yozish maydoni, o'ngda — ochiladigan panel.

### 6.2. Chap ustun — murojaat bloki (tepada)
- «Murojaat M123», ★ (muhim bo'lsa).
- **Bosqich** — katta ochiladigan ro'yxat: voronka bosqichlari + Sotildi + Olmadi (Saralanmaganda — «Saralanmagan» ham, Spamda — «Spam»). Yonida murojaat sanasi («Bugun» yoki sana).
- **Bosqich chizig'i** — har bosqich uchun rangli bo'lak; o'tilganlari bo'yalgan; Sotildi — hammasi yashil, Olmadi/Spam — hammasi qizil.
- Saralanmagan bo'lsa — katta «✓ Qabul qilish» tugmasi.
- Yopilgan bo'lsa — «Qayta ochish» tugmasi va yopilish sababi.
- **Tablar:** «Asosiy», «Avtomobil» (optomda «Do'kon»), «Xaridlar N», «Shikoyatlar N» (ochiq shikoyatlar soni qizil).

### 6.3. «Asosiy» tab
- **Mas'ul** — ism yoki «Biriktirilmagan»; admin uchun «o'zgartirish».
- **Bo'lim** — «Dona»/«Optom» belgisi + «Optomga o'tkazish»/«Donaga qaytarish». Optomda «Qarz (1C)» (bor bo'lsa).
- **Manzil** — saqlangan joylar (2 tasi havola bilan xaritada ochiladi, qolgani «+N»). Manzil chatdagi lokatsiyadan saqlanadi; 40 m ichidagi takror qo'shilmaydi; ko'pi bilan 8 ta.
- **Summa** — murojaat summasi.
- **Viloyat** — ro'yxat: Toshkent shahri, Toshkent viloyati, Andijon, Buxoro, Farg'ona, Jizzax, Xorazm, Namangan, Navoiy, Qashqadaryo, Samarqand, Sirdaryo, Surxondaryo, Qoraqalpog'iston.
- **Qayerdan keldi** — ro'yxat: Instagram, Telegram, Facebook, WhatsApp, Telefon, OLX, Uzum, Tavsiya (+ mijozning hozirgi manbasi).
- **Qo'shimcha maydonlar** — sozlamada qo'shilganlar (matn, raqam, sana, tanlov, telefon, ha/yo'q almashtirgich). O'zgartirilganda darhol saqlanadi va tarixga yoziladi; tanlovda o'sha variant qayta bosilsa — qiymat tozalanadi.
- **Kontakt bloki:** katta avatar, ism, kanal nishonlari (rangli, @profil yoki kanal nomi), «✎» tahrirlash.
  - Telefonlar: birinchisi «Telefon», qolganlari «Qo'shimcha»; har biri bosilsa qo'ng'iroq havolasi, yonida 📞 «Qo'ng'iroq qilish» (ofis telefoniyasi yoki xodimning telefon ilovasi orqali). Raqam bir nechta bo'lsa, har raqam yonida yana «Telegram'da yozish», «WhatsApp'da yozish», «SMS yuborish» (SMS ulangan bo'lsa) tugmalari.
    - Telegram: kompaniya Telegram akkaunti ulangan bo'lsa — shu raqamga to'g'ridan CRM'dan yoziladi. Faqat Business ulangan va mijoz hali yozmagan bo'lsa — ogohlantirish («birinchi xabarni CRM yubora olmaydi»), tasdiqlansa Telegram ilovasida shu raqam bilan chat ochiladi va 20 daqiqa ichida kelgan javob shu kartaga bog'lanadi.
    - WhatsApp: ulangan bo'lsa CRM'dan yoziladi, aks holda kompyuterdagi WhatsApp'da ochiladi.
  - Telefon yo'q bo'lsa — «+ qo'shish».
  - **Mijoz bo'ldi** — karta yaratilgan sana.
- **Tahrirlash oynasi («Mijoz ma'lumotlari»):** Ism (majburiy), Telefon, «+ Qo'shimcha raqam» (har biri ✕ bilan o'chiriladi), Telegram @username (raqam bo'yicha topilmasa shu orqali yoziladi; 4–32 belgi, harf/raqam/pastki chiziq; t.me havolasi va @ o'zi olib tashlanadi). Har telefon kamida 9 raqam; boshqa kartadagi raqam qabul qilinmaydi; takroriy raqamlar birlashtiriladi; birinchi raqam asosiy bo'ladi. O'zgarish tarixga «Mijoz ma'lumoti: …».

### 6.4. «Avtomobil» tab (dona)
- Bir nechta mashina bo'lsa — tanlov ro'yxati (tanlangan mashina ochiq murojaatga bog'lanadi, tarixga «Avtomobil tanlandi»).
- Model (· yil), Turi (eslatma turi: standart Benzin/Gibrid/Elektr — xariddan keyingi eslatma muddati shundan), Probeg (km), Davlat raqami, VIN (bo'sh bo'lsa «+ kiritish»).
- «✎ Tahrirlash / qo'shish» oynasi: Model (tayyor ro'yxatdan taklif; majburiy), Yili, Turi, Yurgan masofasi (km, manfiy emas), VIN, Davlat raqami, «Yangi avtomobil sifatida qo'shish» belgisi. Tarixga «Avtomobil qo'shildi» yoki «Avtomobil ma'lumoti: farqlar».

### 6.5. «Do'kon» tab (optom)
- Do'kon nomi, Narx turi (ro'yxat), Bozor / manzil, Qaysi mashinalarga, Oyiga taxminan (hammasi yozilishi bilan saqlanadi); Qarz (1C, qizil — musbat bo'lsa), Jami xaridlar (summa · soni), Oxirgi xarid sanasi.

### 6.6. «Xaridlar» tab
- Jami xaridlar summasi, buyurtmalar soni; «Ko'rish →» (o'ng panelda «Xaridlar va takliflar»).
- «+ Sotuv summasini kiritish» (faqat «Sotildi faqat 1C'dan» o'chiq bo'lsa) — mijozning eng yangi murojaati uchun «Sotildi deb belgilash» oynasi.

### 6.7. «Shikoyatlar» tab
- «⚠ Shikoyat yozish» oynasi: «Nima bo'ldi?» (majburiy), «Qaysi buyurtma bo'yicha (ixtiyoriy)». Saqlansa: ochiq shikoyat, chatga «⚠ Shikoyat: …» hodisa qatori, tarixga yoziladi, Mijozlar → «Shikoyatlar»da ko'rinadi.
- Ochiq va hal qilingan shikoyatlar ro'yxati. Hal qilish oynasi: «Almashtirib berildi», «Pul qaytarildi», «Tushuntirildi», «Boshqa» + izoh (ixtiyoriy).

### 6.8. O'rta qism — yozishma va pastki panel
- Yozishma (chat) — barcha kanallar xabarlari, qo'ng'iroqlar (yozuvini tinglash), ichki izohlar, hodisa qatorlari (shikoyat, so'rov). Batafsil — «Suhbatlar» bo'limida.
- **Vazifa qatori (yozish maydoni ustida):**
  - asosiy vazifa bo'lsa: «⏰ muddat», vazifa matni (yoki «Mijoz javob bermadi — tekshiring»), «Ko'chirish» (vazifa oynasi), «✓ Bajarildi» (natija oynasi);
  - bo'lmasa: «Keyingi qadam belgilanmagan» + «+ Vazifa qo'yish».
- **Yozish maydoni:** «Xabar» / «🔒 Izoh» rejimi; kanal tanlovi («Qayerga yuboriladi» — mijozning yozsa bo'ladigan kanallari; bittasi bo'lsa «→ kanal» yozuvi); «/» — tayyor javoblar; fayl, ovozli xabar, lokatsiya, stiker, AI tugmalari; Enter — yuborish.
- **Ichki izoh** — faqat xodimlar ko'radi (mijozga ketmaydi), «@ism» bilan xodimni belgilash mumkin (unga bildirishnoma).
- **Boshqa xodimning mijozi:** operator mas'uli boshqa bo'lgan mijozga yozsa — yuborishdan oldin «Sababni belgilang» oynasi: «Mas'ul joyida yo'q», «Mas'ul ish vaqtida emas», «Mas'ul band», «Mas'ulning iltimosiga ko'ra», «Mijoz shu xodimni so'radi», «Boshqa sabab» (izoh majburiy). «Sabab mijozga yuborilmaydi. Mas'ul o'zgarmaydi.» Boshqa xodim mijozining kiruvchi qo'ng'irog'ini ko'targan bo'lsa ham shu oyna chiqadi va sabab yozilmaguncha yopilmaydi («Keyin to'ldirish» — 10 daqiqaga kechiktiradi). Hammasi «Aralashuvlar jurnali»ga yoziladi (Sozlamalar).

### 6.9. Vazifa qo'yish oynasi («Vazifa va keyingi aloqa»)
- **Vazifa turi:** Keyingi aloqa, Javob berish, Tekshirib javob berish, Shikoyat, Xariddan keyingi aloqa, Tovar keldi, Mahsulot topish.
- **Nima qilish kerak** (matn), **Sana / vaqt** (majburiy; standart — bugun 14:00), **Mas'ul** (xodimlar ro'yxati; standart — mijoz mas'uli).
- «Qo'lda belgilangan sana ustun. Keyingi aloqa uchun mavjud vazifa yangilanadi.»
- Qoidalar: «Keyingi aloqa»/«Javob berish» turida murojaatning mavjud aloqa vazifasi yangilanadi (bitta murojaatga bitta aloqa vazifasi; ortiqchalari bekor qilinadi) va mijozga shu sanagacha **pauza** qo'yiladi («Kelishilgan aloqa sanasi») — pauza davrida avtoxabarlar va «Qayta aloqa» zanjiri bezovta qilmaydi. Tarixga «Vazifa muddati».
- **Natija oynasi («✓ Bajarildi»):** Natija — «Gaplashdim», «Yozdim — javob kutilmoqda», «Qo'ng'iroq qildim — javob bermadi», «Masala hal qilindi», «Keyinroq bog'lanaman»; izoh (ixtiyoriy — bo'sh bo'lsa natija nomi yoziladi); «Keyingi sana (ixtiyoriy)». Saqlansa: vazifa bajarilgan, chatga ichki izoh «vazifa turi · izoh»; aloqa vazifasida keyingi sana berilsa — yangi aloqa vazifasi va pauza; «Mahsulot topish» bajarilsa — kutilayotgan so'rovlar «topildi» bo'ladi.

### 6.10. O'ng panel
- **Tovarlar:** qidiruv (model, nom, kod, katalog №), filtrlar; tanlangan mashinaga **mos** tovarlar tepada «Mos» belgisi bilan, keyin qoldig'i borlari; har tovarda: nom, brend · kod · birlik, qaysi mashinalarga mos, qoldiq, narx ($ va so'm); «Chatga» (tovar matni va narxi yozish maydoniga qo'yiladi — xodim tekshirib yuboradi), «+ Buyurtma» (qoldiq bo'lmasa o'chiq). Pastda kurs eslatmasi.
- **Xaridlar va takliflar:** har buyurtma — raqam, holat (berildi, bron, kutilmoqda, navbatda, rad etildi), sana, tovarlar, summa, to'langan, «Ochish»; saqlangan takliflar — summa, sana, «Buyurtmaga o'tkazish».
- **Tarix** (faqat admin): har o'zgarish — vaqt, kim, nima («Savdo bosqichi», «Mas'ul o'zgardi», «Qabul qilindi», «Mijoz ma'lumoti», «Avtomobil qo'shildi/ma'lumoti/tanlandi», «Vazifa bajarildi/muddati», «Shikoyat yozildi/hal qilindi», «Mahsulot so'rovi», «Tovar topildi», «Buyurtma yaratildi», «1C tasdiqladi», «Mijozga berildi», «Taklif saqlandi», «Muhim belgisi», «Kiruvchi/Chiquvchi qo'ng'iroq», «Qayta yuborildi», «Kartalar birlashtirildi», «Savatga yuborildi», «Tiklandi», «Qo'ng'iroq sababi», «Qayta ochildi», «Xarid bo'lmadi», «Aloqasiz murojaat», «Mijoz yaratildi» va h.k.) va «eski → yangi» qiymat. AI qilgan o'zgarishlar muallifi «AI» va sababi bilan.
- «Fayllar» va «Muhim xabarlar» panellari kodda bor, lekin ochish tugmasi yo'q (ehtimol ishlatilmaydi).
- **Taklif (savat) oynasi** — tovarlar, narx, soni, jami; «Taklifni saqlash» (bron emas), «Matnni chatga qo'shish» (ehtimol hozirgi ko'rinishda chaqirilmaydi).

### 6.11. Tovar topishga so'rov
- «🔎 So'rov» → «Qaysi detal kerak» (majburiy, tanlangan mashina ko'rsatiladi). Saqlansa: kutilayotgan so'rov, chatga «🔎 Mahsulot so'rovi: …», mijozga «tovar kutyapti» belgisi, Mijozlar → «Tovar so'rovlari»da ko'rinadi.
- Hal qilish variantlari: «Mijozga aytildi», «Mijoz sotib oldi», «Endi kerak emas», «Boshqa».

---

## 7. Avtomatik qoidalar (vaqt va shartlar)

Vaqt hamma joyda **Toshkent vaqti**. Server fon ishlari: ish jarayoni va taqsimot — har 2 daqiqada; ish nazorati — har 2 daqiqada (sinov rejimida o'chiq); lid nazorati — har daqiqada; bosqich avtoxabarlari — har 5 daqiqada; AI avtojavob — har 20 soniyada, AI vazifalari — har 2 daqiqada. **Ish vaqti** (eslatmalar uchun) — 09:00–20:00.

### 7.1. AI bosqichni o'zi o'tkazadi (faqat dona, faqat oldinga)
- Tegilmaydi: Saralanmagan, Sotildi/Olmadi/Spam, «Qayta aloqa»dagi murojaatlar; optom mijozlar; xodim **oxirgi 3 kunda** bosqichni qo'lda o'zgartirgan mijozlar. Faqat murojaat sanasidan keyingi xabarlar hisobga olinadi. Bosqich nomlarida «qiziq», «narx», «qayta» bo'lmasa — ishlamaydi.
- Qoidalar (birinchi mosi qo'llanadi):
  1. Oxirgi xabar bizniki, **3 kundan** eski va undan keyin mijoz yozmagan → **«Qayta aloqa»** («3 kundan beri mijoz javob bermadi»).
  2. Murojaat «Narx berildi»dan oldingi bosqichda va xodim (avtomatik emas) mijozga **narx** yozgan → **«Narx berildi»**. Narx deb: kamida 3 xonali son + «so'm/сум/ming/минг/тыс/$/у.е.», yoki «narx…: son», «цена: son», «стоимость: son».
  3. Murojaat «Qiziqmoqda»dan oldingi bosqichda va kartada mashina modeli bor → **«Qiziqmoqda»** («mashina aniqlandi: model»).
- Tarixga «AI» muallifi bilan sababi yoziladi; shu bosqich avtoxabari hisoblagichi yangilanadi.

### 7.2. 15 daqiqa qoidasi (faqat dona, ish vaqtida)
- Funksiya yoqilgan paytdan keyingi va oxirgi 3 kun ichidagi xabarlar uchun. Har mijozning eng yangi ochiq murojaati (Saralanmagan emas) olinadi.
- Shart: mijoz bilan oxirgi xabar — **xodimning qo'lda yozgan xabari**, undan **15 daqiqa** o'tgan, mijoz jim; mijozda kelajakdagi muddatli ochiq vazifa (kelishilgan sana) yo'q; shu jimlik uchun hali hech narsa qilinmagan. Mijoz yozsa — hisob boshidan.
- **Eski tartib** (lid zanjiri o'chiq — standart):
  - 1-jimlik → vazifa «⏰ Mijoz 15 daqiqa javob bermadi — taklif bilan yana yozing» (muddat — hozir);
  - 2-jimlik (xodim yana yozdi, yana 15 daqiqa jim) → murojaat **«Qayta aloqa»**ga o'tadi + vazifa «🔁 Qayta aloqa — mijoz 2 marta javob bermadi. 3-marta yozing» (muddat — ertaga 10:00);
  - 3-jimlik va keyingilari → vazifa «❌ Mijoz 3 marta javob bermadi — «Sotilmadi»ga o'tkazing (sababini tanlang)»; vazifa kartasida «❌ Sotilmadi» tugmasi bor.
- **Yangi tartib** (Sozlamalar → AI yordamchi → «Lid nazorati» → «Lid zanjiri» yoqilgan; faqat yoqilgan kundan keyingi lidlarga):
  - 1-jimlik → «… taklif bilan yana yozing (2/3)»; 2-jimlik → «⏰ Mijoz yana javob bermadi — 3-marta yozing (3/3)»;
  - 3-jimlik → murojaat **«Qayta aloqa»**ga (vazifasiz), keyin 7.3-band.
- **Adminga xabar:** 15 daqiqa qoidasi vazifasi yoki «javob kutyapti» vazifasi muddatidan **15 daqiqa** o'tib ham bajarilmasa — adminlarga Telegram «⚠️ 15 daqiqada bajarilmagan vazifalar» (xodim bo'yicha, har biridan 8 tagacha), har vazifa uchun bir marta.

### 7.3. «Qayta aloqa» zanjiri — 2 kun (lid zanjiri yoqilgan bo'lsa)
- «Qayta aloqa»ga kirgan vaqt tarixdan olinadi. 1-qadam — o'sha kuni 10:00 (agar 10:00 dan oldin kirgan bo'lsa), aks holda ertasi 10:00.
- **1-kun 10:00:** vazifa «🔁 Qayta aloqa 1/2 — mijozga yozing» (telefon bo'lsa «… yozing va qo'ng'iroq qiling»; bunday vazifa faqat qo'ng'iroq bo'lganda o'zi yopiladi).
- **2-kun 10:00:** oldingi vazifa yopiladi, «🔁 Qayta aloqa 2/2 …».
- **3-kun 10:00:** sotilmagan bo'lsa — murojaat avtomatik **«Olmadi»** («Javob bermadi (avto, Qayta aloqa 2 kun)»), vazifa yopiladi, tarixga «Sotilmadi (avto: Qayta aloqa 2 kun javobsiz)».
- To'xtaydi: mijoz yozsa yoki telefonda gaplashilsa (ochiq qadam yopiladi); murojaat «Qayta aloqa»dan chiqsa (qayta kirsa — yangidan boshlanadi).
- Kutadi: mijozda kelajak muddatli qo'lda vazifa, xodim sanasini o'zgartirgan «Qayta aloqa» vazifasi yoki mijoz pauzasi bo'lsa. Kelishuv tugagach — 2 kun o'sha paytdan qaytadan.
- Bir kunda bitta qadam; bir o'tishda ko'pi bilan 25 ta lidga yoziladi (qolgani keyingi daqiqalarga). Bu vazifalar avtomatik — xodimga jarima solinmaydi. Optom, bloklangan, o'chirilgan mijozga qo'llanmaydi.

### 7.4. Eski lidlarni yopish — 7 + 2 kun (faqat dona)
- Har soatda bir marta, 10:00–18:00 oralig'ida.
- Ochiq murojaat (Saralanmagan emas), mijozning oxirgi chat xabari **bizniki** va **7 kundan** eski, kanal Instagram/Telegram/WhatsApp/Messenger → mijozga bitta yakuniy xabar (AI emas, tayyor matn): «Assalomu alaykum! Siz so'ragan ehtiyot qism hali kerakmi? Kerak bo'lsa, shu yerga yozing — darhol yordam beramiz. 🙂» (mijozning oxirgi xabari kirillchada bo'lsa — ruscha). Bir o'tishda ko'pi bilan 30 ta.
- Yakuniy xabardan keyin **2 kun** jim bo'lsa → murojaat avtomatik **«Olmadi»** («Javob bermadi (avto, 9 kun)»).

### 7.5. Javob kutayotgan mijoz
- **AI vazifasi:** ochiq murojaatda oxirgi xabar mijozdan va **15 daqiqadan** beri javobsiz, shu xabar uchun vazifa hali yopilmagan, mijozda boshqa ochiq vazifa yo'q → vazifa «💬 Mijoz yozgan va javob kutyapti — javob bering» (muddat — ish vaqtida hozir, kechasi ertasi 10:00). Bir o'tishda 15 tagacha. Dona, bloklanmagan mijozlar.
- **Xodimga Telegram (15 daqiqa):** ish vaqtida mas'uli bor mijoz 15 daqiqadan (24 soatgacha) javob kutsa — mas'ulga «⏰ Ism N daqiqadan beri javob kutyapti (kanal): «xabar…» Iltimos, hoziroq javob bering.» (har mijoz uchun kuniga bir marta).
- **Jamlangan eslatma (30 daqiqa):** 09:00–20:00, mijozning oxirgi xabari kiruvchi, 30 daqiqadan 12 soatgacha javobsiz → mas'ulga (mas'ulsiz dona — taqsimot ro'yxatidagilarga, optom — adminlarga; ko'pi bilan 2 kishiga) «⏳ Javob kutayotgan mijozlar: • ism — N daqiqa/soat (kanal)» (10 tagacha), har xabar uchun bir marta.

### 7.6. Forma arizasi signali (Sozlamalar → AI yordamchi → «Lid nazorati», standart o'chiq)
- Qo'llanmaydi: mobil ilova, optom, bloklangan, telefonsiz, 30 daqiqadan eski reklama lidi, shu mijozga 24 soatda signal ketgan.
- Darhol: vazifa «📞 Forma arizasi — 5 daqiqa ichida qo'ng'iroq qiling» (faqat qo'ng'iroq bo'lganda o'zi yopiladi; muddat — 5 daqiqa, kechasi ertasi 09:00), brauzerda kuchli ovoz va bildirishnoma.
- Ish vaqtida (09:00–20:00) Telegram: mas'ulga, mas'ul bo'lmasa smenadagi barcha operatorlarga (smenada hech kim bo'lmasa — hamma operatorga) «📝 Yangi forma arizasi: ism · mashina 👉 5 daqiqa ichida qo'ng'iroq qiling».
- **5 daqiqada** qo'ng'iroq (urinish ham hisob) bo'lmasa — o'shalarga bir marta «⏰ 5 daqiqa o'tdi — hali qo'ng'iroq qilinmadi».
- **15 daqiqada** — adminlarga jamlangan «⚠️ Forma arizasiga qo'ng'iroq qilinmadi (15 daqiqa)».
- Kechasi kelgan ariza: Telegram yo'q; 09:00 da bitta jamlanma «🌅 Kechki forma arizalari: N ta — birinchi ish qo'ng'iroq»; 10:00 gacha qo'ng'iroq bo'lmasa — adminga.
- 19:30 «Kun yakuni» hisobotiga: forma arizalari soni, qo'ng'iroq qilingani, 5 daqiqada qilingani; Qayta aloqa vazifalari soni va bajarilmagani.

### 7.7. Javobsiz qo'ng'iroq
- Oxirgi 3 soatdagi har javobsiz kiruvchi qo'ng'iroq (keyin gaplashilmagan bo'lsa): vazifa «Javobsiz qo'ng'iroq — qayta qo'ng'iroq qiling» (muddat — hozir; mas'ulga, mas'ulsiz dona — taqsimot ro'yxatining birinchisiga, optom — adminga) + Telegram (3 kishigacha) «📞❗ Javobsiz qo'ng'iroq: ism — vaqt. Iltimos, qayta qo'ng'iroq qiling. Vazifa qo'yildi, gaplashsangiz o'zi yopiladi.»
- Murojaat «javob kerak» bo'ladi, bildirishnoma «Javobsiz qo'ng'iroq — qayta telefon qiling» (bir nechta bo'lsa soni oshadi).

### 7.8. Mijoz raqamini berdi
- AI yozishmadan yangi telefon topib kartaga qo'shsa va oxirgi 7 kunda telefonda gaplashilmagan bo'lsa → vazifa «📞 Mijoz raqamini berdi — qo'ng'iroq qiling (15 daqiqa ichida)» + mas'ulga Telegram (ish vaqtida).

### 7.9. AI ma'lumot ajratish (dona)
- Kartada mashina, telefon yoki viloyat bo'sh bo'lsa va mijoz mazmunli yozgan bo'lsa (12+ belgi yoki 2+ xabar) — AI yozishmadan aniq aytilganini kartaga jim yozadi: ism (karta ismi bo'sh yoki raqam bo'lsa), mashina (model, yil, yoqilg'i), viloyat (14 tadan biri, bo'sh bo'lsa), qo'shimcha telefon. Takror: mashina noma'lum bo'lsa 10 daqiqada, aks holda 60 daqiqada bir marta. Taxmin qilmaydi.

### 7.10. Vazifalarni tartibga solish (har 2 daqiqa)
- Xodim mijozga yozsa yoki gaplashsa — mijozning avtomatik vazifasi (vazifa yaratilgandan keyin) o'zi «bajarildi». Qo'ng'iroq vazifalari faqat haqiqiy suhbatda yopiladi.
- 30 kundan beri yozishmasiz mijozning eski avtomatik vazifalari yopiladi.
- Bir mijozga bitta avtomatik vazifa: takrorlari birlashadi (qo'ng'iroq vazifasi va eng erta muddatlisi qoladi, matnlar qo'shiladi).
- Murojaat yopilgan (Sotildi/Olmadi/Spam) yoki o'chirilgan bo'lsa — uning avtomatik vazifalari yopiladi; mijoz o'chirilgan bo'lsa — ham.
- Vazifa egasi mijoz mas'uliga mos bo'lmasa — mas'ulga o'tkaziladi.

### 7.11. Bosqich avtoxabarlari (Sozlamalar → «Avtoxabarlar»)
- Har bosqich uchun (Sotildi va Olmadi uchun Dona va Optomda alohida) qoida: **yoqilgan**, **necha soatdan keyin** (standart 12), **bir mijozga necha marta** (standart 1), **yuborish boshlanishi/tugashi** (standart 09:00–19:00), ruscha va o'zbekcha matn, rasm/fayl.
- Server (har 5 daqiqa) yuboradi, agar: murojaat Saralanmagan/Spam emas; mijoz bloklanmagan, pauzada emas, o'chirilmagan; mijoz bilan oxirgi xabar **bizniki** (mijoz javob bermagan) va xato bilan ketmagan; hozir yuborish oralig'ida; oxirgi xabardan belgilangan soat o'tgan, lekin undan keyin **24 soatdan** oshmagan (eski suhbatlarga birdan yog'ilmasligi uchun); shu murojaatga shu bosqichda limitdan kam yuborilgan; kanal Telegram/Instagram/Messenger/WhatsApp; Instagram/Messenger/WhatsApp'da mijoz oxirgi marta **23 soatdan** oldin yozgan bo'lsa — yuborilmaydi (24 soat qoidasi). Mijoz tili rus bo'lsa ruscha matn.
- Chatda muallif «Avtoxabar». Ogohlantirish matni: «Javob yoki bosqich o'zgarishi eski taymerni bekor qiladi. Qo'lda sana ustun. Bot vazifani yopmaydi.» «Javob kelsa to'xtash» va «bosqich o'zgarsa to'xtash» belgilari qoidada saqlanadi, lekin serverda alohida tekshirilmaydi (ehtimol ishlatilmaydi) — amalda bu shartlar yuqoridagi «oxirgi xabar bizniki» va bosqich hisoblagichi orqali bajariladi.

### 7.12. Kechki avtojavob (AI yordamchi sozlamasi)
- Avtojavob soatlarida (standart 20:00–09:00) mijoz yozsa va xodim javob bermasa — bitta tayyor xabar (o'zbekcha + ruscha): kompaniya nomi, mashina noma'lum bo'lsa marka/model/yil so'raladi, ma'lum bo'lsa kerakli mahsulot so'raladi, «ertalab soat N da narx va mavjudligini aytamiz», telefon. Bir mijozga 14 soatda bir marta. 20:00–21:00 da xodim ishlayotgan bo'lsa 15 daqiqa, ishlamayotgan bo'lsa 2 daqiqa kutadi; 21:00 dan keyin kamida 1 daqiqa. Optom va Instagram izohlariga yozilmaydi.

### 7.13. Boshqa
- «Kelmagan xodim» (xodim 10:00/14:00 gacha CRM'da ishlamasa mijozlarini boshqalarga o'tkazish) — kodda bor, lekin o'chirilgan.
- Bir martalik ishlar (bir marta bajarilgan): mas'ulsiz oxirgi 60 kunda faol dona mijozlarni taqsimot ro'yxatiga navbat bilan bo'lish; optom xodimiga tushib qolgan dona mijozlarni dona operatorlarga o'tkazish; eski keraksiz AI vazifalarini yopish.
- Kiruvchi xabar bildirishnomalari 2 kundan, boshqalari 30 kundan keyin o'chiriladi.
- Kun yakuni (19:30, adminlarga): yangi lidlar, sotildi, bugun javob olmaganlar, jami javobsizlar, «Yangi kelganlar»da olinmaganlar, har xodim: javoblar soni va o'rtacha javob vaqti (15+ daqiqalilar), sotuv soni, svecha qo'shib sotish.

---

## 8. Sozlamalar (lidlar va mijozlarga tegishli; faqat admin)

### 8.1. Voronka bosqichlari
- Joriy bo'lim (Dona yoki Optom) voronkasi: har bosqich — tartib raqami, rang, o'zbekcha nom, ruscha nom, ichidagi bitimlar soni, ↑ ↓ (tartib), ✕ (o'chirish). Ichida bitim bor yoki yagona qolgan bosqichni o'chirib bo'lmaydi («Avval bitimlarni boshqa bosqichga o'tkazing»).
- Pastda o'zgarmas qatorlar: «✓ Sotildi — buyurtma berilganda avtomatik», «✕ Olmadi — sabab tanlab yopiladi».
- «+ Bosqich qo'shish» (nomi «Yangi bosqich»), «Saqlash» (har bosqichga nom majburiy), «Bekor qilish». Saqlash tarixga yoziladi.

### 8.2. Murojaatlarni taqsimlash — 3.5-band.

### 8.3. Lid manbalari
- Sarlavha: «Mijozlar qayerdan keladi va yangi murojaat qayerga tushadi — hammasi shu yerda.» «＋ Manba qo'shish».
- **Ikki umumiy almashtirgich:**
  - **Saralanmagan** (standart yoqiq): yangi murojaat avval «Saralanmagan»ga tushadi, operator qabul qilgach voronkaga o'tadi; o'chirilsa — darhol 1-bosqichga.
  - **Dublikat nazorati** (standart yoqiq): arizadagi telefon bazada bo'lsa yangi mijoz ochilmaydi.
- **Kanallar** (kartochkalar): Telegram, Instagram, WhatsApp, Messenger, Telefon (qo'ng'iroq) — ulanganmi (ulangan akkaunt/raqam nomi yoki «Ulanmagan»), «→ qaysi bosqichga · mas'ul». Bosilsa oyna: «Qaysi bosqichga tushsin» (Umumiy qoida bo'yicha / Saralanmagan / voronka bosqichlari), «Mas'ul» (Taqsimot bo'yicha (avtomatik) / aniq xodim), ulash sozlamasiga havola. Eslatma: telefon kanalida bosqich tanlovi amalda e'tiborga olinmaydi — kiruvchi qo'ng'iroq doim 1-bosqichga tushadi; mas'ul tanlovi ishlaydi.
- **Formalar va reklama** (kartochkalar): forma nomi, turi (Forma (havola) yoki Facebook Lead Ads), arizalar soni, oxirgisi vaqti, «→ bosqich · mas'ul»; tugmalar: 🔗 (havolani nusxalash — faqat o'z formasi), ❚❚/▶ (to'xtatish/yoqish), ✎.
- **«Manba qo'shish» oynasi (plitkalar):** WhatsApp, Instagram (Direct), Telegram, Messenger (ulanmagan bo'lsa «Ulash», ulangan bo'lsa «✓ Ulangan» — kanal sozlamasiga o'tadi), Facebook Lead Ads, Forma konstruktori (sayt, Instagram bio, kanal), OLX (e'lon uchun forma), Uzum (mahsulot uchun forma), Telefon (qo'ng'iroqlar).
- **Yangi forma** (standart): nom «Yangi forma» (yoki OLX/Uzum), sarlavha «Kolodka bo'yicha ariza», qisqa matn «Raqamingizni qoldiring — operatorimiz 5 daqiqada qo'ng'iroq qiladi.», tugma «Yuborish», maydonlar: «Ismingiz» (majburiy → Ism), «Telefon raqamingiz» (majburiy → Telefon), «Mashinangiz (model, yil)» (→ Mashina).
- **Forma sozlamasi oynasi:** nom, arizalar soni; «Qaysi bosqichga tushsin», «Mas'ul»; **Forma maydonlari** jadvali — mijoz ko'radigan savol matni, turi (Matn / Telefon / Katta matn), «Majburiy», ⇢ CRM'da qayerga yoziladi (Ism (mijoz), Telefon (mijoz), Mashina (mijoz), Viloyat (mijoz), Izoh (murojaat), har bir qo'shimcha maydon, — Saqlamaslik —), ✕; «＋ Savol qo'shish»; **Forma ko'rinishi** — sarlavha, tugma matni, qisqa matn, havola (nusxalash, ochish); «O'chirish» (tasdiq: «Kelgan arizalar o'chmaydi»), «Bekor qilish», «Saqlash».
- **Facebook Lead Ads:** sahifa ulangan bo'lsa formalar birinchi arizada **o'zi** qo'shiladi. Oldindan qo'shish: forma nomi + forma ID. Sozlama oynasida «Maydonlarni moslashtirish»: chapda Facebook forma savoli nomi (birinchi ariza kelganda o'zi to'ladi), o'ngda CRM maydoni; «＋ Qator qo'shish».

### 8.4. Mijoz maydonlari (qo'shimcha maydonlar)
- Admin kartaga o'z maydonlarini qo'shadi; operator har mijoz uchun to'ldiradi.
- Har maydon: nom, turi — **Matn, Raqam, Sana, Tanlash (variantlar ro'yxati), Telefon, Ha/Yo'q**; ↑ ↓ tartib; ✕ o'chirish (tasdiq: «Mijozlarga yozilgan qiymatlari ko'rinmay qoladi»). Tanlash turida variantlar yoziladi (vergul bilan bir nechta, Enter), × bilan o'chiriladi.
- «Tez qo'shish» g'oyalari (hali bo'lmaganlari): Shahar / tuman, Mashina yili, VIN, Davlat raqami, Tug'ilgan kun, Qo'shimcha telefon, Doimiy mijoz.
- O'ngda «Kartada shunday ko'rinadi» — oldindan ko'rinish.
- «Saqlash» — nomsiz maydonlar olib tashlanadi.
- Qo'shimcha maydonlar forma manbalarida «qayerga yozilsin» ro'yxatida ham chiqadi.

### 8.5. Lid nazorati (Sozlamalar → AI yordamchi ichida)
- Ikki almashtirgich (standart o'chiq): «Forma arizasi signali» (7.6) va «Lid zanjiri» (7.2–7.3). Faqat yoqilgan kundan keyingi lidlarga; yoqilgan vaqt ko'rsatiladi. Telegram'ni ulamagan operatorlar ro'yxati ko'rsatiladi (signal ularga bormaydi).

### 8.6. Aralashuvlar jurnali
- Boshqa xodim mijoziga yozish/qo'ng'iroq sabablari jurnali (kim, qaysi mijoz, mas'ul, sabab, izoh).

### 8.7. Eslatma turlari (mashina turi)
- Mashina «Turi» ro'yxati shu yerdan (standart Benzin 100 kun, Gibrid 200, Elektr 300); har turda mahsulotlar bo'yicha kunlar. Buyurtma berilganda «Xariddan keyingi aloqa» vazifasi shu muddatga qo'yiladi (batafsil — Vazifalar bo'limida).

---

## 9. Kodda bor, lekin ishlatilmayotgandek ko'rinadigan narsalar
- «Qo'shimcha va saqlangan filtrlar» oynasi (xodim + kanal filtri, nom bilan saqlash) — chaqiradigan tugma yo'q (ehtimol ishlatilmaydi).
- Mijoz kartasidagi «Fayllar» va «Muhim xabarlar» o'ng panellari — ochish tugmasi yo'q.
- Mijoz turi (Usta / Chakana / Doimiy) — ro'yxatda ko'rsatilmaydi, hamma chakana deb hisoblanadi.
- Brauzerdagi eski namunaviy «navbat bilan» taqsimlash (ikki namunaviy xodim o'rtasida) — server taqsimoti bilan almashtirilgan.
- Avtoxabar qoidasidagi «javob kelsa to'xtash» / «bosqich o'zgarsa to'xtash» belgilari — serverda alohida o'qilmaydi.
- Kartadagi telefon yonidagi Telegram/WhatsApp/SMS tugmalari faqat mijozda **ikki va undan ortiq** telefon bo'lganda chiqadi (bitta raqamda ko'rinmaydi) — ehtimol tasodifiy cheklov.
