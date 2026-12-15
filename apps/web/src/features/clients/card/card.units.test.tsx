import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ApiError } from '@/api/errors';
import { attachRegistry, detachRegistry, flushCoalesced } from '@/realtime/registry';
import { setQueryClient } from '@/api/queryClient';
import { makeCustomField } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { clientKeys } from '../keys';
import { ClientCardDialog } from './ClientCardDialog';
import { registerClientCardRealtime } from './realtime';
import { formKeyOfPath, serverFieldErrors } from './serverErrors';
import { createCardHandlers, createCardStore } from './testing/handlers';
import { makeCard } from './testing/factories';
import { nameInput, renderCard } from './testing/render';
import { normalizeClientField, serverFieldOf, toClientPatch } from './useClientForm';
import {
  cleanPhones,
  validateClientPatch,
  validateCustomValue,
  validateVehiclePatch,
  vehicleFieldToServer,
} from './validation';
import { server } from '@/test';

const err = (status: number, code: string, details?: unknown) =>
  new ApiError({ status, code, message: code, details, requestId: 'r' });

describe('F.11.2 validatsiya (validation.ts)', () => {
  const defs = new Map(
    [
      makeCustomField({ id: '00000000-0000-4000-8000-000000000001', type: 'TEXT' }),
      makeCustomField({ id: '00000000-0000-4000-8000-000000000002', type: 'DATE' }),
      makeCustomField({ id: '00000000-0000-4000-8000-000000000003', type: 'BOOLEAN' }),
      makeCustomField({
        id: '00000000-0000-4000-8000-000000000004',
        type: 'SELECT',
        options: ['A'],
      }),
    ].map((d) => [d.id, d]),
  );

  it("1.10.3: tur bo'yicha qiymat tekshiruvi", () => {
    const [text, date, bool, sel] = [...defs.values()];
    expect(validateCustomValue(text!, 'x'.repeat(1001))).toBe('validation.tooLong');
    expect(validateCustomValue(date!, '2026-13-45')).toBe('validation.date');
    expect(validateCustomValue(date!, '2026-01-05')).toBeNull();
    expect(validateCustomValue(bool!, 'yes')).toBe('validation.invalid');
    expect(validateCustomValue(sel!, 'B')).toBe('validation.option');
    expect(validateCustomValue(sel!, null)).toBeNull();
  });

  it("asosiy maydonlar: ism, telefonlar, do'kon matni", () => {
    expect(validateClientPatch({ name: 'x'.repeat(300) }, defs)).toEqual({
      name: 'validation.tooLong',
    });
    expect(validateClientPatch({ phones: [] }, defs)).toEqual({
      phones: 'validation.phonesRequired',
    });
    expect(validateClientPatch({ phones: Array(21).fill('+998901234567') }, defs)).toEqual({
      phones: 'validation.phonesTooMany',
    });
    expect(validateClientPatch({ 'wp.shopName': 'x'.repeat(500) }, defs)).toEqual({
      'wp.shopName': 'validation.tooLong',
    });
    expect(validateClientPatch({ 'cf.unknown': 'x', locale: 'ru' }, defs)).toBeNull();
    expect(cleanPhones([' +998 ', '', '  '])).toEqual(['+998']);
  });

  it('1.4.4: mashina maydonlari — satr → server turi va tekshiruv', () => {
    expect(vehicleFieldToServer('model', ' Nexia ')).toBe('Nexia');
    expect(vehicleFieldToServer('year', '')).toBeNull();
    expect(vehicleFieldToServer('year', '2020')).toBe(2020);
    expect(vehicleFieldToServer('vin', ' abc ')).toBe('abc');
    expect(validateVehiclePatch({ model: '' })).toEqual({ model: 'validation.required' });
    expect(validateVehiclePatch({ year: 1700 })).toEqual({ year: 'validation.vehicle.year' });
    expect(validateVehiclePatch({ vin: null, unknown: 1 })).toBeNull();
  });
});

