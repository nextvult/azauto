import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * Oylik va davomat (maket 17, `#/oylik`). Backend moduli yo'q — namuna ma'lumot (`demo.ts`).
 * Menyuda yo'q — ota punkt Xodimlar (`NAV_PARENTS['/payroll']`); ichki sahifalar ham shu ota ostida.
 */
export const payrollRoutes: RouteObject[] = [
  {
    path: 'payroll',
    ...page(() => import('@/features/payroll/pages/PayrollPage'), {
      title: 'payroll:title',
      anyOf: ['payroll.readAll', 'attendance.self'],
    }),
  },
  {
    path: 'payroll/attendance',
    ...page(() => import('@/features/payroll/pages/PayrollAttendancePage'), {
      title: 'payroll:tabs.attendance',
      permission: 'attendance.manage',
    }),
  },
  {
    path: 'payroll/my',
    ...page(() => import('@/features/payroll/pages/MyPayPage'), {
      title: 'payroll:tabs.mine',
      anyOf: ['payroll.readAll', 'attendance.self'],
      // Oddiy xodimga menyuda «Shaxsiy › Mening oyligim» (adminga — Xodimlar tablari orqali).
      nav: {
        group: 'manage',
        order: 105,
        icon: 'payments',
        personal: true,
        label: 'nav:myPayroll',
        hiddenFor: 'payroll.readAll',
      },
    }),
  },
  {
    path: 'payroll/closed',
    ...page(() => import('@/features/payroll/pages/ClosedMonthsPage'), {
      title: 'payroll:tabs.closed',
      permission: 'payroll.readAll',
    }),
  },
];
