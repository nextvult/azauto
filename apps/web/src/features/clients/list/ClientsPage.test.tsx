import type { Permission } from '@azauto/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { uuid } from '@/lib/uuid';
import {
  API,
  apiErrorOf,
  http,
  HttpResponse,
  makeAdmin,
  makeUser,
  server,
  setViewportWidth,
} from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { makeClientCard, makeClientListItem, makeClientCounts } from '../testing/factories';
import {
  clientCountsHandler,
  clientsListHandler,
  usersHandler,
  type RequestLog,
} from '../testing/handlers';
import type { ClientListItem } from '../types';
import ClientsPage from './ClientsPage';

const saveBlob = vi.hoisted(() => vi.fn());
vi.mock('./download', () => ({ saveBlob }));

// jsdom'da o'lcham yo'q: virtual ro'yxat ko'rinadigan balandlikni shu yerdan oladi (F.14.2).
const clientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get: () => 800,
  });
});
afterAll(() => {
  if (clientHeight) Object.defineProperty(HTMLElement.prototype, 'clientHeight', clientHeight);
});
beforeEach(() => saveBlob.mockReset());

const OWNER = { id: uuid(), name: 'Dilshod Operator', role: 'OPERATOR', isActive: true };
const WHOLESALE = { id: uuid(), name: 'Optom Menejer', role: 'WHOLESALE_MANAGER', isActive: true };

type Setup = {
  route?: string;
  items?: readonly ClientListItem[] | ((url: URL) => readonly ClientListItem[]);
  admin?: boolean;
  permissions?: Permission[];
};

function setup(o: Setup = {}) {
  const list: RequestLog = [];
  const counts: RequestLog = [];
  server.use(
    clientsListHandler(o.items ?? [], list),
    clientCountsHandler(makeClientCounts({ ALL: 42, BOUGHT: 7, COMPLAINTS_OPEN: 3 }), counts),
    usersHandler([OWNER, WHOLESALE]),
  );
  const user = o.admin ? makeAdmin() : makeUser();
  const r = renderWithProviders(<ClientsPage />, {
    route: o.route ?? '/clients',
    user,
    ...(o.permissions ? { permissions: o.permissions } : {}),
  });
  return { ...r, list, counts };
}

const rowOf = (name: string) =>
  screen.getByRole('link', { name }).closest<HTMLElement>('[role="row"]')!;

