import { describe, expect, it } from 'vitest';
import {
  allocate,
  buildAnalyticsReport,
  DEMO_REPORT,
  percentages,
  type AnalyticsQuery,
} from './demo';

const sum = (a: readonly number[]) => a.reduce((x, y) => x + y, 0);
const Q: AnalyticsQuery = {
  from: '2026-12-01',
  to: '2026-12-15',
  staffId: null,
  segment: 'RETAIL',
};

const QUERIES: AnalyticsQuery[] = [
  Q,
  { ...Q, from: '2026-12-15' },
  { ...Q, from: '2026-12-09' },
  { ...Q, staffId: 'br' },
  { ...Q, segment: 'WHOLESALE' },
  { ...Q, from: '2026-01-01', to: '2026-12-15' },
  { ...Q, from: '2026-11-20', to: '2026-12-31' },
  { ...Q, from: '2027-01-01', to: '2027-01-31' },
];

describe("analitika namunasi: filtrga deterministik javob va o'zaro mos raqamlar (G-02, G-07)", () => {
  it('taqsimlash: yig‘indi aynan, chegara hurmat qilinadi; foizlar 100', () => {
    expect(sum(allocate(100, [1, 1, 1]))).toBe(100);
    expect(allocate(10, [5, 5], [3, 100])).toEqual([3, 7]);
    expect(sum(percentages([1, 1, 1]))).toBeCloseTo(100, 6);
    expect(percentages([0, 0])).toEqual([0, 0]);
  });

  it('bir xil filtr → bir xil raqamlar; boshqa filtr → boshqa raqamlar', () => {
    expect(buildAnalyticsReport(Q)).toEqual(buildAnalyticsReport({ ...Q }));
    const month = buildAnalyticsReport(Q).kpi;
    const day = buildAnalyticsReport({ ...Q, from: '2026-12-15' }).kpi;
    const week = buildAnalyticsReport({ ...Q, from: '2026-12-09' }).kpi;
    const bekzod = buildAnalyticsReport({ ...Q, staffId: 'br' }).kpi;
    const opt = buildAnalyticsReport({ ...Q, segment: 'WHOLESALE' }).kpi;
    expect(day.leads.value).toBeLessThan(week.leads.value);
    expect(week.leads.value).toBeLessThan(month.leads.value);
    expect(bekzod.leads.value).toBeLessThan(month.leads.value);
    expect(opt.leads.value).not.toBe(month.leads.value);
    expect(opt.revenue.value).not.toBe(month.revenue.value);
    expect(DEMO_REPORT).toEqual(buildAnalyticsReport(Q));
  });

  it.each(QUERIES)('jami = qismlar yig‘indisi, foizlar 100%: %o', (q) => {
    const r = buildAnalyticsReport(q);
    const { kpi, funnel } = r;
    // Voronka: bosqichlar + sotildi + olmadi = murojaatlar.
    const counts = [...funnel.stages, funnel.won, funnel.lost].map((s) => s.count);
    expect(sum(counts)).toBe(kpi.leads.value);
    expect(funnel.total).toBe(kpi.leads.value);
    expect(funnel.won.count).toBe(kpi.sold.value);
    if (kpi.leads.value)
      expect(sum([...funnel.stages, funnel.won, funnel.lost].map((s) => s.sharePct))).toBeCloseTo(
        100,
        6,
      );
    // Sabablar.
    expect(sum(r.reasons.map((x) => x.count))).toBe(funnel.lost.count);
    if (funnel.lost.count) expect(sum(r.reasons.map((x) => x.sharePct))).toBeCloseTo(100, 6);
    // Manbalar.
    expect(sum(r.sources.map((s) => s.leads))).toBe(kpi.leads.value);
    expect(sum(r.sources.map((s) => s.sold))).toBe(kpi.sold.value);
    expect(sum(r.sources.map((s) => s.amount))).toBe(kpi.revenue.value);
    for (const s of r.sources) expect(s.sold).toBeLessThanOrEqual(s.leads);
    // To'lov usullari.
    expect(sum(r.payments.map((p) => p.amount))).toBe(kpi.revenue.value);
    // Xodimlar jadvali.
    expect(sum(r.staffRows.map((s) => s.leads))).toBe(kpi.leads.value);
    expect(sum(r.staffRows.map((s) => s.sold))).toBe(kpi.sold.value);
    expect(sum(r.staffRows.map((s) => s.amount))).toBe(kpi.revenue.value);
    // KPI qatorlari.
    expect(sum(kpi.leads.spark)).toBe(kpi.leads.value);
    expect(sum(kpi.sold.spark)).toBe(kpi.sold.value);
    expect(r.daily.total).toBe(Math.round(kpi.revenue.value / 100_000) / 10);
    if (q.staffId) expect(r.staffRows.map((s) => s.id)).toEqual([q.staffId]);
  });

  it('kelajak davr — nollar (yolg‘on raqam yo‘q)', () => {
    const r = buildAnalyticsReport({ ...Q, from: '2027-01-01', to: '2027-01-31' });
    expect(r.kpi.leads.value).toBe(0);
    expect(r.kpi.revenue.value).toBe(0);
    expect(r.insights.length).toBe(0);
  });
});
