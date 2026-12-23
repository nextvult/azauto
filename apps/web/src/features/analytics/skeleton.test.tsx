import { screen } from '@testing-library/react';
import type { ComponentType } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/renderWithProviders';
import { DEMO_REPORT } from './demo';
import AnalyticsFunnelPage from './pages/AnalyticsFunnelPage';
import AnalyticsPage from './pages/AnalyticsPage';
import AnalyticsSalesPage from './pages/AnalyticsSalesPage';
import AnalyticsStaffPage from './pages/AnalyticsStaffPage';

type Mode = 'pending' | 'placeholder';
const state = vi.hoisted((): { mode: Mode } => ({ mode: 'pending' }));
vi.mock('./queries', () => ({
  useAnalyticsReport: () =>
    state.mode === 'pending'
      ? { data: undefined, isPending: true, isError: false, isPlaceholderData: false }
      : { data: DEMO_REPORT, isPending: false, isError: false, isPlaceholderData: true },
}));

function setup(Page: ComponentType, path: string) {
  return renderWithProviders(<Page />, { route: path, path, permissions: ['analytics.read'] });
}
const busy = () => screen.getAllByRole('status').find((el) => el.getAttribute('aria-busy'))!;

describe('Analitika yuklanayotganda', () => {
  it.each([
    [AnalyticsPage, '/analytics', '.an-kpis'],
    [AnalyticsSalesPage, '/analytics/sales', '.an-span-8'],
    [AnalyticsFunnelPage, '/analytics/funnel', '.an-span-12'],
    [AnalyticsStaffPage, '/analytics/staff', '.an-span-12'],
  ] as const)('%#: sarlavha, tablar, filtr joyida; sahifaga mos skelet', (Page, path, sel) => {
    state.mode = 'pending';
    const { container } = setup(Page, path);
    expect(screen.getByRole('navigation', { name: 'Analitika sahifalari' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Filtr' })).toBeInTheDocument();
    expect(busy().querySelector(sel)).not.toBeNull();
    expect(container.querySelector('.ui-spinner')).toBeNull();
  });

  it("filtr almashib yangi hisobot kutilganda eski raqamlar ko'rinib turadi + «yangilanmoqda»", () => {
    state.mode = 'placeholder';
    const { container } = setup(AnalyticsPage, '/analytics');
    expect(screen.getByText('412', { selector: '.an-stat__value' })).toBeInTheDocument();
    expect(container.querySelector('.ui-refresh')).toHaveAttribute('aria-busy', 'true');
  });
});
