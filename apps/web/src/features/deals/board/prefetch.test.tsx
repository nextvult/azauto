import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeAdmin, makeUser } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { makeBoard, makeDealCard, makeStageColumn } from '../testing/factories';
import { mockBoard, setupStages } from '../testing/handlers';
import BoardPage from './BoardPage';
import { prefetchDealsBoard } from './queries';

/**
 * Oldindan yuklash (menyu hover) sahifa ishlatadigan AYNAN o'sha kalitga yozishi shart: aks holda
 * sahifa ochilganda ikkinchi so'rov ketadi. Sahifa yuklangach `prefetchDealsBoard` yangi so'rov
 * yubormaydi va keshda bitta doska yozuvi qoladi.
 */
describe('prefetchDealsBoard', () => {
  it.each([
    ['operator', makeUser],
    ['admin', makeAdmin],
  ])('%s: sahifa kaliti bilan bir xil — qo‘shimcha so‘rov yo‘q', async (_n, make) => {
    const [s1] = setupStages(['Yangi']);
    const seen = mockBoard(
      makeBoard([makeStageColumn(s1!.id, [makeDealCard({ clientName: 'Ali' })])]),
    );
    const { queryClient } = renderWithProviders(<BoardPage />, {
      route: '/deals',
      path: '/deals',
      user: make(),
    });
    expect(await screen.findByRole('link', { name: 'Ali' })).toBeInTheDocument();
    expect(seen).toHaveLength(1);

    await prefetchDealsBoard(queryClient);
    expect(seen).toHaveLength(1);
    const boards = queryClient
      .getQueryCache()
      .findAll({ queryKey: ['deals'] })
      .filter((q) => q.queryKey.includes('board'));
    expect(boards).toHaveLength(1);
  });

  it("sahifadan oldin chaqirilsa sahifa keshdan oladi (bitta so'rov)", async () => {
    const [s1] = setupStages(['Yangi']);
    const seen = mockBoard(
      makeBoard([makeStageColumn(s1!.id, [makeDealCard({ clientName: 'Vali' })])]),
    );
    const view = renderWithProviders(<div />, { route: '/x', path: '/x', user: makeUser() });
    await prefetchDealsBoard(view.queryClient);
    expect(seen).toHaveLength(1);
    view.unmount();
    renderWithProviders(<BoardPage />, {
      route: '/deals',
      path: '/deals',
      user: makeUser(),
      queryClient: view.queryClient,
    });
    expect(await screen.findByRole('link', { name: 'Vali' })).toBeInTheDocument();
    await waitFor(() => expect(seen).toHaveLength(1));
  });
});
