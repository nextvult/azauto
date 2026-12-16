import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderRoutes } from '@/test/renderWithProviders';
import AnalyticsFunnelPage from './pages/AnalyticsFunnelPage';
import AnalyticsPage from './pages/AnalyticsPage';
import AnalyticsSalesPage from './pages/AnalyticsSalesPage';
import AnalyticsStaffPage from './pages/AnalyticsStaffPage';

/** Haqiqiy marshrut jadvalidagidek: har ichki sahifa — alohida marshrut, o'z moduli bilan. */
function setup(route = '/analytics') {
  return renderRoutes(
    [
      { path: '/analytics', Component: AnalyticsPage },
      { path: '/analytics/sales', Component: AnalyticsSalesPage },
      { path: '/analytics/funnel', Component: AnalyticsFunnelPage },
      { path: '/analytics/staff', Component: AnalyticsStaffPage },
    ],
    { route, permissions: ['analytics.read'] },
  );
}

describe("Analitika bo'limi: ichki sahifalar orasida qobiq qayta yaratilmaydi", () => {
  it('tab almashganda sarlavha va filtr o‘sha DOM tuguni, filtr qiymati va fokus saqlanadi', async () => {
    const { user, router } = setup('/analytics?period=week');
    await screen.findByRole('heading', { name: 'Xulosa va maslahat' });
    const header = document.querySelector('.ui-page-header');
    const filters = screen.getByRole('group', { name: 'Filtr' });
    const pages = screen.getByRole('navigation', { name: 'Analitika sahifalari' });

    await user.click(within(pages).getByRole('link', { name: 'Savdo' }));
    expect(router.state.location.pathname).toBe('/analytics/sales');
    expect(
      await screen.findByRole('heading', { name: 'Kunlik savdo summasi' }),
    ).toBeInTheDocument();
    expect(document.querySelector('.ui-page-header')).toBe(header);
    expect(screen.getByRole('group', { name: 'Filtr' })).toBe(filters);
    expect(router.state.location.search).toBe('?period=week');
    expect(within(pages).getByRole('link', { name: 'Savdo' })).toHaveFocus();

    await user.click(within(pages).getByRole('link', { name: 'Voronka va manbalar' }));
    expect(await screen.findByRole('heading', { name: 'Voronka' })).toBeInTheDocument();
    expect(document.querySelector('.ui-page-header')).toBe(header);
  });
});
