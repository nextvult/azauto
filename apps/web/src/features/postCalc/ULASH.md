# Ulash — Pochta hisoblash

- Marshrut: `/post` → `pages/PostCalcPage.tsx` (default eksport), `routes.tsx` eksporti `postCalcRoutes`.
- Menyu: guruh `sales` (maket «Savdo»), tartib 60 (Savdo › Katalogdan keyin), ikonka nomi `post` (maket `#i-pochta`).
- Namespace: `postCalc` (`i18n/{uz,ru}/postCalc.json`), sarlavha `postCalc:title`.
- Ma'lumot: backend moduli yo'q — `demo.ts` (namuna) TanStack Query orqali; sahifada «Namuna ma'lumot» belgisi.
- Kerakli yangi ikonka: menyu uchun `post` (`app/layout/icons.tsx` PATHS ga; SVG maket `_ikonkalar.html` `i-pochta`).
- Ruxsat: kalitsiz (hamma CRM roli), lekin `segments: ['RETAIL']` — optom menejerga va admin Optom rejimida menyuda yo'q
  (manba 01 § 2.1), manzil ochilsa «joriy savdo turida ishlamaydi».
