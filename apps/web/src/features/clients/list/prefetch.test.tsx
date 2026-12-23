import { screen, waitFor } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeAdmin, makeUser, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { makeClientCounts, makeClientListItem } from '../testing/factories';
import {
  clientCountsHandler,
  clientsListHandler,
  usersHandler,
  type RequestLog,
} from '../testing/handlers';
import ClientsPage from './ClientsPage';
import { prefetchClientsList } from './queries';

const clientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get: () => 800,
  });
});
afterAll(() => {
  if (clientHeight) Object.defineProperty(HTMLElement.prototype, 'clientHeight', clientHeight);
});

function handlers() {
  const list: RequestLog = [];
  server.use(
    clientsListHandler([makeClientListItem({ name: 'Ali Valiyev' })], list),
    clientCountsHandler(makeClientCounts({ ALL: 1 })),
    usersHandler([]),
  );
  return list;
}

/** Oldindan yuklash sahifa ishlatadigan AYNAN o'sha kalitga yozadi — ikkinchi so'rov yo'q. */
describe('prefetchClientsList', () => {
  it.each([
    ['operator', makeUser],
    ['admin', makeAdmin],
  ])('%s: sahifa kaliti bilan bir xil', async (_n, make) => {
    const list = handlers();
    const { queryClient } = renderWithProviders(<ClientsPage />, {
      route: '/clients',
      user: make(),
    });
    expect(await screen.findByRole('link', { name: 'Ali Valiyev' })).toBeInTheDocument();
    expect(list).toHaveLength(1);
    await prefetchClientsList(queryClient);
    expect(list).toHaveLength(1);
    const lists = queryClient
      .getQueryCache()
      .findAll({ queryKey: ['clients'] })
      .filter((q) => q.queryKey.includes('list'));
    expect(lists).toHaveLength(1);
  });

  it("sahifadan oldin chaqirilsa sahifa keshdan oladi (bitta so'rov)", async () => {
    const list = handlers();
    const view = renderWithProviders(<div />, { route: '/x', user: makeUser() });
    await prefetchClientsList(view.queryClient);
    expect(list).toHaveLength(1);
    view.unmount();
    renderWithProviders(<ClientsPage />, {
      route: '/clients',
      user: makeUser(),
      queryClient: view.queryClient,
    });
    expect(await screen.findByRole('link', { name: 'Ali Valiyev' })).toBeInTheDocument();
    await waitFor(() => expect(list).toHaveLength(1));
  });
});
