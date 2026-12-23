/**
 * Yuqori paneldagi global qidiruv (F.12.4, tz/09 7.6): yagona `GET /search?q=` — mijozlar (8 tagacha:
 * ID, telefon, matn) va buyurtmalar (raqam bo'yicha, 4 tagacha). Kamida 2 belgi, 250 ms debounce,
 * `keepPreviousData`. Ko'rinish — `role="combobox"` + `listbox`, klaviatura TopBar'da: ↑/↓, Enter, Esc.
 * Kirill/lotin farqsiz qidiruvni backend qiladi — so'z o'zgartirilmay yuboriladi.
 */
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '@/api/client';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useSegment } from '@/app/segmentStore';
import { usePermission } from '@/auth/usePermission';
import { formatMoney } from '@/lib/format';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { globalSearchKeys } from './keys';
import { loadTopBarSchemas } from './loadTopBarSchemas';

const SEARCH_MIN_CHARS = 2;
const SEARCH_DEBOUNCE_MS = 250;

export type SearchOption =
  | { kind: 'client'; id: string; path: string; label: string; hint: string | null }
  | {
      kind: 'order';
      id: string;
      path: string;
      /** Buyurtmalar sahifasi kartani `state.open` bilan ochadi. */
      state?: { open: string };
      label: string;
      hint: string | null;
    };

export function useGlobalSearch(
  query: string,
  enabled: boolean,
): {
  options: SearchOption[];
  /** So'rov birinchi marta kutilmoqda (natija hali yo'q). */
  loading: boolean;
  /** Ro'yxat oldingi so'zniki (yangisi kelmagan) — Enter uni standart ochmasin. */
  stale: boolean;
} {
  const { i18n } = useTranslation();
  const segment = useSegment();
  const allowed = usePermission('search.global');
  const canOpenOrders = usePermission('orders.create');
  const publicPrefix = usePublicSettingsQuery().data?.['orders.numberPrefix'];
  const q = query.trim();
  const debounced = useDebouncedValue(q, SEARCH_DEBOUNCE_MS);
  const on = enabled && allowed && debounced.length >= SEARCH_MIN_CHARS;
  const res = useQuery({
    queryKey: globalSearchKeys.search(segment, debounced),
    queryFn: async ({ signal }) => {
      const m = await loadTopBarSchemas();
      const data = await api.get('/search', {
        query: { q: debounced },
        signal,
        schema: m.searchResponse,
      });
      return { ...data, defaultPrefix: m.settingDefault('orders.numberPrefix') };
    },
    enabled: on,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    meta: { silent: true },
  });

  const options = useMemo<SearchOption[]>(() => {
    if (q.length < SEARCH_MIN_CHARS || !res.data) return [];
    const prefix = publicPrefix ?? res.data.defaultPrefix;
    const out: SearchOption[] = res.data.clients.map((c) => ({
      kind: 'client',
      id: `client:${c.id}`,
      path: `/clients/${c.id}`,
      label: c.name,
      hint: c.primaryPhone,
    }));
    for (const o of res.data.orders) {
      out.push({
        kind: 'order',
        id: `order:${o.id}`,
        // Buyurtmalar sahifasi ochiq bo'lmasa (ruxsat) — mijoz kartasi (buyurtma tarixi o'sha yerda).
        ...(canOpenOrders
          ? { path: '/orders', state: { open: o.id } }
          : { path: `/clients/${o.clientId}` }),
        label: `${prefix}${o.number}`,
        hint: `${o.clientName} · ${formatMoney(o.totalUzs, { locale: i18n.language, currency: 'UZS' })}`,
      });
    }
    return out;
  }, [q, res.data, canOpenOrders, publicPrefix, i18n.language]);

  return {
    options,
    loading: on && res.isPending,
    stale: debounced !== q || res.isPlaceholderData,
  };
}
