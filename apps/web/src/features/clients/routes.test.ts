import { describe, expect, it } from 'vitest';
import type { RouteHandle } from '@/app/router';
import { clientsRoutes } from './routes';

describe('clientsRoutes (F.8.1)', () => {
  const handle = (path: string) =>
    clientsRoutes.find((r) => r.path === path)?.handle as RouteHandle | undefined;

  it("ro'yxat menyuda (Asosiy, 90), savat `clients.trash`, karta `listPath` bilan", () => {
    expect(clientsRoutes.map((r) => r.path)).toEqual([
      'clients',
      'clients/trash',
      'clients/:id/:tab?',
    ]);
    expect(handle('clients')?.nav).toMatchObject({ group: 'main', order: 90 });
    expect(handle('clients/trash')?.permission).toBe('clients.trash');
    expect(handle('clients/:id/:tab?')?.listPath).toBe('/clients');
  });
});
