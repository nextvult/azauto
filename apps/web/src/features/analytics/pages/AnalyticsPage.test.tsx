import { screen, waitFor, within } from '@testing-library/react';
import type { ComponentType } from 'react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '@/test/renderWithProviders';
import AnalyticsFunnelPage from './AnalyticsFunnelPage';
import AnalyticsPage from './AnalyticsPage';
import AnalyticsSalesPage from './AnalyticsSalesPage';
import AnalyticsStaffPage from './AnalyticsStaffPage';

function setup(Page: ComponentType = AnalyticsPage, path = '/analytics', query = '') {
  return renderWithProviders(<Page />, {
    route: `${path}${query}`,
    path,
    permissions: ['analytics.read'],
  });
}

describe('Analitika sahifalari', () => {
  it('umumiy: namuna belgisi, KPI, xulosa va ichki sahifalar havolalari', async () => {
    setup();
    expect(await screen.findByRole('heading', { name: 'Xulosa va maslahat' })).toBeInTheDocument();
    expect(screen.getByText("Namuna ma'lumot")).toBeInTheDocument();
    expect(screen.getByText('412', { selector: '.an-stat__value' })).toBeInTheDocument();
    expect(screen.getByText(/o'tgan davrda 172\s517\s000/)).toBeInTheDocument();
    // Bo'lingan bloklar bu sahifada yo'q.
    expect(screen.queryByRole('heading', { name: 'Voronka' })).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    const nav = screen.getByRole('navigation', { name: "Analitika bo'limlari" });
    expect(within(nav).getByRole('link', { name: 'Analitika' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(nav).getByRole('link', { name: 'Xodim nazorati' })).toHaveAttribute(
      'href',
      '/control',
    );
    const pages = screen.getByRole('navigation', { name: 'Analitika sahifalari' });
    expect(within(pages).getByRole('link', { name: 'Umumiy' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const more = screen.getByRole('navigation', { name: 'Batafsil sahifalar' });
    expect(within(more).getByRole('link', { name: /Savdo/ })).toHaveAttribute(
      'href',
      '/analytics/sales',
    );
  });

  it("davr tugmasi sanalarni yangilaydi va URL'ga yoziladi (ichki havolalar uni saqlaydi)", async () => {
    const { user } = setup();
    await screen.findByRole('heading', { name: 'Xulosa va maslahat' });
    const period = screen.getByRole('group', { name: 'Davr' });
    expect(within(period).getByRole('button', { name: 'Shu oy' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(within(period).getByRole('button', { name: '7 kun' }));
    expect(screen.getByLabelText('Boshlanish sanasi')).toHaveValue('2026-12-09');
    expect(screen.getByLabelText('Tugash sanasi')).toHaveValue('2026-12-15');
    const pages = screen.getByRole('navigation', { name: 'Analitika sahifalari' });
    expect(within(pages).getByRole('link', { name: 'Savdo' })).toHaveAttribute(
      'href',
      '/analytics/sales?period=week',
    );

    await user.click(within(period).getByRole('button', { name: 'Bugun' }));
    expect(screen.getByLabelText('Boshlanish sanasi')).toHaveValue('2026-12-15');
    expect(screen.getByLabelText('Tugash sanasi')).toHaveValue('2026-12-15');
  });

  it('URL query filtrni tiklaydi: savdo sahifasi 7 kun bilan ochiladi', async () => {
    setup(AnalyticsSalesPage, '/analytics/sales', '?period=week');
    expect(
      await screen.findByRole('heading', { name: 'Kunlik savdo summasi' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: "To'lov usullari" })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /chiziqli grafigi/ })).toBeInTheDocument();
    expect(
      within(screen.getByRole('group', { name: 'Davr' })).getByRole('button', { name: '7 kun' }),
    ).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Boshlanish sanasi')).toHaveValue('2026-12-09');
  });

  it('voronka sahifasi: voronka, nega olmadi, manbalar', async () => {
    setup(AnalyticsFunnelPage, '/analytics/funnel');
    for (const h of ['Voronka', 'Nega olmadi', 'Mijozlar qayerdan keldi']) {
      expect(await screen.findByRole('heading', { name: h })).toBeInTheDocument();
    }
  });

  it("voronka sahifasi: manbalar boshida 6 ta, «Yana N ta manba» yoyadi va yig'adi", async () => {
    const { user } = setup(AnalyticsFunnelPage, '/analytics/funnel');
    const more = await screen.findByRole('button', { name: /^Yana \d+ ta manba$/ });
    const list = document.getElementById('an-sources-list')!;
    expect(list.children).toHaveLength(6);
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(more).toHaveAttribute('aria-controls', 'an-sources-list');
    const extra = Number(/\d+/.exec(more.textContent ?? '')![0]);
    await user.click(more);
    expect(list.children).toHaveLength(6 + extra);
    const less = screen.getByRole('button', { name: 'Yig‘ish' });
    expect(less).toHaveAttribute('aria-expanded', 'true');
    await user.click(less);
    expect(list.children).toHaveLength(6);
  });

  it("xodimlar sahifasi: xodim tanlansa jadval qisqaradi, bo'lim almashadi", async () => {
    const { user } = setup(AnalyticsStaffPage, '/analytics/staff');
    const table = await screen.findByRole('table');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Xodim' }), 'Bekzod Rahimov');
    expect(within(table).getByText('Bekzod Rahimov')).toBeInTheDocument();
    expect(within(table).queryByText('Dilnoza Yusupova')).not.toBeInTheDocument();
    expect(within(table).queryByText('Jami')).not.toBeInTheDocument();

    await user.click(
      within(screen.getByRole('group', { name: "Bo'lim" })).getByRole('button', { name: 'Optom' }),
    );
    expect(
      within(screen.getByRole('group', { name: "Bo'lim" })).getByRole('button', { name: 'Optom' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it("xodimlar jadvali ustun bo'yicha saralanadi", async () => {
    const { user } = setup(AnalyticsStaffPage, '/analytics/staff');
    const table = await screen.findByRole('table');
    const head = within(table).getByRole('columnheader', { name: /Birinchi javob/ });
    await user.click(within(head).getByRole('button'));
    expect(head).toHaveAttribute('aria-sort', 'descending');
    const first = within(table).getAllByRole('row')[1]!;
    expect(first).toHaveTextContent('Bekzod Rahimov');
    await user.click(within(head).getByRole('button'));
    expect(head).toHaveAttribute('aria-sort', 'ascending');
    expect(within(table).getAllByRole('row')[1]).toHaveTextContent('Dilnoza Yusupova');
  });

  it("noto'g'ri sana oralig'i qabul qilinmaydi", async () => {
    const { user } = setup();
    await screen.findByRole('heading', { name: 'Xulosa va maslahat' });
    const to = screen.getByLabelText('Tugash sanasi');
    await user.clear(to);
    await user.type(to, '2026-11-01');
    // Yozish paytida xabar yo'q, maydon qizil; xabar maydondan chiqqanda — bir marta.
    expect(screen.queryByText("Sana oralig'ini tekshiring")).not.toBeInTheDocument();
    expect(to).toHaveAttribute('aria-invalid', 'true');
    await user.tab();
    expect(await screen.findAllByText("Sana oralig'ini tekshiring")).toHaveLength(1);
    expect(screen.getByLabelText('Boshlanish sanasi')).toHaveValue('2026-12-01');
  });

  it("filtr raqamlarni o'zgartiradi: «Bugun», xodim va «Optom» boshqa natija beradi", async () => {
    const { user } = setup();
    const value = () => document.querySelector('.an-stat__value')?.textContent;
    await screen.findByRole('heading', { name: 'Xulosa va maslahat' });
    const month = value();
    await user.click(
      within(screen.getByRole('group', { name: 'Davr' })).getByRole('button', { name: 'Bugun' }),
    );
    await waitFor(() => expect(value()).not.toBe(month));
    const today = value();
    await user.selectOptions(screen.getByRole('combobox', { name: 'Xodim' }), 'Bekzod Rahimov');
    await waitFor(() => expect(value()).not.toBe(today));
  });
});
