import type { RouteObject } from 'react-router';
import { page } from '@/app/routePage';

/**
 * 5-modul (tz/12 F.8.2, tz/07): `/staff` — Xodimlar (admin: Jamoa, Oylik, Davomat, Jadval va
 * stavkalar), `/staff/payroll` — «Mening oyligim» (oylik oladigan rollar: operator, optom menejer;
 * menyuda «Shaxsiy» guruhi, F.12.6). Sozlamalar bo'limlari (5.6.1 «Davomat (do'kon IP/GPS)», manba
 * 5.5 «Oylik stavkalari») — `/settings` ichida (`router.tsx` `settingsChildren` ga nisbiy yo'l bilan).
 */
export const staffRoutes: RouteObject[] = [
  {
    path: 'staff',
    ...page(() => import('@/features/staff/pages/StaffPage'), {
      title: 'staff:title',
      anyOf: ['dashboard.team', 'payroll.readAll', 'attendance.manage', 'schedule.manage'],
      nav: { group: 'manage', order: 100, icon: 'users', label: 'nav:staff' },
      namespaces: ['payroll'],
    }),
  },
  {
    path: 'staff/payroll',
    ...page(() => import('@/features/staff/pages/MyPayrollPage'), {
      title: 'payroll:title',
      permission: ['payroll.readOwn', 'attendance.self'],
      nav: {
        group: 'manage',
        order: 105,
        icon: 'payments',
        personal: true,
        label: 'nav:myPayroll',
      },
      namespaces: ['staff'],
    }),
  },
];

/** `/settings/*` bo'limlari (Sozlamalar layouti ichida). */
export const staffSettingsRoutes: RouteObject[] = [
  {
    path: 'settings/attendance',
    ...page(() => import('@/features/staff/pages/AttendanceZonePage'), {
      title: 'staff:zone.title',
      permission: 'settings.manage',
    }),
  },
  {
    path: 'settings/payroll',
    ...page(() => import('@/features/staff/pages/PayrollRatesPage'), {
      title: 'payroll:rates.title',
      permission: 'settings.manage',
      namespaces: ['staff'],
    }),
  },
];
