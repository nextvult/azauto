/**
 * Kirish imkoniyati (F.15, B5): asosiy sahifalar haqiqiy ilova jadvalida (Shell, menyu, guard'lar)
 * `axe-core` bilan tekshiriladi — `critical`/`serious` buzilish bo'lmasligi kerak.
 * Kontrast (`color-contrast`) jsdom'da hisoblanmaydi: u brauzerda ikki temada tekshirilgan (B5 hisobot).
 */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FEATURE_WIRING } from '@/app/featureWiring';
import { makeCard } from '@/features/clients/card/testing/factories';
import { createCardHandlers, createCardStore } from '@/features/clients/card/testing/handlers';
import { CLIENT_ID, makeDetail, setupChat } from '@/features/conversations/chat/testing/fixtures';
import { makeConversation } from '@/features/conversations/testing/factories';
import {
  conversationCountsHandler,
  conversationsListHandler,
} from '@/features/conversations/testing/handlers';
import { makeBoard, makeDealCard, makeStageColumn } from '@/features/deals/testing/factories';
import { mockBoard, setupStages } from '@/features/deals/testing/handlers';
import { API, http, HttpResponse, makeAdmin, server } from '@/test';
import { findA11yViolations, formatA11y } from '@/test/axe';
import { setViewportWidth } from '@/test/polyfills';
import { renderApp } from '@/test/renderWithProviders';

let offs: Array<() => void> = [];
async function wireFeatures(): Promise<void> {
  offs = await Promise.all(FEATURE_WIRING.map((load) => load()));
}
afterEach(() => {
  for (const off of offs.splice(0)) off();
});

async function expectAccessible(): Promise<void> {
  const violations = await findA11yViolations();
  expect(violations, formatA11y(violations)).toEqual([]);
}

const heading = (name: string) => screen.findByRole('heading', { level: 1, name });

describe('Kirish imkoniyati (axe): asosiy sahifalar', () => {
  it('/login', async () => {
    renderApp({ route: '/login', user: null });
    await screen.findByRole('button', { name: 'Kirish' });
    await expectAccessible();
  });

  it('/ — ish stoli', async () => {
    renderApp({ route: '/', user: makeAdmin() });
    await heading('Ish stoli');
    await screen.findByText('Bugun');
    await expectAccessible();
  });

  it('/deals — doska', async () => {
    await wireFeatures();
    const [stage] = setupStages(['Yangi']);
    mockBoard(
      makeBoard([makeStageColumn(stage!.id, [makeDealCard({ clientName: 'Ali Valiyev' })])]),
    );
    renderApp({ route: '/deals', user: makeAdmin() });
    const column = await screen.findByRole('region', { name: 'Yangi' });
    await within(column).findByRole('link', { name: 'Ali Valiyev' });
    await expectAccessible();
  });

  it('/inbox/:id — ochiq suhbat', async () => {
    await wireFeatures();
    server.use(
      conversationsListHandler([[makeConversation({ clientId: CLIENT_ID, name: 'Ali Valiyev' })]])
        .handler,
      conversationCountsHandler().handler,
    );
    setupChat({ detail: makeDetail() });
    renderApp({ route: `/inbox/${CLIENT_ID}`, user: makeAdmin() });
    await heading('Suhbatlar');
    await screen.findByTitle('Mijoz kartasi');
    await expectAccessible();
  });

  it('/clients/:id — mijoz kartasi', async () => {
    await wireFeatures();
    const store = createCardStore({ card: makeCard({ id: CLIENT_ID, name: 'Ali Valiyev' }) });
    server.use(
      ...createCardHandlers(store),
      http.get(`${API}/clients/:id/tasks`, () =>
        HttpResponse.json({ primaryTask: null, open: [], recentDone: [] }),
      ),
    );
    setupChat({ detail: makeDetail() });
    renderApp({ route: `/clients/${CLIENT_ID}`, user: makeAdmin() });
    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'Mijoz vazifalari' })).toBeVisible(),
    );
    await expectAccessible();
  });

  it('/settings/pipeline — sozlamalar', async () => {
    renderApp({ route: '/settings/pipeline', user: makeAdmin() });
    await screen.findByRole('navigation', { name: "Sozlamalar bo'limlari" });
    await expectAccessible();
  });

  it('telefon: pastki tab panel va ochiq «Yana» varag‘i', async () => {
    setViewportWidth(390);
    const { user } = renderApp({ route: '/', user: makeAdmin() });
    await heading('Ish stoli');
    const more = await screen.findByRole('button', { name: 'Yana' });
    await expectAccessible();
    await user.click(more);
    await screen.findByRole('dialog', { name: 'Yana' });
    await expectAccessible();
  });
});
