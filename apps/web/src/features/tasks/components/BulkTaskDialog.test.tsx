import type { Permission } from '@azauto/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uuid } from '@/lib/uuid';
import { API, apiErrorOf, http, HttpResponse, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { NOW } from '../testing/factories';
import { BulkTaskDialog } from './BulkTaskDialog';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) });
});
afterEach(() => {
  vi.useRealTimers();
});

const ids = [uuid(), uuid(), uuid()];

function setup(permissions: Permission[] = ['tasks.bulk'], clientIds: string[] = ids) {
  const onClose = vi.fn();
  const onDone = vi.fn();
  const utils = renderWithProviders(
    <BulkTaskDialog open onClose={onClose} clientIds={clientIds} onDone={onDone} />,
    { permissions },
  );
  return { ...utils, onClose, onDone };
}

describe('BulkTaskDialog: ommaviy vazifa (3.9)', () => {
  it('T52: tana: clientIds, matn (trim), dueAt ISO; hammasi bajarilsa oyna yopiladi', async () => {
    let body: unknown;
    server.use(
      http.post(`${API}/tasks/bulk`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ created: 2, updated: 1, skipped: [] });
      }),
    );
    const { user, onClose, onDone } = setup();
    const d = await screen.findByRole('dialog', { name: 'Ommaviy vazifa' });
    expect(within(d).getByText(/3 ta mijozga/)).toBeInTheDocument();
    await user.type(within(d).getByLabelText('Vazifa matni'), '  Aksiyani eslatish  ');
    fireEvent.change(within(d).getByLabelText('Sana va vaqt'), {
      target: { value: '2026-12-20T11:30' },
    });
    await user.click(within(d).getByRole('button', { name: "Vazifa qo'yish" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(body).toEqual({
      clientIds: ids,
      text: 'Aksiyani eslatish',
      dueAt: '2026-12-20T06:30:00.000Z',
    });
    expect(onDone).toHaveBeenCalledWith({ created: 2, updated: 1, skipped: [] });
    expect(await screen.findByText('Yangi: 2, yangilandi: 1')).toBeInTheDocument();
  });

  it("T53: matn bo'sh — validatsiya xatosi, so'rov ketmaydi", async () => {
    let posts = 0;
    server.use(
      http.post(`${API}/tasks/bulk`, () => {
        posts += 1;
        return HttpResponse.json({});
      }),
    );
    const { user } = setup();
    const d = await screen.findByRole('dialog');
    await user.click(within(d).getByRole('button', { name: "Vazifa qo'yish" }));
    expect(await within(d).findByText('Vazifa matnini kiriting')).toBeInTheDocument();
    expect(posts).toBe(0);
  });

  it("T54: o'tkazib yuborilganlar sabab bilan ko'rsatiladi, oyna ochiq qoladi", async () => {
    const skipped = [
      { clientId: ids[0]!, reason: 'NO_OPEN_DEAL' },
      { clientId: ids[1]!, reason: 'OTHER_SEGMENT' },
    ];
    const looked: string[] = [];
    server.use(
      http.post(`${API}/tasks/bulk`, () => HttpResponse.json({ created: 1, updated: 0, skipped })),
      http.get(`${API}/clients/:id`, ({ params }) => {
        looked.push(String(params.id));
        return HttpResponse.json({ id: params.id, number: 7, name: 'Aziz' });
      }),
    );
    const { user, onClose } = setup();
    const d = await screen.findByRole('dialog');
    await user.type(within(d).getByLabelText('Vazifa matni'), 'Matn');
    await user.click(within(d).getByRole('button', { name: "Vazifa qo'yish" }));
    expect(await within(d).findByText("O'tkazib yuborilgan mijozlar: 2")).toBeInTheDocument();
    expect(within(d).getByText(/ochiq murojaati yo'q/)).toBeInTheDocument();
    expect(within(d).getByText(/boshqa bo'limdagi mijoz/)).toBeInTheDocument();
    // Xom UUID emas: nomi (so'rab olinadi) yoki qisqa belgi, ikkalasi ham kartaga havola.
    const named = await within(d).findByRole('link', { name: '#7 Aziz' });
    expect(named).toHaveAttribute('href', `/clients/${ids[0]}`);
    const other = within(d).getByRole('link', { name: `Mijoz …${ids[1]!.slice(-6)}` });
    expect(other).toHaveAttribute('href', `/clients/${ids[1]}`);
    expect(looked).toEqual([ids[0]]);
    expect(within(d).queryByText(ids[0]!)).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await user.click(within(d).getAllByRole('button', { name: 'Yopish' }).at(-1)!);
    expect(onClose).toHaveBeenCalled();
  });

  it("T55: server xatosi oynada ko'rinadi (403 FORBIDDEN)", async () => {
    server.use(http.post(`${API}/tasks/bulk`, () => apiErrorOf('FORBIDDEN')));
    const { user, onClose } = setup();
    const d = await screen.findByRole('dialog');
    await user.type(within(d).getByLabelText('Vazifa matni'), 'Matn');
    await user.click(within(d).getByRole('button', { name: "Vazifa qo'yish" }));
    expect(await within(d).findByRole('alert')).toHaveTextContent("Ruxsat yo'q");
    expect(onClose).not.toHaveBeenCalled();
  });

  it('T56: takroriy mijozlar tozalanadi (backend takrorsiz kutadi)', async () => {
    const dup = uuid();
    const { user, onClose } = setup(['tasks.bulk'], [dup, dup]);
    const d = await screen.findByRole('dialog');
    await user.type(within(d).getByLabelText('Vazifa matni'), 'Matn');
    // takrorlar tozalanadi (Set): bitta mijoz bilan yuboriladi
    server.use(
      http.post(`${API}/tasks/bulk`, async ({ request }) => {
        const b = (await request.json()) as { clientIds: string[] };
        expect(b.clientIds).toEqual([dup]);
        return HttpResponse.json({ created: 1, updated: 0, skipped: [] });
      }),
    );
    await user.click(within(d).getByRole('button', { name: "Vazifa qo'yish" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(within(d).getByText(/1 ta mijozga/)).toBeInTheDocument();
  });

  it("T57: tasks.bulk ruxsati yo'q — oyna chizilmaydi", () => {
    setup([]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
