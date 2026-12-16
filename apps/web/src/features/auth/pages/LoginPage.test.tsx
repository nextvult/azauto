import { fireEvent, screen, waitFor, act } from '@testing-library/react';
import { Navigate, Outlet, type RouteObject } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequireAnonymous } from '@/app/guards/RequireAuth';
import { useAuthStore } from '@/auth/authStore';
import {
  API,
  apiError,
  http,
  HttpResponse,
  loginResponse,
  makeAccessToken,
  makeUser,
  server,
} from '@/test';
import { renderRoutes } from '@/test/renderWithProviders';
import { authRoutes } from '../routes';
import LoginPage from './LoginPage';

const HOME = 'Bosh sahifa (test)';

function tree(page: RouteObject[] = [{ path: 'login', element: <LoginPage /> }]): RouteObject[] {
  return [
    {
      element: (
        <RequireAnonymous>
          <Outlet />
        </RequireAnonymous>
      ),
      children: page,
    },
    // Ilovadagi `HomeRedirect` o'rnida: `/` → rolga mos bosh sahifa.
    { path: '/', element: <Navigate to="/dashboard" replace /> },
    { path: '/dashboard', element: <p>{HOME}</p> },
  ];
}

function renderLogin(route = '/login') {
  return renderRoutes(tree(), { route, user: null });
}

function okLogin(onBody?: (body: unknown) => void) {
  return http.post(`${API}/auth/login`, async ({ request }) => {
    onBody?.(await request.json());
    const { login: _l, extension: _e, phone: _p, ...short } = makeUser();
    return HttpResponse.json(
      loginResponse.parse({ accessToken: makeAccessToken(), expiresIn: 900, user: short }),
    );
  });
}

const loginInput = () => screen.getByLabelText('Login');
const passwordInput = () => screen.getByLabelText('Parol');
const submitButton = () => screen.getByRole('button', { name: /Kirish|Qayta urinish/ });

afterEach(() => {
  vi.useRealTimers();
});

