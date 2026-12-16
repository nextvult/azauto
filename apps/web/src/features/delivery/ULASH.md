# Ulash — Kuryer va usta

- Marshrut: `/delivery` → `pages/DeliveryPage.tsx` (default eksport), `routes.tsx` eksporti `deliveryRoutes`.
- Menyu: guruh `sales` (maket «Savdo»), tartib 70 (Savdo › Pochta hisoblashdan keyin), ikonka nomi `delivery` (maket `#i-kuryer`).
- Namespace: `delivery` (`i18n/{uz,ru}/delivery.json`), sarlavha `delivery:title`.
- Ma'lumot: backend moduli yo'q — `demo.ts` (namuna) TanStack Query orqali; sahifada «Namuna ma'lumot» belgisi.
- Kerakli yangi ikonka: menyu uchun `delivery` (`app/layout/icons.tsx` PATHS ga; SVG maket `_ikonkalar.html` `i-kuryer`).

## Bo'lish (B2, 2026-12-16)

| Marshrut          | Sahifa                                       | Ota (menyu)      | Sarlavha kaliti       |
| ----------------- | -------------------------------------------- | ---------------- | --------------------- |
| `/delivery`       | `pages/DeliveryPage.tsx` — Yetkazishlar      | — (o'zi menyuda) | `delivery:title`      |
| `/delivery/works` | `pages/DeliveryWorksPage.tsx` — Usta ishlari | `/delivery`      | `delivery:tabs.works` |

- Sahifa tablari `ui` `PageTabs` (sanoqlar: yo'ldagi — diqqat tusi, tasdiq kutayotgan ishlar).
- Lokal amallar endi TanStack Query keshida (`useDeliveryUpdate`) — sahifalar orasida yo'qolmaydi.

## Ruxsat (Yakunlovchi, 2026-12-16)

- `/delivery` — `orders.create` (manba 01 § 3.1: «Kuryer va usta» hamma CRM roliga). `/delivery/works` — `orders.deliver`
  (manba 04: «Usta ishlari» faqat admin). Sahifa tablarida «Usta ishlari» `orders.deliver` siz ko'rinmasligi kerak.
