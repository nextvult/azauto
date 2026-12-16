import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeAdmin, makeUser, server } from '@/test';
import { renderRoutes } from '@/test/renderWithProviders';
import { resetConversationsState } from '../testing/reset';
import { makeConversation } from '../testing/factories';
import {
  conversationCountsHandler,
  conversationsListHandler,
  mockVirtualViewport,
} from '../testing/handlers';
import ConversationsPage from './ConversationsPage';
import { prefetchInbox } from './queries';

const TREE = [{ path: 'inbox', element: <ConversationsPage /> }];

let restoreViewport: () => void;
beforeEach(() => {
  restoreViewport = mockVirtualViewport();
});
afterEach(() => {
  resetConversationsState();
  restoreViewport();
});

function handlers() {
  const list = conversationsListHandler([[makeConversation({ name: 'Sardor' })]]);
  server.use(list.handler, conversationCountsHandler().handler);
  return list.seen;
}

/** Oldindan yuklash sahifa ishlatadigan AYNAN o'sha kalitga yozadi — ikkinchi so'rov yo'q. */
describe('prefetchInbox', () => {
  it.each([
    ['operator', makeUser],
    ['admin', makeAdmin],
  ])('%s: sahifa kaliti bilan bir xil', async (_n, make) => {
    const seen = handlers();
    const { queryClient } = renderRoutes(TREE, { route: '/inbox', user: make() });
    await waitFor(() => expect(seen).toHaveLength(1));
    await screen.findAllByRole('listitem');
    await prefetchInbox(queryClient);
    expect(seen).toHaveLength(1);
    const lists = queryClient
      .getQueryCache()
      .findAll({ queryKey: ['conversations'] })
      .filter((q) => q.queryKey.includes('list'));
    expect(lists).toHaveLength(1);
  });
});
