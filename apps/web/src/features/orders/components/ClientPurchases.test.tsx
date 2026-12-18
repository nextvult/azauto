import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { http, HttpResponse, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import type { ClientPurchases as Purchases } from '../types';
import { ClientPurchases } from './ClientPurchases';

const API = '/api/v1';
const ORDER_ID = '0b7c4a8e-1111-4c2a-9d1e-0000000000aa';

const page = (over: Partial<Purchases> = {}): Purchases => ({
  summary: {
    count: 1,
    sumUzs: '450000.00',
    lastPurchaseAt: '2026-12-10T08:00:00.000Z',
    debtUzs: '0.00',
  },
  orders: {
    items: [
      {
        id: ORDER_ID,
        number: 1201,
        label: 'Z1201',
        status: 'DELIVERED',
        kind: 'STANDARD',
        segment: 'RETAIL',
        createdAt: '2026-12-10T07:00:00.000Z',
        deliveredAt: '2026-12-10T08:00:00.000Z',
        itemsSummary: 'Kolodka × 2',
        totalUzs: '450000.00',
        acceptedUzs: '450000.00',
      },
    ],
    nextCursor: null,
  },
  quotes: [],
  ...over,
});

describe('ClientPurchases (GET /clients/:id/purchases, 4.16.1)', () => {
  it("xulosa, buyurtma qatori (raqam → /orders havolasi), takliflar; nasiya bo'lsa ko'rinadi", async () => {
    let url: URL | null = null;
    server.use(
      http.get(`${API}/clients/:id/purchases`, ({ request }) => {
        url = new URL(request.url);
        return HttpResponse.json(
          page({
            summary: { count: 1, sumUzs: '450000.00', lastPurchaseAt: null, debtUzs: '120000.00' },
            quotes: [
              {
                id: 'q1',
                totalUzs: '90000.00',
                createdAt: '2026-12-11T07:00:00.000Z',
                createdById: 'u1',
                lastOrderId: null,
                itemsCount: 3,
              },
            ],
          }),
        );
      }),
    );
    renderWithProviders(<ClientPurchases clientId="c1" />);
    expect(await screen.findByRole('link', { name: 'Z1201' })).toHaveAttribute('href', '/orders');
    expect(url!.pathname).toBe('/api/v1/clients/c1/purchases');
    expect(screen.getByText('Kolodka × 2')).toBeInTheDocument();
    expect(screen.getByText('Berildi')).toBeInTheDocument();
    expect(screen.getByText('Nasiya (qarz)')).toBeInTheDocument();
    expect(screen.getByText('120 000')).toBeInTheDocument();
    expect(screen.getByText('3 ta tovar')).toBeInTheDocument();
  });

  it("buyurtma yo'q — bo'sh holat, nasiya ko'rsatilmaydi", async () => {
    server.use(
      http.get(`${API}/clients/:id/purchases`, () =>
        HttpResponse.json(
          page({
            summary: { count: 0, sumUzs: '0.00', lastPurchaseAt: null, debtUzs: '0.00' },
            orders: { items: [], nextCursor: null },
          }),
        ),
      ),
    );
    renderWithProviders(<ClientPurchases clientId="c1" />);
    expect(await screen.findByText("Hali buyurtma yo'q")).toBeInTheDocument();
    expect(screen.queryByText('Nasiya (qarz)')).not.toBeInTheDocument();
  });
});
