# 06. Telefoniya va qolgan funksiyalar

**Qisqa mazmun.** Bu bo'limda CRM'ning telefoniya qismi (ofis telefon stansiyasi, xodimning o'z telefoni, qo'ng'iroq yozuvlari, ovozni matnga o'girish, suhbatni baholash) va boshqa bo'limlarga kirmaydigan hamma narsa tasvirlangan: Meta forma lidlari, bildirishnomalar, «Tizim holati» nazorati, zaxira, tozalash, import/eksport va chop etish. Oxirida CRM o'zi bajaradigan **hamma avtomatik ishlar jadvali** (nima, qachon, natija) berilgan.
Vaqt hamma joyda Toshkent vaqti. «Ish vaqti» — 09:00–20:00.
Boshqa agentlar yozadigan mavzular (rollar/sozlamalar, lid va mijoz kartasi, xabarlar va kanallar, sotuv/katalog/yetkazish, xodimlar/oylik/vazifalar) bu yerda takrorlanmagan; ular faqat avtomatik ishlar jadvalida bir qatordan eslatilgan.

---

## 1. Telefoniya

CRM telefoniyada **ikki xil manba** bilan ishlaydi. Ikkalasi ham bir xil natija beradi: qo'ng'iroq mijoz suhbatiga yoziladi, kerak bo'lsa lid va vazifa ochiladi.

| | Ofis telefon stansiyasi (kompyuterdagi telefon dasturi) | Xodimning o'z telefoni (Android ilova, SIM-karta) |
|---|---|---|
| Kimga | Ofisdagi xodim, unga «ichki raqam» berilgan | Xodimga telefon ilovasi o'rnatilgan va ulangan |
| Qo'ng'iroq qayerdan ketadi | Kompyuterdagi telefon dasturidan | Telefondagi tanlangan SIM-kartadan |
| Yozuv | Stansiya yozadi va CRM'ga yuboradi | Telefon o'zi yozgan audioni yuboradi |
| Jiringlash ekranda ko'rinishi | Bor (kiruvchi qo'ng'iroq oynachasi) | Yo'q (faqat qo'ng'iroq tugagach tarixga tushadi) |

