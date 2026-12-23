# dashboard — ulash

- Marshrut: `/dashboard` (`routes.tsx` → `dashboardRoutes`), sahifa `pages/DashboardPage.tsx` (default eksport).
- Menyu: guruh `main`, tartib `10` (Ish stoli, maketda menyuning birinchi punkti), ikonka nomi `dashboard`.
- Namespace: `dashboard` (`i18n/{uz,ru}/dashboard.json`).
- `HOME_PATH` ni `/dashboard` ga o'zgartirish — asosiy sessiya qarori (maketda bosh sahifa Ish stoli).
- `#system-status` — «Tizim holati» guruhi; `/dashboard#system-status` bilan kelinganda blok ko'rinishga aylanadi va fokus oladi.
- Havolalar: `/orders`, `/payments`, `/payroll` (yangi sahifalar), `/deals`, `/deals/unsorted`, `/tasks`, `/clients?tab=COMPLAINTS_OPEN`, `/clients/:id`.
- Realtime ulanmagan: ma'lumot 60 s da o'zi yangilanadi (`refetchInterval`), oynaga qaytganda ham.

## Ichki sahifalar (B1, sahifalarni bo'lish)

| Marshrut           | Ota (`NAV_PARENTS`) | Sarlavha kaliti         | Mazmun                                                          |
| ------------------ | ------------------- | ----------------------- | --------------------------------------------------------------- |
| `/dashboard`       | —                   | `dashboard:title`       | KPI, Mening vazifalarim, Hozir e'tibor kerak (`#system-status`) |
| `/dashboard/team`  | `/dashboard`        | `dashboard:pages.team`  | Jamoa holati, Savdo voronkasi                                   |
| `/dashboard/stats` | `/dashboard`        | `dashboard:pages.stats` | Haftalik savdo, Murojaat kanallari, Oxirgi buyurtmalar          |

- Sahifa tablari — `ui` `PageTabs` (`components/DashLayout.tsx`).
