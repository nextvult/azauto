import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { i18n } from '@/i18n';
import { API, HttpResponse, apiError, http, makeAdmin, server } from '@/test';
import { renderWithProviders, type RenderOptions } from '@/test/renderWithProviders';
import StaffPage from './pages/StaffPage';
import StaffSchedulePage from './pages/StaffSchedulePage';
import { staffUser, type StaffMember } from './types';

const ts = (k: string, o: Record<string, unknown> = {}) => i18n.t(`staff:${k}`, o);

let seq = 0;
function makeStaff(over: Partial<StaffMember> = {}): StaffMember {
  const n = ++seq;
  const now = new Date().toISOString();
  return staffUser.parse({
    id: crypto.randomUUID(),
    login: `xodim${n}`,
    name: `Xodim ${n}`,
    role: 'OPERATOR',
    isActive: true,
    phone: null,
    extension: null,
    locale: 'uz',
    lastLoginAt: null,
    createdAt: now,
    updatedAt: now,
    version: 0,
    ...over,
  });
}

function mockUsers(pages: StaffMember[][], log: URL[] = []) {
  server.use(
    http.get(`${API}/users`, ({ request }) => {
      const url = new URL(request.url);
      log.push(url);
      const cursor = url.searchParams.get('cursor');
      const idx = cursor ? pages.findIndex((p) => p.at(-1)?.id === cursor) + 1 : 0;
      const items = pages[idx] ?? [];
      const nextCursor = idx < pages.length - 1 ? (items.at(-1)?.id ?? null) : null;
      return HttpResponse.json({ items, nextCursor });
    }),
  );
  return log;
}

const renderPage = (o: RenderOptions = {}) =>
  renderWithProviders(<StaffPage />, { route: '/staff', user: makeAdmin(), ...o });

