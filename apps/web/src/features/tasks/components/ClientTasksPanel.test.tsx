import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uuid } from '@/lib/uuid';
import { API, apiError, http, HttpResponse, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { NOW, makeTaskCard, makeTaskDetail } from '../testing/factories';
import type { ClientTasks } from '../types';
import { BulkTaskButton } from './BulkTaskButton';
import { ClientTasksPanel } from './ClientTasksPanel';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) });
});
afterEach(() => {
  vi.useRealTimers();
});

const clientId = uuid();
const dealId = uuid();

function mockClientTasks(data: ClientTasks | Response) {
  server.use(
    http.get(`${API}/clients/:id/tasks`, () =>
      data instanceof Response ? data : HttpResponse.json(data),
    ),
  );
}

describe('ClientTasksPanel: mijoz kartasidagi vazifa qatori (manba 6.8)', () => {
  it('asosiy vazifa, «+ Vazifa» va qolgan ochiq vazifalar; yaratishda mijoz va murojaat', async () => {
    const primary = makeTaskCard({ text: 'Qo‘ng‘iroq qilish', dueAt: '2026-12-14T10:00:00.000Z' });
    const other = makeTaskCard({ text: 'Taklif yuborish' });
    mockClientTasks({ primaryTask: primary, open: [primary, other], recentDone: [] });
    let body: Record<string, unknown> = {};
    server.use(
      http.post(`${API}/tasks`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ task: makeTaskDetail(), action: 'CREATED' }, { status: 201 });
      }),
    );
    const { user } = renderWithProviders(<ClientTasksPanel clientId={clientId} dealId={dealId} />);
    const panel = await screen.findByRole('region', { name: 'Mijoz vazifalari' });
    expect(
      within(panel).getByRole('button', { name: 'Asosiy vazifa: bugun 15:00' }),
    ).toBeInTheDocument();
    // Asosiy vazifa ro'yxatda takrorlanmaydi.
    expect(within(panel).getAllByRole('listitem')).toHaveLength(1);
    expect(within(panel).getByText('Taklif yuborish')).toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: 'Yangi vazifa' }));
    const d = await screen.findByRole('dialog', { name: 'Yangi vazifa' });
    await user.click(within(d).getByRole('button', { name: 'Vazifani saqlash' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(body).toMatchObject({ clientId, dealId });
  });

  it("vazifa yo'q — ogohlantirish belgisi bilan «Vazifa yo'q» (bosilsa yaratish)", async () => {
    mockClientTasks({ primaryTask: null, open: [], recentDone: [] });
    renderWithProviders(<ClientTasksPanel clientId={clientId} />);
    const button = await screen.findByRole('button', { name: "Vazifa yo'q — Vazifa qo'yish" });
    expect(button).toHaveTextContent("Vazifa yo'q");
    expect(button.querySelector('span[aria-hidden="true"] svg')).not.toBeNull();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('server xatosi — xato va «Qayta urinish»', async () => {
    mockClientTasks(apiError(500, 'INTERNAL'));
    renderWithProviders(<ClientTasksPanel clientId={clientId} />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Qayta urinish' })).toBeInTheDocument();
  });
});

describe('BulkTaskButton: mijozlar ro‘yxatidagi ommaviy amal (3.9)', () => {
  it("vazifalar qo'yilgach oyna yopilganda tanlov tozalanadi (onDone)", async () => {
    server.use(
      http.post(`${API}/tasks/bulk`, () =>
        HttpResponse.json({ created: 2, updated: 0, skipped: [] }),
      ),
    );
    const onDone = vi.fn();
    const { user } = renderWithProviders(
      <BulkTaskButton clientIds={[uuid(), uuid()]} onDone={onDone} />,
      { permissions: ['tasks.bulk'] },
    );
    await user.click(screen.getByRole('button', { name: "Vazifa qo'yish" }));
    const d = await screen.findByRole('dialog', { name: 'Ommaviy vazifa' });
    await user.type(within(d).getByLabelText(/Vazifa matni/), 'Aksiya haqida yozish');
    await user.click(within(d).getByRole('button', { name: "Vazifa qo'yish" }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onDone).toHaveBeenCalledOnce();
  });
});
