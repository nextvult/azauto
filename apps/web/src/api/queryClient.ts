import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { errorMessage, isApiError, isTransientError } from '@/api/errors';
import { forceLogout, onSessionEnd } from '@/auth/session';
import { toast } from '@/ui';
import { authKeys } from './keys';

// Hook `meta: { silent: true }` bersa, global toast chiqmaydi (F.5.1.1).
declare module '@tanstack/react-query' {
  interface Register {
    queryMeta: { silent?: boolean };
    mutationMeta: { silent?: boolean };
  }
}

const STALE_TIME_MS = 30_000; // F.5.1: jonli yangilanish socket orqali keladi
// Silliqlik: sahifaga qaytganda kesh DARHOL chiziladi, fonda yangilanadi (spinner yo'q). 30 daqiqa —
// ish kuni davomida bo'limlar orasida yurganda kesh tirik qoladi; chiqishda baribir tozalanadi.
const GC_TIME_MS = 30 * 60_000;
const QUERY_RETRY_MAX = 2;
const RETRY_BASE_MS = 1000;

/**
 * F.5.1: faqat tarmoq/vaqt xatosi va 5xx qayta uriladi (2 marta). 4xx — foydalanuvchi xatosi,
 * qayta urinish foydasiz. ApiError bo'lmagan xato (masalan, Zod) ham qayta urilmaydi.
 */
function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  return failureCount < QUERY_RETRY_MAX && isTransientError(error);
}

/** 1 s, 2 s (eksponensial). TanStack `failureCount` ni 0 dan beradi. */
function retryDelay(failureCount: number): number {
  return RETRY_BASE_MS * 2 ** failureCount;
}

/** F.5.1.1: hamma query/mutatsiya xatosi shu yerdan o'tadi. */
function handleGlobalError(
  error: unknown,
  client: QueryClient,
  silent: boolean,
  isMe: boolean,
): void {
  if (!isApiError(error)) return;

  // Server sessiyani yopgan: so'rov/refresh urinilmaydi, darhol chiqarish (F.4.5).
  if (error.status === 401 && error.code.startsWith('AUTH_SESSION_')) {
    forceLogout(error.code);
    return;
  }

  // NETWORK/TIMEOUT: toast yo'q, banner ko'rsatadi (F.10).
  if (error.code === 'NETWORK' || error.code === 'TIMEOUT') return;

  if (error.status === 403 && error.code === 'FORBIDDEN') {
    if (!silent) toast.error(errorMessage(error));
    // Ruxsat o'zgargan bo'lishi mumkin. `me` ning o'zi 403 bersa — sikl bo'lmasin.
    if (!isMe) void client.invalidateQueries({ queryKey: authKeys.me });
  }
  // Boshqa xatolarni hook o'zi hal qiladi (F.5.1.1).
}

export function createQueryClient(): QueryClient {
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) =>
        handleGlobalError(
          error,
          client,
          query.meta?.silent === true,
          query.queryKey[0] === authKeys.me[0] && query.queryKey[1] === authKeys.me[1],
        ),
    }),
    mutationCache: new MutationCache({
      onError: (error, _vars, _ctx, mutation) =>
        handleGlobalError(error, client, mutation.meta?.silent === true, false),
    }),
    defaultOptions: {
      queries: {
        staleTime: STALE_TIME_MS,
        gcTime: GC_TIME_MS,
        // Faqat eskirgan (staleTime o'tgan) so'rov qayta olinadi; javob bir xil bo'lsa structural
        // sharing tufayli qayta chizilmaydi — oynaga qaytganda sakrash yo'q. Spinner sahifalar
        // `isPending` (birinchi yuklanish) bo'yicha, `isFetching` bo'yicha EMAS (SHARTNOMA «Harakat»).
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
        retry: shouldRetryQuery,
        retryDelay,
      },
      // Avtomatik qayta yuborilmaydi: ikki marta yaratish xavfi (F.5.1).
      mutations: { retry: 0 },
    },
  });
  // Chiqishda (logout/force) boshqa foydalanuvchi ma'lumoti keshda qolmasin (F.4.5).
  onSessionEnd(() => client.clear());
  return client;
}

let shared: QueryClient | null = null;

/** Ilova bo'yicha bitta nusxa (lazy). */
export function getQueryClient(): QueryClient {
  shared ??= createQueryClient();
  return shared;
}

/** Testda yoki providerda tayyor nusxani o'rnatish uchun. */
export function setQueryClient(c: QueryClient): void {
  shared = c;
}
