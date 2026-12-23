# staff — ulash (5-modul: Xodimlar, jadval, davomat, oylik)

- Marshrutlar (`routes.tsx`, tz/12 F.8.2):
  - `/staff` — `pages/StaffPage.tsx`. Tablar `?tab=` bilan: `team` (`dashboard.team`), `payroll`
    (`payroll.readAll`), `attendance` (`attendance.manage`), `schedule` (`schedule.manage`). Oy `?oy=`,
    tanlangan xodim `?xodim=`. Menyu: `manage`, 100, `users`, `nav:staff`.
  - `/staff/payroll` — `pages/MyPayrollPage.tsx` («Mening oyligim · Davomatim»). Ruxsat
    `payroll.readOwn` + `attendance.self` (admin emas, 5.12.1). Menyu: «Shaxsiy», 105.
  - `staffSettingsRoutes`: `/settings/attendance` (`AttendanceZonePage`, 5.6) va `/settings/payroll`
    (`PayrollRatesPage`, manba 5.5), ruxsat `settings.manage`. `router.tsx` `settingsChildren` ga
    nisbiy yo'l bilan ko'chirilgan.
- Namespace: `staff`, `payroll` (`src/i18n/{uz,ru}/`). 5-modul xato kodlari — `staff:errors.*`.
- API: `api.ts` (`staffApi`), javoblar `@azauto/shared` `responses-staff.ts` sxemalari bilan parse
  qilinadi. Kesh kalitlari `keys.ts` (`['staff', …, segment]`).
- Realtime (`realtime.ts`, `app/realtimeFeatures.ts` da ulangan): `attendance.state`, `payroll.changed`,
  `schedule.changed`, `dayoff.changed`, `attendance.office_learned`, `settings.updated`
  (`payroll.*`, `attendance.*`, `staff.*`), `exchange_rate.changed` — tegishli keshni bekor qiladi.
- Yuqori paneldagi davomat tugmasi (`app/layout/TopBarActions.tsx`, F.12.6) shu API'dan foydalanadi;
  kalit `['staff', 'attendance-me']` (`staffKeys.me` bilan bir xil).
- Testlar: `staff.test.tsx` (MSW). Standart `GET /attendance/me` handleri — `src/test/handlers/attendance.ts`.