describe('/staff — Xodimlar (maket 16)', () => {
  it('haqiqiy /users: hamma sahifa yuklanadi, kartada ism, rol, ichki raqam; chip va qidiruv filtrlaydi', async () => {
    const ali = makeStaff({ name: 'Ali Valiyev', login: 'ali', role: 'ADMIN' });
    const dil = makeStaff({ name: 'Dilnoza Yusupova', login: 'dilnoza', extension: '101' });
    const opt = makeStaff({
      name: 'Ulugbek Tursunov',
      login: 'ulugbek',
      role: 'WHOLESALE_MANAGER',
    });
    const log = mockUsers([[ali, dil], [opt]]);
    const { user } = renderPage();
    expect(await screen.findByText('Ulugbek Tursunov')).toBeInTheDocument();
    // Kartadagi ism — shu xodimning oylik hisobi (umumiy `/payroll` emas).
    expect(screen.getByRole('link', { name: 'Dilnoza Yusupova' })).toHaveAttribute(
      'href',
      `/payroll?xodim=${dil.id}`,
    );
    // Namuna davomat kartalarida ro'yxatda yo'q odamlarning ismi chiqmaydi.
    expect(screen.queryByText('Otabek Nazarov')).not.toBeInTheDocument();
    expect(log).toHaveLength(2);
    expect(log[0]!.searchParams.get('limit')).toBe('100');
    expect(screen.getByText(ts('card.ext', { n: '101' }))).toBeInTheDocument();
    expect(screen.getAllByText(ts('card.kind.auto'))).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: `${ts('chips.WHOLESALE_MANAGER')} 1` }));
    expect(screen.queryByText('Dilnoza Yusupova')).not.toBeInTheDocument();
    expect(screen.getByText('Ulugbek Tursunov')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: `${ts('chips.all')} 3` }));
    await user.type(screen.getByRole('searchbox', { name: ts('filter.search') }), 'zzz');
    expect(await screen.findByText(ts('team.emptyTitle'))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: ts('team.reset') }));
    expect(await screen.findByText('Dilnoza Yusupova')).toBeInTheDocument();
  });

  it("xodim qo'shish: tekshiruv, so'ng POST /users va ro'yxat yangilanadi", async () => {
    mockUsers([[makeStaff({ name: 'Ali' })]]);
    const posts: unknown[] = [];
    server.use(
      http.post(`${API}/users`, async ({ request }) => {
        posts.push(await request.json());
        return HttpResponse.json(makeStaff({ name: 'Yangi Xodim', login: 'yangi' }), {
          status: 201,
        });
      }),
    );
    const { user } = renderPage();
    await screen.findByText('Ali');
    await user.click(screen.getByRole('button', { name: ts('page.add') }));
    const dlg = screen.getByRole('dialog');
    await user.click(within(dlg).getByRole('button', { name: ts('dialog.save') }));
    expect(await within(dlg).findByText(ts('dialog.errors.name'))).toBeInTheDocument();
    expect(posts).toHaveLength(0);

    await user.type(within(dlg).getByLabelText(new RegExp(`^${ts('dialog.name')}`)), 'Yangi Xodim');
    await user.type(within(dlg).getByLabelText(new RegExp(`^${ts('dialog.login')}`)), 'Yangi');
    await user.click(within(dlg).getByRole('button', { name: ts('dialog.generate') }));
    await user.selectOptions(
      within(dlg).getByLabelText(new RegExp(`^${ts('dialog.role')}`)),
      'WHOLESALE_MANAGER',
    );
    await user.click(within(dlg).getByRole('button', { name: ts('dialog.save') }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts[0]).toMatchObject({
      name: 'Yangi Xodim',
      login: 'yangi',
      role: 'WHOLESALE_MANAGER',
    });
    expect((posts[0] as { password: string }).password).toHaveLength(10);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('login band — xato maydon yonida', async () => {
    mockUsers([[makeStaff({ name: 'Ali' })]]);
    server.use(http.post(`${API}/users`, () => apiError(409, 'USER_LOGIN_TAKEN')));
    const { user } = renderPage();
    await screen.findByText('Ali');
    await user.click(screen.getByRole('button', { name: ts('page.add') }));
    const dlg = screen.getByRole('dialog');
    await user.type(within(dlg).getByLabelText(new RegExp(`^${ts('dialog.name')}`)), 'Bir');
    await user.type(within(dlg).getByLabelText(new RegExp(`^${ts('dialog.login')}`)), 'ali');
    await user.type(
      within(dlg).getByLabelText(new RegExp(`^${ts('dialog.password')}`)),
      'Parol-2026',
    );
    await user.click(within(dlg).getByRole('button', { name: ts('dialog.save') }));
    expect(await within(dlg).findByText(i18n.t('errors:USER_LOGIN_TAKEN'))).toBeInTheDocument();
  });

  it("users.manage yo'q — qo'shish va tahrir tugmalari yo'q", async () => {
    mockUsers([[makeStaff({ name: 'Ali' })]]);
    renderPage({ permissions: ['users.read'] });
    await screen.findByText('Ali');
    expect(screen.queryByRole('button', { name: ts('page.add') })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: ts('card.edit', { name: 'Ali' }) }),
    ).not.toBeInTheDocument();
  });

  it("403 — ruxsat yo'qligi xabari", async () => {
    server.use(http.get(`${API}/users`, () => apiError(403, 'FORBIDDEN')));
    renderPage();
    expect(await screen.findByText(ts('forbidden'))).toBeInTheDocument();
  });

  it("sahifa tablari — havolalar (marshrut), ruxsat bo'yicha; jamoa tabida sanoq", async () => {
    mockUsers([[makeStaff(), makeStaff()]]);
    renderPage({ permissions: ['users.read', 'attendance.self'] });
    const nav = screen.getByRole('navigation', { name: ts('page.sections') });
    const team = within(nav).getByRole('link', { name: new RegExp(ts('tabs.team')) });
    expect(team).toHaveAttribute('aria-current', 'page');
    await waitFor(() => expect(team).toHaveTextContent('2'));
    expect(within(nav).getByRole('link', { name: ts('tabs.schedule') })).toHaveAttribute(
      'href',
      '/staff/schedule',
    );
    expect(within(nav).getByRole('link', { name: ts('tabs.mine') })).toHaveAttribute(
      'href',
      '/payroll/my',
    );
    expect(within(nav).queryByRole('link', { name: ts('tabs.payroll') })).not.toBeInTheDocument();
  });

  it("ish jadvali (namuna, /staff/schedule): /users so'ralmaydi; hafta/oy, qator tanlash, saqlash", async () => {
    const log = mockUsers([[makeStaff()]]);
    const { user } = renderWithProviders(<StaffSchedulePage />, {
      route: '/staff/schedule',
      user: makeAdmin(),
    });
    const table = await screen.findByRole('table', { name: ts('schedule.title') });
    expect(log).toHaveLength(0);
    expect(within(table).getAllByRole('columnheader')).toHaveLength(9);
    await user.click(within(table).getByRole('button', { name: /Bekzod Rahimov/ }));
    expect(screen.getByRole('heading', { name: 'Bekzod Rahimov' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: ts('schedule.next') }));
    expect(screen.getByText(/21 – 27-dekabr, 2026/)).toBeInTheDocument();

    const start = screen.getByLabelText(ts('schedule.form.start'));
    await user.clear(start);
    await user.type(start, '9');
    await user.click(screen.getByRole('button', { name: ts('schedule.form.save') }));
    expect(screen.getByText(ts('schedule.form.badTime'))).toBeInTheDocument();
    await user.clear(start);
    await user.type(start, '08:30');
    await user.click(screen.getByRole('button', { name: ts('schedule.form.save') }));
    expect(await screen.findByText(ts('schedule.form.saved'))).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: ts('schedule.month') }));
    expect(within(table).getAllByRole('columnheader')).toHaveLength(33);
  });
});
