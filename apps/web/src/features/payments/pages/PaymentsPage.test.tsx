import type { Permission } from '@azauto/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { API, apiErrorOf, http, HttpResponse, makeUser, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { makeClientOrder, makeReceipt } from '../testing/factories';
import {
  clientOrdersHandler,
  receiptActionHandler,
  receiptPatchHandler,
  receiptsListHandler,
  type RequestLog,
} from '../testing/handlers';
import type { ClientOrderOption, Receipt } from '../types';
import PaymentsPage from './PaymentsPage';

const ROUTE = '/payments';

type Setup = {
  items?: readonly Receipt[] | ((url: URL) => readonly Receipt[]);
  orders?: readonly ClientOrderOption[];
  permissions?: Permission[];
};

function setup(o: Setup = {}) {
  const list: RequestLog = [];
  const orders: RequestLog = [];
  server.use(receiptsListHandler(o.items ?? [], list), clientOrdersHandler(o.orders ?? [], orders));
  const user = o.permissions ? makeUser({ permissions: o.permissions }) : makeUser();
  const view = renderWithProviders(<PaymentsPage />, { route: ROUTE, path: ROUTE, user });
  return { ...view, list, orders };
}

const ready = () => screen.findByRole('region', { name: 'Cheklar' });
const rows = () => screen.getAllByRole('row').filter((r) => r.classList.contains('pay-row'));
const rowOf = (name: string) =>
  rows().find((r) => within(r).queryAllByText(name).length > 0) as HTMLElement;
const detail = () => screen.getByRole('complementary', { name: 'Chek tafsiloti' });
const lastParams = (log: RequestLog) => log.at(-1)?.searchParams;

