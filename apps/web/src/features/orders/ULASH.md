# Ulash — Buyurtmalar

- Marshrutlar (`routes.tsx` eksporti `ordersRoutes`):
  - `/orders` → `pages/OrdersPage.tsx` (default eksport), sarlavha `orders:title`.
  - `/orders/new` → `pages/NewOrderPage.tsx` (default eksport), sarlavha `orders:newTitle`, `listPath: '/orders'`.
    Maketda «Yangi buyurtma» global oyna (07) — sahifa ro'yxatni chizadi va oynani ustiga ochadi; yopilsa `/orders`.
- Menyu: guruh `sales` (maket «Savdo»), tartib 40 (Savdo doskasidan keyin), ikonka nomi `orders` (maket `#i-chek`).
  `/orders/new` menyuda yo'q.
- Namespace: `orders` (`i18n/{uz,ru}/orders.json`).
- Ma'lumot: backend moduli yo'q — buyurtmalar, katalog, ombor qoldig'i, kurs (1C), kuryerlar `demo.ts` (namuna),
  TanStack Query orqali (`queries.ts`, kesh `gcTime: Infinity`); sahifada «Namuna ma'lumot» belgisi. Yangi buyurtma,
  «Mijozga berildi», «Kuryerga berish» — lokal (keshda), serverga yozilmaydi.
  HAQIQIY: mijoz qidiruvi `GET /clients?q=&limit=5`, mashinalar/narx turi `GET /clients/:id` (Dona/Optom — `segment`).
- Boshqa feature'lar bilan bog'lanish (import yo'q, faqat havola): «Doska» tab → `/deals`; mijoz ismi → `/clients?q=<ism>`
  (namuna mijoz) yoki `/clients/<id>` (haqiqiy); «Yangi» mijoz → `/clients`.
- Keyin (backend 4-modul kelganda): `api.ts` dagi `list`/`catalog` ni haqiqiy so'rovga almashtirish, `demo.ts` ni o'chirish;
  mijoz kartasidagi `orders` sloti (`registerClientCardSlot('orders', …)`) va TopBar `order` slotini ulash.
- `ui` so'rovi: `Drawer` (o'ng panel) — hozir `components/Sheet.tsx` da lokal (moslash/ui-sorovlar.md, N2).

## Bosqichlar (B2, 2026-12-16)

- `/orders/new` — yangi marshrut yo'q: bosqich `?step=1..5` (1 Mijoz → 2 Tovarlar → 3 Tarkib va ombor → 4 To'lov → 5 Tasdiq).
  To'ldirilmagan bosqichdan keyingisi yopiq (URL'da ham — eng yaqin ochiq bosqichga qaytaradi).
- Qoralama `sessionStore.{get,set,clear}OrderDraft` (`lib/storage.ts`, xodimga bog'langan) — F5 da tiklanadi;
  saqlash/bekor qilish/sessiya tugashida o'chadi. `calc.ts` o'zgarmagan.
- CSS: `wizard.css` (bosqich chizig'i, tasdiq). `NewOrderPage` CSS chunk'i ~3.9 KB / 4 KB — yangi uslub qo'shishdan oldin tejang.
