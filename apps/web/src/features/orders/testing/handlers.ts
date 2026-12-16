// Buyurtmalar testlari uchun MSW handlerlari: yangi buyurtma oynasidagi haqiqiy mijoz qidiruvi.
import { HttpResponse, http } from 'msw';
import type { ClientDetail, ClientOption } from '../api';

const API = '/api/v1';

export const TEST_CLIENT: ClientOption = {
  id: '0b7c4a8e-1111-4c2a-9d1e-000000000001',
  number: 4821,
  name: 'Sinov Mijoz',
  primaryPhone: '+998901234567',
  ownerName: 'Sinov Operator',
  channel: 'INSTAGRAM',
};

export const NO_PHONE_CLIENT: ClientOption = {
  ...TEST_CLIENT,
  id: '0b7c4a8e-1111-4c2a-9d1e-000000000002',
  number: 4822,
  name: 'Sinov Telefonsiz',
  primaryPhone: null,
};

export function orderClientHandlers(log?: URL[]) {
  const detail: ClientDetail = {
    id: TEST_CLIENT.id,
    number: TEST_CLIENT.number,
    name: TEST_CLIENT.name,
    phones: [{ e164: TEST_CLIENT.primaryPhone ?? '', isPrimary: true }],
    vehicles: [{ id: 'v1', model: 'Cobalt', year: 2020 }],
    owner: { id: 'u1', name: 'Sinov Operator' },
    wholesaleProfile: null,
  };
  return [
    http.get(`${API}/clients`, ({ request }) => {
      const url = new URL(request.url);
      log?.push(url);
      return HttpResponse.json({ items: [TEST_CLIENT, NO_PHONE_CLIENT], nextCursor: null });
    }),
    http.get(`${API}/clients/:id`, () => HttpResponse.json(detail)),
  ];
}
