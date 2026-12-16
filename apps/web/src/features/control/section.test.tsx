import { screen, within } from '@testing-library/react';
import type { Permission } from '@azauto/shared';
import { describe, expect, it } from 'vitest';
import { API, createBadgesHandlers, http, HttpResponse, server } from '@/test';
import { renderRoutes } from '@/test/renderWithProviders';
import ControlAlertsPage from './pages/ControlAlertsPage';
import ControlInterventionsPage from './pages/ControlInterventionsPage';
import ControlPage from './pages/ControlPage';
import ControlStaffPage from './pages/ControlStaffPage';
import ControlSystemPage from './pages/ControlSystemPage';

function setup(permissions: Permission[]) {
  server.use(
    ...createBadgesHandlers(),
    http.get(`${API}/interventions`, () => HttpResponse.json({ items: [], nextCursor: null })),
  );
  return renderRoutes(
    [
      { path: '/control', Component: ControlPage },
      { path: '/control/staff', Component: ControlStaffPage },
      { path: '/control/alerts', Component: ControlAlertsPage },
      { path: '/control/interventions', Component: ControlInterventionsPage },
      { path: '/control/system', Component: ControlSystemPage },
    ],
    { route: '/control', permissions },
  );
}

describe("Xodim nazorati bo'limi: ichki sahifalar orasida qobiq qayta yaratilmaydi", () => {
  it('tab almashganda sarlavha o‘sha tugun; jurnal va tizim sahifasida filtr yo‘q', async () => {
    const { user, router } = setup(['analytics.read', 'interventions.read']);
    const pages = await screen.findByRole('navigation', { name: 'Xodim nazorati sahifalari' });
    await screen.findByText('Onlayn xodim');
    const header = document.querySelector('.ui-page-header');

    await user.click(within(pages).getByRole('link', { name: /Xodimlar bugun/ }));
    expect(router.state.location.pathname).toBe('/control/staff');
    expect(document.querySelector('.ui-page-header')).toBe(header);
    expect(screen.getByRole('group', { name: 'Filtr' })).toBeInTheDocument();

    await user.click(within(pages).getByRole('link', { name: 'Aralashuvlar jurnali' }));
    expect(
      await screen.findByRole('heading', { name: 'Aralashuvlar jurnali' }),
    ).toBeInTheDocument();
    expect(document.querySelector('.ui-page-header')).toBe(header);
    expect(screen.queryByRole('group', { name: 'Filtr' })).not.toBeInTheDocument();
  });

  it('`interventions.read` siz — jurnal tabi yo‘q', async () => {
    setup(['analytics.read']);
    const pages = await screen.findByRole('navigation', { name: 'Xodim nazorati sahifalari' });
    expect(within(pages).queryByRole('link', { name: 'Aralashuvlar jurnali' })).toBeNull();
  });
});