describe('PaymentsPage (GET /receipts, haqiqiy API shakli)', () => {
  it("cheklar ro'yxati, birinchi chek tafsilotda, holat va bog'lanish belgilari", async () => {
    const order = { id: 'o-1', number: 1298, label: 'Z1298', totalUzs: '300000.00' };
    const items = [
      makeReceipt({
        client: { id: 'c-1', name: 'Rustam Ergashev' },
        payerName: 'Rustam E.',
        status: 'CONFIRMED',
        matchStatus: 'MATCHED',
        matchedBy: 'AUTO',
        orderId: order.id,
        order,
      }),
      makeReceipt({
        client: { id: 'c-2', name: 'Malika Tursunova' },
        amount: '3400000.00',
        matchStatus: 'NO_ORDER',
      }),
      makeReceipt({
        client: { id: 'c-3', name: 'Gulnora Saidova' },
        amount: '120.50',
        currency: 'USD',
        isSuccessful: false,
        matchStatus: 'MISMATCH',
      }),
    ];
    const { list } = setup({ items });
    await ready();
    expect(rows()).toHaveLength(3);
    expect(lastParams(list)?.get('limit')).toBe('50');
    expect([...(lastParams(list)?.keys() ?? [])].sort()).toEqual(['limit']);

    expect(within(rowOf('Rustam Ergashev')).getByRole('link', { name: 'Z1298' })).toBeTruthy();
    expect(within(rowOf('Rustam Ergashev')).getByText('Tasdiqlangan')).toBeInTheDocument();
    expect(within(rowOf('Malika Tursunova')).getByText("3 400 000 so'm")).toBeInTheDocument();
    expect(within(rowOf('Malika Tursunova')).getByText('Buyurtma ochilmagan')).toBeInTheDocument();
    const gulnora = rowOf('Gulnora Saidova');
    expect(within(gulnora).getByText('120,50 $')).toBeInTheDocument();
    expect(within(gulnora).getByText("To'lov o'tmagan")).toBeInTheDocument();
    expect(within(gulnora).getByText('Buyurtma mos emas')).toBeInTheDocument();

    // Birinchi chek tanlangan; bog'langan buyurtma tanlovda bor (ro'yxatda bo'lmasa ham).
    expect(within(detail()).getByText('Rustam E.')).toBeInTheDocument();
    expect(within(detail()).getByText("Avtomatik bog'langan")).toBeInTheDocument();
    expect(within(detail()).getByLabelText('Chek qaysi buyurtma uchun')).toHaveValue('o-1');

    fireEvent.click(within(gulnora).getByText('120,50 $'));
    expect(within(detail()).getByText('Dokon MChJ')).toBeInTheDocument();
  });

  it("bo'sh ro'yxat: «Chek topilmadi»", async () => {
    setup({ items: [] });
    await ready();
    expect(await screen.findByText('Chek topilmadi')).toBeInTheDocument();
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  it("filtrlar so'rovga ketadi: holat, bog'lanish, summa, sana, ism", async () => {
    const { list } = setup({ items: [makeReceipt()] });
    await ready();

    fireEvent.change(screen.getByRole('combobox', { name: 'Holat' }), {
      target: { value: 'CONFIRMED' },
    });
    await waitFor(() => expect(lastParams(list)?.get('status')).toBe('CONFIRMED'));

    fireEvent.change(screen.getByRole('combobox', { name: "Bog'lanish" }), {
      target: { value: 'NO_ORDER' },
    });
    await waitFor(() => expect(lastParams(list)?.get('match')).toBe('NO_ORDER'));

    fireEvent.change(screen.getByRole('textbox', { name: 'Summa' }), {
      target: { value: '300 000' },
    });
    await waitFor(() => expect(lastParams(list)?.get('amount')).toBe('300000'));

    fireEvent.change(screen.getByLabelText('Boshlanish sanasi'), {
      target: { value: '09.12.2026' },
    });
    await waitFor(() => expect(lastParams(list)?.get('from')).toBe('2026-12-09'));

    // Noto'g'ri sana yuborilmaydi, xato ko'rsatiladi.
    fireEvent.change(screen.getByLabelText('Tugash sanasi'), { target: { value: '31.02.2026' } });
    expect(screen.getByRole('alert')).toHaveTextContent('kk.oo.yyyy');
    expect(lastParams(list)?.has('to')).toBe(false);

    fireEvent.change(screen.getByRole('searchbox', { name: "Ism bo'yicha qidirish" }), {
      target: { value: 'Rustam' },
    });
    await waitFor(() => expect(lastParams(list)?.get('q')).toBe('Rustam'));

    fireEvent.change(screen.getByRole('combobox', { name: 'Holat' }), { target: { value: '' } });
    await waitFor(() => expect(lastParams(list)?.has('status')).toBe(false));

    fireEvent.click(screen.getByRole('button', { name: 'Tozalash' }));
    await waitFor(() => expect(lastParams(list)?.has('match')).toBe(false));
  });

  it('kursor bilan keyingi sahifa: «Yana yuklash»', async () => {
    const items = Array.from({ length: 55 }, (_, i) =>
      makeReceipt({ client: { id: `c${i}`, name: `Mijoz-${i}` } }),
    );
    const { list } = setup({ items });
    await ready();
    expect(rows()).toHaveLength(50);
    fireEvent.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    await waitFor(() => expect(rows()).toHaveLength(55));
    expect(lastParams(list)?.get('cursor')).toBe('50');
    expect(screen.queryByRole('button', { name: 'Yana yuklash' })).not.toBeInTheDocument();
  });

  it('tasdiqlash va bekor qilish: server javobi qatorga yoziladi', async () => {
    let r = makeReceipt({ client: { id: 'c-a', name: 'Aziz Qodirov' } });
    const confirmLog: RequestLog = [];
    setup({ items: () => [r] });
    server.use(
      receiptActionHandler(
        'confirm',
        () => (r = { ...r, status: 'CONFIRMED', version: 1 }),
        confirmLog,
      ),
      receiptActionHandler('unconfirm', () => (r = { ...r, status: 'NEW', version: 2 })),
    );
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'Tasdiqlash: Aziz Qodirov' }));
    expect(await screen.findByText('Chek tasdiqlandi, mijozga xabar ketadi')).toBeInTheDocument();
    expect(confirmLog[0]?.pathname).toBe(`/api/v1/receipts/${r.id}/confirm`);
    expect(await screen.findByRole('button', { name: 'Bekor: Aziz Qodirov' })).toBeTruthy();
    expect(within(detail()).getByRole('button', { name: 'Tasdiqni bekor qilish' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Bekor: Aziz Qodirov' }));
    expect(await screen.findByText('Tasdiq bekor qilindi')).toBeInTheDocument();
  });

  it("ruxsat yo'q (403 FORBIDDEN): umumiy xabar bir marta, holat o'zgarmaydi", async () => {
    const r = makeReceipt({ client: { id: 'c-a', name: 'Aziz Qodirov' } });
    setup({ items: [r] });
    server.use(receiptActionHandler('confirm', () => apiErrorOf('FORBIDDEN')));
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'Tasdiqlash: Aziz Qodirov' }));
    expect(await screen.findByText("Ruxsat yo'q.")).toBeInTheDocument();
    expect(screen.getAllByText("Ruxsat yo'q.")).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Tasdiqlash: Aziz Qodirov' })).toBeTruthy();
  });

  it("ro'yxatga ruxsat yo'q (403): xato holati, qayta urinishda yuklanadi", async () => {
    let fail = true;
    setup();
    server.use(
      http.get(`${API}/receipts`, () =>
        fail
          ? apiErrorOf('FORBIDDEN')
          : HttpResponse.json({
              items: [makeReceipt({ client: { id: 'c', name: 'Qayta Mijoz' } })],
              nextCursor: null,
            }),
      ),
    );
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("Ruxsat yo'q.");
    fail = false;
    fireEvent.click(within(alert).getByRole('button'));
    expect((await screen.findAllByText('Qayta Mijoz')).length).toBeGreaterThan(0);
  });

  it('server xatosi (500): xato holati', async () => {
    setup();
    server.use(http.get(`${API}/receipts`, () => apiErrorOf('INTERNAL')));
    expect(await screen.findByRole('alert', {}, { timeout: 8000 })).toBeInTheDocument();
  });

  it("buyurtmaga bog'lash: PATCH { orderId, version }, keyin uzish", async () => {
    const base = makeReceipt({ client: { id: 'c-m', name: 'Malika' }, version: 3 });
    let r = base;
    const o = makeClientOrder({ id: 'o-9', label: 'Z1299', totalUzs: '3400000.00' });
    const bodies: unknown[] = [];
    const { orders } = setup({ items: () => [r], orders: [o] });
    server.use(
      receiptPatchHandler(
        (_id, body) =>
          (r = body.orderId
            ? {
                ...base,
                version: 4,
                orderId: o.id,
                matchStatus: 'MATCHED',
                matchedBy: 'MANUAL',
                order: { id: o.id, number: 1299, label: o.label, totalUzs: o.totalUzs },
              }
            : { ...base, version: 5 }),
        bodies,
      ),
    );
    await ready();
    const select = within(detail()).getByLabelText('Chek qaysi buyurtma uchun');
    await within(select).findByRole('option', { name: "Z1299 · 3 400 000 so'm" });
    expect(lastParams(orders)?.get('clientId')).toBe('c-m');
    expect(lastParams(orders)?.get('tab')).toBe('ALL');

    fireEvent.change(select, { target: { value: 'o-9' } });
    expect(await screen.findByText("Chek Z1299 buyurtmasiga bog'landi")).toBeInTheDocument();
    expect(bodies[0]).toEqual({ orderId: 'o-9', version: 3 });
    expect(await within(rowOf('Malika')).findByRole('link', { name: 'Z1299' })).toBeTruthy();
    expect(within(detail()).getByText("Qo'lda bog'langan")).toBeInTheDocument();

    fireEvent.change(within(detail()).getByLabelText('Chek qaysi buyurtma uchun'), {
      target: { value: '' },
    });
    expect(await screen.findByText("Bog'lanish olib tashlandi")).toBeInTheDocument();
    expect(bodies[1]).toEqual({ orderId: null, version: 4 });
  });

  it("bog'lash xatosi RECEIPT_ORDER_INVALID — 4-modul matni", async () => {
    const r = makeReceipt({ client: { id: 'c-m', name: 'Malika' } });
    setup({ items: [r], orders: [makeClientOrder({ id: 'o-1', label: 'Z1' })] });
    server.use(receiptPatchHandler(() => apiErrorOf('RECEIPT_ORDER_INVALID')));
    await ready();
    const select = within(detail()).getByLabelText('Chek qaysi buyurtma uchun');
    await within(select).findByRole('option', { name: /Z1/ });
    fireEvent.change(select, { target: { value: 'o-1' } });
    expect(
      await screen.findByText(
        "Bu buyurtmaga bog'lab bo'lmaydi: buyurtma shu mijozniki emas yoki bekor qilingan.",
      ),
    ).toBeInTheDocument();
  });

  it("409 CONFLICT: qayta yuborilmaydi, toast va ro'yxat qayta olinadi", async () => {
    const r = makeReceipt({ client: { id: 'c-m', name: 'Malika' } });
    const bodies: unknown[] = [];
    const { list } = setup({ items: [r], orders: [makeClientOrder({ id: 'o-1', label: 'Z1' })] });
    server.use(receiptPatchHandler(() => apiErrorOf('CONFLICT', { version: 7 }), bodies));
    await ready();
    const before = list.length;
    const select = within(detail()).getByLabelText('Chek qaysi buyurtma uchun');
    await within(select).findByRole('option', { name: /Z1/ });
    fireEvent.change(select, { target: { value: 'o-1' } });
    expect(await screen.findByText(/Yozuv boshqa xodim tomonidan o'zgartirildi/)).toBeTruthy();
    await waitFor(() => expect(list.length).toBeGreaterThan(before));
    expect(bodies).toHaveLength(1);
  });

  it("`orders.create` yo'q: buyurtmalar so'ralmaydi, faqat joriy bog'lanish", async () => {
    const order = { id: 'o-1', number: 7, label: 'Z7', totalUzs: '100000.00' };
    const r = makeReceipt({ orderId: order.id, order, matchStatus: 'MATCHED' });
    const { orders } = setup({ items: [r], permissions: ['receipts.manage'] });
    await ready();
    const select = within(detail()).getByLabelText('Chek qaysi buyurtma uchun');
    expect(within(select).getAllByRole('option')).toHaveLength(2);
    expect(orders).toHaveLength(0);
  });

  it("«Chekni topish»: summa bo'yicha server qidiradi, tanlangan chek ro'yxatda ochiladi", async () => {
    const aziz = makeReceipt({ client: { id: 'c-a', name: 'Aziz Qodirov' }, amount: '920000.00' });
    const other = makeReceipt({ client: { id: 'c-b', name: 'Boshqa Mijoz' } });
    const { list } = setup({
      items: (url) => (url.searchParams.get('amount') === '920000' ? [aziz] : [other, aziz]),
    });
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'Chekni topish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Chekni topish' });
    expect(within(dialog).getByText('Summani kiriting')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("1. Summa (so'm)"), {
      target: { value: '920 000' },
    });
    fireEvent.click(await within(dialog).findByRole('button', { name: /Aziz Qodirov/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(lastParams(list)?.get('amount')).toBe('920000');
    expect(within(detail()).getByRole('link', { name: 'Aziz Qodirov' })).toBeInTheDocument();
  });

  it('«Chekni topish»: topilmasa xabar', async () => {
    setup({ items: (url) => (url.searchParams.get('amount') ? [] : [makeReceipt()]) });
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'Chekni topish' }));
    const dialog = await screen.findByRole('dialog', { name: 'Chekni topish' });
    fireEvent.change(within(dialog).getByLabelText("1. Summa (so'm)"), {
      target: { value: '123' },
    });
    expect(await within(dialog).findByText('Bunday summali chek topilmadi')).toBeInTheDocument();
  });
});
