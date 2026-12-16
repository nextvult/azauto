import { describe, expect, it } from 'vitest';
import { buildControlReport, DEMO_CONTROL, statsOf, type ControlQuery } from './demo';

const TODAY = DEMO_CONTROL.today;
const Q: ControlQuery = { period: 'today', date: TODAY, staffId: null };
const sum = (a: readonly number[]) => a.reduce((x, y) => x + y, 0);

describe("nazorat namunasi: filtrga deterministik javob, ko'rsatkichlar jadval bilan mos (G-02, G-07)", () => {
  it('bugun — maket holati; ko‘rsatkichlar jadvaldan (o‘rtacha javob vaznli: 6,5)', () => {
    const r = buildControlReport(Q);
    expect(r.staff).toEqual(DEMO_CONTROL.staff);
    expect(r.stats).toEqual(DEMO_CONTROL.stats);
    expect(r.stats.avgReplyMin).toBe(6.5);
    expect(r.workHours).toBe('09:00–19:00');
  });

  it('bir xil filtr → bir xil raqamlar; kecha/hafta/xodim — boshqa raqamlar', () => {
    const yesterday = { period: 'yesterday', date: '2026-12-14', staffId: null } as const;
    expect(buildControlReport(yesterday)).toEqual(buildControlReport({ ...yesterday }));
    const today = buildControlReport(Q).stats;
    const y = buildControlReport(yesterday).stats;
    const week = buildControlReport({ ...Q, period: 'week' }).stats;
    const br = buildControlReport({ ...Q, staffId: 'bekzod' }).stats;
    expect(y.replies).not.toBe(today.replies);
    expect(week.replies).toBeGreaterThan(y.replies);
    expect(br.replies).toBe(15);
    expect(br.staffTotal).toBe(1);
  });

  it.each([
    Q,
    { ...Q, staffId: 'dilnoza' },
    { period: 'yesterday', date: '2026-12-14', staffId: null },
    { period: 'week', date: TODAY, staffId: null },
    { period: 'week', date: TODAY, staffId: 'bekzod' },
    { period: null, date: '2026-11-03', staffId: null },
  ] as ControlQuery[])('jami = qatorlar yig‘indisi: %o', (q) => {
    const r = buildControlReport(q);
    const rows = r.staff.filter((s) => !q.staffId || s.id === q.staffId);
    expect(r.stats.replies).toBe(sum(rows.map((s) => s.replies)));
    expect(r.stats.calls).toBe(sum(rows.map((s) => s.calls)));
    expect(r.stats.callMin).toBe(sum(rows.map((s) => s.callMin)));
    expect(r.stats.slowReplies).toBe(sum(rows.map((s) => s.slowReplies)));
    expect(r.stats.avgReplyMin).toBe(statsOf(rows).avgReplyMin);
    // Murabbiy jamlanmasi ko'rsatilgan suhbatlardan.
    expect(r.coach.summary.rated).toBe(r.coach.calls.length);
    const staffName = r.staffOptions.find((s) => s.id === q.staffId)?.name;
    if (staffName) {
      for (const c of r.coach.calls) expect(c.staff).toBe(staffName);
    }
    // «Hozir javobsiz» — faqat bugun.
    if (q.date !== TODAY || q.period === 'week') expect(r.alerts).toHaveLength(0);
  });

  it('kelajak sana — nollar', () => {
    const r = buildControlReport({ period: null, date: '2027-01-10', staffId: null });
    expect(r.stats.replies).toBe(0);
    expect(r.coach.calls).toHaveLength(0);
  });
});