describe('T9: login formasi', () => {
  it('T9: login normallashtiriladi ("  ALI   Vali " → "ali vali"), deviceType yuboriladi', async () => {
    let body: unknown;
    server.use(okLogin((b) => (body = b)));
    const { user } = renderLogin();

    await user.type(loginInput(), '  ALI   Vali ');
    await user.type(passwordInput(), 'parol-123');
    await user.click(submitButton());

    await waitFor(() => expect(body).toBeDefined());
    expect(body).toEqual({ login: 'ali vali', password: 'parol-123', deviceType: 'WEB' });
  });

  it('T9: muvaffaqiyatda bosh sahifaga o`tadi (Enter bilan yuborish)', async () => {
    server.use(okLogin());
    const { user, router } = renderLogin('/login?reason=revoked');

    await user.type(loginInput(), 'ali');
    await user.type(passwordInput(), 'parol-123{Enter}');

    expect(await screen.findByText(HOME)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/dashboard');
    expect(useAuthStore.getState().status).toBe('authenticated');
  });

  it('T9: yuborilganda tugma band, javob kelgach qaytadi', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    server.use(
      http.post(`${API}/auth/login`, async () => {
        await gate;
        return apiError(401, 'AUTH_INVALID_CREDENTIALS');
      }),
    );
    const { user } = renderLogin();

    await user.type(loginInput(), 'ali');
    await user.type(passwordInput(), 'xato');
    await user.click(submitButton());

    await waitFor(() => expect(submitButton()).toBeDisabled());
    expect(submitButton()).toHaveAttribute('aria-busy', 'true');

    release();
    expect(await screen.findByText("Login yoki parol noto'g'ri.")).toBeInTheDocument();
    expect(submitButton()).toBeEnabled();
    expect(submitButton()).not.toHaveAttribute('aria-busy');
  });

  it('T9: 429 — matn Retry-After dan, tugmada teskari sanoq, tugagach tugma ochiladi', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setInterval', 'clearInterval', 'Date'] });
    server.use(
      http.post(`${API}/auth/login`, () =>
        apiError(429, 'AUTH_TOO_MANY_ATTEMPTS', { retryAfter: 900 }, { 'Retry-After': '900' }),
      ),
    );
    const { user } = renderLogin();

    await user.type(loginInput(), 'ali');
    await user.type(passwordInput(), 'xato');
    await user.click(submitButton());

    expect(
      await screen.findByText("Juda ko'p urinish. 15 daqiqadan keyin qayta urining."),
    ).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
    expect(submitButton()).toHaveAccessibleName('Qayta urinish: 15:00');

    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(submitButton()).toHaveAccessibleName('Qayta urinish: 14:55');

    // Sanoq paytida Enter ham yubormaydi.
    await user.type(passwordInput(), '{Enter}');

    await act(() => vi.advanceTimersByTimeAsync(895_000));
    expect(submitButton()).toBeEnabled();
    expect(submitButton()).toHaveTextContent('Kirish');
    expect(screen.queryByText(/Juda ko'p urinish/)).not.toBeInTheDocument();
  });

  it("noto'g'ri login/parol (o'chirilgan xodim ham shu kod) — matn, sahifada qoladi", async () => {
    server.use(http.post(`${API}/auth/login`, () => apiError(401, 'AUTH_INVALID_CREDENTIALS')));
    const { user, router } = renderLogin();

    await user.type(loginInput(), 'ali');
    await user.type(passwordInput(), 'xato');
    await user.click(submitButton());

    expect(await screen.findByRole('alert')).toHaveTextContent("Login yoki parol noto'g'ri.");
    expect(router.state.location.pathname).toBe('/login');
    expect(useAuthStore.getState().status).toBe('anonymous');
  });

  it('D-07: eski server xatosi yangi mijoz xatosi bilan qolmaydi; banner til almashganda tarjima qilinadi', async () => {
    server.use(http.post(`${API}/auth/login`, () => apiError(401, 'AUTH_INVALID_CREDENTIALS')));
    const { user } = renderLogin();

    await user.type(loginInput(), 'ali');
    await user.type(passwordInput(), 'xato');
    await user.click(submitButton());
    expect(await screen.findByRole('alert')).toHaveTextContent("Login yoki parol noto'g'ri.");

    // RU: banner matni koddan qayta tarjima qilinadi.
    await user.click(screen.getByRole('button', { name: 'RU' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Неверный логин или пароль');
    await user.click(screen.getByRole('button', { name: 'UZ' }));

    // Juda uzun login — faqat maydon xatosi (maksimum bilan), eski banner yo'q.
    await user.clear(loginInput());
    fireEvent.input(loginInput(), { target: { value: 'a'.repeat(300) } });
    await user.click(submitButton());
    expect(await screen.findByText("Ko'pi bilan 200 belgi kiriting")).toBeInTheDocument();
    expect(screen.queryByText("Login yoki parol noto'g'ri.")).not.toBeInTheDocument();
  });

  it('D-05: AUTH_NO_CRM_ACCESS (usta, kuryer) — tushunarli matn', async () => {
    server.use(http.post(`${API}/auth/login`, () => apiError(403, 'AUTH_NO_CRM_ACCESS')));
    const { user } = renderLogin();
    await user.type(loginInput(), 'usta');
    await user.type(passwordInput(), 'parol-123');
    await user.click(submitButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('Bu rol CRMga kira olmaydi.');
  });

  it('validatsiya: ikkala maydon majburiy, so`rov ketmaydi (bo`shliqdan iborat login ham)', async () => {
    const onLogin = vi.fn();
    server.use(
      http.post(`${API}/auth/login`, () => {
        onLogin();
        return apiError(401, 'AUTH_INVALID_CREDENTIALS');
      }),
    );
    const { user } = renderLogin();

    await user.click(submitButton());
    expect(await screen.findAllByText(/^(Loginni|Parolni) kiriting$/)).toHaveLength(2);
    expect(loginInput()).toHaveAttribute('aria-invalid', 'true');

    await user.type(loginInput(), '    ');
    await user.type(passwordInput(), 'parol');
    await user.click(submitButton());
    expect(await screen.findAllByText('Loginni kiriting')).toHaveLength(1);
    expect(onLogin).not.toHaveBeenCalled();
  });

  it('server 400 VALIDATION_ERROR maydonga joylanadi', async () => {
    server.use(
      http.post(`${API}/auth/login`, () =>
        apiError(400, 'VALIDATION_ERROR', { fields: { login: ['LOGIN_FORMAT'] } }),
      ),
    );
    const { user } = renderLogin();
    await user.type(loginInput(), 'ali');
    await user.type(passwordInput(), 'parol');
    await user.click(submitButton());
    await waitFor(() => expect(loginInput()).toHaveAttribute('aria-invalid', 'true'));
  });

  it('server xatosi (aloqa yo`q) — umumiy matn', async () => {
    server.use(http.post(`${API}/auth/login`, () => HttpResponse.error()));
    const { user } = renderLogin();
    await user.type(loginInput(), 'ali');
    await user.type(passwordInput(), 'parol');
    await user.click(submitButton());
    expect(
      await screen.findByText("Server bilan aloqa yo'q. Internetni tekshiring."),
    ).toBeInTheDocument();
    expect(submitButton()).toBeEnabled();
  });

  it('parolni ko`rsatish/yashirish tugmasi; autocomplete atributlari', async () => {
    const { user } = renderLogin();
    expect(passwordInput()).toHaveAttribute('type', 'password');
    expect(passwordInput()).toHaveAttribute('autocomplete', 'current-password');
    expect(loginInput()).toHaveAttribute('autocomplete', 'username');

    await user.click(screen.getByRole('button', { name: "Parolni ko'rsatish" }));
    expect(passwordInput()).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Parolni yashirish' }));
    expect(passwordInput()).toHaveAttribute('type', 'password');
  });
});

describe('F.4.5: ?reason= ogohlantirishi', () => {
  it('replaced', async () => {
    renderLogin('/login?reason=replaced');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Bu login bilan boshqa kompyuterdan kirildi, shuning uchun bu yerdagi sessiya yopildi.',
    );
  });

  it('revoked', async () => {
    renderLogin('/login?reason=revoked');
    expect(await screen.findByRole('alert')).toHaveTextContent('Sessiya yopildi. Qayta kiring.');
  });

  it("noma'lum sabab — ogohlantirish yo'q", async () => {
    renderLogin('/login?reason=boshqa');
    expect(await screen.findByRole('heading', { name: 'Tizimga kirish' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('marshrut (routes.tsx)', () => {
  it('authRoutes: lazy sahifa /login da ochiladi', async () => {
    renderRoutes(tree(authRoutes), { route: '/login', user: null });
    expect(await screen.findByRole('heading', { name: 'Tizimga kirish' })).toBeInTheDocument();
    // maketdagi namuna matnlari (placeholder), yorliq o'rnini bosmaydi
    expect(screen.getByLabelText('Login')).toHaveAttribute('placeholder', 'masalan, jasur.karimov');
    expect(screen.getByLabelText('Parol')).toHaveAttribute('placeholder', 'Parolingiz');
  });

  it('ruxsat: allaqachon kirgan xodim /login dan bosh sahifaga', async () => {
    const { router } = renderRoutes(tree(), { route: '/login' });
    expect(await screen.findByText(HOME)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/dashboard');
  });
});
