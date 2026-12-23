import type { RouteObject } from 'react-router';
import { page } from '@/app/router';

/**
 * `router.tsx` dagi `featureRoutes` jadvaliga aynan qo'yiladigan qatorlar (F.8.1; asosiy sessiya ulaydi).
 * `clients/trash` statik yo'l `clients/:id` dan ustun (React Router reytingi), tartib muhim emas.
 * Karta sahifasini F4-Karta yozadi (`card/ClientCardPage`, default eksport).
 */
export const clientsRoutes: RouteObject[] = [
  {
    path: 'clients',
    ...page(() => import('@/features/clients/list/ClientsPage'), {
      title: 'nav:clients',
      nav: { group: 'main', order: 90, icon: 'clients' },
      namespaces: ['clients'],
      prefetch: (qc) =>
        import('@/features/clients/list/queries').then((m) => m.prefetchClientsList(qc)),
    }),
  },
  {
    path: 'clients/trash',
    ...page(() => import('@/features/clients/trash/TrashPage'), {
      title: 'clients:trash.title',
      permission: 'clients.trash',
      // F.9.5.3: segment almashsa savat ham o'sha segmentniki bo'ladi; ro'yxatga qaytish shart emas.
    }),
  },
  {
    // Kartaning ichki sahifalari (tablar) — ixtiyoriy segment: `/clients/:id` (Asosiy),
    // `/clients/:id/cars|shop|purchases|complaints|requests|history|extra`. Bitta marshrut — tab
    // almashganda karta qayta yaratilmaydi (avtosaqlash formasi va chat holati saqlanadi).
    path: 'clients/:id/:tab?',
    ...page(() => import('@/features/clients/card/ClientCardPage'), {
      title: 'nav:clients',
      listPath: '/clients',
      namespaces: ['clients', 'clientCard'],
    }),
  },
];
