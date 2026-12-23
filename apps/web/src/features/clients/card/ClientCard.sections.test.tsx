import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { API, apiError, delay, http, makeCompanySettings, makeCustomField, server } from '@/test';
import {
  makeCard,
  makeCardDeal,
  makeClientEvent,
  makeComplaint,
  makeProductRequest,
  makeVehicle,
} from './testing/factories';
import { nameInput, renderCard } from './testing/render';

const vehicleTypes = makeCompanySettings()['vehicles.types'] ?? [];

describe('Manba 6.4 «Avtomobil» tab (F.8.3, F.11.1)', () => {
  it("1.4.4: mashina qo'shish — oyna, shared sxema, POST /clients/:id/vehicles", async () => {
    const { store, user } = renderCard({
      store: {
        models: [
          {
            id: 'm1',
            make: 'Chevrolet',
            model: 'Gentra',
            name: 'Chevrolet Gentra',
            imageUrl: null,
          },
        ],
      },
    });
    await nameInput();
    await user.click(screen.getByRole('tab', { name: /Avtomobil/ }));
    expect(screen.getByText("Avtomobil qo'shilmagan")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: "+ Avtomobil qo'shish" }));
    const dialog = screen.getByRole('dialog');
    // Model majburiy.
    await user.click(within(dialog).getByRole('button', { name: "Qo'shish" }));
    expect(within(dialog).getByText('Majburiy maydon')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Model/), 'Gen');
    await user.click(await within(dialog).findByRole('button', { name: 'Chevrolet Gentra' }));
    await user.type(within(dialog).getByLabelText('Yil'), '2019');
    await user.type(within(dialog).getByLabelText('Davlat raqami'), '01A123BC');
    await user.click(within(dialog).getByRole('button', { name: "Qo'shish" }));
    await waitFor(() =>
      expect(store.calls.find((c) => c.path.endsWith('/vehicles'))?.body).toEqual({
        model: 'Chevrolet Gentra',
        year: 2019,
        plateNumber: '01A123BC',
      }),
    );
    expect(
      await screen.findByRole('region', { name: 'Chevrolet Gentra · 2019' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("1.4.4: noto'g'ri yil — oynada xato, so'rov ketmaydi", async () => {
    const { store, user } = renderCard();
    await nameInput();
    await user.click(screen.getByRole('tab', { name: /Avtomobil/ }));
    await user.click(screen.getByRole('button', { name: "+ Avtomobil qo'shish" }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Model/), 'Nexia');
    await user.type(within(dialog).getByLabelText('Yil'), '1800');
    await user.click(within(dialog).getByRole('button', { name: "Qo'shish" }));
    expect(within(dialog).getByText("Yil noto'g'ri")).toBeInTheDocument();
    expect(store.calls.some((c) => c.path.endsWith('/vehicles'))).toBe(false);
  });

  it('F.11.1: mashina maydoni avtosaqlanadi (PATCH /vehicles/:id), tur — darhol', async () => {
    const card = makeCard();
    const v = makeVehicle({ clientId: card.id, model: 'Cobalt', year: 2020 });
    card.vehicles = [v];
    const { store, user } = renderCard({ store: { card } });
    await nameInput();
    await user.click(screen.getByRole('tab', { name: /Avtomobil/ }));
    const row = screen.getByRole('region', { name: 'Cobalt · 2020' });
    await user.type(within(row).getByLabelText('Probeg, km'), '120000');
    await waitFor(
      () =>
        expect(store.calls.find((c) => c.path === `/vehicles/${v.id}`)?.body).toEqual({
          mileageKm: 120000,
        }),
      { timeout: 2000 },
    );
    const typeCode = vehicleTypes[0]?.code ?? '';
    await user.selectOptions(within(row).getByLabelText('Turi'), typeCode);
    await waitFor(() =>
      expect(store.calls.filter((c) => c.path === `/vehicles/${v.id}`).at(-1)?.body).toEqual({
        vehicleTypeCode: typeCode,
      }),
    );
  });

  it("1.4.4: mashinani o'chirish — tasdiq oynasi, DELETE /vehicles/:id", async () => {
    const card = makeCard();
    const v = makeVehicle({ clientId: card.id, model: 'Spark', year: null });
    card.vehicles = [v];
    const { store, user } = renderCard({ store: { card } });
    await nameInput();
    await user.click(screen.getByRole('tab', { name: /Avtomobil/ }));
    await user.click(screen.getByRole('button', { name: "O'chirish" }));
    const dialog = screen.getByRole('dialog', { name: "Avtomobilni o'chirish" });
    expect(within(dialog).getByText("«Spark» o'chirilsinmi?")).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: "O'chirish" }));
    await waitFor(() => expect(store.calls.some((c) => c.method === 'DELETE')).toBe(true));
    expect(await screen.findByText("Avtomobil qo'shilmagan")).toBeInTheDocument();
  });

  it('1.7.6: murojaat uchun mashina tanlash (optimistic) — PATCH /deals/:id', async () => {
    const card = makeCard();
    const v = makeVehicle({ clientId: card.id, model: 'Malibu', year: 2022 });
    card.vehicles = [v];
    card.activeDeal = makeCardDeal({ clientId: card.id, number: 12 });
    const { store, user } = renderCard({ store: { card } });
    await nameInput();
    await user.click(screen.getByRole('tab', { name: /Avtomobil/ }));
    await user.selectOptions(screen.getByLabelText('M12 murojaati uchun mashina'), v.id);
    expect(screen.getByLabelText('M12 murojaati uchun mashina')).toHaveValue(v.id);
    await waitFor(() =>
      expect(store.calls.find((c) => c.path === `/deals/${card.activeDeal?.id}`)?.body).toEqual({
        vehicleId: v.id,
        version: 0,
      }),
    );
  });
});

