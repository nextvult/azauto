# Ulash — analytics (N6)

- Marshrut: `/analytics` → `pages/AnalyticsPage.tsx` (default eksport). `analyticsRoutes` (`routes.tsx`).
- Ruxsat: `permission: 'analytics.read'` (packages/shared `permissions.ts` da bor; admin). `router.tsx` dagi nusxaga ham qo'shing.
- Menyu: «Boshqaruv» guruhi, Xodimlar va Sozlamalar orasida (maket), ikonka `analytics` (maket `i-analitika`).
- Namespace: `analytics` (`i18n/{uz,ru}/analytics.json`).
- Ma'lumot: namuna (`demo.ts`, `fetchAnalyticsReport`) — backendda analitika moduli yo'q. Sahifa boshida «Namuna ma'lumot» belgisi.
- Sahifa ichida «Analitika | Xodim nazorati» havola-tablari (`/analytics`, `/control`).
- `ui/` so'rovi yo'q (segment/karta/jadval uslublari feature CSS ichida).

## Ichki sahifalar (B1, sahifalarni bo'lish)

| Marshrut            | Ota (`NAV_PARENTS`) | Sarlavha kaliti          | Mazmun                                         |
| ------------------- | ------------------- | ------------------------ | ---------------------------------------------- |
| `/analytics`        | —                   | `analytics:title`        | KPI, Xulosa va maslahat, bo'limlarga havolalar |
| `/analytics/sales`  | `/analytics`        | `analytics:pages.sales`  | Kunlik savdo summasi, To'lov usullari          |
| `/analytics/funnel` | `/analytics`        | `analytics:pages.funnel` | Voronka, Nega olmadi, Mijozlar qayerdan keldi  |
| `/analytics/staff`  | `/analytics`        | `analytics:pages.staff`  | Xodimlar jadvali                               |

- Hammasi `permission: 'analytics.read'`. Filtr (davr/sana/xodim/bo'lim) URL query'da: `?period=week`,
  `?from=…&to=…`, `&staff=…`, `&segment=…` (`useAnalyticsFilter.ts`); ichki tablar query'ni saqlaydi.
- Tablar: 1-daraja `Analitika | Xodim nazorati`, 2-daraja ichki sahifalar — ikkalasi `ui` `PageTabs`.
  `SectionNav.tsx` olib tashlandi.
