# azauto CRM — Texnik topshiriq (TZ)

Modullararo nomlar va imzolar: [13-shartnomalar.md](13-shartnomalar.md). Zid kelsa, shartnoma ustun.

Manba: `../00-MUNDARIJA.md` … `../06-telefoniya-va-boshqalar.md` (KALODKA CRM tavsifi).
Maqsad: shu CRM'ni noldan, **qayta ishlatiladigan shablon** sifatida qurish. Har yangi mijoz uchun alohida server va baza ochiladi. Kompaniyaga xos hamma narsa (nom, brendlar, voronka, stavkalar) Sozlamalardan o'zgaradi.

## Ish tartibi
1. Har modul uchun avval TZ yoziladi va tasdiqlanadi.
2. Keyin backend quriladi: kod, migratsiya, testlar.
3. Frontend tayyor backend modullari ustiga quriladi (dizaynsiz, `ui/` o'ramlari bilan). Dizayn keyin keladi va faqat `ui/` ichini almashtiradi.
4. Pullik va qiyin integratsiyalar (kanallar, telefoniya, AI, 1C) **eng oxirida** qilinadi.

## Fayllar

| Fayl | Mazmuni | Holati |
|---|---|---|
| [01-arxitektura.md](01-arxitektura.md) | Stack, papka tuzilishi, kod qoidalari, API standarti, xavfsizlik, masshtablash | Tayyor |
| [02-modul-0-asos.md](02-modul-0-asos.md) | Kirish, JWT, sessiyalar, xodimlar, rollar va ruxsatlar, segment (Dona/Optom), sozlamalar, audit | Tayyor |
| [03-modul-1-mijozlar-lidlar.md](03-modul-1-mijozlar-lidlar.md) | Mijoz, murojaat, voronka, lid manbalari, qo'shimcha maydonlar, dublikat, taqsimlash | Tayyor |
| [04-modul-2-suhbatlar.md](04-modul-2-suhbatlar.md) | Yagona inbox, xabarlar, ichki izoh, shablonlar, kanal abstraksiyasi (test kanali bilan) | Tayyor |
| [05-modul-3-vazifalar.md](05-modul-3-vazifalar.md) | Vazifalar, eslatmalar, bildirishnomalar | Tayyor |
| [06-modul-4-sotuv.md](06-modul-4-sotuv.md) | Tovarlar, dona va optom buyurtma, to'lov, nasiya, qoldiq | Tayyor |
| [07-modul-5-xodimlar.md](07-modul-5-xodimlar.md) | Ish jadvali, davomat, oylik, jarimalar, oyni yopish | Tayyor |
| [08-modul-6-avtomatika.md](08-modul-6-avtomatika.md) | Vaqt qoidalari (15 daqiqa, 7+2 kun, avtoxabar), fon ishlari | Tayyor |
| [09-modul-7-analitika.md](09-modul-7-analitika.md) | Analitika, ish stoli, global qidiruv, zaxira, import/eksport, chop etish | Tayyor |
| [10-modul-8-mobil-dokon.md](10-modul-8-mobil-dokon.md) | Mijozlar uchun mobil do'kon | Tayyor |
| [11-modul-9-integratsiyalar.md](11-modul-9-integratsiyalar.md) | Telegram, Instagram, WhatsApp, Messenger, SMS, telefoniya, AI, Meta, 1C (Payme/Click 18.12.2026 da olib tashlandi) | Tayyor |
| [12-frontend.md](12-frontend.md) | React ilova tuzilishi | Tayyor |
| [13-shartnomalar.md](13-shartnomalar.md) | Modullararo shartnoma (servis, hodisa, ruxsat, sozlama, env). Modul fayli bilan zid bo'lsa shu ustun | Tayyor |

## Raqamlash
Har modul ichida bandlar **N.M** ko'rinishida raqamlanadi (masalan 0.6.3). Kodda, PR'larda va savollarda shu raqamga havola qilinadi: «0.6.3 bo'yicha». Shartnoma (`13-shartnomalar.md`) bandlari `S.x` deb raqamlanadi (masalan S.2.2).

## Atamalar
| O'zbekcha | Kodda | Ma'nosi |
|---|---|---|
| Xodim | `User` | CRM foydalanuvchisi |
| Segment (Dona/Optom) | `Segment` (`RETAIL`/`WHOLESALE`) | Savdo bo'limi |
| Mijoz | `Client` | Odam yoki kompaniya |
| Murojaat (bitim, lid) | `Deal` | Mijozning bitta xarid urinishi |
| Mas'ul | `ownerId` | Mijozga biriktirilgan xodim |
| Sessiya | `Session` | Bitta qurilmadagi kirish |