describe("1.12 shikoyat va tovar so'rovlari (F.8.3)", () => {
  it("1.12.1: shikoyat qo'shish va yopish — «Boshqa» da izoh majburiy", async () => {
    const card = makeCard({ counts: { purchases: 0, openComplaints: 0, pendingRequests: 0 } });
    const { store, user } = renderCard({ store: { card } });
    await nameInput();
    await user.click(screen.getByRole('tab', { name: /Shikoyatlar/ }));
    expect(await screen.findByText("Shikoyat yo'q")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '+ Shikoyat' }));
    let dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Saqlash' }));
    expect(within(dialog).getByText('Majburiy maydon')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Shikoyat matni/), 'Chiroq ishlamadi');
    await user.click(within(dialog).getByRole('button', { name: 'Saqlash' }));
    expect(await screen.findByText('Chiroq ishlamadi')).toBeInTheDocument();
    expect(store.calls.find((c) => c.path.endsWith('/complaints'))?.body).toEqual({
      text: 'Chiroq ishlamadi',
    });

    await user.click(screen.getByRole('button', { name: 'Hal qilish' }));
    dialog = screen.getByRole('dialog', { name: 'Shikoyatni yopish' });
    await user.selectOptions(within(dialog).getByLabelText(/Natija/), 'OTHER');
    await user.click(within(dialog).getByRole('button', { name: 'Hal qilish' }));
    expect(within(dialog).getByText('Majburiy maydon')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Izoh/), 'Chegirma berildi');
    await user.click(within(dialog).getByRole('button', { name: 'Hal qilish' }));
    await waitFor(() =>
      expect(store.calls.find((c) => c.path.endsWith('/resolve'))?.body).toEqual({
        resolution: 'OTHER',
        comment: 'Chegirma berildi',
      }),
    );
    expect(await screen.findByText('Hal qilingan')).toBeInTheDocument();
  });

  it("1.12.1: allaqachon yopilgan shikoyat — 409 xato oynada ko'rinadi", async () => {
    const card = makeCard();
    const c = makeComplaint({ clientId: card.id });
    const { user } = renderCard({ store: { card, complaints: [c] } });
    await nameInput();
    server.use(http.post(`${API}/complaints/:id/resolve`, () => apiError(409, 'CONFLICT')));
    await user.click(screen.getByRole('tab', { name: /Shikoyatlar/ }));
    await user.click(await screen.findByRole('button', { name: 'Hal qilish' }));
    const dialog = screen.getByRole('dialog');
    await user.selectOptions(within(dialog).getByLabelText(/Natija/), 'REPLACED');
    await user.click(within(dialog).getByRole('button', { name: 'Hal qilish' }));
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
  });

  it("1.12.2: sarlavhadagi «So'rov» — faol murojaat va mashina bilan bog'lanadi; tabda yopiladi", async () => {
    const card = makeCard();
    const v = makeVehicle({ clientId: card.id, model: 'Lacetti', year: 2015 });
    card.vehicles = [v];
    card.activeDeal = makeCardDeal({ clientId: card.id, vehicleId: v.id });
    const existing = makeProductRequest({ clientId: card.id, text: 'Old bamper' });
    const { store, user } = renderCard({ store: { card, requests: [existing] } });
    await nameInput();
    await user.click(screen.getByRole('button', { name: "So'rov" }));
    const dialog = screen.getByRole('dialog', { name: "Yangi tovar so'rovi" });
    expect(within(dialog).getByLabelText('Mashina')).toHaveValue(v.id);
    await user.type(within(dialog).getByLabelText(/Qaysi tovar kerak/), 'Fara');
    await user.click(within(dialog).getByRole('button', { name: 'Saqlash' }));
    await waitFor(() =>
      expect(store.calls.find((c) => c.path.endsWith('/product-requests'))?.body).toEqual({
        text: 'Fara',
        dealId: card.activeDeal?.id,
        vehicleId: v.id,
      }),
    );

    await user.click(screen.getByRole('tab', { name: /So'rovlar/ }));
    expect(await screen.findByText('Old bamper')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Hal qilish' })[0]!);
    const resolve = screen.getByRole('dialog', { name: "So'rovni yopish" });
    await user.selectOptions(within(resolve).getByLabelText(/Natija/), 'CLIENT_BOUGHT');
    await user.click(within(resolve).getByRole('button', { name: 'Hal qilish' }));
    await waitFor(() =>
      expect(store.calls.find((c) => c.path.startsWith('/product-requests/'))?.body).toEqual({
        resolution: 'CLIENT_BOUGHT',
      }),
    );
  });

  it("1.12: ro'yxat yuklanmasa — xato va «Qayta urinish»", async () => {
    const { user } = renderCard();
    await nameInput();
    server.use(http.get(`${API}/clients/:id/complaints`, () => apiError(500, 'INTERNAL')));
    await user.click(screen.getByRole('tab', { name: /Shikoyatlar/ }));
    expect(await screen.findByRole('button', { name: 'Qayta urinish' })).toBeInTheDocument();
  });
});

describe('1.14.6 tarix — faqat `clients.history` bilan (manba 6.9)', () => {
  it("ruxsat bo'lmasa «Tarix» tabi yo'q va so'rov ketmaydi", async () => {
    const { store } = renderCard();
    await nameInput();
    expect(screen.queryByRole('tab', { name: 'Tarix' })).not.toBeInTheDocument();
    expect(store.calls.some((c) => c.path.includes('/events'))).toBe(false);
  });

  it('ruxsat bilan: xodim ismi, hodisa nomi va «oldin → keyin»; «Yana yuklash» kursor bilan', async () => {
    const staff = { id: '0b8f1c7e-2222-4b3a-8c1d-abcdefabcdef', name: 'Dilnoza' };
    const events = [
      makeClientEvent({
        actorId: staff.id,
        type: 'client.updated',
        data: { changes: { name: { before: 'Ali', after: 'Vali' } } },
      }),
      makeClientEvent({ actorType: 'SYSTEM', type: 'deal.created' }),
      makeClientEvent({ actorType: 'AI', type: 'something.custom' }),
    ];
    const { store, user } = renderCard({
      store: { events, staff: [staff], eventsPage: 2 },
      permissions: ['clients.history', 'users.readBasic'],
    });
    await nameInput();
    await user.click(screen.getByRole('tab', { name: 'Tarix' }));
    expect(await screen.findByText("Ma'lumotlar o'zgartirildi")).toBeInTheDocument();
    expect(await screen.findByText(/Dilnoza/)).toBeInTheDocument();
    expect(screen.getByText(/Ism: Ali →/)).toBeInTheDocument();
    expect(screen.getByText('Murojaat ochildi')).toBeInTheDocument();
    expect(screen.getByText(/Tizim/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    expect(await screen.findByText('something.custom')).toBeInTheDocument();
    expect(store.calls.some((c) => c.path.includes('/events?cursor='))).toBe(true);
  });

  it("qo'shimcha maydon o'zgarishi — maydon nomi bilan, faqat o'zgargan kalit (UUID/JSON emas)", async () => {
    const def = makeCustomField({ name: 'Byudjet', type: 'NUMBER' });
    const other = makeCustomField({ name: 'Izoh', type: 'TEXT' });
    const events = [
      makeClientEvent({
        type: 'client.updated',
        data: {
          changes: {
            customFields: {
              before: { [def.id]: 10, [other.id]: 'bir xil' },
              after: { [def.id]: 20, [other.id]: 'bir xil' },
            },
          },
        },
      }),
    ];
    const { user } = renderCard({
      store: { events },
      defs: [def, other],
      permissions: ['clients.history'],
    });
    await nameInput();
    await user.click(screen.getByRole('tab', { name: 'Tarix' }));
    expect(await screen.findByText('Byudjet: 10 → 20')).toBeInTheDocument();
    expect(screen.queryByText(/Izoh:/)).not.toBeInTheDocument();
    expect(screen.queryByText(new RegExp(def.id))).not.toBeInTheDocument();
  });

  it("til kodi o'rniga nomi ko'rsatiladi (uz → ru emas)", async () => {
    const events = [
      makeClientEvent({
        type: 'client.updated',
        data: { changes: { locale: { before: 'uz', after: 'ru' } } },
      }),
    ];
    const { user } = renderCard({ store: { events }, permissions: ['clients.history'] });
    await nameInput();
    await user.click(screen.getByRole('tab', { name: 'Tarix' }));
    expect(await screen.findByText("Til: O'zbekcha → Ruscha")).toBeInTheDocument();
  });

  it("bo'sh tarix", async () => {
    const { user } = renderCard({ permissions: ['clients.history'] });
    await nameInput();
    await user.click(screen.getByRole('tab', { name: 'Tarix' }));
    expect(await screen.findByText("Tarix bo'sh")).toBeInTheDocument();
  });

  it("F.5.4: 50 dan ortiq yozuv — virtual ro'yxat", async () => {
    const events = Array.from({ length: 60 }, () => makeClientEvent({ type: 'deal.won' }));
    const { user } = renderCard({
      store: { events, eventsPage: 100 },
      permissions: ['clients.history'],
    });
    await nameInput();
    await user.click(screen.getByRole('tab', { name: 'Tarix' }));
    await waitFor(() =>
      expect(document.querySelector('.client-card__history[data-virtual]')).not.toBeNull(),
    );
  });
});

describe('1.14.4 ★ belgisi — optimistic (F.5.5)', () => {
  it('bosilganda darhol belgilanadi, server kechiksa ham', async () => {
    const { store, user } = renderCard();
    await nameInput();
    server.use(
      http.put(`${API}/clients/:id/star`, async () => {
        await delay(200);
        store.card = { ...store.card, starred: true };
        return new Response(null, { status: 204 });
      }),
    );
    const star = screen.getByRole('button', { name: 'Belgilash' });
    expect(star).toHaveAttribute('aria-pressed', 'false');
    await user.click(star);
    expect(screen.getByRole('button', { name: 'Belgini olib tashlash' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('server xatosida qaytariladi va xabar chiqadi', async () => {
    const { user } = renderCard({ store: { card: makeCard({ starred: true }) } });
    await nameInput();
    server.use(http.delete(`${API}/clients/:id/star`, () => apiError(500, 'INTERNAL')));
    await user.click(screen.getByRole('button', { name: 'Belgini olib tashlash' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Belgini olib tashlash' })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    );
  });
});
