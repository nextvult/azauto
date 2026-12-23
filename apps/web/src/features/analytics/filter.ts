import { ANALYTICS_PRESETS, type AnalyticsPreset } from '@azauto/shared';
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';

/**
 * Analitika filtri (tz/09 7.3.1) URL query'da: `?preset=today|7d` (standart `month` yozilmaydi),
 * `?from=YYYY-MM-DD&to=YYYY-MM-DD` (ikkalasi birga; berilsa `preset` e'tiborga olinmaydi),
 * `&userId=<uuid>`. Havolani ulashsa, F5 va «orqaga» da saqlanadi.
 */
export type AnalyticsFilter = {
  preset?: AnalyticsPreset;
  from?: string;
  to?: string;
  userId?: string;
};

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const DEFAULT_PRESET: AnalyticsPreset = 'month';

/** `from > to` yoki faqat bittasi — oraliq noto'g'ri (so'rov yuborilmaydi, 7.3.1). */
export function isRangeValid(from: string, to: string): boolean {
  return YMD.test(from) && YMD.test(to) && from <= to;
}

export function parseFilter(sp: URLSearchParams): AnalyticsFilter {
  const out: AnalyticsFilter = {};
  const from = sp.get('from');
  const to = sp.get('to');
  if (from && to && isRangeValid(from, to)) {
    out.from = from;
    out.to = to;
  } else {
    const p = sp.get('preset');
    const preset = ANALYTICS_PRESETS.find((x) => x === p);
    if (preset && preset !== DEFAULT_PRESET) out.preset = preset;
  }
  const userId = sp.get('userId');
  if (userId && UUID.test(userId)) out.userId = userId;
  return out;
}

export function useAnalyticsFilter() {
  const [params, setParams] = useSearchParams();
  const filter = useMemo(() => parseFilter(params), [params]);
  const update = useCallback(
    (patch: Record<string, string | null>) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(patch)) {
            if (v) next.set(k, v);
            else next.delete(k);
          }
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );
  return {
    filter,
    setPreset: (p: AnalyticsPreset) =>
      update({ preset: p === DEFAULT_PRESET ? null : p, from: null, to: null }),
    setRange: (from: string, to: string) => update({ preset: null, from, to }),
    setUser: (id: string) => update({ userId: id || null }),
  };
}
