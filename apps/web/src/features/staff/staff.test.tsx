import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { API, http, HttpResponse, makeAdmin, makeUser, server } from '@/test';
import { renderApp } from '@/test/renderWithProviders';
import { currentMonth } from './month';

// 5-modul frontendi (tz/12 F.8.2, tz/07): haqiqiy API shakli (`@azauto/shared` responses-staff) bilan.

const U1 = '01a2a226-a582-72b9-a11a-a125fd4431c6';
const ADMIN_ID = '01a2a226-0000-7000-8000-0000000000aa';
const FINE_ID = '01a2a226-0000-7000-8000-0000000000f1';
const month = currentMonth();
const today = `${month}-01`;

const card = (over: Record<string, unknown> = {}) => ({
  userId: U1,
  month,
  role: 'OPERATOR',
  state: 'LIVE',
  closure: null,
  rate: { value: '12800', source: 'MANUAL' },
  components: {
    salary: { usd: '468.75', uzs: '6000000', configured: true },
    salesShare: { usd: '0.00', orders: 0, available: true },
    profitShare: { usd: '150.00', profitUsd: '1500.00', percent: '10' },
    undertime: { usd: '0.00', minutes: 0, monthNormMinutes: 10000, uzsPerMinute: '600' },
    responsePenalty: { usd: '0.00', cases: 0, rateUsd: '0.50', available: true },
    taskPenalty: { usd: '0.00', tasks: 0, available: true },
    manualFines: { usd: '5.00', count: 1 },
  },
  totalUsd: '613.75',
  totalUzs: '7856000',
  isNegative: false,
  computedAt: '2026-12-23T10:00:00.000Z',
  ...over,
});

const listRow = {
  userId: U1,
  name: 'Dilnoza F8',
  role: 'OPERATOR',
  state: 'LIVE',
  closureId: null,
  salaryUsd: '468.75',
  salesShareUsd: '0.00',
  profitShareUsd: '150.00',
  undertimeUsd: '0.00',
  finesUsd: '5.00',
  totalUsd: '613.75',
  totalUzs: '7856000',
  isNegative: false,
};

const details = (component: string) => ({
  component,
  items:
    component === 'FINES'
      ? [
          {
            id: FINE_ID,
            amountUsd: '5.00',
            amountUzs: '64000',
            reason: 'Kechikish',
            createdById: ADMIN_ID,
            createdAt: '2026-12-10T05:00:00.000Z',
          },
        ]
      : [],
  total: component === 'FINES' ? 1 : 0,
  nextCursor: null,
});

const schedule = {
  validFrom: '2026-12-01',
  active: true,
  startTime: '09:00',
  endTime: '18:00',
  dailyNormMinutes: null,
  effectiveNormMinutes: 540,
  weeklyDaysOff: [7],
  salaryUzs: '6000000',
  version: 2,
};

function payrollHandlers(calls: { fines: unknown[] } = { fines: [] }) {
  return [
    http.get(`${API}/payroll`, () => HttpResponse.json({ month, items: [listRow] })),
    http.get(`${API}/payroll/:id/details`, ({ request }) =>
      HttpResponse.json(details(new URL(request.url).searchParams.get('component')!)),
    ),
    http.get(`${API}/payroll/:id/closures`, () => HttpResponse.json({ items: [] })),
    http.get(`${API}/payroll/:id`, () => HttpResponse.json(card())),
    http.post(`${API}/payroll/:id/fines`, async ({ request }) => {
      const body = (await request.json()) as Record<string, unknown>;
      calls.fines.push(body);
      return HttpResponse.json(
        {
          id: FINE_ID,
          userId: U1,
          month,
          amountUsd: '3.00',
          reason: body.reason ?? null,
          createdById: ADMIN_ID,
          createdAt: '2026-12-23T10:00:00.000Z',
        },
        { status: 201 },
      );
    }),
  ];
}

