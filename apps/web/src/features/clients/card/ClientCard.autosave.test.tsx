import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sessionStore } from '@/lib/storage';
import { API, HttpResponse, apiError, http, makeCustomField, server } from '@/test';
import { CLIENT_ENTITY } from './useClientForm';
import { makeCard } from './testing/factories';
import { nameInput, patchCalls, renderCard } from './testing/render';

const tick = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));

afterEach(() => {
  vi.useRealTimers();
});

describe('F.8.3 mijoz kartasi — asosiy maydonlar va avtosaqlash (F.11)', () => {
  it("F.8.3: karta yuklanadi — ism, raqam, telefon va bo'lim ko'rinadi", async () => {
    const card = makeCard({ name: 'Alisher', number: 777 });
    renderCard({ store: { card } });
    expect(await nameInput()).toHaveValue('Alisher');
    expect(screen.getByRole('heading', { name: 'Alisher' })).toBeInTheDocument();
    expect(screen.getByText('ID 777')).toBeInTheDocument();
    expect(screen.getByDisplayValue('+998 90 123 45 67')).toBeInTheDocument();
    expect(screen.getByText('Dona')).toBeInTheDocument();
  });

  it("F.11.2: maydon o'zgarsa 400 ms jimlikdan keyin PATCH — faqat o'zgargan maydon va version", async () => {
    const { store } = renderCard({ store: { card: makeCard({ version: 3 }) } });
    const input = await nameInput();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fireEvent.change(input, { target: { value: 'Vali' } });
    await tick(200);
    fireEvent.change(input, { target: { value: 'Valijon' } });
    await tick(399);
    expect(patchCalls(store, `/clients/${store.card.id}`)).toHaveLength(0);
    await tick(1);
    vi.useRealTimers();
    await waitFor(() => expect(patchCalls(store, `/clients/${store.card.id}`)).toHaveLength(1));
    expect(patchCalls(store, `/clients/${store.card.id}`)[0]?.body).toEqual({
      name: 'Valijon',
      version: 3,
    });
    expect(await screen.findByText('Saqlandi')).toBeInTheDocument();
    expect(input).toHaveValue('Valijon');
  });

  it("F.11.2: mahalliy validatsiya — bo'sh ism yuborilmaydi, xato maydon yonida", async () => {
    const { store, user } = renderCard();
    const input = await nameInput();
    await user.clear(input);
    expect(await screen.findByText('Majburiy maydon')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 450));
    expect(patchCalls(store, `/clients/${store.card.id}`)).toHaveLength(0);
  });

  it('F.11.5: 409 CONFLICT — har maydon uchun «Sizniki / Serverdagi» tanlovi; «Sizniki» yangi version bilan qayta yuboradi', async () => {
    const { store, user } = renderCard({ store: { card: makeCard({ name: 'Asl', version: 1 }) } });
    const input = await nameInput();
    // Boshqa xodim shu paytda ismni o'zgartirdi (server version 2).
    store.card = { ...store.card, name: 'Boshqa', version: 2 };
    await user.clear(input);
    await user.type(input, 'Meniki');
    const dialog = await screen.findByRole('dialog', {}, { timeout: 3000 });
    expect(within(dialog).getByText('Meniki')).toBeInTheDocument();
    expect(within(dialog).getByText('Boshqa')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Siznikini saqlash' }));
    await waitFor(() => {
      const last = patchCalls(store, `/clients/${store.card.id}`).at(-1);
      expect(last?.body).toEqual({ name: 'Meniki', version: 2 });
    });
    await waitFor(() => expect(store.card.name).toBe('Meniki'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("F.11.5: «Serverdagini olish» — forma server qiymatini ko'rsatadi, qayta yuborilmaydi", async () => {
    const { store, user } = renderCard({ store: { card: makeCard({ name: 'Asl', version: 1 }) } });
    const input = await nameInput();
    store.card = { ...store.card, name: 'Boshqa', version: 2 };
    await user.clear(input);
    await user.type(input, 'Meniki');
    const dialog = await screen.findByRole('dialog', {}, { timeout: 3000 });
    const before = store.calls.length;
    await user.click(within(dialog).getByRole('button', { name: 'Serverdagini olish' }));
    await waitFor(() => expect(input).toHaveValue('Boshqa'));
    expect(store.calls.slice(before).filter((c) => c.method === 'PATCH')).toHaveLength(0);
  });

  it("F.11.4: aloqa xatosi — «Aloqa yo'q» holati, qiymat yo'qolmaydi; «Qayta urinish» yuboradi", async () => {
    const { store, user } = renderCard();
    const input = await nameInput();
    let fail = true;
    server.use(http.patch(`${API}/clients/:id`, () => (fail ? HttpResponse.error() : undefined)));
    await user.clear(input);
    await user.type(input, 'Offline');
    expect(await screen.findByText(/Aloqa yo'q/, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(input).toHaveValue('Offline');
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    await waitFor(() => expect(store.card.name).toBe('Offline'));
    expect(await screen.findByText('Saqlandi')).toBeInTheDocument();
  });

  it("F.4.6: server validatsiya xatosi (400) maydon yonida, raqam band bo'lsa — o'sha kartaga havola", async () => {
    const other = '7b0c1c2e-1111-4a3b-9c1d-123456789abc';
    const { user } = renderCard();
    await nameInput();
    server.use(
      http.patch(`${API}/clients/:id`, () =>
        apiError(409, 'CLIENT_PHONE_TAKEN', { phone: '+998901112233', clientId: other }),
      ),
    );
    const phone = screen.getByLabelText('Telefon');
    await user.clear(phone);
    await user.type(phone, '+998901112233');
    const link = await screen.findByRole(
      'link',
      { name: "O'sha kartani ochish" },
      { timeout: 3000 },
    );
    expect(link).toHaveAttribute('href', `/clients/${other}`);
  });

  it("F.4.6: noto'g'ri telegram nomi mahalliy tekshiruvda to'xtaydi", async () => {
    const { store, user } = renderCard();
    await nameInput();
    await user.type(screen.getByLabelText('Telegram'), 'a!');
    expect(await screen.findByText(/Telegram nomi noto'g'ri/)).toBeInTheDocument();
    expect(patchCalls(store, `/clients/${store.card.id}`)).toHaveLength(0);
  });

  it("F.8.3: telefon qo'shish va o'chirish — bo'sh qator yuborilmaydi, ✕ darhol saqlaydi", async () => {
    const card = makeCard({
      phones: [
        { id: 'p1', e164: '+998901234567', raw: '', isPrimary: true },
        { id: 'p2', e164: '+998907654321', raw: '', isPrimary: false },
      ],
    });
    const { store, user } = renderCard({ store: { card } });
    await nameInput();
    await user.click(screen.getByRole('button', { name: "+ Raqam qo'shish" }));
    expect(screen.getByLabelText("Qo'shimcha raqam 2")).toHaveValue('');
    // B-09: fokus yangi maydonga o'tadi.
    expect(screen.getByLabelText("Qo'shimcha raqam 2")).toHaveFocus();
    expect(patchCalls(store, `/clients/${card.id}`)).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: "+998 90 765 43 21 raqamini o'chirish" }));
    await waitFor(() =>
      expect(patchCalls(store, `/clients/${card.id}`)[0]?.body).toEqual({
        phones: ['+998901234567'],
        version: 1,
      }),
    );
  });

  it("B-10: saqlangan raqamni tozalash uni serverdan o'chirmaydi — ishora chiqadi, PATCH ketmaydi", async () => {
    const card = makeCard({
      phones: [
        { id: 'p1', e164: '+998901234567', raw: '', isPrimary: true },
        { id: 'p2', e164: '+998907654321', raw: '', isPrimary: false },
      ],
    });
    const { store, user } = renderCard({ store: { card } });
    await nameInput();
    await user.clear(screen.getByLabelText("Qo'shimcha raqam 1"));
    expect(
      await screen.findByText("Raqamni kiriting yoki ✕ bilan o'chiring", {}, { timeout: 2000 }),
    ).toBeInTheDocument();
    expect(patchCalls(store, `/clients/${card.id}`)).toHaveLength(0);
    // Yangi raqam yozilsa — almashtiriladi (eski o'rniga), E.164 ko'rinishida yuboriladi.
    await user.type(screen.getByLabelText("Qo'shimcha raqam 1"), '+998 77 255 06 46');
    await waitFor(
      () =>
        expect(patchCalls(store, `/clients/${card.id}`)[0]?.body).toEqual({
          phones: ['+998901234567', '+998772550646'],
          version: 1,
        }),
      { timeout: 3000 },
    );
  });

  it("B-10: yangi (saqlanmagan) qatorni bo'sh qoldirish boshqa raqam tahririni to'smaydi", async () => {
    const { store, user } = renderCard();
    await nameInput();
    await user.click(screen.getByRole('button', { name: "+ Raqam qo'shish" }));
    const main = screen.getByLabelText('Telefon');
    await user.clear(main);
    await user.type(main, '+998901112233');
    await waitFor(
      () =>
        expect(patchCalls(store, `/clients/${store.card.id}`)[0]?.body).toMatchObject({
          phones: ['+998901112233'],
        }),
      { timeout: 3000 },
    );
  });

  it("F.11.4: sessiya tugaganda saqlanmay qolgan o'zgarishlar — «Qo'llash» yuboradi", async () => {
    const card = makeCard({ name: 'Eski' });
    sessionStore.setPendingChanges([
      { entity: CLIENT_ENTITY, id: card.id, fields: { name: 'Tiklangan' } },
    ]);
    const { store, user } = renderCard({ store: { card } });
    await nameInput();
    expect(screen.getByText("Kiritilmay qolgan o'zgarishlar bor.")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: "Qo'llash" }));
    await waitFor(() => expect(store.card.name).toBe('Tiklangan'));
    expect(sessionStore.getPendingChanges()).toEqual([]);
  });

  it("F.11.4: «Bekor qilish» — o'zgarishlar tashlanadi, so'rov ketmaydi", async () => {
    const card = makeCard({ name: 'Eski' });
    sessionStore.setPendingChanges([
      { entity: CLIENT_ENTITY, id: card.id, fields: { name: 'Tiklangan' } },
    ]);
    const { store, user } = renderCard({ store: { card } });
    await nameInput();
    const banner = screen
      .getByText("Kiritilmay qolgan o'zgarishlar bor.")
      .closest('[role="alert"]');
    await user.click(within(banner as HTMLElement).getByRole('button', { name: 'Bekor qilish' }));
    expect(screen.queryByText("Kiritilmay qolgan o'zgarishlar bor.")).not.toBeInTheDocument();
    expect(sessionStore.getPendingChanges()).toEqual([]);
    expect(patchCalls(store, `/clients/${card.id}`)).toHaveLength(0);
  });
});

describe("1.10 qo'shimcha maydonlar — tur bo'yicha input (F.8.3)", () => {
  const text = makeCustomField({ name: 'Izoh', type: 'TEXT', position: 1 });
  const num = makeCustomField({ name: 'Byudjet', type: 'NUMBER', position: 2 });
  const date = makeCustomField({ name: "Tug'ilgan kun", type: 'DATE', position: 3 });
  const sel = makeCustomField({
    name: 'Qiziqish',
    type: 'SELECT',
    options: ['Kuzov', 'Motor'],
    position: 4,
  });
  const bool = makeCustomField({ name: 'VIP', type: 'BOOLEAN', position: 5 });
  const phone = makeCustomField({ name: 'Ish telefoni', type: 'PHONE', position: 6 });
  const wholesaleOnly = makeCustomField({ name: 'Optom maydon', segment: 'WHOLESALE' });
  const defs = [text, num, date, sel, bool, phone, wholesaleOnly];
  // Kompaniya maydonlari — «Qo'shimcha» ichki sahifasida (`/clients/:id/extra`).
  const extraTab = () => screen.findByLabelText('Izoh', {}, { timeout: 3000 });

  it("1.10.1: har tur o'z inputi bilan; boshqa segment maydoni ko'rinmaydi", async () => {
    const card = makeCard({ customFields: { [sel.id]: 'Motor', [bool.id]: true } });
    renderCard({ store: { card }, defs, tab: 'extra' });
    await extraTab();
    expect(screen.getByLabelText('Izoh')).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByLabelText('Izoh')).not.toHaveAttribute('type', 'date');
    expect(screen.getByLabelText('Byudjet')).toHaveAttribute('inputmode', 'decimal');
    expect(screen.getByLabelText("Tug'ilgan kun")).toHaveAttribute('type', 'date');
    expect(screen.getByLabelText('Qiziqish')).toHaveValue('Motor');
    expect(screen.getByLabelText('VIP')).toBeChecked();
    expect(screen.getByLabelText('Ish telefoni')).toHaveAttribute('type', 'tel');
    expect(screen.queryByLabelText('Optom maydon')).not.toBeInTheDocument();
  });

  it("1.10.3: tanlov darhol saqlanadi; bo'sh tanlov — null (tozalash)", async () => {
    const card = makeCard({ customFields: { [sel.id]: 'Motor' } });
    const { store, user } = renderCard({ store: { card }, defs, tab: 'extra' });
    await extraTab();
    await user.selectOptions(screen.getByLabelText('Qiziqish'), 'Kuzov');
    await waitFor(() =>
      expect(patchCalls(store, `/clients/${card.id}`)[0]?.body).toEqual({
        customFields: { [sel.id]: 'Kuzov' },
        version: 1,
      }),
    );
    await user.selectOptions(screen.getByLabelText('Qiziqish'), '');
    await waitFor(() =>
      expect(patchCalls(store, `/clients/${card.id}`)[1]?.body).toEqual({
        customFields: { [sel.id]: null },
        version: 2,
      }),
    );
  });

  it("1.10.3: belgi (BOOLEAN) darhol, son NUMBER bo'lib ketadi", async () => {
    const { store, user } = renderCard({ defs, tab: 'extra' });
    await extraTab();
    await user.click(screen.getByLabelText('VIP'));
    await waitFor(() =>
      expect(patchCalls(store, `/clients/${store.card.id}`)[0]?.body).toEqual({
        customFields: { [bool.id]: true },
        version: 1,
      }),
    );
    await user.type(screen.getByLabelText('Byudjet'), '1500');
    await waitFor(
      () =>
        expect(patchCalls(store, `/clients/${store.card.id}`)[1]?.body).toEqual({
          customFields: { [num.id]: 1500 },
          version: 2,
        }),
      { timeout: 2000 },
    );
  });

  it('sana klaviaturadan yozilsa (yil 0002→0020→2026) — bitta PATCH, oraliq qiymatlar ketmaydi', async () => {
    const { store } = renderCard({ defs, tab: 'extra' });
    await extraTab();
    const input = screen.getByLabelText("Tug'ilgan kun");
    for (const v of ['0002-03-15', '0020-03-15', '0202-03-15', '2026-03-15']) {
      fireEvent.change(input, { target: { value: v } });
    }
    await waitFor(
      () =>
        expect(patchCalls(store, `/clients/${store.card.id}`)[0]?.body).toEqual({
          customFields: { [date.id]: '2026-03-15' },
          version: 1,
        }),
      { timeout: 2000 },
    );
    expect(patchCalls(store, `/clients/${store.card.id}`)).toHaveLength(1);
  });

  it("1.10.3: noto'g'ri son va telefon — xato, yuborilmaydi", async () => {
    const { store, user } = renderCard({ defs, tab: 'extra' });
    await extraTab();
    await user.type(screen.getByLabelText('Byudjet'), 'abc');
    await user.type(screen.getByLabelText('Ish telefoni'), '12');
    expect(await screen.findByText('Son kiriting')).toBeInTheDocument();
    expect(await screen.findByText("Telefon raqami noto'g'ri")).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 450));
    expect(patchCalls(store, `/clients/${store.card.id}`)).toHaveLength(0);
  });

  it("1.10.3: server CUSTOM_FIELD_INVALID — xato o'sha maydon yonida", async () => {
    const { user } = renderCard({ defs, tab: 'extra' });
    await extraTab();
    server.use(
      http.patch(`${API}/clients/:id`, () =>
        apiError(400, 'CUSTOM_FIELD_INVALID', { fieldId: text.id, reason: 'TOO_LONG' }),
      ),
    );
    await user.type(screen.getByLabelText('Izoh'), 'x');
    const input = screen.getByLabelText('Izoh');
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'), { timeout: 2000 });
  });
});