describe("ClientsPage — ro'yxat, tablar, qidiruv", () => {
  it("tablar va sanoqlar: bitta `counts` so'rovi, tab bosilsa URL va so'rov o'zgaradi", async () => {
    const a = makeClientListItem({
      name: 'Ali Valiyev',
      firstVehicle: 'Cobalt · 2020',
      vehicleCount: 3,
    });
    const { list, counts, user, router } = setup({ items: [a] });

    expect(await screen.findByRole('link', { name: 'Ali Valiyev' })).toBeInTheDocument();
    const tabs = screen.getByRole('tablist', { name: 'Mijozlar tablari' });
    // 5 ta tab; so'rov/shikoyat holati — filtr qatoridagi `Segmented` da.
    expect(within(tabs).getAllByRole('tab')).toHaveLength(5);
    await waitFor(() =>
      expect(within(tabs).getByRole('tab', { name: /Hammasi\s*42/ })).toBeInTheDocument(),
    );
    expect(within(tabs).getByRole('tab', { name: /Xarid qilganlar\s*7/ })).toBeInTheDocument();
    expect(within(rowOf('Ali Valiyev')).getByText('Cobalt · 2020')).toBeInTheDocument();
    expect(within(rowOf('Ali Valiyev')).getByText('+2')).toBeInTheDocument();
    expect(list[0]!.searchParams.get('tab')).toBe('ALL');
    expect(list[0]!.searchParams.get('limit')).toBe('20');
    expect(counts).toHaveLength(1);

    await user.click(within(tabs).getByRole('tab', { name: /Xarid qilganlar/ }));
    await waitFor(() => expect(list.at(-1)!.searchParams.get('tab')).toBe('BOUGHT'));
    expect(router.state.location.search).toBe('?tab=BOUGHT');
    // Sanoq tabga bog'liq emas: qayta so'ralmaydi.
    expect(counts).toHaveLength(1);
  });

  it("«Tovar so'rovlari» tabi va holat segmenti: kutmoqda → topildi (`Segmented`)", async () => {
    const item = makeClientListItem({ name: 'Ali', text: 'Moy filtri' });
    const { list, user, router } = setup({ items: [item] });
    const tabs = await screen.findByRole('tablist', { name: 'Mijozlar tablari' });
    await user.click(within(tabs).getByRole('tab', { name: /Tovar so'rovlari/ }));
    await waitFor(() => expect(list.at(-1)!.searchParams.get('tab')).toBe('REQUESTS_PENDING'));
    expect(await screen.findByText('Moy filtri')).toBeInTheDocument();
    // Holat almashtirgichi — `Segmented` (radio guruh) filtr qatorida.
    const pending = screen.getByRole('radio', { name: 'Kutmoqda' });
    expect(pending).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('radio', { name: 'Topildi' }));
    await waitFor(() => expect(list.at(-1)!.searchParams.get('tab')).toBe('REQUESTS_RESOLVED'));
    expect(router.state.location.search).toBe('?tab=REQUESTS_RESOLVED');
    // Tab o'zi tanlangan holda qoladi.
    expect(within(tabs).getByRole('tab', { name: /Tovar so'rovlari/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it("filtrlar URL'dan o'qiladi: admin uchun tab, q va mas'ul so'rovga ketadi", async () => {
    const route = `/clients?tab=COMPLAINTS_OPEN&q=ali&owner=${OWNER.id}`;
    const item = makeClientListItem({ name: 'Ali', text: 'Moy sizib chiqdi' });
    const { list, counts } = setup({ route, admin: true, items: [item] });

    expect(await screen.findByText('Moy sizib chiqdi')).toBeInTheDocument();
    const p = list[0]!.searchParams;
    expect([p.get('tab'), p.get('q'), p.get('ownerId')]).toEqual([
      'COMPLAINTS_OPEN',
      'ali',
      OWNER.id,
    ]);
    expect(counts[0]!.searchParams.get('ownerId')).toBe(OWNER.id);
    expect(counts[0]!.searchParams.get('tab')).toBeNull();
    const owner = await screen.findByRole('combobox', { name: "Mas'ul" });
    await waitFor(() => expect(owner).toHaveValue(OWNER.id));
    // Optom menejer Dona segmenti mijoziga mas'ul bo'la olmaydi (1.9.7) — filtrda ham yo'q.
    expect(within(owner).queryByRole('option', { name: WHOLESALE.name })).toBeNull();
  });

  it('xavfli avatar URL (javascript:) chizilmaydi — bosh harflar; https rasm chiziladi', async () => {
    const bad = makeClientListItem({ name: 'Ali Valiyev', avatarUrl: 'javascript:alert(1)' });
    const good = makeClientListItem({ name: 'Vali', avatarUrl: 'https://cdn.example.uz/a.png' });
    setup({ items: [bad, good] });
    expect(await screen.findByText('Ali Valiyev')).toBeInTheDocument();
    const imgs = [...document.querySelectorAll('.clients-avatar img')].map((i) =>
      i.getAttribute('src'),
    );
    expect(imgs).toEqual(['https://cdn.example.uz/a.png']);
    expect(document.querySelector('.clients-avatar')?.textContent).toBe('AV');
  });

  it("operatorda «Mas'ul» filtri yo'q va URL'dagi `owner` so'rovga qo'shilmaydi (1.5)", async () => {
    const { list } = setup({ route: `/clients?owner=${OWNER.id}`, items: [makeClientListItem()] });
    await waitFor(() => expect(list.length).toBeGreaterThan(0));
    expect(list[0]!.searchParams.get('ownerId')).toBeNull();
    expect(screen.queryByRole('combobox', { name: "Mas'ul" })).toBeNull();
  });

  it("admin mas'ul filtrini tanlasa URL va so'rov yangilanadi", async () => {
    const { list, user, router } = setup({ admin: true, items: [makeClientListItem()] });
    const owner = await screen.findByRole('combobox', { name: "Mas'ul" });
    await screen.findByRole('option', { name: OWNER.name });
    await user.selectOptions(owner, OWNER.id);
    await waitFor(() => expect(list.at(-1)!.searchParams.get('ownerId')).toBe(OWNER.id));
    expect(router.state.location.search).toBe(`?owner=${OWNER.id}`);
  });

  it("T27: qidiruv < 2 belgida so'rov yo'q; 2+ belgida `q` bilan so'rov va URL", async () => {
    const { list, counts, user, router } = setup({ items: [makeClientListItem({ name: 'Ali' })] });
    await screen.findByRole('link', { name: 'Ali' });
    const before = list.length;
    const input = screen.getByRole('searchbox', { name: 'Qidiruv' });

    await user.type(input, 'a');
    await new Promise((r) => setTimeout(r, 400));
    expect(list.length).toBe(before);
    expect(list.every((u) => u.searchParams.get('q') === null)).toBe(true);
    expect(counts.every((u) => u.searchParams.get('q') === null)).toBe(true);

    await user.type(input, 'l');
    await waitFor(() => expect(list.at(-1)!.searchParams.get('q')).toBe('al'));
    await waitFor(() => expect(counts.at(-1)!.searchParams.get('q')).toBe('al'));
    await waitFor(() => expect(router.state.location.search).toBe('?q=al'));
  });

  it("B-01: telefon bo'lagi bo'shliq bilan — so'rovga raqamlar; URL'da yozilgani qoladi", async () => {
    const { list, user, router } = setup({ items: [makeClientListItem({ name: 'Ali' })] });
    await screen.findByRole('link', { name: 'Ali' });
    await user.type(screen.getByRole('searchbox', { name: 'Qidiruv' }), '+998 90 12');
    await waitFor(() => expect(list.at(-1)!.searchParams.get('q')).toBe('9989012'));
    await waitFor(() => expect(router.state.location.search).toBe('?q=%2B998+90+12'));
  });

  it("B-13: faqat belgidan iborat qidiruv — filtr qo'llanmaydi, ishora chiqadi", async () => {
    const { list, user, router } = setup({ items: [makeClientListItem({ name: 'Ali' })] });
    await screen.findByRole('link', { name: 'Ali' });
    await user.type(screen.getByRole('searchbox', { name: 'Qidiruv' }), '%%');
    expect(await screen.findByText('Kamida 2 ta harf yoki raqam kiriting')).toBeInTheDocument();
    expect(list.every((u) => u.searchParams.get('q') === null)).toBe(true);
    expect(router.state.location.search).toBe('');
  });

  it("keyingi sahifa `nextCursor` bilan olinadi (virtual ro'yxat oxiriga yetganda)", async () => {
    const items = Array.from({ length: 25 }, (_, i) =>
      makeClientListItem({ name: `Mijoz-${i + 1}` }),
    );
    const { list } = setup({ items });
    expect(await screen.findByRole('link', { name: 'Mijoz-25' })).toBeInTheDocument();
    expect(list.map((u) => u.searchParams.get('cursor'))).toEqual([null, '20']);
    const table = screen.getByRole('table', { name: 'Mijozlar' });
    expect(table).toHaveAttribute('aria-rowcount', '43');
    expect(rowOf('Mijoz-25')).toHaveAttribute('aria-rowindex', '26');
  });

  it('qator bosilsa karta ochiladi (`/clients/:id`)', async () => {
    const a = makeClientListItem({ name: 'Ali' });
    const { user, router } = setup({ items: [a] });
    await screen.findByRole('link', { name: 'Ali' });
    // Telefon maketdagidek guruhlab ko'rsatiladi: «+998 90 100 00 33».
    await user.click(within(rowOf('Ali')).getByText(/^\+998 90 /));
    expect(router.state.location.pathname).toBe(`/clients/${a.id}`);
  });

  it('F.5.6: qator ustiga kelganda 200 ms dan keyin karta oldindan yuklanadi', async () => {
    const a = makeClientListItem({ name: 'Ali' });
    const card = makeClientCard({ id: a.id, name: 'Ali' });
    const seen: string[] = [];
    server.use(
      http.get(`${API}/clients/:id`, ({ params }) => {
        seen.push(String(params.id));
        return HttpResponse.json(card);
      }),
    );
    const { user, queryClient } = setup({ items: [a] });
    await screen.findByRole('link', { name: 'Ali' });
    await user.hover(rowOf('Ali'));
    expect(seen).toHaveLength(0);
    await waitFor(() => expect(seen).toEqual([a.id]));
    await waitFor(() =>
      expect(queryClient.getQueryData(['clients', 'detail', a.id])).toEqual(card),
    );
  });

  it("telefon ko'rinishi (≤ 680 px): qisqa ustunlar, mashina mijoz ustunida", async () => {
    setViewportWidth(400);
    const a = makeClientListItem({ name: 'Ali', firstVehicle: 'Nexia · 2015', vehicleCount: 1 });
    setup({ items: [a] });
    await screen.findByRole('link', { name: 'Ali' });
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['', 'Mijoz', 'Oxirgi aloqa']);
    expect(within(rowOf('Ali')).getByText('Nexia · 2015')).toBeInTheDocument();
    setViewportWidth(1280);
  });

  it('server xatosi: xato matni va «Qayta urinish»', async () => {
    let fail = true;
    server.use(
      http.get(`${API}/clients`, () =>
        fail ? apiErrorOf('INTERNAL') : HttpResponse.json({ items: [], nextCursor: null }),
      ),
      clientCountsHandler(),
    );
    const { user } = renderWithProviders(<ClientsPage />, { route: '/clients' });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/So'rov raqami/);
    fail = false;
    await user.click(within(alert).getByRole('button', { name: 'Qayta urinish' }));
    expect(await screen.findByText("Hozircha mijoz yo'q")).toBeInTheDocument();
  });
});

describe('ClientsPage — ommaviy amallar', () => {
  it('savatga: tasdiq «N ta mijoz. Qayta tiklash mumkin.» → POST /clients/trash', async () => {
    const a = makeClientListItem({ name: 'Ali' });
    const b = makeClientListItem({ name: 'Vali' });
    const bodies: unknown[] = [];
    server.use(
      http.post(`${API}/clients/trash`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ trashed: 2 });
      }),
    );
    const { user, list } = setup({ admin: true, items: [a, b] });
    await screen.findByRole('link', { name: 'Ali' });
    await user.click(screen.getByRole('checkbox', { name: 'Ali — tanlash' }));
    await user.click(screen.getByRole('checkbox', { name: 'Vali — tanlash' }));
    expect(screen.getByText('2 ta tanlandi')).toBeInTheDocument();
    const loads = list.length;

    await user.click(screen.getByRole('button', { name: 'Savatga' }));
    const dialog = screen.getByRole('dialog', { name: 'Savatga yuborish' });
    expect(within(dialog).getByText('2 ta mijoz. Qayta tiklash mumkin.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Savatga yuborish' }));

    expect(await screen.findByText('2 ta mijoz savatga yuborildi')).toBeInTheDocument();
    expect(bodies).toEqual([{ clientIds: [a.id, b.id] }]);
    await waitFor(() => expect(list.length).toBeGreaterThan(loads));
    expect(screen.queryByText('2 ta tanlandi')).toBeNull();
  });

  it("savatga: server xatosi oynada ko'rsatiladi", async () => {
    server.use(http.post(`${API}/clients/trash`, () => apiErrorOf('INTERNAL')));
    const { user } = setup({ admin: true, items: [makeClientListItem({ name: 'Ali' })] });
    await screen.findByRole('link', { name: 'Ali' });
    await user.click(screen.getByRole('checkbox', { name: 'Hammasini tanlash' }));
    await user.click(screen.getByRole('button', { name: 'Savatga' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Savatga yuborish' }));
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
  });

  it("mas'ul tayinlash: sabab majburiy; xodim va sabab bilan POST /clients/assign", async () => {
    const a = makeClientListItem({ name: 'Ali' });
    const bodies: unknown[] = [];
    server.use(
      http.post(`${API}/clients/assign`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json({ updated: 1 });
      }),
    );
    const { user } = setup({ admin: true, items: [a] });
    await screen.findByRole('link', { name: 'Ali' });
    await user.click(screen.getByRole('checkbox', { name: 'Ali — tanlash' }));
    await user.click(screen.getByRole('button', { name: "Mas'ulni o'zgartirish" }));
    const dialog = screen.getByRole('dialog', { name: /Mas'ulni o'zgartirish/ });
    const owner = await within(dialog).findByRole('combobox', { name: /Yangi mas'ul/ });
    expect(within(owner).queryByRole('option', { name: WHOLESALE.name })).toBeNull();

    await user.click(within(dialog).getByRole('button', { name: "O'zgartirish" }));
    expect(await within(dialog).findAllByText('Majburiy maydon')).toHaveLength(2);
    expect(bodies).toHaveLength(0);

    await user.selectOptions(owner, OWNER.id);
    await user.type(within(dialog).getByRole('textbox', { name: /Sabab/ }), "Ta'tilga chiqdi");
    await user.click(within(dialog).getByRole('button', { name: "O'zgartirish" }));
    expect(await screen.findByText("1 ta mijoz mas'uli o'zgardi")).toBeInTheDocument();
    expect(bodies).toEqual([{ clientIds: [a.id], ownerId: OWNER.id, reason: "Ta'tilga chiqdi" }]);
  });

  it("mas'ul tayinlash: «Mas'ulsiz» → ownerId null; CLIENT_OWNER_INVALID maydon yonida", async () => {
    const bodies: Array<{ ownerId: unknown }> = [];
    let fail = true;
    server.use(
      http.post(`${API}/clients/assign`, async ({ request }) => {
        bodies.push((await request.json()) as { ownerId: unknown });
        return fail ? apiErrorOf('CLIENT_OWNER_INVALID') : HttpResponse.json({ updated: 1 });
      }),
    );
    const { user } = setup({ admin: true, items: [makeClientListItem({ name: 'Ali' })] });
    await screen.findByRole('link', { name: 'Ali' });
    await user.click(screen.getByRole('checkbox', { name: 'Ali — tanlash' }));
    await user.click(screen.getByRole('button', { name: "Mas'ulni o'zgartirish" }));
    const dialog = screen.getByRole('dialog');
    const owner = await within(dialog).findByRole('combobox', { name: /Yangi mas'ul/ });
    await user.selectOptions(owner, within(owner).getByRole('option', { name: "Mas'ulsiz" }));
    await user.type(within(dialog).getByRole('textbox', { name: /Sabab/ }), 'Navbatga');
    await user.click(within(dialog).getByRole('button', { name: "O'zgartirish" }));
    expect(await within(dialog).findByText("Mas'ul xodim noto'g'ri.")).toBeInTheDocument();
    expect(bodies[0]!.ownerId).toBeNull();
    fail = false;
    await user.click(within(dialog).getByRole('button', { name: "O'zgartirish" }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('birlashtirish: aynan 2 ta karta; asosiy tanlanadi → POST /clients/merge', async () => {
    const a = makeClientListItem({ name: 'Ali', number: 11 });
    const b = makeClientListItem({ name: 'Ali 2', number: 12 });
    const c = makeClientListItem({ name: 'Vali', number: 13 });
    const bodies: unknown[] = [];
    let fail = true;
    server.use(
      http.post(`${API}/clients/merge`, async ({ request }) => {
        bodies.push(await request.json());
        return fail
          ? apiErrorOf('CLIENT_MERGE_INVALID')
          : HttpResponse.json(makeClientCard({ id: b.id, name: 'Ali 2' }));
      }),
    );
    // Operatorda ham bor (manba: «Birlashtirish — hamma rolga»).
    const { user, queryClient } = setup({ items: [a, b, c] });
    await screen.findByRole('link', { name: 'Ali' });

    await user.click(screen.getByRole('checkbox', { name: 'Ali — tanlash' }));
    await user.click(screen.getByRole('button', { name: 'Birlashtirish' }));
    expect(await screen.findByText('Birlashtirish uchun 2 ta karta tanlang')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();

    await user.click(screen.getByRole('checkbox', { name: 'Ali 2 — tanlash' }));
    await user.click(screen.getByRole('button', { name: 'Birlashtirish' }));
    const dialog = screen.getByRole('dialog', { name: 'Kartalarni birlashtirish' });
    expect(within(dialog).getByText("Birlashtirishni qaytarib bo'lmaydi.")).toBeInTheDocument();
    await user.selectOptions(
      within(dialog).getByRole('combobox', { name: 'Asosiy karta — ID saqlanadi' }),
      b.id,
    );
    expect(within(dialog).getByText('Savatga tushadi')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Birlashtirish' }));
    expect(
      await within(dialog).findByText("Bu kartalarni birlashtirib bo'lmaydi."),
    ).toBeInTheDocument();

    fail = false;
    await user.click(within(dialog).getByRole('button', { name: 'Birlashtirish' }));
    expect(await screen.findByText('Birlashtirildi — endi bitta karta')).toBeInTheDocument();
    expect(bodies.at(-1)).toEqual({ primaryId: b.id, secondaryId: a.id });
    expect(queryClient.getQueryData(['clients', 'detail', b.id])).toMatchObject({ name: 'Ali 2' });
  });

  it('eksport joriy filtrlar bilan `GET /clients/export.csv` (api.download) chaqiriladi', async () => {
    const seen: URL[] = [];
    server.use(
      http.get(`${API}/clients/export.csv`, ({ request }) => {
        seen.push(new URL(request.url));
        return new HttpResponse('﻿id,name\r\n', {
          headers: { 'Content-Type': 'text/csv; charset=utf-8' },
        });
      }),
    );
    const { user } = setup({
      admin: true,
      route: `/clients?tab=BOUGHT&q=ali&owner=${OWNER.id}`,
      items: [makeClientListItem({ name: 'Ali' })],
    });
    await screen.findByRole('link', { name: 'Ali' });
    await user.click(screen.getByRole('button', { name: 'Excel' }));
    await waitFor(() => expect(saveBlob).toHaveBeenCalledTimes(1));
    const p = seen[0]!.searchParams;
    expect([p.get('tab'), p.get('q'), p.get('ownerId')]).toEqual(['BOUGHT', 'ali', OWNER.id]);
    expect(p.get('cursor')).toBeNull();
    expect(p.get('limit')).toBeNull();
    expect(saveBlob.mock.calls[0]![1]).toBe('clients.csv');
  });

  it('eksport xatosi toast bilan', async () => {
    server.use(http.get(`${API}/clients/export.csv`, () => apiErrorOf('FORBIDDEN')));
    const { user } = setup({ admin: true, items: [makeClientListItem({ name: 'Ali' })] });
    await screen.findByRole('link', { name: 'Ali' });
    await user.click(screen.getByRole('button', { name: 'Excel' }));
    expect(await screen.findAllByText(/Ruxsat yo'q/)).not.toHaveLength(0);
    expect(saveBlob).not.toHaveBeenCalled();
  });

  it("ruxsatsiz amallar ko'rinmaydi: operatorda eksport, savat, tayinlash yo'q", async () => {
    const { user } = setup({ items: [makeClientListItem({ name: 'Ali' })] });
    await screen.findByRole('link', { name: 'Ali' });
    expect(screen.queryByRole('button', { name: 'Excel' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Savat' })).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: 'Ali — tanlash' }));
    expect(screen.getByRole('button', { name: 'Birlashtirish' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: "Mas'ulni o'zgartirish" })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Savatga' })).toBeNull();
  });

  it("ommaviy amal ruxsati umuman bo'lmasa tanlash katagi ham yo'q", async () => {
    setup({ items: [makeClientListItem({ name: 'Ali' })], permissions: [] });
    await screen.findByRole('link', { name: 'Ali' });
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('admin: eksport va savat havolasi bor', async () => {
    setup({ admin: true, items: [makeClientListItem({ name: 'Ali' })] });
    await screen.findByRole('link', { name: 'Ali' });
    expect(screen.getByRole('button', { name: 'Excel' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Savat' })).toHaveAttribute('href', '/clients/trash');
  });
});

describe('ClientsPage — yangi mijoz (1.13.3)', () => {
  async function openForm(o: Setup = {}) {
    const r = setup({ items: [makeClientListItem({ name: 'Ali' })], ...o });
    await screen.findByRole('link', { name: 'Ali' });
    await r.user.click(screen.getByRole('button', { name: 'Yangi mijoz' }));
    const dialog = screen.getByRole('dialog', { name: 'Yangi mijoz' });
    return { ...r, dialog };
  }

  it('validatsiya: ism va telefon majburiy, telefon kamida 9 raqam', async () => {
    const posted = vi.fn();
    server.use(http.post(`${API}/clients`, () => (posted(), HttpResponse.json({}))));
    const { user, dialog } = await openForm();
    await user.click(within(dialog).getByRole('button', { name: 'Mijozni yaratish' }));
    expect(await within(dialog).findAllByText('Majburiy maydon')).toHaveLength(2);
    await user.type(within(dialog).getByRole('textbox', { name: /Ism/ }), 'Ali');
    await user.type(within(dialog).getByRole('textbox', { name: /Telefon/ }), '12345');
    await user.click(within(dialog).getByRole('button', { name: 'Mijozni yaratish' }));
    expect(
      await within(dialog).findByText("Telefon raqami noto'g'ri (kamida 9 raqam)"),
    ).toBeInTheDocument();
    expect(posted).not.toHaveBeenCalled();
  });

  it('muvaffaqiyat: mashina bilan POST /clients, toast va karta ochiladi', async () => {
    const card = makeClientCard({ name: 'Yangi Ali' });
    const bodies: unknown[] = [];
    server.use(
      http.post(`${API}/clients`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(card, { status: 201 });
      }),
      http.get(`${API}/vehicles/models`, () =>
        HttpResponse.json({
          items: [
            {
              id: uuid(),
              make: 'Chevrolet',
              model: 'Cobalt',
              name: 'Chevrolet Cobalt',
              imageUrl: null,
            },
          ],
        }),
      ),
    );
    const { user, dialog, router, queryClient } = await openForm();
    await user.type(within(dialog).getByRole('textbox', { name: /Ism/ }), 'Yangi Ali');
    await user.type(within(dialog).getByRole('textbox', { name: /Telefon/ }), '90 123 45 67');
    await user.type(within(dialog).getByRole('combobox', { name: 'Avtomobil modeli' }), 'Cobalt');
    await user.selectOptions(within(dialog).getByRole('combobox', { name: 'Turi' }), 'PETROL');
    await user.click(within(dialog).getByRole('button', { name: 'Mijozni yaratish' }));

    expect(await screen.findByText('Mijoz yaratildi')).toBeInTheDocument();
    expect(bodies).toEqual([
      {
        name: 'Yangi Ali',
        phone: '90 123 45 67',
        vehicle: { model: 'Cobalt', vehicleTypeCode: 'PETROL' },
      },
    ]);
    expect(router.state.location.pathname).toBe(`/clients/${card.id}`);
    expect(queryClient.getQueryData(['clients', 'detail', card.id])).toEqual(card);
  });

  it('T27: dublikat telefon (409 CLIENT_EXISTS) → mavjud kartani ochish', async () => {
    const existing = uuid();
    server.use(
      http.post(`${API}/clients`, () => apiErrorOf('CLIENT_EXISTS', { clientId: existing })),
    );
    const { user, dialog, router } = await openForm();
    await user.type(within(dialog).getByRole('textbox', { name: /Ism/ }), 'Ali');
    await user.type(within(dialog).getByRole('textbox', { name: /Telefon/ }), '+998901234567');
    await user.click(within(dialog).getByRole('button', { name: 'Mijozni yaratish' }));

    expect(await within(dialog).findByText(/Bu telefonli mijoz bazada bor/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('link', { name: 'Mavjud kartani ochish' }));
    expect(router.state.location.pathname).toBe(`/clients/${existing}`);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('server xatolari: CLIENT_PHONE_INVALID telefon yonida, VALIDATION_ERROR maydonga', async () => {
    let n = 0;
    server.use(
      http.post(`${API}/clients`, () =>
        ++n === 1
          ? apiErrorOf('CLIENT_PHONE_INVALID', { phone: 'x' })
          : apiErrorOf('VALIDATION_ERROR', { fields: { name: ['TOO_LONG'] } }),
      ),
    );
    const { user, dialog } = await openForm();
    await user.type(within(dialog).getByRole('textbox', { name: /Ism/ }), 'Ali');
    await user.type(within(dialog).getByRole('textbox', { name: /Telefon/ }), '+998901234567');
    await user.click(within(dialog).getByRole('button', { name: 'Mijozni yaratish' }));
    expect(
      await within(dialog).findByText("Telefon raqami noto'g'ri (kamida 9 raqam)"),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Mijozni yaratish' }));
    await waitFor(() =>
      expect(within(dialog).getByRole('textbox', { name: /Ism/ })).toHaveAttribute(
        'aria-invalid',
        'true',
      ),
    );
  });
});