describe('/staff — Xodimlar (admin)', () => {
  it('Jamoa: kartochka; bosilsa shu xodimning «Oylik» kartasi ochiladi', async () => {
    server.use(
      http.get(`${API}/dashboard/team`, () =>
        HttpResponse.json({
          date: today,
          items: [
            {
              userId: U1,
              name: 'Dilnoza F8',
              role: 'OPERATOR',
              attendance: { state: 'AT_WORK', firstAt: '2026-12-23T04:05:00.000Z' },
              replies: 7,
              calls: 3,
              openDeals: 2,
              overdueTasks: 0,
              salesCount: 1,
              salesSumUzs: '100000',
            },
          ],
        }),
      ),
      http.get(`${API}/users`, () =>
        HttpResponse.json({
          items: [{ id: U1, extension: '101' }],
          nextCursor: null,
        }),
      ),
      ...payrollHandlers(),
    );
    const { user, router } = renderApp({ route: '/staff', user: makeAdmin() });
    const team = await screen.findByRole('table', { name: 'Jamoa' });
    const cardBtn = await within(team).findByRole('button', { name: /Dilnoza F8/ });
    const row = cardBtn.closest('tr')!;
    expect(within(row).getByText('7')).toBeInTheDocument();
    expect(within(row).getByText('ichki 101', { exact: false })).toBeInTheDocument();
    expect(screen.queryByText(/Namuna/)).not.toBeInTheDocument();
    await user.click(cardBtn);
    await waitFor(() => expect(router.state.location.search).toContain('tab=payroll'));
    expect(router.state.location.search).toContain(`xodim=${U1}`);
    expect(await screen.findByText('Foydadan ulush')).toBeInTheDocument();
    expect(screen.getByText('$1 500.00 × 10%')).toBeInTheDocument();
  });

  it('Oylik: jadval qatori va «Jarima» — serverga summa va sabab', async () => {
    const calls = { fines: [] as unknown[] };
    server.use(...payrollHandlers(calls));
    const { user } = renderApp({ route: `/staff?tab=payroll&xodim=${U1}`, user: makeAdmin() });
    const table = await screen.findByRole('table', { name: /Xodimlar bo'yicha/ });
    expect(within(table).getByText('Dilnoza F8')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Jarima' }));
    const dialog = await screen.findByRole('dialog', { name: 'Jarima' });
    await user.type(within(dialog).getByRole('textbox', { name: /Summa/ }), '3');
    await user.type(within(dialog).getByRole('textbox', { name: 'Sabab' }), 'Kechikdi');
    await user.click(within(dialog).getByRole('button', { name: "Qo'shish" }));
    await waitFor(() =>
      expect(calls.fines).toEqual([{ month, amountUsd: '3', reason: 'Kechikdi' }]),
    );
  });

  it('Oylik: qo`lda jarimalar «batafsil» — ro`yxat', async () => {
    server.use(...payrollHandlers());
    const { user } = renderApp({ route: `/staff?tab=payroll&xodim=${U1}`, user: makeAdmin() });
    await screen.findByText("Qo'lda jarimalar");
    await user.click(screen.getByRole('button', { name: 'batafsil' }));
    const dialog = await screen.findByRole('dialog', { name: "Qo'lda jarimalar" });
    expect(await within(dialog).findByText('Kechikish')).toBeInTheDocument();
  });

  it('Davomat: jamlanma va «Kunma-kun»', async () => {
    const totals = {
      workedDays: 1,
      workedMinutes: 480,
      lateMinutes: 10,
      lateDays: 1,
      undertimeMinutes: 60,
      absentDays: 0,
      notEmployedDays: 0,
    };
    server.use(
      http.get(`${API}/attendance/summary`, () =>
        HttpResponse.json({
          month,
          items: [
            {
              userId: U1,
              name: 'Dilnoza F8',
              role: 'OPERATOR',
              today: { state: 'NOT_ARRIVED' },
              ...totals,
            },
          ],
        }),
      ),
      http.get(`${API}/attendance/days`, () =>
        HttpResponse.json({
          userId: U1,
          month,
          schedule: { start: '09:00', end: '18:00', dailyNormMinutes: 540 },
          totals,
          days: [
            {
              date: today,
              weekday: 2,
              firstAt: '2026-12-01T04:10:00.000Z',
              lastAt: '2026-12-01T12:10:00.000Z',
              open: false,
              workedMinutes: 480,
              lateMinutes: 10,
              undertimeMinutes: 60,
              flags: ['LATE', 'UNDERTIME'],
              dayOffSource: null,
            },
          ],
          params: { maxGapMinutes: 40, lateGraceMinutes: 5, undertimeGraceMinutes: 5 },
        }),
      ),
    );
    const { user } = renderApp({ route: '/staff?tab=attendance', user: makeAdmin() });
    const table = await screen.findByRole('table', { name: /Davomat/ });
    expect(within(table).getAllByText('Kelmagan')).toHaveLength(2); // ustun nomi va «Bugun»
    expect(within(table).getByText('10 daq · 1 kun')).toBeInTheDocument();
    await user.click(within(table).getByRole('button', { name: 'Kunma-kun' }));
    expect(await screen.findByText('Kechikish 10 daq')).toBeInTheDocument();
    expect(screen.getByText(/Ish vaqti 09:00–18:00/)).toBeInTheDocument();
  });

  it('Jadval va stavkalar: saqlash — versiya, haftalik dam olish va oklad bilan PUT', async () => {
    let put: Record<string, unknown> | null = null;
    server.use(
      http.get(`${API}/schedules`, () =>
        HttpResponse.json({
          items: [
            {
              userId: U1,
              name: 'Dilnoza F8',
              role: 'OPERATOR',
              schedule,
              today: { employed: true, isDayOff: false, dayOffSource: null, onShiftNow: true },
              upcomingDaysOff: [],
            },
          ],
        }),
      ),
      http.get(`${API}/schedules/:id`, () =>
        HttpResponse.json({ userId: U1, name: 'Dilnoza F8', role: 'OPERATOR', current: schedule }),
      ),
      http.get(`${API}/days-off`, () => HttpResponse.json({ items: [] })),
      http.put(`${API}/schedules/:id`, async ({ request }) => {
        put = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          userId: U1,
          name: 'Dilnoza F8',
          role: 'OPERATOR',
          current: { ...schedule, version: 3 },
        });
      }),
    );
    const { user } = renderApp({ route: '/staff?tab=schedule', user: makeAdmin() });
    const sat = await screen.findByRole('checkbox', { name: 'Sh' });
    await user.click(sat);
    await user.click(screen.getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(put).not.toBeNull());
    expect(put).toMatchObject({
      startTime: '09:00',
      endTime: '18:00',
      dailyNormMinutes: null,
      salaryUzs: '6000000',
      weeklyDaysOff: [6, 7],
      version: 2,
    });
  });

  it('operatorga /staff — 403', async () => {
    renderApp({ route: '/staff', user: makeUser() });
    expect(
      await screen.findByRole('heading', { level: 2, name: "Ruxsat yo'q" }),
    ).toBeInTheDocument();
  });
});

describe('/staff/payroll — Mening oyligim', () => {
  it('o`z kartasi (amallarsiz) va «Davomatim»da dam olish kunini tanlash', async () => {
    const me = makeUser({ id: U1, name: 'Dilnoza F8' });
    let added: unknown = null;
    server.use(
      http.get(`${API}/payroll/:id/details`, () => HttpResponse.json(details('SALES'))),
      http.get(`${API}/payroll/:id/closures`, () => HttpResponse.json({ items: [] })),
      http.get(`${API}/payroll/:id`, () => HttpResponse.json(card())),
      http.get(`${API}/attendance/days`, () =>
        HttpResponse.json({
          userId: U1,
          month,
          schedule: { start: '09:00', end: '18:00', dailyNormMinutes: 540 },
          totals: {
            workedDays: 0,
            workedMinutes: 0,
            lateMinutes: 0,
            lateDays: 0,
            undertimeMinutes: 0,
            absentDays: 0,
            notEmployedDays: 0,
          },
          days: [],
          params: { maxGapMinutes: 40, lateGraceMinutes: 5, undertimeGraceMinutes: 5 },
        }),
      ),
      http.get(`${API}/days-off`, () => HttpResponse.json({ items: [] })),
      http.post(`${API}/days-off`, async ({ request }) => {
        added = await request.json();
        return HttpResponse.json(
          {
            id: FINE_ID,
            userId: U1,
            date: (added as { date: string }).date,
            source: 'SELF',
            createdById: U1,
            createdAt: '2026-12-23T10:00:00.000Z',
          },
          { status: 201 },
        );
      }),
    );
    const { user } = renderApp({ route: '/staff/payroll', user: me });
    expect(await screen.findByText('Foydadan ulush')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Oyni yopish' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Jarima' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Davomatim' }));
    const select = await screen.findByRole('combobox', { name: 'Sana' });
    const option = within(select).getAllByRole('option')[1] as HTMLOptionElement;
    await user.selectOptions(select, option.value);
    await user.click(screen.getByRole('button', { name: "Dam olish qo'shish" }));
    await waitFor(() => expect(added).toEqual({ date: option.value }));
  });

  it('adminga /staff/payroll — 403 (admin oylik olmaydi, 5.12.1)', async () => {
    renderApp({ route: '/staff/payroll', user: makeAdmin() });
    expect(
      await screen.findByRole('heading', { level: 2, name: "Ruxsat yo'q" }),
    ).toBeInTheDocument();
  });
});
