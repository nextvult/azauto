# staff — ulash

- Marshrut: `/staff` (`staffRoutes`, `routes.tsx`), sahifa `pages/StaffPage.tsx` (lazy, `staff.css`).
- Ruxsat: `users.read`. Qo'shish/tahrirlash tugmalari — `users.manage`.
- Menyu: guruh `manage`, tartib 100, ikonka `users`, yorliq `nav:staff` (Ulovchi qo'ygan).
- Namespace: `staff` (`src/i18n/{uz,ru}/staff.json`).
- Ma'lumot: jamoa — haqiqiy `GET /users` (kursor bo'yicha hammasi), `POST /users`,
  `PATCH /users/:id`, `POST /users/:id/password`. Kesh `['users', …]` ostida — `/settings/users`
  dagi o'zgarish bu yerni ham yangilaydi.
- Namuna (`demo.ts`): bugungi davomat sanoqlari, ish jadvali, oklad, dam olish kunlari —
  backendda yo'q. Jadval «Saqlash» faqat lokal keshga yozadi.
- Sahifa tablari: `/staff` ↔ `/payroll` (havola-tab, maket `.tabs`).
- ui so'rovlari: `ui-sorovlar.md` → «N5».

## Bo'lish (B2, 2026-12-16)

| Marshrut          | Sahifa                                                      | Ota (menyu)      | Sarlavha kaliti       |
| ----------------- | ----------------------------------------------------------- | ---------------- | --------------------- |
| `/staff`          | `pages/StaffPage.tsx` — bugungi holat + jamoa kartochkalari | — (o'zi menyuda) | `staff:title`         |
| `/staff/schedule` | `pages/StaffSchedulePage.tsx` — ish jadvali (namuna)        | `/staff`         | `staff:tabs.schedule` |

- Sahifa tablari (`ui` `PageTabs`): Jamoa | Ish jadvali | Oylik | Davomat | Mening oyligim | Yopilgan oylar
  (ruxsat bo'yicha) — `payroll` dagi ro'yxat bilan bir xil. Eski «Ko'rinish» segmenti olib tashlandi.
- `/staff/schedule` `/users` so'ramaydi (faqat namuna jadval).
