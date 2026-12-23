# Ulash — To'lovlar (cheklar)

- Marshrut: `/payments` → `pages/PaymentsPage.tsx` (default eksport), `routes.tsx` eksporti `paymentsRoutes`. Ruxsat **`receipts.manage`** (tz/06 4.20) — `app/router.tsx` dagi qator ham shunday bo'lishi kerak (`routes.consistency.test`).
- Menyu: guruh `sales`, tartib 50, ikonka `payments`, matn `nav:payments`.
- Namespace: `payments` (`i18n/{uz,ru}/payments.json`), sarlavha `payments:title`. 4-modul chek xatolari (`RECEIPT_*`) — umumiy `errors.json` (`errorMessage`).
- Ma'lumot (4-modul API, tz/06 4.11.4): `GET /receipts` (kursor, 50 tadan; `q`, `amount`, `status`, `match`, `from`, `to`), `PATCH /receipts/:id` `{ orderId, version }`, `POST /receipts/:id/confirm|unconfirm`; bog'lash tanlovi — `GET /orders?clientId=&tab=ALL&limit=50` (`orders.create` bo'lsa). Javob turi `types.ts` da (shared'da javob sxemasi yo'q).
- Realtime: `realtime.ts` → `registerPaymentsRealtime()` (`receipt.created`, `receipt.confirmed`, `order.*` → `['payments']` bekor). `app/realtimeFeatures.ts` `FEATURE_REALTIME` ga qator kerak.
- Buyurtma havolasi: `/orders` ga `state: { open: <order.id> }` (orders sahifasi shu id bilan tafsilotni ochadi).
- Testlar: `testing/{factories,handlers}.ts` (MSW).
