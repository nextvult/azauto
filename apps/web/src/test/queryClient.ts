import { QueryClient } from '@tanstack/react-query';

/** F.15.0.3: har test uchun yangi QueryClient — qayta urinish yo'q, kesh test davomida o'chmaydi. */
export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity, staleTime: 0 },
      mutations: { retry: false },
    },
  });
}
