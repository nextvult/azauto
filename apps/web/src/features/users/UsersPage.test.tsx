import { act, screen, waitFor, within } from '@testing-library/react';
import { Outlet } from 'react-router';
import { describe, expect, it } from 'vitest';
import { RouteGuards } from '@/app/guards/RouteGuards';
import { i18n } from '@/i18n';
import {
  API,
  HttpResponse,
  apiError,
  apiErrorOf,
  http,
  makeAdmin,
  makeSession,
  makeUser,
  server,
  triggerIntersection,
} from '@/test';
import { renderRoutes, renderWithProviders, type RenderOptions } from '@/test/renderWithProviders';
import { generatePassword, GENERATED_PASSWORD_LENGTH } from './password';
import UsersPage from './pages/UsersPage';
import { usersRoutes } from './routes';
import { staffUser, type StaffUser } from './schemas';
import { buildPatch } from './useStaffForm';

const tu = (k: string, o: Record<string, unknown> = {}) => i18n.t(`users:${k}`, o);

let seq = 0;
/** `GET /users` elementi — backend `userFullSelect` shakli (schemas.ts bilan tekshiriladi). */
function makeStaff(over: Partial<StaffUser> = {}): StaffUser {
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

type Captured = { url: URL; method: string; body: unknown };

/** `GET /users`: sahifalar ketma-ket (kursor bo'yicha), har so'rov yoziladi. */
function mockUsers(pages: StaffUser[][], log: URL[] = []) {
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

function capture(method: 'post' | 'patch' | 'delete', path: string, res: () => Response) {
  const calls: Captured[] = [];
  server.use(
    http[method](`${API}${path}`, async ({ request }) => {
      const text = await request.text();
      calls.push({ url: new URL(request.url), method, body: text ? JSON.parse(text) : null });
      return res();
    }),
  );
  return calls;
}

function renderPage(o: RenderOptions = {}) {
  const me = o.user ?? makeAdmin();
  return renderWithProviders(<UsersPage />, { route: '/settings/users', ...o, user: me });
}

const dialog = () => screen.getByRole('dialog');

describe("F.8.1 /settings/users — ro'yxat (F.5.3, F.5.4)", () => {
  it('T-U1: xodimlar jadvali, rol nomi i18n dan, holat va limit=50', async () => {
    const log = mockUsers([
      [
        makeStaff({ name: 'Ali', login: 'ali', role: 'ADMIN', extension: '101' }),
        makeStaff({ name: 'Vali', login: 'vali', isActive: false }),
      ],
    ]);
    renderPage();
    const table = await screen.findByRole('table', { name: tu('list.caption') });
    expect(within(table).getByText('Ali')).toBeInTheDocument();
    expect(within(table).getByText(i18n.t('shell:roles.ADMIN'))).toBeInTheDocument();
    expect(within(table).getByText('101')).toBeInTheDocument();
    expect(within(table).getByText(tu('status.inactive'))).toBeInTheDocument();
    expect(log[0]!.searchParams.get('limit')).toBe('50');
    expect(log[0]!.searchParams.has('q')).toBe(false);
  });

  it("T-U2: qidiruv — 1 belgida so'rov yo'q, ≥ 2 belgida debounce bilan `q`", async () => {
    const log = mockUsers([[makeStaff({ name: 'Ali' })]]);
    const { user } = renderPage();
    await screen.findByRole('table');
    const input = screen.getByLabelText(tu('filters.search'));
    await user.type(input, 'a');
    await new Promise((r) => setTimeout(r, 350));
    expect(log.every((u) => !u.searchParams.has('q'))).toBe(true);
    await user.type(input, 'l');
    await waitFor(() => expect(log.at(-1)!.searchParams.get('q')).toBe('al'));
    // Debounce: oraliq qiymat bilan so'rov yo'q.
    expect(log.filter((u) => u.searchParams.has('q'))).toHaveLength(1);
  });

  it("T-U3: rol va holat filtrlari so'rovga tushadi; bo'sh natija — «topilmadi»", async () => {
    const log: URL[] = [];
    server.use(
      http.get(`${API}/users`, ({ request }) => {
        const url = new URL(request.url);
        log.push(url);
        const items = url.searchParams.has('role') ? [] : [makeStaff()];
        return HttpResponse.json({ items, nextCursor: null });
      }),
    );
    const { user } = renderPage();
    await screen.findByRole('table');
    await user.selectOptions(screen.getByLabelText(tu('filters.status')), 'inactive');
    await user.selectOptions(screen.getByLabelText(tu('filters.role')), 'WHOLESALE_MANAGER');
    await screen.findByText(tu('list.emptyFiltered'));
    const last = log.at(-1)!;
    expect(last.searchParams.get('role')).toBe('WHOLESALE_MANAGER');
    expect(last.searchParams.get('isActive')).toBe('false');
    // «Filtrni tozalash» — hamma filtr bir yo'la olinadi
    await user.click(screen.getByRole('button', { name: tu('filters.reset') }));
    await screen.findByRole('table');
    expect(screen.getByLabelText(tu('filters.role'))).toHaveValue('');
    expect(screen.getByLabelText(tu('filters.status'))).toHaveValue('');
  });

  it("T-U3b: filtrlar URL'da — yangilanganda saqlanadi, noma'lum qiymat tashlanadi", async () => {
    const log: URL[] = [];
    server.use(
      http.get(`${API}/users`, ({ request }) => {
        log.push(new URL(request.url));
        return HttpResponse.json({ items: [makeStaff()], nextCursor: null });
      }),
    );
    const { user, router } = renderPage({
      route: '/settings/users?q=ali&role=OPERATOR&status=inactive',
    });
    await screen.findByRole('table');
    expect(screen.getByLabelText(tu('filters.search'))).toHaveValue('ali');
    expect(screen.getByLabelText(tu('filters.role'))).toHaveValue('OPERATOR');
    expect(screen.getByLabelText(tu('filters.status'))).toHaveValue('inactive');
    const first = log.at(-1)!;
    expect(first.searchParams.get('q')).toBe('ali');
    expect(first.searchParams.get('role')).toBe('OPERATOR');
    expect(first.searchParams.get('isActive')).toBe('false');

    await user.selectOptions(screen.getByLabelText(tu('filters.status')), 'active');
    expect(router.state.location.search).toContain('status=active');
    await user.selectOptions(screen.getByLabelText(tu('filters.role')), '');
    expect(router.state.location.search).not.toContain('role=');
    await user.clear(screen.getByLabelText(tu('filters.search')));
    await user.type(screen.getByLabelText(tu('filters.search')), 'vali');
    await waitFor(() => expect(router.state.location.search).toContain('q=vali'));
  });

  it("T-U3c: URL'dagi noto'g'ri rol/holat so'rovga tushmaydi", async () => {
    const log: URL[] = [];
    server.use(
      http.get(`${API}/users`, ({ request }) => {
        log.push(new URL(request.url));
        return HttpResponse.json({ items: [makeStaff()], nextCursor: null });
      }),
    );
    renderPage({ route: '/settings/users?role=HACKER&status=maybe' });
    await screen.findByRole('table');
    expect(log.at(-1)!.searchParams.has('role')).toBe(false);
    expect(log.at(-1)!.searchParams.has('isActive')).toBe(false);
  });

  it('T-U4: keyingi sahifa — tugma va pastga yetganda (kursor bilan)', async () => {
    const p1 = [makeStaff({ name: 'Birinchi' })];
    const p2 = [makeStaff({ name: 'Ikkinchi' })];
    const p3 = [makeStaff({ name: 'Uchinchi' })];
    const log = mockUsers([p1, p2, p3]);
    const { user } = renderPage();
    await screen.findByText('Birinchi');
    await user.click(screen.getByRole('button', { name: tu('list.loadMore') }));
    await screen.findByText('Ikkinchi');
    expect(log[1]!.searchParams.get('cursor')).toBe(p1[0]!.id);
    // IntersectionObserver: sentinel ko'rinsa keyingi sahifa.
    const sentinel = screen.getByRole('button', {
      name: tu('list.loadMore'),
    }).previousElementSibling;
    expect(sentinel).not.toBeNull();
    act(() => triggerIntersection(sentinel!));
    await screen.findByText('Uchinchi');
    expect(screen.getByText('Birinchi')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: tu('list.loadMore') })).not.toBeInTheDocument();
  });

  it("T-U5: bo'sh ro'yxat — «Yangi xodim» taklifi", async () => {
    mockUsers([[]]);
    renderPage();
    expect(await screen.findByText(tu('list.empty'))).toBeInTheDocument();
  });

  it('T-U6: server xatosi — xato matni va qayta urinish', async () => {
    let fail = true;
    server.use(
      http.get(`${API}/users`, () =>
        fail
          ? apiError(500, 'INTERNAL')
          : HttpResponse.json({ items: [makeStaff({ name: 'Ali' })], nextCursor: null }),
      ),
    );
    const { user } = renderPage();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/req-\d+/);
    fail = false;
    await user.click(within(alert).getByRole('button', { name: i18n.t('common:retry') }));
    expect(await screen.findByText('Ali')).toBeInTheDocument();
  });
});

