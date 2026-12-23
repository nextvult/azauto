import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { getAccessToken } from '@/auth/authStore';
import {
  API,
  apiError,
  http,
  HttpResponse,
  makeAccessToken,
  makeSession,
  makeUser,
  server,
  sessionsResponse,
  tokenResponse,
} from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { AccountDialog } from './AccountDialog';

const CHROME_WIN =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const SAFARI_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const FIREFOX_LINUX = 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0';

function renderDialog(o: { onClose?: () => void; user?: ReturnType<typeof makeUser> | null } = {}) {
  const user =
    o.user === undefined
      ? makeUser({ name: 'Ali Valiyev', login: 'ali', extension: '101' })
      : o.user;
  return renderWithProviders(<AccountDialog open onClose={o.onClose ?? vi.fn()} />, { user });
}

function sessionsHandler(items: ReturnType<typeof makeSession>[]) {
  return http.get(`${API}/auth/sessions`, () =>
    HttpResponse.json(sessionsResponse.parse({ items })),
  );
}

const current = () => screen.getByLabelText('Hozirgi parol');
const next = () => screen.getByLabelText('Yangi parol');
const confirm = () => screen.getByLabelText('Yangi parol (yana bir marta)');
const submit = () => screen.getByRole('button', { name: 'Parolni almashtirish' });

