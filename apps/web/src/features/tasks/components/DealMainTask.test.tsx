import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uuid } from '@/lib/uuid';
import { API, http, HttpResponse, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { NOW, makeTaskCard, makeTaskDetail } from '../testing/factories';
import { DealMainTask } from './DealMainTask';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW) });
});
afterEach(() => {
  vi.useRealTimers();
});

const clientId = uuid();
const dealId = uuid();

describe('DealMainTask: doska kartochkasidagi asosiy vazifa (3.11)', () => {
  it("T58: vazifa bor — soat belgisi bilan «bugun 15:00»; muddati o'tgan bo'lsa belgilanadi", () => {
    const { container } = renderWithProviders(
      <DealMainTask
        primaryTask={{ dueAt: '2026-12-14T10:00:00.000Z', isOverdue: true }}
        clientId={clientId}
      />,
    );
    expect(screen.getByRole('button', { name: 'Asosiy vazifa: bugun 15:00' })).toHaveTextContent(
      'bugun 15:00',
    );
    expect(container.querySelector('.deal-main-task')).toHaveAttribute('data-overdue', 'true');
  });

  it("T59: vazifa yo'q — ogohlantirish belgisi bilan «Vazifa yo'q»; bosilsa yaratish oynasi (mijoz va murojaat bilan)", async () => {
    let body: { clientId?: string; dealId?: string } = {};
    server.use(
      http.post(`${API}/tasks`, async ({ request }) => {
        body = (await request.json()) as typeof body;
        return HttpResponse.json({ task: makeTaskDetail(), action: 'CREATED' }, { status: 201 });
      }),
    );
    const { user, container } = renderWithProviders(
      <DealMainTask primaryTask={null} clientId={clientId} dealId={dealId} />,
    );
    expect(container.querySelector('.deal-main-task')).toHaveAttribute('data-empty', 'true');
    await user.click(screen.getByRole('button', { name: "Vazifa yo'q — Vazifa qo'yish" }));
    const d = await screen.findByRole('dialog', { name: 'Yangi vazifa' });
    await user.click(within(d).getByRole('button', { name: 'Vazifani saqlash' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(body).toMatchObject({ clientId, dealId });
  });

  it("T60: doska kartochkasida `id` yo'q — bosilganda mijoz vazifalaridan topilib tahrir oynasi ochiladi", async () => {
    const task = makeTaskCard({ id: uuid(), text: 'Asosiy' });
    server.use(
      http.get(`${API}/clients/${clientId}/tasks`, () =>
        HttpResponse.json({ primaryTask: task, open: [task], recentDone: [] }),
      ),
      http.get(`${API}/tasks/${task.id}`, () => HttpResponse.json(makeTaskDetail({ ...task }))),
    );
    const { user } = renderWithProviders(
      <DealMainTask
        primaryTask={{ dueAt: '2026-12-16T10:00:00.000Z', isOverdue: false }}
        clientId={clientId}
        dealId={dealId}
      />,
    );
    await user.click(screen.getByRole('button', { name: /Asosiy vazifa/ }));
    const d = await screen.findByRole('dialog', { name: 'Vazifa va keyingi aloqa' });
    expect(await within(d).findByLabelText('Nima qilish kerak')).toHaveValue('Asosiy');
  });

  it("T61: `id` bor (murojaat DTO'si) — to'g'ridan-to'g'ri tahrir oynasi", async () => {
    const task = makeTaskCard({ id: uuid(), text: 'Bevosita' });
    server.use(
      http.get(`${API}/tasks/${task.id}`, () => HttpResponse.json(makeTaskDetail({ ...task }))),
    );
    const { user } = renderWithProviders(
      <DealMainTask
        primaryTask={{ id: task.id, dueAt: '2026-12-15T10:00:00.000Z', isOverdue: false }}
        clientId={clientId}
      />,
    );
    expect(screen.getByRole('button', { name: /ertaga 15:00/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Asosiy vazifa/ }));
    expect(await screen.findByLabelText('Nima qilish kerak')).toHaveValue('Bevosita');
  });

  it("T62: ixcham (doska kartochkasi) — vazifa yo'q: faqat ⚠ belgi, «Vazifa yo'q» nom va `title` da", () => {
    renderWithProviders(<DealMainTask primaryTask={null} clientId={clientId} compact />);
    const button = screen.getByRole('button', { name: "Vazifa yo'q — Vazifa qo'yish" });
    expect(button).toHaveAttribute('title', "Vazifa yo'q");
    expect(button).not.toHaveTextContent("Vazifa yo'q");
    expect(button.querySelector('span[aria-hidden="true"] svg')).not.toBeNull();
  });

  it("T62b: ixcham — bugungi vazifa faqat vaqt bilan, nomda to'liq muddat", () => {
    renderWithProviders(
      <DealMainTask
        primaryTask={{ dueAt: '2026-12-14T10:00:00.000Z', isOverdue: false }}
        clientId={clientId}
        compact
      />,
    );
    expect(screen.getByRole('button', { name: 'Asosiy vazifa: bugun 15:00' })).toHaveTextContent(
      /^15:00$/,
    );
  });
});
