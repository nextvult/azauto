# payroll — ulash

- Marshrut: `/payroll` (`payrollRoutes`), sahifa `pages/PayrollPage.tsx` (lazy, `payroll.css`).
- Menyuda yo'q: `NAV_PARENTS['/payroll'] = '/staff'` (Ulovchi qo'ygan). Marshrut ruxsatsiz —
  ko'rinishlar ruxsat bo'yicha: «Oylik» `payroll.readAll`, «Davomat» `attendance.manage`,
  «Mening oyligim» — hammaga.
- Namespace: `payroll` (`src/i18n/{uz,ru}/payroll.json`); `title` = «Oylik va davomat».
- Ma'lumot: hammasi namuna (`demo.ts`, «Namuna ma'lumot» belgisi). Backendda oylik/davomat
  moduli yo'q; kelganda `queries.ts` dagi `queryFn` almashtiriladi. Amallar (jarima, ish,
  foyda tuzatish, oyni yopish, qo'lda belgilash) faqat lokal keshga yoziladi.
- Hisob formulasi `calc.ts` da (maket raqamlari bilan sinovda tekshirilgan).
- ui so'rovlari: `ui-sorovlar.md` → «N5».

## Bo'lish (B2, 2026-12-16)

| Marshrut              | Sahifa                                                                    | Ruxsat                                                                   | Ota (menyu) | Sarlavha kaliti           |
| --------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ----------- | ------------------------- |
| `/payroll`            | `pages/PayrollPage.tsx` — fond, jadval, tanlangan xodim hisobi            | `payroll.readAll` yo'q bo'lsa → `/payroll/attendance` yoki `/payroll/my` | `/staff`    | `payroll:title`           |
| `/payroll/attendance` | `pages/PayrollAttendancePage.tsx`                                         | `attendance.manage`                                                      | `/staff`    | `payroll:tabs.attendance` |
| `/payroll/my`         | `pages/MyPayPage.tsx`                                                     | `payroll.readAll` yoki `attendance.self`                                 | `/staff`    | `payroll:tabs.mine`       |
| `/payroll/closed`     | `pages/ClosedMonthsPage.tsx` — yopilgan oylar (oylik sahifasidan ko'chdi) | `payroll.readAll`                                                        | `/staff`    | `payroll:tabs.closed`     |

- Oy URL'da: `?oy=YYYY-MM` (`monthParam.ts`), oylik tablari uni saqlaydi; namuna oyida parametr yo'q.
- CSS sahifalar bo'yicha: `payroll.css` (umumiy), `pay.css`, `attendance.css`, `my.css`.
