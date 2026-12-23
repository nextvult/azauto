import { screen } from '@testing-library/react';
import type { ComponentType } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { createBadgesHandlers, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import ControlPage from './pages/ControlPage';
import type * as Queries from './queries';
import ControlStaffPage from './pages/ControlStaffPage';
import ControlSystemPage from './pages/ControlSystemPage';

vi.mock('./queries', async (orig) => ({
  ...(await orig<typeof Queries>()),
  useControlReport: () => ({ data: undefined, isPending: true, isError: false }),
}));

function setup(Page: ComponentType, path: string) {
  server.use(...createBadgesHandlers());
  return renderWithProviders(<Page />, { route: path, path, permissions: ['analytics.read'] });
}
const busy = () => screen.getAllByRole('status').find((el) => el.getAttribute('aria-busy'))!;

describe('Xodim nazorati yuklanayotganda', () => {
  it.each([
    [ControlPage, '/control', '.cn-stats'],
    [ControlStaffPage, '/control/staff', '.cn-section'],
    [ControlSystemPage, '/control/system', '.cn-section'],
  ] as const)('%#: sarlavha va tablar joyida, sahifaga mos skelet', (Page, path, sel) => {
    const { container } = setup(Page, path);
    expect(
      screen.getByRole('navigation', { name: 'Xodim nazorati sahifalari' }),
    ).toBeInTheDocument();
    expect(busy().querySelector(sel)).not.toBeNull();
    expect(container.querySelector('.ui-spinner')).toBeNull();
  });
});
