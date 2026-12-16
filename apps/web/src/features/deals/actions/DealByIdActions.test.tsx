import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { API, apiError, http, HttpResponse, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { makeDeal } from '../testing/factories';
import { mockDealAction } from '../testing/handlers';
import { DealQuickActions, MarkLostButton } from './DealByIdActions';

function mockDeal(deal: ReturnType<typeof makeDeal> | Response) {
  server.use(
    http.get(`${API}/deals/:id`, () => (deal instanceof Response ? deal : HttpResponse.json(deal))),
  );
}

describe('Doskadan tashqaridagi yopish amallari (vazifa, chat)', () => {
  it("«❌ Sotilmadi»: murojaat olinadi, yo'qotish oynasi `version` bilan yuboradi", async () => {
    const deal = makeDeal({ version: 7 });
    mockDeal(deal);
    const lose = mockDealAction('post', 'lose', (_b, id) =>
      HttpResponse.json(makeDeal({ id, status: 'LOST' })),
    );
    const { user } = renderWithProviders(<MarkLostButton dealId={deal.id} clientName="Ali" />);
    await user.click(screen.getByRole('button', { name: '❌ Sotilmadi' }));
    const dialog = await screen.findByRole('dialog', { name: 'Olmadi: Ali' });
    await user.click(within(dialog).getByRole('radio', { name: 'Boshqa sabab' }));
    await user.type(within(dialog).getByLabelText(/Izoh/), 'Javob bermadi');
    await user.click(within(dialog).getByRole('button', { name: 'Murojaatni yopish' }));
    await waitFor(() => expect(lose).toHaveLength(1));
    expect(lose[0]!.body).toMatchObject({ reasonCode: 'OTHER', version: 7 });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('murojaat topilmasa — xato xabari, oyna ochilmaydi', async () => {
    mockDeal(apiError(404, 'DEAL_NOT_FOUND'));
    const { user } = renderWithProviders(<MarkLostButton dealId="x" clientName="Ali" />);
    await user.click(screen.getByRole('button', { name: '❌ Sotilmadi' }));
    expect(await screen.findByText('Murojaat topilmadi.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('chat sarlavhasi: «Murojaat» menyusidan «Sotildi» oynasi', async () => {
    const deal = makeDeal({ version: 2 });
    mockDeal(deal);
    const win = mockDealAction('post', 'win', (_b, id) =>
      HttpResponse.json(makeDeal({ id, status: 'WON' })),
    );
    const { user } = renderWithProviders(<DealQuickActions dealId={deal.id} clientName="Vali" />);
    await user.click(screen.getByRole('button', { name: 'Vali: murojaat amallari' }));
    await user.click(screen.getByRole('menuitem', { name: 'Sotildi deb belgilash' }));
    const dialog = await screen.findByRole('dialog', { name: 'Sotildi: Vali' });
    await user.click(within(dialog).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() => expect(win).toHaveLength(1));
    expect(win[0]!.body).toMatchObject({ version: 2 });
  });
});
