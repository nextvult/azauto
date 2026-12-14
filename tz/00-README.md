# azauto CRM — Texnik topshiriq (TZ)

Manba: `../00-MUNDARIJA.md` … `../06-telefoniya-va-boshqalar.md` (KALODKA CRM tavsifi).
Maqsad: shu CRM'ni noldan, **qayta ishlatiladigan shablon** sifatida qurish. Har yangi mijoz uchun alohida server va baza ochiladi. Kompaniyaga xos hamma narsa (nom, brendlar, voronka, stavkalar) Sozlamalardan o'zgaradi.

## Ish tartibi
1. Har modul uchun avval TZ yoziladi va tasdiqlanadi.
2. Keyin backend quriladi: kod, migratsiya, testlar.
3. Hamma backend modullari tugagach, frontend quriladi. Dizaynni boshqa dasturchi beradi.
4. Pullik va qiyin integratsiyalar (kanallar, telefoniya, to'lov, AI, 1C) **eng oxirida** qilinadi.

## Fayllar

| Fayl | Mazmuni | Holati |
|---|---|---|
| [01-arxitektura.md](01-arxitektura.md) | Stack, papka tuzilishi, kod qoidalari, API standarti, xavfsizlik, masshtablash | Tayyor |
| [02-modul-0-asos.md](02-modul-0-asos.md) | Kirish, JWT, sessiyalar, xodimlar, rollar va ruxsatlar, segment (Dona/Optom), sozlamalar, audit | Tayyor |
| [03-modul-1-mijozlar-lidlar.md](03-modul-1-mijozlar-lidlar.md) | Mijoz, murojaat, voronka, lid manbalari, qo'shimcha maydonlar, dublikat, taqsimlash | Tayyor |
| 04-modul-2-suhbatlar.md | Yagona inbox, xabarlar, ichki izoh, shablonlar, kanal abstraksiyasi (test kanali bilan) | Navbatda |
| 05-modul-3-vazifalar.md | Vazifalar, eslatmalar, bildirishnomalar | Navbatda |
| 06-modul-4-sotuv.md | Tovarlar, dona va optom buyurtma, to'lov, nasiya, qoldiq | Navbatda |
| 07-modul-5-xodimlar.md | Ish jadvali, davomat, oylik, jarimalar, oyni yopish | Navbatda |
| 08-modul-6-avtomatika.md | Vaqt qoidalari (15 daqiqa, 7+2 kun, avtoxabar), fon ishlari | Navbatda |
| 09-modul-7-analitika.md | Analitika, ish stoli, global qidiruv | Navbatda |
| 10-modul-8-kuryer-usta-katalog.md | Kuryer, usta, kross-katalog | Navbatda |
| 11-modul-9-integratsiyalar.md | Telegram, Instagram, WhatsApp, Messenger, SMS, telefoniya, Payme/Click, AI, Meta, 1C | Oxirida |
| 12-frontend.md | React ilova tuzilishi | Backenddan keyin |

## Raqamlash
Har modul ichida bandlar **N.M** ko'rinishida raqamlanadi (masalan 0.6.3). Kodda, PR'larda va savollarda shu raqamga havola qilinadi: «0.6.3 bo'yicha».

## Atamalar
| O'zbekcha | Kodda | Ma'nosi |
|---|---|---|
| Xodim | `User` | CRM foydalanuvchisi |
| Segment (Dona/Optom) | `Segment` (`RETAIL`/`WHOLESALE`) | Savdo bo'limi |
| Mijoz | `Client` | Odam yoki kompaniya |
| Murojaat (bitim, lid) | `Deal` | Mijozning bitta xarid urinishi |
| Mas'ul | `ownerId` | Mijozga biriktirilgan xodim |
| Sessiya | `Session` | Bitta qurilmadagi kirish |
