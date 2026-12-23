# Ulash — Buyurtmalar (F7, 4-modul API)

- Marshrutlar (`routes.tsx` eksporti `ordersRoutes`, o'zgarmagan):
  - `/orders` → `pages/OrdersPage.tsx`; optom segmentida `?view=board` — optom doskasi (4.9.3).
  - `/orders/new` → `pages/NewOrderPage.tsx` (ro'yxat ustida «Yangi buyurtma» oynasi, `listPath: '/orders'`).
- Boshqa sahifadan buyurtmani ochish: `navigate('/orders', { state: { open: <order.id (uuid)> } })`.
- Ma'lumot — haqiqiy API (`api.ts`, `queries.ts`, kalitlar `keys.ts`, turlar `types.ts` — backend javobiga aynan):
  `GET /orders` (kursorli), `GET /orders/counts`, `GET /orders/:id`, `POST /orders/preview`, `POST /orders`
  (`Idempotency-Key`), `POST /orders/:id/deliver|cancel`, `POST /orders/:id/wholesale-stage`,
  `GET /orders/:id/ready-message`, `POST /orders/:id/payments`, `POST /orders/:id/payments/:pid/void`,
  `POST /orders/:id/invoices`, `GET /orders/:id/invoices/share-text`, `GET /orders/wholesale/board`,
  `POST /orders/wholesale/parse-list`, `GET /products`, `/products/facets`, `/products/vehicle-tree`,
  `GET /warehouses`, `GET /exchange-rates/current`, `GET /clients?q=`, `GET /clients/:id`.
- «Yangi buyurtma» — BITTA oyna (manba 04, 2.2): mijoz → tovar → tarkib → ombor/izoh, o'ngda to'lov.
  Segment — joriy (`useSegment`, F.9); qoralama `sessionStore.{get,set,clear}OrderDraft` (segment bilan).
- Realtime: `realtime.ts` `registerOrdersRealtime()` — `FEATURE_REALTIME` ga qator kerak (asosiy sessiya).
- 4-modul xato kodlari matni umumiy `i18n/{uz,ru}/errors.json` da; `components/format.ts` `orderErrorMessage` faqat `debtUzs`/`minUzs` summasini formatlaydi.
