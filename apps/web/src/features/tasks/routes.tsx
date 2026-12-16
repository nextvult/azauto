import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `router.tsx` dagi `featureRoutes` jadvaliga aynan qo'yiladigan qatorlar (asosiy sessiya ulaydi).
 * Ruxsat: kirgan xodim hammasi (3.21); operator faqat o'z vazifalarini, `tasks.readAll` — hammasini
 * ko'radi (server hal qiladi). `nav.order` 80 — manba 3.1 jadvali; sanoq — muddati o'tganlar
 * (`GET /badges` → `tasksOverdue`).
 */
export const tasksRoutes: RouteObject[] = [
  {
    path: 'tasks',
    ...page(() => import('@/features/tasks/pages/TasksPage'), {
      title: 'nav:tasks',
      nav: { group: 'main', order: 80, icon: 'tasks', badgeKey: 'tasksOverdue' },
      prefetch: (qc) => import('@/features/tasks/queries').then((m) => m.prefetchTasksBoard(qc)),
    }),
  },
  {
    // Ichki sahifa (ota — `/tasks`): «Bajarilganlar» ro'yxati (avval `?view=done`).
    path: 'tasks/done',
    ...page(() => import('@/features/tasks/pages/DoneTasksPage'), {
      title: 'tasks:pages.done',
    }),
  },
  {
    // Ichki sahifa (ota — `/tasks`): «Xodimlar bo'yicha muddati o'tganlar» (avval o'ng panel).
    path: 'tasks/team',
    ...page(() => import('@/features/tasks/pages/TeamTasksPage'), {
      title: 'tasks:pages.team',
      permission: 'tasks.readAll',
    }),
  },
];