describe('F.4.10: Mening akkauntim — profil', () => {
  it('ism, login va ichki raqam ko`rinadi', async () => {
    renderDialog();
    const dialog = await screen.findByRole('dialog', { name: 'Mening akkauntim' });
    expect(within(dialog).getByText('Ali Valiyev')).toBeInTheDocument();
    expect(within(dialog).getByText('ali')).toBeInTheDocument();
    expect(within(dialog).getByText('101')).toBeInTheDocument();
  });

  it("ichki raqam yo'q bo'lsa qatori ham yo'q", async () => {
    renderDialog({ user: makeUser({ extension: null }) });
    await screen.findByRole('dialog');
    expect(screen.queryByText('Ichki raqam')).not.toBeInTheDocument();
  });

  it('ruxsat: kirmagan xodimga oyna chizilmaydi', () => {
    renderDialog({ user: null });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('× tugmasi onClose ni chaqiradi', async () => {
    const onClose = vi.fn();
    const { user } = renderDialog({ onClose });
    await user.click(await screen.findByRole('button', { name: 'Yopish' }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('F.4.10: parol almashtirish', () => {
  it('muvaffaqiyat: yangi token xotiraga, toast, forma tozalanadi', async () => {
    let body: unknown;
    const token = makeAccessToken();
    server.use(
      http.post(`${API}/auth/change-password`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(tokenResponse.parse({ accessToken: token, expiresIn: 900 }));
      }),
    );
    const { user } = renderDialog();
    await screen.findByRole('dialog');

    await user.type(current(), 'eski-parol');
    await user.type(next(), 'yangi-parol-1');
    await user.type(confirm(), 'yangi-parol-1');
    await user.click(submit());

    expect(
      await screen.findByText('Parol almashtirildi. Boshqa qurilmalardagi sessiyalar yopildi.'),
    ).toBeInTheDocument();
    expect(body).toEqual({
      currentPassword: 'eski-parol',
      newPassword: 'yangi-parol-1',
      newPasswordConfirm: 'yangi-parol-1',
    });
    expect(getAccessToken()).toBe(token);
    expect(current()).toHaveValue('');
    expect(next()).toHaveValue('');
  });

  it("joriy parol xato (server) — maydon ostida «Hozirgi parol noto'g'ri»", async () => {
    server.use(
      http.post(`${API}/auth/change-password`, () => apiError(400, 'AUTH_CURRENT_PASSWORD_WRONG')),
    );
    const { user } = renderDialog();
    await screen.findByRole('dialog');

    await user.type(current(), 'xato-parol');
    await user.type(next(), 'yangi-parol-1');
    await user.type(confirm(), 'yangi-parol-1');
    await user.click(submit());

    expect(await screen.findByText("Hozirgi parol noto'g'ri.")).toBeInTheDocument();
    expect(current()).toHaveAttribute('aria-invalid', 'true');
    expect(submit()).toBeEnabled();
  });

  it('tasdiq mos emas — mijoz tomonida, so`rov ketmaydi', async () => {
    const onRequest = vi.fn();
    server.use(
      http.post(`${API}/auth/change-password`, () => {
        onRequest();
        return apiError(400, 'AUTH_PASSWORDS_MISMATCH');
      }),
    );
    const { user } = renderDialog();
    await screen.findByRole('dialog');

    await user.type(current(), 'eski-parol');
    await user.type(next(), 'yangi-parol-1');
    await user.type(confirm(), 'yangi-parol-2');
    await user.click(submit());

    expect(await screen.findByText('Yangi parollar bir xil emas.')).toBeInTheDocument();
    expect(confirm()).toHaveAttribute('aria-invalid', 'true');
    expect(onRequest).not.toHaveBeenCalled();
  });

  it('qisqa parol va bo`sh maydonlar — mijoz tomonida', async () => {
    const { user } = renderDialog();
    await screen.findByRole('dialog');

    await user.click(submit());
    expect(await screen.findByText("Yangi parol kamida 8 belgi bo'lsin")).toBeInTheDocument();
    expect(screen.getAllByText('Majburiy maydon')).toHaveLength(2);

    await user.type(current(), 'eski');
    await user.type(next(), 'qisqa');
    await user.type(confirm(), 'qisqa');
    await user.click(submit());
    expect(await screen.findByText("Yangi parol kamida 8 belgi bo'lsin")).toBeInTheDocument();
    expect(screen.queryByText('Majburiy maydon')).not.toBeInTheDocument();
  });

  it('server AUTH_PASSWORDS_MISMATCH — tasdiq maydoniga', async () => {
    server.use(
      http.post(`${API}/auth/change-password`, () => apiError(400, 'AUTH_PASSWORDS_MISMATCH')),
    );
    const { user } = renderDialog();
    await screen.findByRole('dialog');
    await user.type(current(), 'eski-parol');
    await user.type(next(), 'yangi-parol-1');
    await user.type(confirm(), 'yangi-parol-1');
    await user.click(submit());
    expect(await screen.findByText('Yangi parollar bir xil emas.')).toBeInTheDocument();
  });

  it('boshqa server xatosi (429) — forma tepasida matn', async () => {
    server.use(
      http.post(`${API}/auth/change-password`, () =>
        apiError(429, 'AUTH_TOO_MANY_ATTEMPTS', { retryAfter: 600 }, { 'Retry-After': '600' }),
      ),
    );
    const { user } = renderDialog();
    await screen.findByRole('dialog');
    await user.type(current(), 'eski-parol');
    await user.type(next(), 'yangi-parol-1');
    await user.type(confirm(), 'yangi-parol-1');
    await user.click(submit());
    expect(
      await screen.findByText("Juda ko'p urinish. 10 daqiqadan keyin qayta urining."),
    ).toBeInTheDocument();
  });

  it('server VALIDATION_ERROR maydonga joylanadi', async () => {
    server.use(
      http.post(`${API}/auth/change-password`, () =>
        apiError(400, 'VALIDATION_ERROR', { fields: { newPassword: ['too short'] } }),
      ),
    );
    const { user } = renderDialog();
    await screen.findByRole('dialog');
    await user.type(current(), 'eski-parol');
    await user.type(next(), 'yangi-parol-1');
    await user.type(confirm(), 'yangi-parol-1');
    await user.click(submit());
    await waitFor(() => expect(next()).toHaveAttribute('aria-invalid', 'true'));
  });
});

describe('F.4.10: Mening sessiyalarim', () => {
  const cur = makeSession({ current: true, userAgent: CHROME_WIN });
  const phone = makeSession({ deviceType: 'MOBILE', userAgent: SAFARI_IOS });
  const laptop = makeSession({ userAgent: FIREFOX_LINUX });

  it("ro'yxat: qurilma turi, brauzer, joriy belgilangan va unda «Yopish» yo'q", async () => {
    server.use(sessionsHandler([cur, phone, laptop]));
    renderDialog();
    const list = await screen.findByRole('list');
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(3);

    expect(items[0]).toHaveTextContent('Kompyuter brauzeri');
    expect(items[0]).toHaveTextContent('Chrome 131, Windows');
    expect(within(items[0]!).getByText('Shu qurilma')).toBeInTheDocument();
    expect(within(items[0]!).queryByRole('button')).not.toBeInTheDocument();

    expect(items[1]).toHaveTextContent('Telefon');
    expect(items[1]).toHaveTextContent('Safari 17, iOS');
    expect(items[1]).toHaveTextContent(/Oxirgi faollik:/);
    expect(items[2]).toHaveTextContent('Firefox 133, Linux');
  });

  it('bitta sessiyani yopish: DELETE, toast, ro`yxat yangilanadi', async () => {
    let list = [cur, phone, laptop];
    const deleted: string[] = [];
    server.use(
      http.get(`${API}/auth/sessions`, () =>
        HttpResponse.json(sessionsResponse.parse({ items: list })),
      ),
      http.delete(`${API}/auth/sessions/:id`, ({ params }) => {
        deleted.push(String(params.id));
        list = list.filter((s) => s.id !== params.id);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = renderDialog();
    await user.click(
      await screen.findByRole('button', { name: 'Sessiyani yopish: Telefon, Safari 17, iOS' }),
    );

    expect(await screen.findByText('Sessiya yopildi')).toBeInTheDocument();
    expect(deleted).toEqual([phone.id]);
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(2));
  });

  it('boshqa hamma sessiyalarni yopish: joriydan tashqari hammasi', async () => {
    let list = [cur, phone, laptop];
    const deleted: string[] = [];
    server.use(
      http.get(`${API}/auth/sessions`, () =>
        HttpResponse.json(sessionsResponse.parse({ items: list })),
      ),
      http.delete(`${API}/auth/sessions/:id`, ({ params }) => {
        deleted.push(String(params.id));
        list = list.filter((s) => s.id !== params.id);
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user } = renderDialog();
    await user.click(
      await screen.findByRole('button', { name: 'Boshqa hamma sessiyalarni yopish' }),
    );

    expect(await screen.findByText('Boshqa sessiyalar yopildi')).toBeInTheDocument();
    expect(deleted.sort()).toEqual([phone.id, laptop.id].sort());
    expect(deleted).not.toContain(cur.id);
    await waitFor(() => expect(screen.getAllByRole('listitem')).toHaveLength(1));
    expect(
      screen.queryByRole('button', { name: 'Boshqa hamma sessiyalarni yopish' }),
    ).not.toBeInTheDocument();
  });

  it('yopish xatosi — toast matni', async () => {
    server.use(
      sessionsHandler([cur, phone]),
      http.delete(`${API}/auth/sessions/:id`, () => apiError(404, 'NOT_FOUND')),
    );
    const { user } = renderDialog();
    await user.click(
      await screen.findByRole('button', { name: 'Sessiyani yopish: Telefon, Safari 17, iOS' }),
    );
    expect(await screen.findByText('Topilmadi.')).toBeInTheDocument();
  });

  it('ommaviy yopishda xato — toast matni', async () => {
    server.use(
      sessionsHandler([cur, phone, laptop]),
      http.delete(`${API}/auth/sessions/:id`, () => apiError(404, 'NOT_FOUND')),
    );
    const { user } = renderDialog();
    await user.click(
      await screen.findByRole('button', { name: 'Boshqa hamma sessiyalarni yopish' }),
    );
    expect(await screen.findByText('Topilmadi.')).toBeInTheDocument();
  });

  it('ro`yxat xatosi — ErrorState va qayta urinish', async () => {
    let fail = true;
    server.use(
      http.get(`${API}/auth/sessions`, () =>
        fail
          ? apiError(500, 'INTERNAL')
          : HttpResponse.json(sessionsResponse.parse({ items: [cur] })),
      ),
    );
    const { user } = renderDialog();
    expect(await screen.findByText(/Kutilmagan xato/)).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    expect(await screen.findByText('Shu qurilma')).toBeInTheDocument();
  });

  it("bo'sh ro'yxat", async () => {
    server.use(sessionsHandler([]));
    renderDialog();
    expect(await screen.findByText("Ochiq sessiya yo'q")).toBeInTheDocument();
  });
});

describe('F.4.5: Chiqish', () => {
  it('POST /auth/logout, sessiya tozalanadi, /login ga', async () => {
    const onLogout = vi.fn();
    server.use(
      http.post(`${API}/auth/logout`, () => {
        onLogout();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { user, router } = renderDialog();
    await user.click(await screen.findByRole('button', { name: 'Chiqish' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(onLogout).toHaveBeenCalledOnce();
    expect(getAccessToken()).toBeNull();
  });
});
