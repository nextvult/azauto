import { act, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { API, delay, http, HttpResponse } from '@/test';
import { makeCard } from './testing/factories';
import { nameInput, renderCard } from './testing/render';
import { registerClientCardSlot } from './slotRegistry';

/**
 * Silliqlik: karta kutilayotganda markaziy spinner yo'q — `.client-card` skeleti va O'NG TOMONDAGI
 * haqiqiy chat sloti (u karta javobini kutmay o'z so'rovlarini parallel boshlaydi).
 */
describe('Mijoz kartasi — yuklanish skeleti', () => {
  it("karta kelguncha skelet + chat sloti (clientId bilan); kelgach mazmun, chat o'z joyida", async () => {
    const card = makeCard();
    const off = registerClientCardSlot('chat', ({ clientId }) => <p>chat:{clientId}</p>);
    renderCard({
      store: { card },
      handlers: [
        http.get(`${API}/clients/:id`, async () => {
          await delay(80);
          return HttpResponse.json(card);
        }),
      ],
    });
    expect(await screen.findByRole('status', { name: 'Karta yuklanmoqda…' })).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByText(`chat:${card.id}`)).toBeInTheDocument();
    await nameInput();
    expect(screen.queryByRole('status', { name: 'Karta yuklanmoqda…' })).not.toBeInTheDocument();
    expect(screen.getByText(`chat:${card.id}`)).toBeInTheDocument();
    act(() => off());
  });
});
