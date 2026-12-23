import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { API, apiErrorOf, http, HttpResponse, makeCompanySettings, makeUser, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { ShopAccountPanel } from './ShopAccountPanel';

const CLIENT = '00000000-0000-4000-9000-000000000001';
const user = makeUser({ permissions: ['shop.manage'], segment: 'WHOLESALE' });

function shopOn() {
  server.use(
    http.get(`${API}/settings/public`, () =>
      HttpResponse.json(makeCompanySettings({ 'shop.enabled': true })),
    ),
  );
}

describe('ShopAccountPanel (8.3.1)', () => {
  it("hisob yo'q (404) — yaratishda parol majburiy, PUT yuboriladi", async () => {
    shopOn();
    const puts: unknown[] = [];
    server.use(
      http.get(`${API}/clients/:id/shop-account`, () => apiErrorOf('NOT_FOUND')),
      http.put(`${API}/clients/:id/shop-account`, async ({ request }) => {
        puts.push(await request.json());
        return HttpResponse.json({ login: 'dokon1', isBlocked: false, lastLoginAt: null });
      }),
    );
    const view = renderWithProviders(<ShopAccountPanel clientId={CLIENT} segment="WHOLESALE" />, {
      user,
      segment: 'WHOLESALE',
    });
    await view.user.type(await screen.findByLabelText('Login'), 'dokon1');
    await view.user.click(screen.getByRole('button', { name: 'Hisob yaratish' }));
    expect(await screen.findByText('Kamida 8 belgi')).toBeInTheDocument();
    expect(puts).toHaveLength(0);
    await view.user.type(screen.getByLabelText('Parol'), 'parol12345');
    await view.user.click(screen.getByRole('button', { name: 'Hisob yaratish' }));
    await waitFor(() => expect(puts).toEqual([{ login: 'dokon1', password: 'parol12345' }]));
  });

  it('SHOP_LOGIN_TAKEN — login maydonida xato', async () => {
    shopOn();
    server.use(
      http.get(`${API}/clients/:id/shop-account`, () =>
        HttpResponse.json({ login: 'eski', isBlocked: false, lastLoginAt: null }),
      ),
      http.put(`${API}/clients/:id/shop-account`, () => apiErrorOf('SHOP_LOGIN_TAKEN')),
    );
    const view = renderWithProviders(<ShopAccountPanel clientId={CLIENT} segment="WHOLESALE" />, {
      user,
      segment: 'WHOLESALE',
    });
    const login = await screen.findByLabelText('Login');
    await view.user.clear(login);
    await view.user.type(login, 'band');
    await view.user.click(screen.getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText('Bu login band')).toBeInTheDocument();
  });

  it("dona mijoz yoki ruxsat yo'q — hech narsa", async () => {
    shopOn();
    const { container } = renderWithProviders(
      <ShopAccountPanel clientId={CLIENT} segment="RETAIL" />,
      { user },
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(container.querySelector('form')).toBeNull();
  });
});
