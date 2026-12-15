import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Shell } from '@/app/layout/Shell';
import { makeUser, server } from '@/test';
import { renderRoutes } from '@/test/renderWithProviders';
import { tasksRoutes } from './routes';
import { createTaskHandlers } from './testing/handlers';

describe('/tasks marshruti (F.8.2)', () => {
  it('T67: kirgan xodim sahifani ochadi; menyu punkti handle ichida (nav)', async () => {
    server.use(...createTaskHandlers());
    renderRoutes([{ element: <Shell />, children: tasksRoutes }], {
      route: '/tasks',
      user: makeUser(),
      permissions: [],
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Vazifalar' })).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: 'Bugun' })).toBeInTheDocument();
    expect(tasksRoutes[0]!.handle).toMatchObject({
      title: 'nav:tasks',
      nav: { group: 'sales', order: 80 },
    });
  });
});