describe('F.11 forma → PATCH tanasi (useClientForm.ts)', () => {
  it("1.14.2: `cf.*` → customFields, `wp.*` → wholesaleProfile, bo'sh — null", () => {
    expect(
      toClientPatch({
        name: 'A',
        telegramUsername: '',
        'cf.x': '',
        'cf.y': 5,
        'wp.market': '',
        'wp.shopName': "Do'kon",
      }),
    ).toEqual({
      name: 'A',
      telegramUsername: null,
      customFields: { x: null, y: 5 },
      wholesaleProfile: { market: null, shopName: "Do'kon" },
    });
  });

  it("normalizeClientField: telefon qatorlari, NUMBER va bo'sh qiymat", () => {
    const num = makeCustomField({ type: 'NUMBER' });
    const defs = new Map([[num.id, num]]);
    expect(normalizeClientField('phones', ['+1', ''], defs)).toEqual(['+1']);
    expect(normalizeClientField(`cf.${num.id}`, ' 12.5 ', defs)).toBe(12.5);
    expect(normalizeClientField(`cf.${num.id}`, '1a', defs)).toBe('1a');
    expect(normalizeClientField(`cf.${num.id}`, '  ', defs)).toBeNull();
    expect(normalizeClientField('name', 'x', defs)).toBe('x');
    expect(serverFieldOf('cf.1')).toBe('customFields');
    expect(serverFieldOf('wp.market')).toBe('wholesaleProfile');
    expect(serverFieldOf('name')).toBe('name');
  });
});

describe('F.4.6 server xatosi → maydon (serverErrors.ts)', () => {
  it("VALIDATION_ERROR yo'llari forma kalitiga", () => {
    expect(formKeyOfPath('customFields.abc')).toBe('cf.abc');
    expect(formKeyOfPath('wholesaleProfile.market')).toBe('wp.market');
    expect(formKeyOfPath('phones.0')).toBe('phones');
    const out = serverFieldErrors(
      err(400, 'VALIDATION_ERROR', {
        fields: { telegramUsername: ['FORMAT'], 'customFields.abc': ['INVALID'], name: 'x' },
      }),
    );
    expect(Object.keys(out).sort()).toEqual(['cf.abc', 'name', 'telegramUsername']);
  });

  it('CUSTOM_FIELD_INVALID, CLIENT_PHONE_INVALID, CLIENT_PHONE_TAKEN, boshqalar', () => {
    expect(
      Object.keys(serverFieldErrors(err(400, 'CUSTOM_FIELD_INVALID', { fieldId: 'f' }))),
    ).toEqual(['cf.f']);
    expect(serverFieldErrors(err(400, 'CUSTOM_FIELD_INVALID', {}))).toEqual({});
    expect(Object.keys(serverFieldErrors(err(400, 'CLIENT_PHONE_INVALID')))).toEqual(['phones']);
    expect(
      serverFieldErrors(err(409, 'CLIENT_PHONE_TAKEN', { clientId: 'c' })).phones?.clientId,
    ).toBe('c');
    expect(serverFieldErrors(err(500, 'INTERNAL'))).toEqual({});
    expect(serverFieldErrors(new Error('x'))).toEqual({});
  });
});

