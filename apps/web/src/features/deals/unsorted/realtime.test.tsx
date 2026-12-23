import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { uuid } from '@/lib/uuid';
import { server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { makeUnsortedCard } from './testing/factories';
import { unsortedListHandler } from './testing/handlers';
import { registerUnsortedRealtime } from './realtime';
import UnsortedPage from './pages/UnsortedPage';
import type { DealCard } from './types';

const ROUTE = '/deals/unsorted';
let off: () => void;

beforeEach(() => {
  off = registerUnsortedRealtime();
});
afterEach(() => off());

function setup(cards: DealCard[]) {
  let current = cards;
  const list = unsortedListHandler(() => current);
  server.use(list.handler);
  const view = renderWithProviders(<UnsortedPage />, { route: ROUTE, path: ROUTE });
  return { ...view, seen: list.seen, setCards: (next: DealCard[]) => (current = next) };
}

describe('registerUnsortedRealtime (F.6.2)', () => {
  it("deal.created: yangi murojaat kelsa ro'yxat qayta olinadi, ketma-ket hodisalar bitta so'rov (coalesce)", async () => {
    const a = makeUnsortedCard({ clientName: 'Eski mijoz' });
    const fresh = makeUnsortedCard({ clientName: 'Yangi kelgan' });
    const { socket, seen, setCards } = setup([a]);
    await screen.findByText('Eski mijoz');
    const before = seen.length;

    setCards([a, fresh]);
    for (let i = 0; i < 3; i++) {
      socket.serverEmit('deal.created', {
        dealId: fresh.dealId,
        clientId: fresh.clientId,
        status: 'UNSORTED',
        segment: 'RETAIL',
      });
    }
    expect(await screen.findByText('Yangi kelgan')).toBeInTheDocument();
    expect(seen.length - before).toBe(1);
  });

  it("deal.created: navbatga tushmaydigan (OPEN) murojaat ro'yxatni yangilamaydi", async () => {
    const { socket, seen } = setup([makeUnsortedCard({ clientName: 'Bitta' })]);
    await screen.findByText('Bitta');
    const before = seen.length;
    socket.serverEmit('deal.created', {
      dealId: uuid(),
      clientId: uuid(),
      status: 'OPEN',
      segment: 'RETAIL',
    });
    await new Promise((r) => setTimeout(r, 450));
    expect(seen.length).toBe(before);
  });

  it("deal.accepted: boshqa xodim olsa qator darhol yo'qoladi (qayta so'rovsiz)", async () => {
    const a = makeUnsortedCard({ clientName: 'Olinadigan' });
    const b = makeUnsortedCard({ clientName: 'Qoladigan' });
    const { socket, seen } = setup([a, b]);
    await screen.findByText('Olinadigan');
    const before = seen.length;

    socket.serverEmit('deal.accepted', {
      dealId: a.dealId,
      clientId: a.clientId,
      userId: uuid(),
      segment: 'RETAIL',
    });
    await waitFor(() => expect(screen.queryByText('Olinadigan')).not.toBeInTheDocument());
    expect(screen.getByText('Qoladigan')).toBeInTheDocument();
    expect(seen.length).toBe(before);
  });

  it("client.assigned va deal.closed: ro'yxat serverdan qayta olinadi", async () => {
    const a = makeUnsortedCard({ clientName: 'Biriktiriladigan' });
    const b = makeUnsortedCard({ clientName: 'Yopiladigan' });
    const { socket, setCards } = setup([a, b]);
    await screen.findByText('Biriktiriladigan');

    setCards([b]);
    socket.serverEmit('client.assigned', {
      clientIds: [a.clientId],
      from: null,
      to: uuid(),
      via: 'MANUAL',
      segment: 'RETAIL',
    });
    await waitFor(() => expect(screen.queryByText('Biriktiriladigan')).not.toBeInTheDocument());

    setCards([]);
    socket.serverEmit('deal.closed', {
      dealId: b.dealId,
      clientId: b.clientId,
      status: 'SPAM',
      segment: 'RETAIL',
    });
    expect(await screen.findByText("Yangi murojaat yo'q")).toBeInTheDocument();
  });

  it.each([
    ['deal.reopened', { dealId: 'd', clientId: 'c', segment: 'RETAIL' }],
    ['form.submitted', { clientId: 'c', dealId: 'd', segment: 'RETAIL' }],
    ['client.trashed', { clientIds: ['c'], segment: 'RETAIL' }],
    ['client.restored', { clientIds: ['c'], segment: 'RETAIL' }],
    ['client.merged', { primaryId: 'a', secondaryId: 'b' }],
    ['client.segment_moved', { clientId: 'c', from: 'RETAIL', to: 'WHOLESALE', ownerId: null }],
  ] as const)("%s: ro'yxat qayta olinadi", async (event, payload) => {
    const { socket, seen } = setup([makeUnsortedCard({ clientName: 'Mijoz Z' })]);
    await screen.findByText('Mijoz Z');
    const before = seen.length;
    socket.serverEmit(event, payload);
    await waitFor(() => expect(seen.length).toBe(before + 1));
  });

  it("qaytgan funksiya hodisa tinglovchilarini o'chiradi", async () => {
    const a = makeUnsortedCard({ clientName: 'Qoladi' });
    const { socket } = setup([a]);
    await screen.findByText('Qoladi');
    off();
    socket.serverEmit('deal.accepted', {
      dealId: a.dealId,
      clientId: a.clientId,
      userId: uuid(),
      segment: 'RETAIL',
    });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByText('Qoladi')).toBeInTheDocument();
  });
});