describe('F.8.1 /settings/users — yaratish (manba 4.11)', () => {
  async function openCreate() {
    mockUsers([[makeStaff({ name: 'Ali' })]]);
    const r = renderPage();
    await screen.findByText('Ali');
    await r.user.click(screen.getAllByRole('button', { name: tu('add') })[0]!);
    return r;
  }

  it("T-U7: muvaffaqiyat — login normallashtiriladi, bo'sh telefon null, toast, ro'yxat yangilanadi", async () => {
    const calls = capture('post', '/users', () =>
      HttpResponse.json(makeStaff({ login: 'ali vali' }), { status: 201 }),
    );
    const { user } = await openCreate();
    const d = dialog();
    await user.type(within(d).getByLabelText(tu('form.login')), '  Ali   VALI ');
    await user.type(within(d).getByLabelText(tu('form.name')), 'Ali Valiyev');
    await user.selectOptions(within(d).getByLabelText(tu('form.role')), 'OPERATOR');
    await user.type(within(d).getByLabelText(tu('form.extension')), '102');
    await user.type(within(d).getByLabelText(tu('form.password')), 'parol1234');
    await user.click(within(d).getByRole('button', { name: i18n.t('common:save') }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]!.body).toEqual({
      login: 'ali vali',
      password: 'parol1234',
      name: 'Ali Valiyev',
      role: 'OPERATOR',
      phone: null,
      extension: '102',
      locale: 'uz',
    });
    expect(await screen.findByText(tu('toast.created'))).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('T-U8: login band — maydon xatosi, oyna ochiq', async () => {
    capture('post', '/users', () => apiErrorOf('USER_LOGIN_TAKEN'));
    const { user } = await openCreate();
    const d = dialog();
    await user.type(within(d).getByLabelText(tu('form.login')), 'ali');
    await user.type(within(d).getByLabelText(tu('form.name')), 'Ali');
    await user.selectOptions(within(d).getByLabelText(tu('form.role')), 'ADMIN');
    await user.type(within(d).getByLabelText(tu('form.password')), 'parol1234');
    await user.click(within(d).getByRole('button', { name: i18n.t('common:save') }));

    const login = within(d).getByLabelText(tu('form.login'));
    await waitFor(() => expect(login).toHaveAttribute('aria-invalid', 'true'));
    expect(within(d).getByText(i18n.t('errors:USER_LOGIN_TAKEN'))).toBeInTheDocument();
    expect(dialog()).toBeInTheDocument();
    // Xabar faqat formada — global toast takrorlamaydi.
    expect(screen.getAllByText(i18n.t('errors:USER_LOGIN_TAKEN'))).toHaveLength(1);
  });

  it("T-U9: mijoz validatsiyasi — so'rov ketmaydi; server VALIDATION_ERROR ham maydonga", async () => {
    const calls = capture('post', '/users', () =>
      apiErrorOf('VALIDATION_ERROR', { fields: { phone: ['PHONE_FORMAT'] } }),
    );
    const { user } = await openCreate();
    const d = dialog();
    await user.type(within(d).getByLabelText(tu('form.login')), 'a@');
    await user.type(within(d).getByLabelText(tu('form.password')), 'qisqa');
    await user.type(within(d).getByLabelText(tu('form.phone')), '998');
    await user.click(within(d).getByRole('button', { name: i18n.t('common:save') }));

    expect(await within(d).findByText(tu('validation.login'))).toBeInTheDocument();
    expect(within(d).getByText(tu('validation.name'))).toBeInTheDocument();
    expect(within(d).getByText(tu('validation.role'))).toBeInTheDocument();
    expect(within(d).getByText(tu('validation.phone'))).toBeInTheDocument();
    expect(
      within(d).getByText(tu('validation.password', { min: 8, max: 128 })),
    ).toBeInTheDocument();
    expect(calls).toHaveLength(0);

    // To'g'rilab yuborilganda server maydon xatosi (F.4.6 mapFieldErrors).
    await user.clear(within(d).getByLabelText(tu('form.login')));
    await user.type(within(d).getByLabelText(tu('form.login')), 'ali');
    await user.type(within(d).getByLabelText(tu('form.name')), 'Ali');
    await user.selectOptions(within(d).getByLabelText(tu('form.role')), 'OPERATOR');
    await user.clear(within(d).getByLabelText(tu('form.phone')));
    await user.type(within(d).getByLabelText(tu('form.phone')), '+998901234567');
    await user.type(within(d).getByLabelText(tu('form.password')), '12345');
    await user.click(within(d).getByRole('button', { name: i18n.t('common:save') }));
    await waitFor(() => expect(calls).toHaveLength(1));
    await waitFor(() =>
      expect(within(d).getByLabelText(tu('form.phone'))).toHaveAttribute('aria-invalid', 'true'),
    );
  });

  it("T-U10: «Parol yaratish» — 10 belgili parol maydonga yoziladi va ko'rinadi", async () => {
    const { user } = await openCreate();
    const d = dialog();
    await user.click(within(d).getByRole('button', { name: tu('form.generatePassword') }));
    const input = within(d).getByLabelText(tu('form.password'));
    expect(input).toHaveAttribute('type', 'text');
    expect((input as HTMLInputElement).value).toHaveLength(GENERATED_PASSWORD_LENGTH);
    await user.click(within(d).getByRole('button', { name: tu('form.hidePassword') }));
    expect(input).toHaveAttribute('type', 'password');
  });

  it("T-U11: o'chiq bo'limdagi rol tanlab bo'lmaydi (0.2.2)", async () => {
    server.use(
      http.get(`${API}/settings/public`, () =>
        HttpResponse.json({ 'company.segments': ['RETAIL'], 'company.timezone': 'Asia/Tashkent' }),
      ),
    );
    const { user } = await openCreate();
    const select = within(dialog()).getByLabelText(tu('form.role'));
    await waitFor(() =>
      expect(within(select).getByRole('option', { name: /WHOLESALE|Optom/ })).toBeDisabled(),
    );
    await user.click(within(dialog()).getByRole('button', { name: i18n.t('common:cancel') }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe("F.8.1 /settings/users — tahrirlash, parol, o'chirish", () => {
  it("T-U12: tahrirlash — faqat o'zgargan maydon + version (PATCH)", async () => {
    const target = makeStaff({ name: 'Ali', login: 'ali', version: 3, phone: '+998901112233' });
    mockUsers([[target]]);
    const patches = capture('patch', `/users/${target.id}`, () =>
      HttpResponse.json({ ...target, name: 'Ali Valiyev', phone: null, version: 4 }),
    );
    const { user } = renderPage();
    await user.click(
      await screen.findByRole('button', { name: tu('actions.editOf', { name: 'Ali' }) }),
    );
    const d = dialog();
    expect(
      within(d).getByRole('heading', { name: tu('form.editTitle', { login: 'ali' }) }),
    ).toBeInTheDocument();
    await user.clear(within(d).getByLabelText(tu('form.name')));
    await user.type(within(d).getByLabelText(tu('form.name')), 'Ali Valiyev');
    await user.clear(within(d).getByLabelText(tu('form.phone')));
    await user.click(within(d).getByRole('button', { name: i18n.t('common:save') }));

    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0]!.body).toEqual({ version: 3, name: 'Ali Valiyev', phone: null });
    expect(await screen.findByText(tu('toast.updated'))).toBeInTheDocument();
  });

  it("T-U13: parol o'rnatish — faqat parol bo'lsa PATCH yo'q, POST /users/:id/password", async () => {
    const target = makeStaff({ name: 'Ali' });
    mockUsers([[target]]);
    const patches = capture('patch', `/users/${target.id}`, () => HttpResponse.json(target));
    const pw = capture(
      'post',
      `/users/${target.id}/password`,
      () => new HttpResponse(null, { status: 204 }),
    );
    const { user } = renderPage();
    await user.click(
      await screen.findByRole('button', { name: tu('actions.editOf', { name: 'Ali' }) }),
    );
    const d = dialog();
    await user.type(within(d).getByLabelText(tu('form.password')), 'yangiParol1');
    await user.click(within(d).getByRole('button', { name: i18n.t('common:save') }));
    await waitFor(() => expect(pw).toHaveLength(1));
    expect(pw[0]!.body).toEqual({ password: 'yangiParol1' });
    expect(patches).toHaveLength(0);
    expect(await screen.findByText(tu('toast.updated'))).toBeInTheDocument();
  });

  it('T-U14: tahrirda 409 (CONFLICT) — oyna ochiq, xato matni', async () => {
    const target = makeStaff({ name: 'Vali' });
    mockUsers([[target]]);
    capture('patch', `/users/${target.id}`, () => apiErrorOf('CONFLICT'));
    const { user } = renderPage();
    await user.click(
      await screen.findByRole('button', { name: tu('actions.editOf', { name: 'Vali' }) }),
    );
    const d = dialog();
    await user.click(within(d).getByLabelText(tu('form.isActive')));
    await user.click(within(d).getByRole('button', { name: i18n.t('common:save') }));
    expect(await within(d).findByText(i18n.t('errors:CONFLICT'))).toBeInTheDocument();
    expect(dialog()).toBeInTheDocument();
  });

  it("T-U14b (E-03): o'z hisobida rol va «Faol» o'chiq, izoh bilan; boshqa maydon saqlanadi", async () => {
    const me = makeAdmin();
    const target = makeStaff({ id: me.id, name: 'Men', role: 'ADMIN' });
    mockUsers([[target]]);
    const calls = capture('patch', `/users/${target.id}`, () => HttpResponse.json(target));
    const { user } = renderPage({ user: me });
    await user.click(
      await screen.findByRole('button', { name: tu('actions.editOf', { name: 'Men' }) }),
    );
    const d = dialog();
    expect(within(d).getByLabelText(tu('form.role'))).toBeDisabled();
    expect(within(d).getByLabelText(tu('form.isActive'))).toBeDisabled();
    expect(within(d).getByText(tu('form.selfRoleLocked'))).toBeInTheDocument();
    expect(within(d).getByText(tu('form.selfActiveLocked'))).toBeInTheDocument();
    const name = within(d).getByLabelText(new RegExp(tu('form.name')));
    await user.clear(name);
    await user.type(name, 'Yangi');
    await user.click(within(d).getByRole('button', { name: i18n.t('common:save') }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]?.body).toEqual({ version: 0, name: 'Yangi' });
  });

  it("T-U14c (E-01): kiritilgan narsa bor bo'lsa Esc va «Bekor qilish» avval so'raydi", async () => {
    mockUsers([[makeStaff()]]);
    const { user } = renderPage();
    await user.click(await screen.findByRole('button', { name: tu('add') }));
    // Bo'sh oyna — tasdiqsiz yopiladi.
    await user.click(within(dialog()).getByRole('button', { name: i18n.t('common:cancel') }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: tu('add') }));
    await user.type(within(dialog()).getByLabelText(new RegExp(tu('form.login'))), 'ali');
    await user.keyboard('{Escape}');
    const confirm = await screen.findByRole('dialog', { name: i18n.t('common:discard.title') });
    await user.click(within(confirm).getByRole('button', { name: i18n.t('common:discard.keep') }));
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1));
    expect(within(dialog()).getByLabelText(new RegExp(tu('form.login')))).toHaveValue('ali');

    await user.click(within(dialog()).getByRole('button', { name: i18n.t('common:cancel') }));
    const again = await screen.findByRole('dialog', { name: i18n.t('common:discard.title') });
    // «×» ham «Yopish» deb ataladi — footer'dagisi oxirgi.
    await user.click(
      within(again)
        .getAllByRole('button', { name: i18n.t('common:discard.close') })
        .at(-1)!,
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it("T-U15: o'chirish — tasdiq oynasi, DELETE, toast", async () => {
    const target = makeStaff({ name: 'Vali', login: 'vali' });
    let deleted = false;
    server.use(
      http.get(`${API}/users`, () =>
        HttpResponse.json({ items: deleted ? [] : [target], nextCursor: null }),
      ),
    );
    const calls = capture('delete', `/users/${target.id}`, () => {
      deleted = true;
      return new HttpResponse(null, { status: 204 });
    });
    const { user } = renderPage();
    await user.click(
      await screen.findByRole('button', { name: tu('actions.deleteOf', { name: 'Vali' }) }),
    );
    const d = dialog();
    expect(
      within(d).getByText(tu('delete.confirm', { name: 'Vali', login: 'vali' })),
    ).toBeInTheDocument();
    expect(calls).toHaveLength(0);
    await user.click(within(d).getByRole('button', { name: tu('delete.submit') }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(await screen.findByText(tu('toast.deleted'))).toBeInTheDocument();
    expect(await screen.findByText(tu('list.empty'))).toBeInTheDocument();
  });

  it("T-U16: o'chirishni backend rad etsa (USER_LAST_ADMIN) — oynada xabar", async () => {
    const target = makeStaff({ name: 'Bosh', role: 'ADMIN' });
    mockUsers([[target]]);
    capture('delete', `/users/${target.id}`, () => apiErrorOf('USER_LAST_ADMIN'));
    const { user } = renderPage();
    await user.click(
      await screen.findByRole('button', { name: tu('actions.deleteOf', { name: 'Bosh' }) }),
    );
    const d = dialog();
    await user.click(within(d).getByRole('button', { name: tu('delete.submit') }));
    expect(await within(d).findByText(i18n.t('errors:USER_LAST_ADMIN'))).toBeInTheDocument();
    await user.click(within(d).getByRole('button', { name: i18n.t('common:cancel') }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it("T-U17: o'zining qatorida o'chirish tugmasi yo'q", async () => {
    const me = makeAdmin();
    mockUsers([[makeStaff({ id: me.id, name: 'Men' }), makeStaff({ name: 'Boshqa' })]]);
    renderPage({ user: me });
    expect(await screen.findByText('Men')).toBeInTheDocument();
    expect(screen.getByText(tu('list.you'))).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: tu('actions.deleteOf', { name: 'Men' }) }),
    ).toBeNull();
    expect(
      screen.getByRole('button', { name: tu('actions.deleteOf', { name: 'Boshqa' }) }),
    ).toBeInTheDocument();
  });
});

describe('F.8.1 /settings/users — sessiyalar va ruxsat (F.7)', () => {
  it("T-U18: `sessions.manage` siz «Sessiyalar» tugmasi ko'rinmaydi", async () => {
    mockUsers([[makeStaff({ name: 'Ali' })]]);
    renderPage({ user: makeUser({ permissions: ['users.manage', 'users.read'] }) });
    await screen.findByText('Ali');
    expect(
      screen.queryByRole('button', { name: tu('actions.sessionsOf', { name: 'Ali' }) }),
    ).toBeNull();
  });

  it("T-U19: `sessions.manage` bilan — ro'yxat va hammasini yopish", async () => {
    const target = makeStaff({ name: 'Ali' });
    mockUsers([[target]]);
    let open = [makeSession({ deviceType: 'MOBILE', ip: '10.0.0.5' })];
    server.use(
      http.get(`${API}/users/${target.id}/sessions`, () => HttpResponse.json({ items: open })),
    );
    const revoked = capture('delete', `/users/${target.id}/sessions`, () => {
      open = [];
      return new HttpResponse(null, { status: 204 });
    });
    const { user } = renderPage();
    await user.click(
      await screen.findByRole('button', { name: tu('actions.sessionsOf', { name: 'Ali' }) }),
    );
    const d = dialog();
    expect(await within(d).findByText('10.0.0.5')).toBeInTheDocument();
    expect(within(d).getByText(tu('sessions.deviceType.MOBILE'))).toBeInTheDocument();
    await user.click(within(d).getByRole('button', { name: tu('sessions.revokeAll') }));
    await waitFor(() => expect(revoked).toHaveLength(1));
    expect(await screen.findByText(tu('toast.sessionsRevoked'))).toBeInTheDocument();
    expect(await within(d).findByText(tu('sessions.empty'))).toBeInTheDocument();
  });

  it('T-U20: sessiyalar xatosi — xato matni', async () => {
    const target = makeStaff({ name: 'Ali' });
    mockUsers([[target]]);
    server.use(http.get(`${API}/users/${target.id}/sessions`, () => apiErrorOf('NOT_FOUND')));
    const { user } = renderPage();
    await user.click(
      await screen.findByRole('button', { name: tu('actions.sessionsOf', { name: 'Ali' }) }),
    );
    expect(await within(dialog()).findByText(i18n.t('errors:NOT_FOUND'))).toBeInTheDocument();
  });

  function renderRoute(o: RenderOptions) {
    return renderRoutes(
      [
        {
          element: (
            <RouteGuards>
              <Outlet />
            </RouteGuards>
          ),
          children: usersRoutes,
        },
      ],
      { route: '/settings/users', ...o },
    );
  }

  it("T-U21: `users.manage` siz — «Ruxsat yo'q» (403), so'rov ketmaydi", async () => {
    const log = mockUsers([[makeStaff()]]);
    renderRoute({ user: makeUser() });
    expect(
      await screen.findByText(i18n.t('shell:forbidden.title'), { selector: 'h1, h2, p, div' }),
    ).toBeInTheDocument();
    expect(log).toHaveLength(0);
  });

  it('T-U22: `users.manage` bilan — marshrut sahifani ochadi', async () => {
    mockUsers([[makeStaff({ name: 'Ali' })]]);
    renderRoute({ user: makeAdmin() });
    expect(await screen.findByRole('button', { name: tu('add') })).toBeInTheDocument();
    expect(await screen.findByText('Ali')).toBeInTheDocument();
  });
});

describe('users yordamchilari', () => {
  it('T-U23: generatePassword — uzunlik va alifbo', () => {
    const a = generatePassword();
    expect(a).toMatch(/^[a-zA-Z2-9]{10}$/);
    expect(generatePassword(16)).toHaveLength(16);
    expect(generatePassword()).not.toBe(a);
  });

  it("T-U24: buildPatch — o'zgarmasa null", () => {
    const u = makeStaff({ phone: null, extension: '101' });
    const v = {
      login: u.login,
      name: u.name,
      role: u.role,
      phone: '',
      extension: '101',
      locale: u.locale,
      isActive: u.isActive,
      password: '',
    };
    expect(buildPatch(u, v)).toBeNull();
    expect(buildPatch(u, { ...v, extension: '' })).toEqual({ version: u.version, extension: null });
  });
});
