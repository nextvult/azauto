import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { uuid } from '@/lib/uuid';
import { API, apiErrorOf, http, HttpResponse, makeAdmin, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { makeClientCard, makeTrashedClient } from '../testing/factories';
import { trashListHandler, type RequestLog } from '../testing/handlers';
import TrashPage from './TrashPage';

function setup(items = [makeTrashedClient({ name: 'Ali', deletedByName: 'Admin Aka' })]) {
  const log: RequestLog = [];
  server.use(trashListHandler(items, log));
  const r = renderWithProviders(<TrashPage />, { route: '/clients/trash', user: makeAdmin() });
  return { ...r, log, items };
}

const rowOf = (name: string) => screen.getByRole('cell', { name: new RegExp(name) }).closest('tr')!;

describe('TrashPage (1.13.5)', () => {
  it("o'chirilganlar: kim va qachon o'chirgani, birlashtirilgan karta havolasi", async () => {
    const primary = uuid();
    const { log } = setup([
      makeTrashedClient({ name: 'Ali', deletedByName: 'Admin Aka' }),
      makeTrashedClient({ name: 'Vali', mergedIntoId: primary, deletedByName: null }),
    ]);
    expect(await screen.findByText('Ali')).toBeInTheDocument();
    expect(within(rowOf('Ali')).getByText('Admin Aka')).toBeInTheDocument();
    const merged = within(rowOf('Vali')).getByRole('link', {
      name: 'Birlashtirilgan kartani ochish',
    });
    expect(merged).toHaveAttribute('href', `/clients/${primary}`);
    expect(log[0]!.searchParams.get('limit')).toBe('50');
  });

  it("tiklash: POST /clients/:id/restore, toast va ro'yxat qayta so'raladi", async () => {
    const restored: string[] = [];
    const { items, log, user } = setup();
    const target = items[0]!;
    server.use(
      http.post(`${API}/clients/:id/restore`, ({ params }) => {
        restored.push(String(params.id));
        return HttpResponse.json(makeClientCard({ id: target.id, name: target.name }));
      }),
    );
    await screen.findByText('Ali');
    const loads = log.length;
    await user.click(screen.getByRole('button', { name: 'Ali — tiklash' }));
    expect(await screen.findByText('«Ali» tiklandi')).toBeInTheDocument();
    expect(restored).toEqual([target.id]);
    await waitFor(() => expect(log.length).toBeGreaterThan(loads));
  });

  it("tiklash: 409 CLIENT_PHONE_TAKEN → raqam va o'sha kartaga havola", async () => {
    const holder = uuid();
    server.use(
      http.post(`${API}/clients/:id/restore`, () =>
        apiErrorOf('CLIENT_PHONE_TAKEN', { phone: '+998901234567', clientId: holder }),
      ),
    );
    const { user } = setup();
    await screen.findByText('Ali');
    await user.click(screen.getByRole('button', { name: 'Ali — tiklash' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("Tiklab bo'lmaydi: +998901234567 raqami boshqa kartada.");
    expect(within(alert).getByRole('link', { name: "O'sha kartani ochish" })).toHaveAttribute(
      'href',
      `/clients/${holder}`,
    );
  });

  it('tiklash: boshqa server xatosi matn bilan', async () => {
    server.use(http.post(`${API}/clients/:id/restore`, () => apiErrorOf('CLIENT_NOT_FOUND')));
    const { user } = setup();
    await screen.findByText('Ali');
    await user.click(screen.getByRole('button', { name: 'Ali — tiklash' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Mijoz topilmadi.');
  });

  it("bo'sh savat va yuklash xatosi", async () => {
    setup([]);
    expect(await screen.findByText("Savat bo'sh")).toBeInTheDocument();
  });

  it("ro'yxat xatosi: ErrorState", async () => {
    server.use(http.get(`${API}/clients/trash`, () => apiErrorOf('FORBIDDEN')));
    renderWithProviders(<TrashPage />, { route: '/clients/trash', user: makeAdmin() });
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('keyingi sahifa tugma bilan', async () => {
    const items = Array.from({ length: 51 }, (_, i) => makeTrashedClient({ name: `T-${i + 1}` }));
    const { log, user } = setup(items);
    await screen.findByText('T-1');
    await user.click(screen.getByRole('button', { name: 'Yana yuklash' }));
    expect(await screen.findByText('T-51')).toBeInTheDocument();
    expect(log.at(-1)!.searchParams.get('cursor')).toBe('50');
  });
});
