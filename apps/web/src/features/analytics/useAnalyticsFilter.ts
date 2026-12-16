import type { Segment } from '@azauto/shared';
import { useSearchParams } from 'react-router';
import { useSegment } from '@/app/segmentStore';
import { DEMO_REPORT } from './demo';
import { isValidRange, periodRange, PERIODS, type Period } from './helpers';

export const SEGMENTS: readonly Segment[] = ['RETAIL', 'WHOLESALE'];
const DEFAULT_PERIOD: Period = 'month';

export type AnalyticsFilter = {
  period: Period | null;
  from: string;
  to: string;
  staffId: string;
  segment: Segment;
};

/**
 * Analitika filtri URL query'da (`?period=week`, `?from=…&to=…`, `&staff=…`, `&segment=…`):
 * ichki sahifalar orasida o'tganda, F5 va «orqaga» da saqlanadi. Standart qiymatlar (shu oy,
 * hamma xodimlar, joriy bo'lim) URL'ga yozilmaydi.
 */
export function useAnalyticsFilter() {
  const [params, setParams] = useSearchParams();
  const globalSegment = useSegment();

  const from = params.get('from');
  const to = params.get('to');
  const rawPeriod = params.get('period');
  const period = PERIODS.find((p) => p === rawPeriod) ?? DEFAULT_PERIOD;
  const custom = from && to && isValidRange(from, to) ? { from, to } : null;
  const rawSegment = params.get('segment');

  const filter: AnalyticsFilter = {
    period: custom ? null : period,
    ...(custom ?? periodRange(DEMO_REPORT.today, period)),
    staffId: params.get('staff') ?? '',
    segment: SEGMENTS.find((s) => s === rawSegment) ?? globalSegment,
  };

  const update = (patch: Record<string, string | null>) =>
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
    );

  return {
    filter,
    setPeriod: (p: Period) =>
      update({ period: p === DEFAULT_PERIOD ? null : p, from: null, to: null }),
    setRange: (f: string, t: string) => update({ period: null, from: f, to: t }),
    setStaff: (id: string) => update({ staff: id || null }),
    setSegment: (s: Segment) => update({ segment: s === globalSegment ? null : s }),
  };
}