### 1.1. Xodimga ichki raqam berish
- Xodim kartasida (foydalanuvchilar ro'yxati) «Ichki raqam» maydoni bor (masalan uch xonali). Shu raqam bo'yicha CRM stansiyadan kelgan qo'ng'iroqni qaysi xodimga tegishli ekanini aniqlaydi.
- Ichki raqami yo'q xodimga ofis qo'ng'iroqlari ekranda ko'rsatilmaydi.

### 1.2. Kiruvchi qo'ng'iroq vaqtida operator ekranida nima chiqadi
- Stansiya qo'ng'iroq jiringlayotganini CRM'ga xabar qiladi. CRM brauzer har ~4 soniyada yangiliklarni so'raganda jiringlayotgan qo'ng'iroqlar ro'yxatini ham oladi.
- Qo'ng'iroq jiringlagan xodimning ichki raqami ro'yxatda bo'lsa, ekranda pastda yig'ma oynacha chiqadi:
  - «📲 Qo'ng'iroq» sarlavhasi;
  - mijoz ismi (raqam bazada topilsa), topilmasa «Yangi mijoz»;
  - telefon raqami (chiroyli ko'rinishda);
  - **«Kartani ochish»** tugmasi (faqat mijoz bazada bor bo'lsa) — suhbatlar bo'limida shu mijozning chati ochiladi;
  - **✕** tugmasi — oynachani yopadi (shu qo'ng'iroq uchun qayta chiqmaydi).
- Bir paytda bir nechta qo'ng'iroq jiringlasa, birinchisi ko'rsatiladi.
- Jiringlayotgan qo'ng'iroq faqat **2 daqiqa** saqlanadi; qo'ng'iroq tugasa yoki 2 daqiqa o'tsa ro'yxatdan o'chadi. Hech qayerda doimiy saqlanmaydi.
- Bir qo'ng'iroq bir nechta xodimga bir vaqtda jiringlashi mumkin — har bir xodim faqat o'zining ichki raqamiga kelganini ko'radi.
- Brauzer qo'ng'iroq oynachasidan tashqari qo'ng'iroq qilingan paytda alohida ovozli xabar bermaydi. O'tkazib yuborilgan qo'ng'iroq uchun esa bildirishnoma va telefonga/kompyuterga push xabar boradi (1.6 ga qarang).

### 1.3. Qo'ng'iroq tugagach CRM nima qiladi (har bir tugagan qo'ng'iroq uchun)
Stansiya yoki telefon ilovasi qo'ng'iroq tugagach hisobot yuboradi: raqam, yo'nalish (kiruvchi/chiquvchi), javob berilganmi, gaplashilgan soniya, boshlanish vaqti, qaysi ichki raqam/xodim. CRM:

1. **Takrorni tekshiradi.** Shu qo'ng'iroq oldin yozilgan bo'lsa, ikkinchi marta yozmaydi.
2. **Raqamni tahlil qiladi.** Raqamning oxirgi 9 raqami solishtiriladi (xorijiy raqamlar to'liq). Mijoz shu raqam bo'yicha qidiriladi.
   - **Yashirin yoki qisqa raqam** (9 raqamdan kam, masalan tasdiqlash kodi qo'ng'iroqlari): hammasi bitta maxsus mijozga («Yashirin / noma'lum raqamlar») yoziladi. Yashirin raqamdan **chiquvchi** qo'ng'iroq yozilmaydi (ichki qo'ng'iroq deb o'tkazib yuboriladi). Yashirin raqamdan kirgan qo'ng'iroq lid yaratmaydi.
3. **Mijoz topilmasa — yangi mijoz yaratadi.** Mijoz nomi = raqamning o'zi; manba: kiruvchi bo'lsa «Qo'ng'iroq», chiquvchi bo'lsa «Chiquvchi qo'ng'iroq»; kanal: Telefon; til: o'zbekcha; aloqa vaqti 09:00–19:00.
   - Mas'ul (egasi): chiquvchi qo'ng'iroq bo'lsa yoki optom liniyasi bo'lsa — qo'ng'iroq qilgan xodim; boshqa hollarda manba sozlamasidagi standart mas'ul («Telefon» kanali uchun belgilangan).
4. **Mas'ul biriktirish.** Mijozning mas'uli bo'lmasa va qo'ng'iroqqa xodim javob bergan bo'lsa (admin emas, mijoz bo'limiga mos rolda) — shu xodim mas'ul bo'ladi. Chiquvchi qo'ng'iroq qilgan xodim ham (admin bo'lmasa, optom bo'lmagan mijozda) mas'ul bo'ladi, agar mijozda mas'ul yo'q bo'lsa.
5. **Lid (bitim) holati.**
   - Mijozda ochiq bitim bo'lsa va u «Saralanmagan» bosqichda turgan bo'lsa, **kiruvchi** qo'ng'iroqdan keyin u voronkaning **1-bosqichiga** («Yangi so'rov») o'tadi (Fayzulloh talabi 07.11: qo'ng'iroq qilgan mijoz saralanmaganda qolmaydi).
   - Mijozda ochiq bitim yo'q bo'lsa va qo'ng'iroq **kiruvchi** bo'lsa — yangi bitim voronkaning 1-bosqichida ochiladi. Javob berilmagan bo'lsa bitim «o'qilmagan» (qizil nuqta) holatda ochiladi.
   - **Chiquvchi** qo'ng'iroq yangi bitim ochmaydi.
   - **Optom liniyasi:** optom telefonidan (yoki optom bo'limidan) dona mijoz qo'ng'iroq qilsa — qo'ng'iroq faqat tarixga yoziladi, dona bitimiga va bildirishnomasiga tegilmaydi.
6. **Suhbatga yozuv qo'shadi.** Chatda qo'ng'iroq xabari ko'rinadi:
   - matn: «📲 Kiruvchi qo'ng'iroq», «📞 Chiquvchi qo'ng'iroq» yoki «📲 O'tkazib yuborilgan qo'ng'iroq»;
   - davomiyligi «daqiqa:soniya» ko'rinishida; chiquvchi qo'ng'iroq javobsiz bo'lsa «javob bermadi» deb yoziladi;
   - kim gaplashgani (xodim ismi, ichki raqam bo'lsa «Ichki 101» kabi), raqam, liniya (agar telefon ilovasidan bo'lsa).
   - Qo'ng'iroq yozuvi kelgach xabar ostida **audio ijro tugmasi** paydo bo'ladi.
7. **Qo'ng'iroqlar jurnali.** Alohida qo'ng'iroqlar tarixiga ham yoziladi: mijoz, xodim, holat (kiruvchi / chiquvchi / o'tkazib yuborilgan), javob berilgani, raqam, vaqt, soniyalar.
8. **«Javob kerak» belgisi (qizil nuqta) boshqaruvi.**
   - Xodim qo'ng'iroq qilsa yoki kiruvchi qo'ng'iroqqa javob bersa (o'tkazib yuborilmagan bo'lsa) — mijozning hamma bitimlaridan qizil nuqta o'chadi va unga tegishli «kiruvchi xabar» va «o'tkazib yuborilgan qo'ng'iroq» bildirishnomalari o'qilgan deb belgilanadi.
   - **O'tkazib yuborilgan kiruvchi qo'ng'iroq bo'lsa** — bitimda qizil nuqta yoqiladi va «Javobsiz qo'ng'iroq — qayta telefon qiling» bildirishnomasi yaratiladi (mijoz bo'yicha bitta; takror bo'lsa shu bildirishnomaning sanog'i oshadi).

### 1.4. O'tkazib yuborilgan qo'ng'iroq — keyingi ishlar
- Yuqoridagi bildirishnomadan tashqari, har ~2 daqiqada ishlaydigan avtomatika (3 soat ichidagi o'tkazib yuborilgan qo'ng'iroqlar uchun):
  - agar shu mijoz bilan keyin **gaplashilgan** qo'ng'iroq bo'lmagan bo'lsa — «Javobsiz qo'ng'iroq — qayta qo'ng'iroq qiling» deb **avtomatik vazifa** ochiladi (muddat — hozir, mijozga bittadan);
  - mijoz mas'uliga (mas'ul yo'q bo'lsa — dona mijoz uchun taqsimlash ro'yxatidagi xodimlarga, optom mijoz uchun adminlarga; ko'pi bilan 3 kishi) **Telegram botda** xabar yuboriladi: «📞❗ Javobsiz qo'ng'iroq: mijoz (raqam) — vaqt. Iltimos, qayta qo'ng'iroq qiling.»;
  - qayta gaplashilsa (suhbat soniyasi 0 dan katta) vazifa o'zi yopiladi («Avto: qayta qo'ng'iroq qilindi»). Faqat chatga yozish bunday vazifani yopmaydi — faqat telefon suhbati yopadi.
- Telefon raqami **chatda mijozning o'zi yozib bergan** hollarda ham shunga o'xshash vazifa ochiladi («Mijoz raqamini berdi — qo'ng'iroq qiling (15 daqiqada)»): ish vaqtida muddat 15 daqiqadan keyin, ish vaqtidan tashqarida — ertasi kuni 10:00; mas'ulga Telegram xabari boradi; mijoz bilan oxirgi 7 kunda gaplashilgan bo'lsa yoki shunday ochiq vazifa bor bo'lsa — qayta ochilmaydi.
- Qo'ng'iroqqa tegishli vazifa «gaplashilganda yopiladi»: qo'ng'iroq keyin kelgan va suhbat bo'lgan (soniya > 0) bo'lsa.
- Push xabar (telefon/kompyuterga bildirishnoma): o'tkazib yuborilgan qo'ng'iroq uchun mijoz mas'uliga ($ mas'ul bo'lmasa shu bo'lim — dona/optom — xodimlariga) «📞 mijoz ismi» sarlavhali xabar boradi; bosilsa shu mijozning chati ochiladi.

### 1.5. CRM'dan qo'ng'iroq qilish
Mijoz kartasidagi telefon raqami va boshqa joylardagi telefon tugmalari qo'ng'iroq boshlaydi. Qanday ketishi xodimga bog'liq:
1. **Xodimning telefon ilovasi ulangan va u telefondan (yoki ichki raqami yo'q holda) ishlayapti:** CRM buyruqni telefonga yuboradi — telefon o'zi SIM-kartadan raqamni teradi. Ekranda: «📱 Telefoningiz raqam termoqda — telefonni oling». Telefon aloqa qilmasa (ilova yopiq) va ichki raqam ham yo'q bo'lsa: «Telefon ilovasiga ulanib bo'lmadi — telefonda ilova ochiqligini tekshiring».
2. **Kompyuterda, ichki raqami bor:** brauzer kompyuterdagi telefon dasturini ochib (telefon-havola orqali) raqamni darhol teradi. Ekranda: «📞 MicroSIP raqam termoqda: +raqam».
3. Zaxira yo'l (server orqali): stansiya avval xodimning ichki raqamini jiringlatadi, xodim trubkani ko'targach mijozga ulaydi. Buyruq 30 soniya saqlanadi. Xodimda ichki raqam bo'lmasa — xato; raqam 9 xonali bo'lmasa — xato.
- Qo'ng'iroq natijasi (qo'ng'iroq tugagach) **1.3** bo'yicha avtomatik yoziladi. Bundan tashqari mijoz kartasida «qo'lda» qo'ng'iroq natijasini yozish oynasi bor (kartadagi chiquvchi qo'ng'iroq oynasi): natija «gaplashildi» yoki boshqa, keyingi aloqa sanasi; «gaplashildi» tanlansa suhbatga «Qo'ng'iroq orqali gaplashildi» yozuvi tushadi va bitim «ishlangan» deb belgilanadi, aks holda keyingi aloqa vazifasi qo'yiladi.

### 1.6. Telefon ilovasi (Android) — xodimning o'z telefonini ulash
**Sozlamalar → Mobil / Telefon ilovasi bo'limi (faqat admin):**
- «⬇ APK» tugmasi — ilova faylini yuklab olish (agar fayl serverda yig'ilmagan bo'lsa, ogohlantirish chiqadi).
- **Ulangan telefonlar ro'yxati:** har qatorda xodim ismi, liniya raqami, telefon modeli, «oxirgi aloqa: hozir / N daq oldin / N soat oldin», **«Ajratish»** tugmasi (tasdiqlanadi; shundan keyin telefon CRM bilan aloqa qila olmaydi).
- **Yangi telefon ulash:** admin xodimni, **liniya (raqam)** nomini (standart — kompaniya SIM-raqami) va **bo'lim**ni (Optom yoki Dona) tanlaydi → «Ulash kodi olish» → 6 xonali kod chiqadi (15 daqiqa amal qiladi). Admin xodimga yo'riqnoma ko'rsatiladi: telefonda APK ni yuklab o'rnatish, ilovani ochib ruxsatlarni berish va kodni yozish, ikki SIM bo'lsa CRM'ga ketadigan SIM'ni tanlash.
- Kod faqat faol xodim uchun beriladi. Kod bir marta ishlatiladi.
- **Xavfsizlik cheklovi:** noto'g'ri kod kiritilsa — bitta manzildan 10 ta xatodan keyin 15 daqiqa bloklanadi; hamma manzildan birgalikda 100 ta xatodan keyin barcha amaldagi kodlar bekor qilinib, 15 daqiqa ulash yopiladi (admin keyin yangi kod oladi).
- Ulangan telefon xodim nomidan ishlaydi; xodim o'chirilsa yoki faolsiz qilinsa, telefon ham ishlamay qoladi.

**Telefon ilovasi nima qiladi:**
- Telefondagi har bir qo'ng'iroq tugagach (kiruvchi, chiquvchi, o'tkazib yuborilgan, rad etilgan) CRM'ga yuboriladi: raqam, davomiylik, yo'nalish. Javob berilgan deb faqat gaplashilgan (0 soniyadan ortiq) kiruvchi/chiquvchi qo'ng'iroq hisoblanadi; «rad etilgan» va «o'tkazib yuborilgan» — o'tkazib yuborilgan hisoblanadi. Telefon liniyasi va bo'limi (optom/dona) qo'ng'iroq yozuviga qo'shiladi.
- Telefon yozib olgan audio fayl keyin alohida yuboriladi (hajmi 80 MB gacha) va chatdagi qo'ng'iroqqa biriktiriladi. Faqat shu telefonning o'z qo'ng'iroqlariga yozuv yuborish mumkin.
- Telefon har bir necha soniyada CRM'dan «raqam teradigan buyruq» bor-yo'qligini so'raydi. Buyruq **45 soniya** ichida olinmasa eskiradi (60 soniyadan keyin butunlay o'chiriladi).
- CRM telefonning oxirgi aloqa vaqtini yozib boradi (har daqiqada ko'pi bilan bir marta).

### 1.7. Qo'ng'iroqni kimga jiringlatish (ofis stansiyasi bilan boshqaruv)
- Stansiya har daqiqada «hozir qaysi raqamlar jiringlashi mumkin» ro'yxatini yuboradi, CRM unga **faqat ishdagi xodimlarni** qoldirib qaytaradi:
  - CRM'da xodimga biriktirilgan ichki raqam faqat xodim **faol** va **bugun dam olmayotgan** bo'lsa qoldiriladi (dam olish kuni — jadvalda belgilangan kunlar, haftalik dam olish kuni, botda belgilangan «dam olish kuni»);
  - CRM'da xodimga tegishli bo'lmagan raqamlar (masalan ofis umumiy raqami) o'zgarmaydi;
  - hech bir xodim ishlamayotgan bo'lsa — stansiya eski (asl) ro'yxat bilan ishlaydi;
  - alohida «jiringlatilmaydi» raqamlar ro'yxati bor (standart — 100 raqami, hech kimda yo'q).
  Ro'yxat o'zgarganda tizim jurnaliga yoziladi.
- **Mas'ul avval jiringlaydi (11.11):** mijozning mas'uli (admin emas, hozir ishda) bo'lsa — qo'ng'iroq avval 10 soniya faqat unga jiringlaydi, javob bo'lmasa hammaga. Buning uchun CRM stansiyaga «mijoz raqami → mas'ul ichki raqami» ro'yxatini beradi.
- Stansiya agenti faqat CRM kalitini bilgan va **ruxsat etilgan manzildan** (bitta belgilangan server) kelgan so'rovlarni qabul qiladi, boshqa hamma so'rovlar rad etiladi.

### 1.8. Qo'ng'iroq yozuvlarini tinglash va matnga o'girish
- Chatdagi qo'ng'iroq xabari ostida audio pleyer (boshqarish tugmalari bilan) bor. Fayl formatlari: mp3, wav, m4a, aac, ogg, opus, amr, 3gp.
- **Matnga o'girish («📝 Matnga o'girish va tahlil» tugmasi):** qo'ng'iroq yozuvi (yoki ovozli xabar) matnga o'giriladi va AI qisqa xulosa yozadi: mijoz nima istaydi, nima kelishildi, keyingi qadam, mashina/viloyat. Qo'ng'iroqda gapiruvchilar «1-ovoz / 2-ovoz» deb ajratiladi. Natija xabar ostida ko'rinadi: «🤖 AI tahlil» (xulosa) va ochiladigan «📝 Matni» bo'limi. Nutq topilmasa «nutq topilmadi» deb yoziladi.
- Tugma faqat ovoz→matn xizmati ulangan bo'lsa ko'rinadi. Xato bo'lsa xabar ostida sababi ko'rsatiladi (balans tugagan, kalit noto'g'ri, kalitda ruxsat yo'q, audio topilmadi).
- **Avtomatik rejim** (har 30 soniyada ishlaydi): faqat **bugungi** qo'ng'iroq yozuvlari avtomatik o'giriladi, quyidagi cheklovlar bilan (xarajatni boshqarish uchun):
  - kunlik umumiy limit — **12 daqiqa** audio (standart; Sozlamalarda o'zgaradi); tugasa ertaga davom etadi;
  - eng kam davomiylik — **90 soniya** (qisqa qo'ng'iroqlar o'girilmaydi);
  - har xodimga kuniga eng ko'pi **4 ta** qo'ng'iroq o'giriladi; kam tahlil qilingan xodimning qo'ng'irog'i oldin olinadi;
  - bir tickda ko'pi bilan 8 ta; xato bo'lgan yozuv ko'pi bilan 2 marta qayta uriniladi (kalit/balans xatosida urinilmaydi);
  - ovozli xabarlar (Telegram/WhatsApp/Instagram) avtomatik **o'girilmaydi** (standart), faqat qo'lda yoki sozlamada yoqilsa.
- **Sozlamalar → Ovoz → matn (faqat admin):** kalit kiritish/o'chirish; til (o'zbekcha/ruscha/inglizcha); «avtomatik» yoqish/o'chirish; «qo'ng'iroq yozuvlari» va «ovozli xabarlar» belgilari; kunlik limit daqiqasi; eng kam soniya; xodimga kunlik soni; hisob balansini qo'lda yozish (CRM har o'girishning narxini hisoblab ayirib boradi va qoldiq daqiqani ko'rsatadi); balans chegarasi (kam bo'lsa «Tizim holati»da ogohlantiradi); «Tekshirish» tugmasi; bu oy qancha daqiqa o'girilgani.
- Kalit brauzerga qaytarilmaydi.

### 1.9. «Suhbat murabbiyi» — qo'ng'iroqni baholash
- Matnga o'girilgan va yetarlicha uzun (matn > 80 belgi, davomiylik ≥ 25 soniya) xodim qo'ng'irog'i AI tomonidan avtomatik baholanadi (har ~2 daqiqada, bir safar 4 tagacha; oxirgi 3 kunlik). Qo'lda ham «🎯 Suhbatni baholash» tugmasi bor (admin yoki qo'ng'iroq egasi ko'radi).
- AI qo'ng'iroqdan oldingi yozishma va mijoz kartasidagi mashina ma'lumotini ham hisobga oladi («mashinani so'ramadi» deb noto'g'ri tanqid qilmaslik uchun).
- Natija (qo'ng'iroq ostida): umumiy ball (/100; 80+ yaxshi, 60 dan past zaif), ovoz ohangi, nutq aniqligi, xodim va mijoz gapirish ulushi (%), natija belgisi, qisqa xulosa, yaxshi tomonlar, nimani yaxshilash kerak.
- Xodimning Telegram botiga har bahodan keyin shu natija yuboriladi.
- **«📊 Suhbatlar tahlili» oynasi** (Ish stolidan; sana tanlanadi): har xodim bo'yicha kartochka — xabarlar soni, sotuvlar (soni va summasi), muddati o'tgan vazifalar, qo'ng'iroqlar (chiquvchi/kiruvchi), yetib borilmaganlar, bog'lanish darajasi (%), suhbat vaqti, o'rtacha ball, kunning bahosi («Ajoyib kun», «O'rtacha», «Natija past») va AI maslahati. «Telegram'ga ulash» tugmasi va ulangan/ulanmagan xodimlar ro'yxati bor.
- **Oylik jadval (Sozlamalar → Suhbat murabbiyi):** oy tanlanadi; xodim bo'yicha qo'ng'iroq soni (chiquvchi/kiruvchi), gaplashish foizi, suhbat vaqti, o'rtacha ball (ohang, aniqlik), baholangan suhbatlar soni (yaxshi/zaif), xabarlar, sotuvlar va ko'p takrorlanadigan kamchiliklar. «AI tahlil» tugmasi shu oy uchun umumiy xulosa beradi.
- **Telegram bot orqali xodim so'raydi:** «Vazifalarim» (bugungi reja, vazifalar, javob kutayotgan mijozlar), «Bugun» (hozirgacha natijalar), «Kecha» (to'liq hisobot + AI maslahat), «Oxirgi suhbatlar» (oxirgi 7 kun baholari), «Maslahat» (7 kunlik kamchiliklar bo'yicha tayyor gap namunalari), «Dam olish kuni» (sana belgilash/bekor qilish; shu kuni yangi murojaat tushmaydi). Admin hamma xodim bo'yicha ko'radi.
- Kunlik jamlanma (har kuni, 19:30 dan keyin birinchi tekshiruvda) va ertalabki reja (09:00–11:00) haqida **avtomatik ishlar jadvaliga** qarang.

### 1.10. Qo'ng'iroq mijozni qanday «lid»ga aylantiradi (qisqa yo'l)
1. Yangi raqamdan kiruvchi qo'ng'iroq → yangi mijoz + voronkaning 1-bosqichida yangi bitim (javob berilmasa «o'qilmagan» belgisi bilan).
2. Javob berilmagan bo'lsa → bildirishnoma + qizil nuqta + «qayta qo'ng'iroq qiling» vazifasi + mas'ulga Telegram xabari.
3. Xodim qayta qo'ng'iroq qilib gaplashsa → vazifa yopiladi, qizil nuqta o'chadi, xodim mas'ul bo'ladi (agar mas'ul yo'q bo'lsa).
4. Mavjud mijoz qo'ng'iroq qilsa → yangi mijoz ochilmaydi, qo'ng'iroq mavjud mijoz chatiga yoziladi; ochiq bitim «Saralanmagan»da bo'lsa 1-bosqichga o'tadi.
5. Qo'ng'iroq natijasida lid manbasi «Qo'ng'iroq» deb belgilanadi (analitikada manba bo'yicha ko'rinadi).

---

## 2. Meta reklama va forma lidlari

(Instagram/Messenger xabarlari 03-bo'limda; bu yerda faqat reklama formalari va signallar.)

### 2.1. Facebook/Instagram «Lid formalari» (Lead Ads)
- Reklamadagi forma to'ldirilsa, ariza CRM'ga **ikki yo'l bilan** tushadi: Meta darhol xabar yuboradi, **bundan tashqari CRM har daqiqada** hamma ulangan sahifalarning faol formalarini o'zi tekshiradi (xabar kelmay qolsa ham lid yo'qolmaydi). Bitta ariza ikki marta tushmaydi (ko'rilgan arizalar ro'yxati saqlanadi, oxirgi 3000 tasi).
- Birinchi marta ko'ringan forma avtomatik **«lid manbasi»** sifatida ochiladi (forma nomi bilan), maydonlar nomiga qarab joylashtiriladi: ism, telefon, viloyat, mashina, qolgani izohga; qo'shimcha telefonlar qo'shimcha raqam bo'ladi. (Maydonlar qayerga tushishini Sozlamalarda o'zgartirish mumkin — bu 02-bo'lim.)
- Ariza kelganda: telefon bo'yicha mavjud mijoz qidiriladi (agar «dublikatni birlashtirish» yoqilgan bo'lsa); topilmasa yangi mijoz; ochiq bitim bo'lmasa yangi bitim (bosqich — manba sozlamasidagi; mas'ul bo'lsa to'g'ridan voronkaning 1-bosqichiga); chatga «📝 Facebook Lead Ads (reklama nomi): forma nomi» deb ariza matni tushadi; «Yangi ariza» bildirishnomasi yaratiladi; mijozga forma avtomatik SMS/operator signali ketishi mumkin (sozlamada yoqilgan bo'lsa).
- **Instagram reklama formasi bilan birlashtirish:** Meta forma to'ldirilganda mijoz nomidan Instagramga ham xabar yuboradi. Agar shu telefon raqami oxirgi 3 soat ichida Instagram yoki Facebook'dan yozgan mijoz xabarida uchrasa — forma raqami o'sha mijozga qo'shiladi va ikkita mijoz bo'lib qolmaydi.
- **Kechikkan arizalar:** 30 daqiqadan eski Lead Ads arizasiga avtomatik SMS va operator signali ketmaydi.
- «Tizim holati»da forma lidlari olinayotgani yoki olib bo'lmayotgani ko'rinadi.

### 2.2. Forma arizasi signali (qo'ng'iroq qilish talabi)
Sozlamalar → AI yordamchi → «Lid nazorati» da yoqiladi (**standart o'chiq**), faqat yoqilgandan keyingi arizalarga:
- Ariza kelishi bilan mas'ulga «📞 Forma arizasi — 5 daqiqa ichida qo'ng'iroq qiling» **vazifasi** ochiladi (faqat gaplashilganda yopiladi).
- Ish vaqtida Telegram'da: mas'ulga, mas'ul bo'lmasa — hamma navbatdagi operatorlarga; kechasi Telegram xabar yuborilmaydi.
- 5 daqiqada qo'ng'iroq (urinish ham) bo'lmasa — o'shalarga «⏰ 5 daqiqa o'tdi»; 15 daqiqada adminlarga jamlangan xabar (bir marta).
- Kechasi kelgan arizalar uchun ertasi kuni 09:00 da bitta «🌅 Kechki forma arizalari» jamlanmasi; 10:00 gacha qo'ng'iroq bo'lmasa — adminga xabar.
- Brauzerda yangi forma arizasi uchun **kuchli ovozli signal** va «Forma arizasi — qo'ng'iroq qiling» bildirishnomasi chiqadi.
- Qo'llanilmaydi: mobil ilova arizalari, optom, bloklangan, telefonsiz mijoz, 24 soat ichida shu mijozga signal ketgan bo'lsa.
- Xuddi shu yerdan «lid zanjiri» yoqiladi: 15 daqiqa jim → yana yozish (3 marta) → «Qayta aloqa» (2 kun, har kuni 10:00 da vazifa) → 2 kundan keyin sotib olmasa bitim avtomatik yopiladi («Sotilmadi», sabab «Javob bermadi (avto, Qayta aloqa 2 kun)»). Mijoz yozsa zanjir to'xtaydi.

### 2.3. «Sotildi» signalini Meta'ga yuborish (Conversions API)
**Kodda mavjud emas.** Joriy kodda CRM'dan Meta'ga («Sotildi», lid sifati) signal yuboruvchi modul **yo'q** — bunday modul faqat rejalashtirilgan (Fayzulloh ruxsati bor, ammo yozilmagan). Ya'ni hozir CRM Meta'ga hech narsa yubormaydi; reklama natijasi faqat Meta kabinetidagi o'z hisobiga tayanadi. Qurilayotgan tizimda bu alohida imkoniyat sifatida ko'rib chiqilishi mumkin: «Sotildi» bosqichiga o'tganda summa va mijozning shifrlangan telefoni bilan Meta'ga xabar yuborish.

### 2.4. Meta ruxsatlarini o'zi tekshirish (App Review)
- Kuniga 1 marta (va qo'lda) CRM Meta'ning har bir ruxsati bo'yicha sinov so'rovi yuboradi (sahifalar ro'yxati, biznes, sahifa ma'lumoti, obuna, xabarlar, Instagram profil/xabarlar). Natijasi sozlamalarda saqlanadi — Meta ilovasini tekshirishga topshirish uchun «ruxsat ishlatilmoqda» dalili bo'ladi.
- Instagram tokeni har 6 soatda yangilanadi.

### 2.5. Uzum
**Uzum bilan integratsiya kodda yo'q.** Uzum faqat shu joylarda tilga olinadi: (1) lid manbasi sifatida — Uzum e'lonidagi havolani ochiq forma sahifasi qilib berish mumkin (OLX, Instagram bio kabi); (2) cheklarni o'qishda «Uzum» to'lov ilovasi cheki deb tanilishi (qarang 3.4). Uzum Market buyurtmalari, qoldiq yoki narxlarini sinxronlash funksiyasi **yo'q**.

---

## 3. Qolgan funksiyalar

### 3.1. Bildirishnomalar va push xabarlar
- **Brauzer ichida:** qo'ng'irog'i/xabari uchun bildirishnomalar ro'yxati (kiruvchi xabar, javobsiz qo'ng'iroq, yangi ariza va h.k.) o'qilgan/o'qilmagan holatda saqlanadi.
- **Push (telefon/kompyuterga):** xodim brauzerda bildirishnomaga ruxsat bersa, qurilma ro'yxatdan o'tadi (har qurilma alohida; xodim chiqib ketsa o'chiriladi). Yuboriladi:
  - yangi kiruvchi xabar (hamma kanal, SMS ham) — mijoz mas'uliga; mas'ul bo'lmasa shu bo'lim (dona/optom) xodimlariga; sarlavhada kanal belgisi, forma bo'lsa «📝 Forma arizasi», javobsiz qo'ng'iroq «📞»;
  - **vazifa vaqti keldi** — vazifa egasiga «⏰ Vazifa vaqti: mijoz ismi» (har daqiqada tekshiriladi, har vazifa bir marta);
  - Tizim holatidagi jiddiy muammolar — adminlarga;
  - suhbat murabbiyining kunlik hisoboti.
- Bildirishnomani bosish shu mijoz chatini ochadi.

### 3.2. «Tizim holati» (admin; Sozlamalar → Tizim holati va Ish stolida yig'ma blok)
CRM har **20 daqiqada** (birinchisi ishga tushgandan 1 daqiqa keyin) o'zini tekshiradi, «Hozir tekshirish» tugmasi qo'lda tekshiradi. Natija ro'yxati — har qator holati: ✅ yaxshi, 🟡 diqqat, 🔴 jiddiy. Ish stolida hamma yaxshi bo'lsa yashil «hammasi joyida» bloki, aks holda muammolar ro'yxati ko'rsatiladi; bosilsa batafsil sahifa ochiladi. Tekshiriladi:
1. **SMS balansi** — chegaradan (standart 30 000 so'm, o'zgartiriladi) kam bo'lsa 🟡, nolga yetsa 🔴; olib bo'lmasa 🟡.
2. **Meta reklama akkauntlari** — to'lov o'tmagan, o'chirilgan, tekshiruvda, yopilish arafasida, yopilgan bo'lsa 🔴 (qarz summasi bilan va qayerda to'lash ko'rsatmasi); faol bo'lsa ✅. Ruxsat yo'q bo'lsa — qayta ulash maslahati.
3. **Server hisobi (DigitalOcean)** — token kiritilgan bo'lsa: hisob holati va shu oy sarfi; faol emas bo'lsa 🔴.
4. **Kanallar:** Telegram akkauntlari (uzilgan bo'lsa 🔴), Facebook forma lidlari olinayaptimi, Instagram'dan 24 soatdan beri xabar kelmagan bo'lsa 🟡, WhatsApp'dan 48 soatdan beri xabar kelmagan bo'lsa 🟡, 1C katalogi yangilanmayotgan bo'lsa 🟡, AI hisobida mablag' tugagan bo'lsa 🔴.
5. **Ovoz→matn balansi** — kalit ishlamayotgan, balans tugagan (🔴), kam (🟡) yoki qoldiq kredit/daqiqa.
6. **Telefon ilovalari** — ish vaqtida (09:30–19:00) telefon ilovasi 30 daqiqadan beri aloqa qilmasa 🟡 («Telefonda ilovani oching... aks holda qo'ng'iroqlar CRM'ga tushmaydi»).
7. **Zaxira holati** — olinmagan yoki tashqi joyga yetmagan bo'lsa qizil.
8. **Server diski** — bo'sh joy 20% dan kam 🟡, 10% dan kam 🔴.
- **Kuzatmaslik:** reklama/telefon/Instagram/WhatsApp/1C qatorlari uchun «Kuzatmaslik» tugmasi (ishlatilmaydigan akkaunt ogohlantirmasin), «Kuzatishni yoqish» tugmasi qaytaradi.
- **Bildirishnoma:** yangi 🔴 muammo chiqsa adminlarga push xabar boradi (bir muammo — 12 soatda 1 marta; muammo bartaraf bo'lsa hisoblagich tozalanadi). Zaxira muammosi bo'lsa qo'shimcha adminning Telegram botiga ham yuboriladi.
- Sinov nusxasida (test rejimida) tashqi tekshiruvlar o'chiq.

### 3.3. Zaxira nusxa va tiklash (Sozlamalar → Ma'lumot va tiklash)
- **Server zaxirasi** (standart **o'chiq**, serverdagi sozlama bilan yoqiladi): har soatda baza (va fayllar: chat rasm/ovozlari, qo'ng'iroq yozuvlari, katalog, ilova rasmlari) alohida jarayonda nusxalanadi (CRM qotmaydi), siqiladi; tashqi joy (bulut saqlash) sozlangan bo'lsa **shifrlangan** holda yuboriladi. Holat: oxirgi zaxira vaqti, hajmi, tashqi joyga yuborilganmi, xato.
- Sahifada: server zaxirasi holati (ogohlantirish rangida, yoqilmagan bo'lsa shuni aytadi), **«Hozir zaxira olish»** tugmasi, tiklashdan oldingi nusxalar ro'yxati.
- **JSON zaxira:** «JSON zaxira» tugmasi hamma ma'lumotni brauzer fayli sifatida yuklab beradi. **JSON tiklash** (fayl tanlanadi): hamma xodimda ma'lumot fayldagi holatga qaytariladi; fayl mos formatda (versiya 5) bo'lmasa rad etiladi; tiklashdan oldin serverda joriy holat zaxirasi avtomatik olinadi; xabarlar, tarix va bildirishnomalar (brauzerda 45 kundan eski qismi bo'lmagani uchun) **o'chirilmaydi**; tiklagach sahifa qayta yuklanadi. Faqat admin.
- **Savat:** o'chirilgan mijozlar «Savat»da saqlanadi (30 kundan keyin avtomatik tozalanadi); savatdan tiklash mumkin.
- «Oxirgi o'zgarishlar» — so'nggi 30 ta tarix yozuvi (kim, qachon, nima o'zgartirgan).
- Ombor hujjatlari bu zaxiraning JSON qismiga kirmaydi (ular alohida).

### 3.4. Cheklarni avtomatik o'qish
Mijoz chatga to'lov cheki (rasm yoki PDF) tashlasa, AI uni o'qiydi: summa, valyuta, sana, kimdan/kimga, karta oxirgi 4 raqami, xizmat (Click, Payme, Uzum, bank), muvaffaqiyatli/muvaffaqiyatsiz. Chatga faqat xodimlar ko'radigan ichki izoh tushadi: «💳 Chek: summa · sana · kimdan → kimga (*karta) · xizmat» (to'lov o'tmagan bo'lsa «⚠ to'lov o'tmagan»). Mashina/detal rasmlari yoki chek bo'lmagan hujjatlar o'tkazib yuboriladi (4,5 MB dan katta fayl o'qilmaydi). Ish stolidagi **«Chekni topish»** summa bo'yicha qaysi mijoz to'laganini topib beradi. Ish tartibi 4-bo'lim jadvalida. Sozlamada o'chirib qo'yish mumkin.

### 3.5. Avtomatik tozalash
- Bir martalik: yuborilmay qolgan (xato) va «yetib bormagan» (30 daqiqadan eski, tasdiqlanmagan) chiquvchi xabarlar chatlardan yashiriladi (yumshoq o'chirish, bazadan qaytarish mumkin); natijasi jurnalga kanal va sabab bo'yicha yoziladi.
- Har soatda (kuniga bir marta ishlaydigan): (1) chatdagi eski «✨ AI:» izohlari (bir marta, hammasi); (2) «Yangi xabar» bildirishnomalari 2 kundan eski, boshqa bildirishnomalar 30 kundan eski — o'chiriladi; (3) savatdagi 30 kundan eski mijozlar o'chiriladi; (4) avtomatik javob xabarlari belgilanadi.
- Xodim yozgan xabar tasdiqlanmasa (3.6 ga qarang) 3 marta qayta yuboriladi.
- Brauzerda saqlanadigan tarix: xabarlar/tarix/bildirishnomalar 45 kundan keyin ro'yxatdan kesiladi, lekin har mijozning oxirgi xabarlari, oxirgi kiruvchi xabari, «o'qilmagan» va «yuborilmadi» xabarlari doimo saqlanadi. (Server bazasida hammasi bor.)
- Fayllar: eski usulda bazada saqlangan katta fayllar bir marta diskka ko'chiriladi (CRM tez ochilishi uchun).

### 3.6. Yuborilmagan xabarlarni qayta yuborish
- **Tarmoq uzilgan xabarlar:** oxirgi 20 daqiqadagi «Yuborilmadi» xabarlar, sababi internet/DNS uzilishi bo'lsa — o'zi 3 martagacha qayta yuboriladi (45 soniyada bir tekshiriladi). SMS faqat ulanish bosqichidagi xatoda qayta yuboriladi (mijozga ikki marta SMS ketmasligi uchun); boshqa xatoda xodim «Qayta yuborish»ni o'zi bosadi.
- **Tasdiqlanmagan Telegram xabarlari:** 1–20 daqiqa oldin yuborilgan, yetib borgani tasdiqlanmagan Telegram xabarlari 3 marta qayta yuboriladi; uchinchidan keyin «Yuborilmadi — Qayta yuborishni bosing» deb belgilanadi.
- **Facebook:** 2 daqiqadan beri yuborilmagan va mijozda Messenger yo'q (forma orqali kelgan) xabar «Yuborilmadi» bo'ladi, sababi: Telegram yoki SMS tanlang.
- **«Javob kerak» belgisini tozalash:** har ~2 daqiqada: mijozning oxirgi xabari bizdan chiqqan (AI emas, yuborilgan) bo'lsa — bitimdagi qizil nuqta olib tashlanadi (telefon ilovasidan javob berilgan bo'lsa ham).

### 3.7. Katalog bilan bog'liq fon ishlari (qisqa; batafsil 04-bo'lim)
- Xitoycha mashina nomlari AI orqali lotinchaga bir marta o'giriladi (yuklangandan 20 soniya keyin, keyin har 15 daqiqada yangilari).
- 1C bilan almashinuv **o'chirilgan** (16.11 qaror): 1C'dan avtomatik yangilash taymerlari ishlamaydi; mavjud katalog, mashina daraxti va kurs joyida qoladi. Serverda maxsus sozlama bilan qayta yoqish mumkin (15 daqiqada tovar, 6 soatda mashina daraxti).

### 3.8. Import va eksport
- **Mijozlar CSV:** Sozlamalar → Ma'lumot va tiklash → «CSV mijozlar» (faqat admin) — hozir ko'rinib turgan (filtrlangan) mijozlar ro'yxatini yuklaydi: ID, ism, telefonlar, mas'ul, mashinalar. (Excel uchun to'g'ri ochiladi.)
- **JSON zaxira/tiklash** — 3.3 da.
- **Narx-list fayllari:** mijozlarga yuborish uchun narx-list yaratiladi (PDF yoki Excel; rasm bilan; sana va «prays» nomi bilan) va admin tayyor PDF/Excel/CSV faylni yuklab yangilashi mumkin (04-bo'limda).
- **Katalogni Excel/matndan joylash:** (04-bo'lim) — AI jadvalni tanib joylaydi.
- **Forma sahifasi:** tashqariga berish mumkin bo'lgan ochiq ariza formasi (sayt, OLX, Uzum, Instagram bio uchun) — havola sozlamada nusxalanadi. Forma maydonlari sozlanadi; yashirin «tuzoq» maydon (bot belgisi) to'ldirilsa ariza qabul qilinmaydi.
- Boshqa import/eksport (Excel hisobotlar) **yo'q**; interfeysda ogohlantirish: «Rasmiy tizimda server zaxirasi va haqiqiy Excel eksporti kerak».

### 3.9. Chop etish
- Sozlamalar → «Dasturchiga kelishilgan qoidalar» sahifasida **«Chop etish»** tugmasi — qoidalar kitobini brauzer orqali chop etadi (yoki PDF qiladi).
- Narx-list PDF sifatida yaratiladi (telefonda ochishga qulay).
- Boshqa joylarda alohida chop etish funksiyasi yo'q (ombor chiqarish hujjatlari Ombor dasturida).

### 3.10. Ish stoli va Sinov rejimi
- **Sinov rejimi** (Sozlamalar → Sinov rejimi, admin): yangi xabar, 12/24 soatlik muddat, qo'ng'iroq (jumladan o'tkazib yuborilgan qo'ng'iroq simulyatsiyasi) va tovar kelishini sinab ko'rish paneli; «internet uzilishini sinash» tugmasi (CRM oflayn holatda ishlashini tekshirish).
- **Kelishilgan qoidalar kitobi:** CRM qoidalari ro'yxati (mijoz kartasi, bitimlar, bosqichlar, muddatlar va boshqalar) matn ko'rinishida; chop etiladi.
- «Suhbatlar tahlili», «Chekni topish», «Tizim holati» bloklari Ish stolidan ochiladi.

### 3.11. Davomat, ish jadvali eslatmalari, Telegram bot (qisqa — batafsil 03 va 05-bo'limlarda)
- Xodim ish soati boshlangach (5 daqiqadan 2 soatgacha) hali hech narsa qilmagan bo'lsa Telegram'da eslatma boradi; usta va kuryerlarga «ishga keldingizmi?» (15 daqiqa kechiksa) va adminga «hali Keldim bosmadi» (1 soat kechiksa) eslatmasi.
- Davomatda «Ishga keldim/Ketdim»: faqat do'kon internetidan yoki GPS bilan do'kon yonidan; ofis internet manzili o'zi o'rganiladi; esdan chiqqan «Ketdim» ertasi kuni avtomatik yopiladi.
- Bu funksiyalar boshqa agentlarning bo'limida to'liq yoziladi; bu yerda faqat avtomatik ishlar jadvali uchun eslatildi.

---

## 4. Avtomatik ishlar jadvali

CRM server o'zi bajaradigan hamma fon ishlari. «Ishga tushgach» — server yoqilgandan keyin birinchi bajarilish vaqti (hamma og'ir ishlar bir vaqtga to'g'ri kelmasligi uchun turli soniyalarga surilgan). Test (sinov) rejimida tashqi xizmatlarga ulanadigan ishlar ishlamaydi.

| № | Ish nomi | Qachon / qanchalik tez-tez | Nima bo'ladi (natija) |
|---|---|---|---|
| 1 | **Javobsiz qo'ng'iroq vazifasi va xabari** | Har 2 daqiqada (ishga tushgach 80 s) | Oxirgi 3 soatdagi o'tkazib yuborilgan qo'ng'iroq uchun mijozga «qayta qo'ng'iroq qiling» vazifasi + mas'ulga Telegram xabari; keyin gaplashilsa vazifa o'zi yopiladi |
| 2 | **Kutayotgan mijoz eslatmasi** | Har 2 daqiqada, faqat ish vaqtida (09:00–20:00) | Oxirgi 12 soatda mijoz yozgan, 30 daqiqadan beri javobsiz — mas'ulga (ko'pi bilan 2 kishiga) jamlangan Telegram xabari «⏳ Javob kutayotgan mijozlar» |
| 3 | **Avto-vazifa tozalash va birlashtirish** | Har 2 daqiqada | Xodim mijoz bilan bog'lansa avtomatik vazifa yopiladi; 30 kundan beri faol bo'lmagan mijozning avto-vazifasi yopiladi; bir mijozga bitta avtomatik vazifa qoladi (matnlar birlashadi); qo'ng'iroq vazifasi faqat suhbat bilan yopiladi |
| 4 | **Bosqichni AI o'zi o'tkazishi** | Har 2 daqiqada | Faqat dona: mashina aniqlandi → «Qiziqmoqda»; narx yozildi → «Narx berildi»; 3 kun mijoz jim → «Qayta aloqa»; xodim oxirgi 3 kunda bosqichni qo'lda o'zgartirgan bo'lsa tegmaydi |
| 5 | **Navbatdan olish («Yangi kelganlar»)** | Har 2 daqiqada | Xodim javob bergan (yozgan yoki gaplashgan) «Saralanmagan» lid voronkaning 1-bosqichiga o'tadi, mas'ul bo'lmasa o'sha xodim mas'ul bo'ladi |
| 6 | **Mas'ulsiz mijozlarni taqsimlash** | Bir martalik, keyin har 2 daqiqada navbatli taqsimlash | Oxirgi 60 kundagi mas'ulsiz dona mijozlar taqsimlash ro'yxatidagi xodimlarga navbat bilan; keyin yangi mas'ulsizlar navbat bilan |
| 7 | **Ikki marta ochilgan mijozni birlashtirish** | Har 2 daqiqada | Bir xil Instagram/Facebook identifikatorli yoki bir xil telefonli takror mijozlar bittaga birlashtiriladi (xabar, bitim, vazifa o'tadi; kompaniya raqamlari birlashtirilmaydi) |
| 8 | **Avto-vazifalar AI tomonidan qo'yilishi** | Har 2 daqiqada (ishga tushgach 60 s) | AI ochiq bitimlar uchun keyingi aloqa vazifalari qo'yadi (kelishilgan sana bo'lsa bezovta qilmaydi); mijoz raqam bersa «qo'ng'iroq qiling» vazifasi |
| 9 | **AI avtojavob (ish vaqtidan tashqari) va ma'lumot olish** | Har 20 soniyada | Ish vaqtidan keyin kelgan xabarga AI avtomatik javob beradi (xodim ishlamayotgan bo'lsa; ishlayotgan bo'lsa 10 daqiqa kutadi); mijoz yozishmasidan mashina, telefon, viloyatni ajratib kartaga yozadi (cheklangan chastotada). Optom mijozda o'chiq |
| 10 | **Bosqich avtoxabarlari** | Har 5 daqiqada (ishga tushgach 90 s) | Bosqich qoidasi yoqilgan bo'lsa: oxirgi xabar bizniki, belgilangan soat o'tgan, yuborish oralig'ida, limitdan oshmagan bo'lsa — mijozga avtomatik xabar (Telegram/Instagram/Facebook/WhatsApp; ularda 24 soat qoidasi hisobga olinadi) |
| 11 | **Ish nazorati** | Har 2 daqiqada (ishga tushgach 90 s) | 15 daqiqa javobsiz mijoz uchun xodimga Telegram eslatma; «15 daqiqa qoidasi»: mijoz jim → yana yozish vazifasi, 2 marta jim → «Qayta aloqa», 3 marta → «Sotilmadi» vazifasi; muddatidan 15 daqiqa o'tgan vazifalar adminga; 19:30 dan keyin adminga kunlik jamlanma (lidlar, javobsizlar, xodimlar, sotuv, kuryer/usta, qo'shib sotish); eski lidlar: 7 kun jim → yakuniy xabar, yana 2 kun → «Olmadi» |
| 12 | **Forma signali va lid zanjiri** | Har 1 daqiqada (ishga tushgach 37 s; **standart o'chiq**) | Forma arizasiga 5 daqiqalik qo'ng'iroq vazifasi/eslatma, adminga 15 daqiqada xabar; 3 marta yozish → «Qayta aloqa» (2 kun) → avtomatik yopish |
| 13 | **Forma avtomatik SMS** | Ariza kelganda | Sozlamada yoqilgan bo'lsa mijozga tasdiqlangan shablon bilan kunduzgi yoki kechki SMS ketadi (30 daqiqadan eski arizaga ketmaydi) |
| 14 | **Facebook lid formalarini tekshirish** | Har 1 daqiqada (ishga tushgach 20 s) | Hamma faol formadan yangi arizalar olinadi va CRM'ga qo'shiladi (takror emas) |
| 15 | **Tasdiqlanmagan xabarlarni qayta yuborish** | Har 1 daqiqada (ishga tushgach 67 s) — Telegram; har 45 soniyada (52 s) — tarmoq xatosi | 3 martagacha qayta yuboradi, keyin «Yuborilmadi» deb belgilaydi |
| 16 | **Facebook yuborilmaganlarni belgilash** | Har 10 daqiqada (ishga tushgach 15 s) | Messenger'i yo'q mijozga yozilgan xabarlar «Yuborilmadi» bo'ladi, sabab ko'rsatiladi |
| 17 | **«Javob kerak» belgisini o'chirish** | Har 2 daqiqada (ishga tushgach 15 s) | Oxirgi xabar bizdan chiqqan mijozning bitimidan qizil nuqta olinadi |
| 18 | **Cheklarni o'qish** | Har 30 soniyada (ishga tushgach 40 s); AI ulangan bo'lsa | Oxirgi 3 kundagi yangi kiruvchi rasm/PDF dan har safar eng yangi 15 tasini o'qiydi; chek bo'lsa chatga ichki izoh qo'yadi |
| 19 | **Ovozni matnga o'girish (avtomatik)** | Har 30 soniyada | Bugungi qo'ng'iroq yozuvlarini (≥90 s, kunlik 12 daq limit, xodimga 4 ta) matnga o'giradi va AI xulosa yozadi |
| 20 | **Suhbat murabbiyi: qo'ng'iroq bahosi** | Har 2 daqiqada (ishga tushgach 60 s); AI ulangan bo'lsa | Matnga o'girilgan yangi qo'ng'iroqlarni (bir safar 4 tagacha) baholaydi, natijani xodim Telegram'iga yuboradi |
| 21 | **Kunlik suhbat hisoboti** | Har kuni 19:30 dan keyin (bir marta) | Har xodimga Telegram'da bugungi natijalar, kunning bahosi (yaxshi/o'rtacha/past), AI maslahati va ertangi reja; xodimlarga push xabar; hisobot oxirgi 60 kun saqlanadi |
| 22 | **Ertalabki reja** | Har kuni 09:00–11:00 oralig'ida (bir marta) | Har xodimga Telegram'da bugungi vazifalar, ertalabki reja (o'rtacha natijadan +10%), dushanba kuni haftalik xulosa, AI strategiya |
| 23 | **Adminga jamoa jamlanmasi** | Har kuni 10:30–12:00 oralig'ida (bir marta) | Hamma adminga Telegram'da jamoaning bugungi holati va yo'ldagi buyurtmalar soni |
| 24 | **Usta/kuryer ishga kelish eslatmasi** | Har 5 daqiqada | Ish vaqti boshlangach 15 daqiqa o'tib «Keldim»ni bosmagan ustaga/kuryerga eslatma; 1 soat o'tsa adminga xabar |
| 25 | **Xodimga ish boshlash eslatmasi** | Har 1 daqiqada | Ish soati boshlangach 5 daqiqadan 2 soatgacha hech narsa qilmagan xodimga Telegram eslatma (kuniga 1 marta) |
| 26 | **Davomatni avtomatik yopish** | Har 10 daqiqada (ishga tushgach 20 s) | Esdan chiqqan «Ketdim» ertasi kuni ofis zonasidagi oxirgi faol vaqt bilan yopiladi; har 5 daqiqada ofis internet manzillari kuni bo'yicha saqlab boriladi |
| 27 | **Vazifa vaqti eslatmasi (push)** | Har 1 daqiqada | Vazifa muddati kelgan zahoti egasiga push xabar |
| 28 | **Eslatma SMS (tormoz kolodkasi)** | Har 10 daqiqada (ishga tushgach 90 s), faqat 10:00–19:00; sozlamada yoqilgan bo'lsa | Kolodka almashtirish eslatmasi vazifasi muddati kelgan mijozga SMS yuboriladi (bir martalik, bitta tickda 30 tagacha) |
| 29 | **Tizim holati tekshiruvi** | Har 20 daqiqada (ishga tushgach 60 s) | SMS balansi, reklama to'lovi, server hisobi, kanallar, ovoz balansi, telefon ilovalari, zaxira, disk; jiddiy muammo chiqsa adminga push xabar (12 soatda 1 marta) |
| 30 | **Meta ruxsatlarini tekshirish** | Kuniga 1 marta (ishga tushgach 60 s) | Hamma Meta ruxsatlari bo'yicha sinov so'rovlari; natijasi saqlanadi |
| 31 | **Instagram tokenini yangilash** | Har 6 soatda | Token muddati tugamasligi uchun yangilanadi |
| 32 | **Ma'lumot tozalash** | Soatiga tekshiradi, kuniga 1 marta bajaradi (ishga tushgach 105 s) | 2 kundan eski «yangi xabar» bildirishnomalari, 30 kundan eski boshqa bildirishnomalar va savat yozuvlari o'chadi; eski AI izohlari bir marta tozalanadi |
| 33 | **Bir martalik tozalashlar** | Ishga tushgach (3–25 s), faqat bir marta | Yuborilmay qolgan xabarlarni yashirish; Instagram «o'chirilgan xabar» matnlarini yashirish; «📎 template» xabarlarini tushunarli matnga almashtirish; qizil nuqtani tozalash; bazadagi katta fayllarni diskka ko'chirish; takror forma/Instagram mijozlarni birlashtirish; taqsimlash ro'yxatidan o'chirilgan xodimlarni olib tashlash va eski matnlarni yangilash |
| 34 | **Mijozlarning tarixini kesish (brauzerga)** | Har so'rovda (30 daqiqagacha keshlanadi) | Brauzerga 45 kundan eski xabar/tarix yuborilmaydi (server bazasida saqlanadi) |
| 35 | **Zaxira (soatlik)** | Har soatda; standart o'chiq; serverdagi alohida rejalashtirilgan ish bajaradi | Baza va fayllar nusxalanadi, siqiladi, tashqi joyga shifrlangan yuboriladi; holat «Tizim holati»da ko'rinadi |
| 36 | **Stansiya jiringlash ro'yxati** | Har 1 daqiqada (stansiya so'raydi) | Faqat ishdagi, dam olmayotgan xodimlarga jiringlaydigan ro'yxat qaytariladi; mas'ul avval 10 soniya jiringlaydi |
| 37 | **Telefon ilovasi buyruqlari** | Telefon har necha soniyada so'raydi | CRM'dan «raqam teradi» buyrug'i 45 soniya ichida telefonga uzatiladi |
| 38 | **Katalog mashina nomlarini o'girish** | Ishga tushgach 20 s, keyin har 15 daqiqada | Xitoycha mashina nomlari AI orqali lotinchaga o'giriladi |
| 39 | **1C bilan almashinuv** | **O'chirilgan** (maxsus sozlama bilan yoqilsa: 15 daqiqada tovar, 6 soatda mashina daraxti) | Hozir ishlamaydi |
| 40 | **Instagram/WhatsApp/Telegram/Facebook yangi xabarlari** | Ular yuborilganda zahoti (kutish yo'q) | Kiruvchi xabar mijoz chatiga tushadi, mas'ulga push xabar, AI/bot ishga tushadi (03-bo'lim) |
| 41 | **Brauzer yangilanishlari** | Har ~4 soniyada (brauzerning o'zi so'raydi) | Hamma xodimning ekrani yangilanadi, jiringlayotgan qo'ng'iroqlar ko'rsatiladi, «boshqa operator oldi» ogohlantirishi chiqadi |
| 42 | **Sessiya muddati** | 14 kun | Xodim 14 kundan keyin qayta kiradi; parol almashtirilganda yoki chiqishda eski sessiyalar bekor bo'ladi |

---

## 5. Aniq bo'lmay qolgan joylar
- Meta'ga «Sotildi» signali yuborish kodda **yo'q** (2.3). Rejalashtirilgan, lekin yozilmagan.
- Uzum bilan integratsiya **yo'q**; faqat lid manbasi nomi va chek ilovasi sifatida tilga olinadi.
- Mobil ilova (mijozlar uchun do'kon/buyurtma) bu hujjatda tavsiflanmagan: u hozir to'xtatilgan va sinov holatida (ehtimol ishlatilmaydi). Uning arizalari forma signaliga kirmaydi.
- «Ofis stansiyasining kalit va manzil sozlamasi» qo'lda server tomonida beriladi — foydalanuvchi interfeysi yo'q.
- Suhbat murabbiyi qo'ng'iroqni baholash uchun ≥ 25 soniya ko'rsatilgan, lekin avtomatik matnga o'girish eng kamida 90 soniya talab qiladi — ya'ni amalda 90 soniyadan qisqa qo'ng'iroqlar faqat qo'lda o'girilgan bo'lsa baholanadi.
- Ba'zi eslatmalar (xodim ish boshlash, usta/kuryer, davomat) boshqa agentlar bo'limida batafsil yoziladi; bu yerda faqat jadvalda ko'rsatildi.
