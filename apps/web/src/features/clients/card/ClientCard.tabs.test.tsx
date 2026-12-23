import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { makeCustomField } from '@/test';
import { makeCard } from './testing/factories';
import { nameInput, renderCard } from './testing/render';

/** Kartaning ichki sahifalari URL'da (`/clients/:id/:tab?`): F5, «orqaga», parametrlar saqlanadi. */
describe('Karta tablari — ichki sahifalar', () => {
  it("URL bo'lagi tabni ochadi; `?open=chat` tab almashganda qoladi", async () => {
    const card = makeCard();
    const { user, router } = renderCard({
      store: { card },
      route: `/clients/${card.id}/purchases?open=chat`,
    });
    const purchases = await screen.findByRole('tab', { name: /Xaridlar/ }, { timeout: 3000 });
    expect(purchases).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('tab', { name: /Avtomobil/ }));
    expect(router.state.location.pathname).toBe(`/clients/${card.id}/cars`);
    expect(router.state.location.search).toBe('?open=chat');
    await user.click(screen.getByRole('tab', { name: 'Mijoz' }));
    expect(router.state.location.pathname).toBe(`/clients/${card.id}`);
  });

  it('tab almashganda forma qayta yaratilmaydi; «orqaga» oldingi tabga qaytaradi', async () => {
    const card = makeCard();
    const { user, router } = renderCard({ store: { card } });
    const input = await nameInput();
    await user.clear(input);
    await user.type(input, 'Yangi ism');
    await user.click(screen.getByRole('tab', { name: /Shikoyatlar/ }));
    expect(router.state.location.pathname).toBe(`/clients/${card.id}/complaints`);
    await router.navigate(-1);
    await waitFor(() => expect(router.state.location.pathname).toBe(`/clients/${card.id}`));
    expect(await nameInput()).toHaveValue('Yangi ism');
  });

  it("noma'lum yoki bu mijozda yo'q tab — asosiyga (replace)", async () => {
    const card = makeCard({ segment: 'RETAIL' });
    const { router } = renderCard({ store: { card }, route: `/clients/${card.id}/nimadir` });
    await nameInput();
    expect(router.state.location.pathname).toBe(`/clients/${card.id}`);
    await router.navigate(`/clients/${card.id}/shop`);
    await waitFor(() => expect(router.state.location.pathname).toBe(`/clients/${card.id}`));
  });

  it("kompaniya maydonlari «Qo'shimcha» tabida; maydon yo'q bo'lsa tab ham yo'q", async () => {
    const def = makeCustomField({ name: 'Izoh', type: 'TEXT' });
    const { user, router, unmount } = renderCard({ defs: [def] });
    await nameInput();
    expect(screen.queryByLabelText('Izoh')).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: "Qo'shimcha" }));
    expect(router.state.location.pathname).toMatch(/\/extra$/);
    expect(await screen.findByLabelText('Izoh')).toBeInTheDocument();
    unmount();
    renderCard();
    await nameInput();
    expect(screen.queryByRole('tab', { name: "Qo'shimcha" })).not.toBeInTheDocument();
  });
});
