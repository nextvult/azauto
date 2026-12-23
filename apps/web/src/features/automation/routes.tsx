import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `router.tsx` dagi `settingsChildren` ga NISBIY yo'l bilan ko'chiriladigan qatorlar (6-modul, F.8.2):
 * Avtoxabarlar, Eslatma va smena, Avtomatika (qoidalar paneli, tz/08 6.7). Menyu punkti yo'q —
 * «Sozlamalar» bo'limlari ro'yxatidan ochiladi.
 */
export const automationSettingsRoutes: RouteObject[] = [
  {
    path: 'auto-messages',
    ...page(() => import('@/features/automation/pages/AutoMessagesPage'), {
      title: 'automation:autoMessages.title',
      permission: 'automation.manage',
    }),
  },
  {
    path: 'reminders',
    ...page(() => import('@/features/automation/pages/RemindersPage'), {
      title: 'automation:reminders.title',
      permission: 'settings.manage',
    }),
  },
  {
    path: 'automation',
    ...page(() => import('@/features/automation/pages/AutomationRulesPage'), {
      title: 'automation:title',
      permission: 'automation.read',
    }),
  },
];
