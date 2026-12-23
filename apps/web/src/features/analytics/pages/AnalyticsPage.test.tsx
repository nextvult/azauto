import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { API, http, HttpResponse, makeAdmin, makeUser, server } from '@/test';
import { renderApp } from '@/test/renderWithProviders';

const USER_ID = '0190a000-0000-7000-8000-0000000000b1';

function report(over: Record<string, unknown> = {}) {
  return {
    period: { from: '2026-12-01', to: '2026-12-23', preset: 'month', timezone: 'Asia/Tashkent' },
    asOf: '2026-12-23T10:00:00.000Z',
    kpi: {
      deals: 120,
      won: 30,
      conversionPct: 25,
      spam: 4,
      salesUzs: '15000000.00',
      orders: 32,
      avgCheckUzs: '468750.00',
    },
    advice: [{ code: 'UNSORTED_WAITING', severity: 'WARN', params: { count: 7 } }],
    funnel: [
      { key: 'UNSORTED', kind: 'UNSORTED', stageId: null, count: 7, sharePct: 5.8 },
      { key: 'WON', kind: 'WON', stageId: null, count: 30, sharePct: 25 },
    ],
    sources: [
      {
        key: 'TELEGRAM',
        isGroup: true,
        name: null,
        nameUz: 'Telegram',
        nameRu: 'Telegram',
        deals: 80,
        won: 20,
        conversionPct: 25,
        salesUzs: '9000000.00',
      },
      {
        key: 'unknown',
        isGroup: false,
        name: 'unknown',
        nameUz: null,
        nameRu: null,
        deals: 40,
        won: 10,
        conversionPct: 25,
        salesUzs: '6000000.00',
      },
    ],
    employees: [
      {
        kind: 'USER',
        userId: USER_ID,
        name: 'Zafar',
        deals: 100,
        won: 25,
        conversionPct: 25,
        firstResponse: { medianSec: 240, cases: 50, grade: 'GOOD' },
        orders: 26,
        salesUzs: '12000000.00',
      },
      {
        kind: 'NO_OWNER',
        userId: null,
        name: null,
        deals: 20,
        won: 5,
        conversionPct: 25,
        firstResponse: null,
        orders: 6,
        salesUzs: '3000000.00',
      },
    ],
    payments: {
      items: [{ methodCode: 'CASH', firmName: null, amountUzs: '14000000.00' }],
      shortfallUzs: '1000000.00',
      shortfallKind: 'DISCOUNT',
      usdRate: '12850',
    },
    lostReasons: [{ code: '', count: 3, sharePct: 100 }],
    ...over,
  };
}

function mockApi(over: Record<string, unknown> = {}) {
  const seen: URLSearchParams[] = [];
  server.use(
    http.get(`${API}/analytics`, ({ request }) => {
      seen.push(new URL(request.url).searchParams);
      return HttpResponse.json(report(over));
    }),
    http.get(`${API}/users`, () =>
      HttpResponse.json({ items: [{ id: USER_ID, name: 'Zafar' }], nextCursor: null }),
    ),
  );
  return seen;
}

describe('/analytics (tz/09 7.3)', () => {
  it('bitta sahifa: 4 ko`rsatkich, maslahat, voronka, manbalar, xodimlar, to`lovlar, sabablar', async () => {
    mockApi();
    renderApp({ route: '/analytics', user: makeAdmin() });
    expect(await screen.findByText('Murojaatlar')).toBeInTheDocument();
    expect(screen.getByText('Spam: 4')).toBeInTheDocument();
    expect(screen.getByText(/«Yangi kelganlar»da 7 ta olinmagan murojaat/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Xulosa' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Voronka' })).toBeInTheDocument();
    const sources = screen.getByRole('region', { name: 'Manbalar' });
    expect(within(sources).getByText('Telegram')).toBeInTheDocument();
    expect(within(sources).getByText("Noma'lum")).toBeInTheDocument();
    const staff = screen.getByRole('region', { name: 'Xodimlar' });
    expect(within(staff).getByText('Zafar')).toBeInTheDocument();
    expect(within(staff).getByText("Mas'ulsiz")).toBeInTheDocument();
    expect(within(staff).getByText('4 daq')).toBeInTheDocument();
    expect(screen.getByText('Chegirmalar jami:', { exact: false })).toBeInTheDocument();
    const lost = screen.getByRole('region', { name: 'Rad sabablari' });
    expect(within(lost).getByText('Sabab yozilmagan')).toBeInTheDocument();
    // «Yangilangan» vaqti matn emas — «Qayta hisoblash» tugmasi izohida.
    expect(screen.getByRole('button', { name: 'Qayta hisoblash' })).toHaveAttribute(
      'title',
      expect.stringContaining('Yangilangan:'),
    );
    // F.1.5: sahifa nomi faqat TopBar'da.
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('davr tugmasi va xodim filtri URL ga yoziladi va so`rovga ketadi', async () => {
    const seen = mockApi();
    const { user, router } = renderApp({ route: '/analytics', user: makeAdmin() });
    await screen.findByText('Murojaatlar');
    await user.click(screen.getByRole('radio', { name: '7 kun' }));
    await waitFor(() => expect(router.state.location.search).toBe('?preset=7d'));
    await waitFor(() => expect(seen.at(-1)?.get('preset')).toBe('7d'));
    await screen.findByRole('option', { name: 'Zafar' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Xodim' }), USER_ID);
    await waitFor(() => expect(seen.at(-1)?.get('userId')).toBe(USER_ID));
  });

  it('«Oraliq» sana maydonlarini ochadi; to`g`ri oraliq URL ga yoziladi', async () => {
    mockApi();
    const { user, router } = renderApp({ route: '/analytics', user: makeAdmin() });
    await screen.findByText('Murojaatlar');
    expect(screen.queryByLabelText('Sana (dan)')).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Oraliq' }));
    expect(screen.getByRole('radio', { name: 'Oraliq' })).toHaveAttribute('aria-checked', 'true');
    const from = screen.getByLabelText('Sana (dan)');
    fireEvent.change(from, { target: { value: '2026-12-05' } });
    await waitFor(() => expect(router.state.location.search).toContain('from=2026-12-05'));
  });

  it('bo`sh bo`limlar chizilmaydi (maslahat, manba, sabab yo`q)', async () => {
    mockApi({ advice: [], sources: [], lostReasons: [] });
    renderApp({ route: '/analytics', user: makeAdmin() });
    await screen.findByText('Murojaatlar');
    expect(screen.queryByRole('region', { name: 'Xulosa' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Manbalar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Rad sabablari' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Voronka' })).toBeInTheDocument();
  });

  it('operatorga 403 (analytics.read faqat admin)', async () => {
    renderApp({ route: '/analytics', user: makeUser() });
    expect(
      await screen.findByRole('heading', { level: 2, name: "Ruxsat yo'q" }),
    ).toBeInTheDocument();
  });
});
