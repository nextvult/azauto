import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { uuid } from '@/lib/uuid';
import { API, createBadgesHandlers, http, HttpResponse, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import type { InterventionRow } from '../queries';
import type { ComponentType } from 'react';
import ControlAlertsPage from './ControlAlertsPage';
import ControlCoachPage from './ControlCoachPage';
import ControlInterventionsPage from './ControlInterventionsPage';
import ControlPage from './ControlPage';
import ControlStaffPage from './ControlStaffPage';
import ControlSystemPage from './ControlSystemPage';

function entry(over: Partial<InterventionRow> = {}): InterventionRow {
  return {
    id: uuid(),
    createdAt: new Date().toISOString(),
    kind: 'MESSAGE',
    user: { id: uuid(), name: 'Nodira Qodirova' },
    owner: { id: uuid(), name: 'Bekzod Rahimov' },
    client: { id: uuid(), name: 'Bekzod aka', number: 12 },
    reasonCode: null,
    comment: null,
    firstText: 'Old kolodka tayyor',
    messageCount: 1,
    callDurationSec: null,
    ...over,
  };
}

function setup(
  items: InterventionRow[] = [],
  permissions = ['interventions.read'],
  Page: ComponentType = ControlPage,
  path = '/control',
  query = '',
) {
  const seen: URL[] = [];
  server.use(
    ...createBadgesHandlers({ tasksOverdue: 7 }),
    http.get(`${API}/interventions`, ({ request }) => {
      seen.push(new URL(request.url));
      return HttpResponse.json({ items, nextCursor: null });
    }),
  );
  const r = renderWithProviders(<Page />, {
    route: `${path}${query}`,
    path,
    permissions: permissions as never,
  });
  return { ...r, seen };
}

describe('Xodim nazorati sahifalari', () => {
  it("umumiy: ko'rsatkichlar, haqiqiy muddati o'tgan vazifalar va bo'lim havolalari", async () => {
    setup([entry(), entry()]);
    expect(await screen.findByText('7', { selector: '.cn-stat__value' })).toBeInTheDocument();
    expect(screen.getByText("Namuna ma'lumot")).toBeInTheDocument();
    // Bo'limlar alohida sahifalarda.
    expect(screen.queryByRole('heading', { name: 'Suhbat murabbiyi' })).not.toBeInTheDocument();
    const more = screen.getByRole('navigation', { name: "Nazorat bo'limlari" });
    expect(within(more).getByRole('link', { name: /Xodimlar bugun/ })).toHaveAttribute(
      'href',
      '/control/staff',
    );
    expect(
      await within(more).findByRole('link', { name: /Aralashuvlar jurnali.*2/ }),
    ).toHaveAttribute('href', '/control/interventions');
    const pages = screen.getByRole('navigation', { name: 'Xodim nazorati sahifalari' });
    expect(within(pages).getByRole('link', { name: /Umumiy/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('aralashuvlar jurnali sahifasi — haqiqiy API', async () => {
    const e = entry({ kind: 'CALL', callDurationSec: 100, firstText: null });
    const { seen } = setup(
      [entry(), e],
      undefined,
      ControlInterventionsPage,
      '/control/interventions',
    );
    const log = (await screen.findAllByRole('region', { name: 'Aralashuvlar jurnali' }))[0]!;
    expect(await within(log).findByText('«Old kolodka tayyor»')).toBeInTheDocument();
    expect(within(log).getByText('1 daq 40 s')).toBeInTheDocument();
    expect(
      within(log).getAllByRole('link', { name: 'Bekzod aka kartasini ochish' })[1],
    ).toHaveAttribute('href', `/clients/${e.client.id}`);
    expect(seen[0]?.searchParams.get('limit')).toBe('50');
    expect(screen.queryByRole('group', { name: 'Filtr' })).not.toBeInTheDocument();
  });

  it("ruxsat bo'lmasa jurnal so'ralmaydi va tabi yo'q", async () => {
    const { seen } = setup([], []);
    await screen.findByText('7', { selector: '.cn-stat__value' });
    expect(screen.queryByRole('link', { name: /Aralashuvlar jurnali/ })).not.toBeInTheDocument();
    expect(seen).toHaveLength(0);
  });

  it("xodim filtri (URL'da) jadval va ogohlantirishlarni qisqartiradi", async () => {
    const { user } = setup([], undefined, ControlStaffPage, '/control/staff');
    const staff = await screen.findByRole('region', { name: 'Xodimlar bugun' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Xodim' }), 'Bekzod Rahimov');
    expect(within(staff).getByText(/Bekzod Rahimov/)).toBeInTheDocument();
    expect(within(staff).queryByText(/Dilnoza Yusupova/)).not.toBeInTheDocument();
    const pages = screen.getByRole('navigation', { name: 'Xodim nazorati sahifalari' });
    const alertsHref = within(pages)
      .getByRole('link', { name: /Ogohlantirishlar/ })
      .getAttribute('href');
    expect(alertsHref).toMatch(/^\/control\/alerts\?staff=/);
  });

  it('ogohlantirishlar sahifasi URL filtri bilan ochiladi', async () => {
    const staffId = (await import('../demo')).DEMO_CONTROL.staffOptions.find(
      (s) => s.name === 'Bekzod Rahimov',
    )!.id;
    setup([], undefined, ControlAlertsPage, '/control/alerts', `?staff=${staffId}`);
    expect(await screen.findByText('15 daqiqadan beri javobsiz')).toBeInTheDocument();
    expect(screen.queryByText('30 daqiqadan ortiq javobsiz')).not.toBeInTheDocument();
  });

  it('davr «Kecha» sanani bir kun oldinga suradi, murabbiy davri almashadi', async () => {
    const { user } = setup([], undefined, ControlCoachPage, '/control/coach');
    await screen.findByRole('heading', { name: 'Suhbat murabbiyi' });
    await user.click(
      within(screen.getByRole('group', { name: 'Davr' })).getByRole('button', { name: 'Kecha' }),
    );
    expect(screen.getByLabelText('Sana')).toHaveValue('2026-12-14');
    expect(screen.getByText(/14-dekabr, 14:32 holatiga/)).toBeInTheDocument();
    const coach = screen.getByRole('group', { name: 'Murabbiy davri' });
    await user.click(within(coach).getByRole('button', { name: 'Oylik jamlanma' }));
    expect(within(coach).getByRole('button', { name: 'Oylik jamlanma' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('tizim holati sahifasi: tekshiruvlar va qayta tekshirish', async () => {
    const { user } = setup([], undefined, ControlSystemPage, '/control/system');
    const region = await screen.findByRole('region', { name: /Tizim holati/ });
    expect(within(region).getByText('SMS (Eskiz) balansi')).toBeInTheDocument();
    expect(within(region).getAllByText('Ogohlantirish')).toHaveLength(2);
    await user.click(within(region).getByRole('button', { name: 'Qayta tekshirish' }));
    expect(await screen.findByText('Tekshiruv yangilandi')).toBeInTheDocument();
  });

  it("qo'ng'iroq namunasi: javob berish — taymer, tugatish — yopiladi", async () => {
    const { user } = setup();
    await screen.findByText('7', { selector: '.cn-stat__value' });
    await user.click(screen.getByRole('button', { name: "Qo'ng'iroq namunasi" }));
    const call = screen.getByRole('dialog', { name: "Kiruvchi qo'ng'iroq" });
    expect(within(call).getByText('Rustam Ergashev')).toBeInTheDocument();
    await user.click(within(call).getByRole('button', { name: 'Javob berish' }));
    expect(within(call).getByRole('timer')).toHaveTextContent('Gaplashilmoqda 00:05');
    await user.click(within(call).getByRole('button', { name: 'Tugatish' }));
    expect(screen.queryByRole('dialog', { name: "Kiruvchi qo'ng'iroq" })).not.toBeInTheDocument();
  });
});
