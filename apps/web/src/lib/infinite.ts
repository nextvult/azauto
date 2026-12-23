import {
  infiniteQueryOptions,
  keepPreviousData,
  useInfiniteQuery,
  type InfiniteData,
  type QueryKey,
  type UseInfiniteQueryResult,
} from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, type RefCallback } from 'react';
import type { ZodType } from 'zod';
import type { Segment } from '@azauto/shared';
import { api } from '@/api/client';
import type { ApiError } from '@/api/errors';
import { cleanParams } from '@/api/keys';

/** A.5.2 kursorli sahifa shakli. */
export type Page<T> = {
  items: T[];
  nextCursor: string | null;
  /** Joriy filtr bo'yicha sahifalashsiz jami (faqat ba'zi ro'yxatlarda, masalan buyurtma va cheklar). */
  summary?: { count: number; totalUzs: string };
};

export type InfiniteListOptions<T> = {
  queryKey: QueryKey;
  path: string;
  filters?: object;
  limit: number;
  schema?: ZodType<Page<T>>;
  enabled?: boolean;
  staleTime?: number;
  segment?: Segment;
};

/**
 * Kursorli ro'yxat query sozlamalari (hook va `queryClient.prefetchInfiniteQuery` uchun bitta manba):
 * oldindan yuklash (`handle.prefetch`) va sahifa bir xil `queryFn`/kalit bilan ishlaydi.
 */
export function infiniteListOptions<T>(o: InfiniteListOptions<T>) {
  return infiniteQueryOptions<
    Page<T>,
    ApiError,
    InfiniteData<Page<T>>,
    QueryKey,
    string | undefined
  >({
    queryKey: o.queryKey,
    queryFn: ({ pageParam, signal }) =>
      api.get<Page<T>>(o.path, {
        query: { ...cleanParams(o.filters ?? {}), cursor: pageParam, limit: o.limit },
        signal,
        schema: o.schema,
        segment: o.segment,
      }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    // Filtr/qidiruv o'zgarganda ro'yxat «yo'qolib qolmasligi» uchun (F.5.3).
    placeholderData: keepPreviousData,
    enabled: o.enabled,
    staleTime: o.staleTime,
  });
}

/** F.5.4: kursorli ro'yxat. Filtr o'zgarsa key o'zgaradi va ro'yxat boshidan boshlanadi. */
export function useInfiniteList<T>(
  o: InfiniteListOptions<T>,
): UseInfiniteQueryResult<InfiniteData<Page<T>>, ApiError> {
  return useInfiniteQuery(infiniteListOptions(o));
}

/** Sahifalarni tekislaydi; takroriy `id` (socket tufayli joy almashgan yozuv) — birinchisi qoladi. */
export function useFlatItems<T extends { id: string }>(
  data: InfiniteData<Page<T>> | undefined,
): T[] {
  return useMemo(() => {
    if (!data) return [];
    const seen = new Set<string>();
    const out: T[] = [];
    for (const page of data.pages) {
      for (const item of page.items) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        out.push(item);
      }
    }
    return out;
  }, [data]);
}

type ScrollOptions = {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: (opts?: { cancelRefetch?: boolean }) => unknown;
};

/**
 * Keyingi sahifani so'rash: yuklanayotgan bo'lsa yangisi boshlanmaydi. TanStack'ning standarti
 * (`cancelRefetch: true`) ketayotgan so'rovni bekor qilib qaytadan yuboradi — avto-yuklash va
 * «Yana yuklash» tugmasi bir vaqtda chaqirsa `ERR_ABORTED` va ortiqcha so'rov bo'lardi.
 */
export const NEXT_PAGE_ONCE = { cancelRefetch: false } as const;

/** `fetchNextPage` natijasi xato bilan tugaganmi (TanStack rad etmaydi, `isError` beradi). */
function isFailedResult(r: unknown): boolean {
  return typeof r === 'object' && r !== null && 'isError' in r && r.isError === true;
}

/**
 * F.5.4: pastdagi «sentinel» elementga ulanadigan ref. Ko'rinsa keyingi sahifa so'raladi.
 * Ikki marta bir vaqtda chaqirilmaydi: `isFetchingNextPage` + ichki qulf (state hali
 * yangilanmagan oraliqni yopadi). Sahifa yuklangach sentinel hamon ko'rinib tursa (qisqa
 * ro'yxat), kuzatuv qayta ulanib yana tekshiriladi; xatoda bu sikl to'xtaydi.
 */
export function useInfiniteScroll(o: ScrollOptions): RefCallback<Element> {
  const latest = useRef(o);
  const nodeRef = useRef<Element | null>(null);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const visibleRef = useRef(false);
  const lockedRef = useRef(false);
  const recheckRef = useRef(false);

  const reobserve = useCallback(() => {
    const node = nodeRef.current;
    const observer = observerRef.current;
    if (!node || !observer) return;
    observer.unobserve(node);
    observer.observe(node);
  }, []);

  const maybeRecheck = useCallback(() => {
    if (!recheckRef.current || latest.current.isFetchingNextPage) return;
    recheckRef.current = false;
    reobserve();
  }, [reobserve]);

  const tryFetch = useCallback(() => {
    const cur = latest.current;
    if (!visibleRef.current || !cur.hasNextPage || cur.isFetchingNextPage || lockedRef.current) {
      return;
    }
    lockedRef.current = true;
    void Promise.resolve(cur.fetchNextPage(NEXT_PAGE_ONCE)).then((r) => {
      lockedRef.current = false;
      recheckRef.current = !isFailedResult(r);
      maybeRecheck();
    });
  }, [maybeRecheck]);

  useEffect(() => {
    latest.current = o;
    maybeRecheck();
  });

  useEffect(
    () => () => {
      observerRef.current?.disconnect();
      observerRef.current = null;
    },
    [],
  );

  return useCallback(
    (node: Element | null) => {
      observerRef.current?.disconnect();
      observerRef.current = null;
      nodeRef.current = node;
      visibleRef.current = false;
      if (!node) return;
      const observer = new IntersectionObserver((entries) => {
        const last = entries[entries.length - 1];
        if (!last) return;
        visibleRef.current = last.isIntersecting;
        tryFetch();
      });
      observerRef.current = observer;
      observer.observe(node);
    },
    [tryFetch],
  );
}