describe('F.6.2 realtime.ts — karta keshi', () => {
  afterEach(() => detachRegistry());

  function setup() {
    const qc = new QueryClient();
    setQueryClient(qc);
    const handlers = new Map<string, (p: unknown) => void>();
    attachRegistry({
      on: (event: string, fn: (p: unknown) => void) => handlers.set(event, fn),
      off: (event: string) => handlers.delete(event),
    } as never);
    const off = registerClientCardRealtime();
    const emit = (event: string, payload: unknown) => {
      handlers.get(event)?.(payload);
      flushCoalesced();
    };
    return { qc, emit, off };
  }

  it("har hodisa `detail` ni bekor qiladi; merge'da ikkinchi karta o'chiriladi", () => {
    const { qc, emit, off } = setup();
    const ids = ['a', 'b', 'p', 's'];
    for (const id of ids) qc.setQueryData(clientKeys.detail(id), { id });
    const stale = (id: string) => qc.getQueryState(clientKeys.detail(id))?.isInvalidated;

    emit('client.assigned', { clientIds: ['a'], from: null, to: null });
    expect(stale('a')).toBe(true);
    emit('client.trashed', { clientIds: ['b'] });
    expect(stale('b')).toBe(true);
    emit('client.merged', { primaryId: 'p', secondaryId: 's' });
    expect(stale('p')).toBe(true);
    expect(qc.getQueryData(clientKeys.detail('s'))).toBeUndefined();

    for (const event of [
      'client.updated',
      'client.segment_moved',
      'deal.stage_changed',
      'deal.accepted',
      'deal.closed',
      'deal.reopened',
      'deal.primary_task_changed',
      'form.submitted',
    ]) {
      qc.setQueryData(clientKeys.detail('x'), { id: 'x' });
      emit(event, { clientId: 'x', clientIds: ['x'], fields: [] });
      expect(stale('x')).toBe(true);
    }
    qc.setQueryData(clientKeys.detail('r'), { id: 'r' });
    emit('client.restored', { clientIds: ['r'] });
    expect(stale('r')).toBe(true);
    off();
  });
});

describe("Manba 6.5 Optom kartasi: «Do'kon» tab (F.9.6)", () => {
  it("optom profili avtosaqlanadi; «Avtomobil» o'rniga «Do'kon»", async () => {
    const card = makeCard({
      segment: 'WHOLESALE',
      wholesaleProfile: {
        clientId: 'w',
        updatedAt: '2026-12-01T10:00:00.000Z',
        shopName: 'Avto',
        priceType: null,
        market: null,
        forVehicles: null,
        monthlyVolume: null,
      },
      purchasesCount: 3,
      purchasesSumUzs: '1500000',
    });
    const { store, user } = renderCard({ store: { card }, segment: 'WHOLESALE', permissions: [] });
    await nameInput();
    expect(screen.queryByRole('tab', { name: /Avtomobil/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: "Do'kon" }));
    expect(screen.getByLabelText("Do'kon nomi")).toHaveValue('Avto');
    await user.type(screen.getByLabelText('Bozor'), 'Jome');
    await waitFor(
      () =>
        expect(store.calls.find((c) => c.method === 'PATCH')?.body).toEqual({
          wholesaleProfile: { market: 'Jome' },
          version: 1,
        }),
      { timeout: 2000 },
    );
    expect(screen.getByText(/3 ta xarid/)).toBeInTheDocument();
  });

  it('«Xaridlar» tabi — jami va `orders` sloti', async () => {
    const { user } = renderCard({
      store: {
        card: makeCard({
          purchasesCount: 2,
          purchasesSumUzs: '300000',
          counts: { purchases: 2, openComplaints: 0, pendingRequests: 0 },
        }),
      },
    });
    await nameInput();
    await user.click(screen.getByRole('tab', { name: /Xaridlar/ }));
    expect(screen.getByText(/2 ta xarid/)).toBeInTheDocument();
  });
});

describe('F.8.3 modal-route: ClientCardDialog', () => {
  it('karta oyna ichida, «✕» yopadi', async () => {
    const store = createCardStore();
    server.use(...createCardHandlers(store));
    let closed = false;
    const { user } = renderWithProviders(
      <ClientCardDialog clientId={store.card.id} onClose={() => (closed = true)} />,
    );
    expect(await screen.findByRole('dialog', { name: 'Mijoz kartasi' })).toBeInTheDocument();
    await nameInput();
    await user.click(screen.getAllByRole('button', { name: 'Yopish' }).at(-1)!);
    expect(closed).toBe(true);
  });
});
