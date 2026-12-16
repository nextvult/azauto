import type { DeviceType } from '@azauto/shared';
import type { ZodType } from 'zod';
import { api } from '@/api/client';
import { isApiError, isTransientError, validationErrorFromZod } from '@/api/errors';
import {
  clearSession,
  getAccessToken,
  setSession,
  setUser,
  useAuthStore,
  type AuthUser,
} from './authStore';
import { sessionStore } from '@/lib/storage';
import { broadcastLogout, listenAuthBroadcast, startAuthBroadcast } from './broadcast';
import { refreshAccessToken, setRefreshUserChangedHandler, USER_CHANGED_CODE } from './refresh';

export type SessionEndKind = 'logout' | 'force';

type NavigateFn = (to: string, opts?: { replace?: boolean }) => void;

// --- Ro'yxatdan o'tkazish (inversiya: router va kesh/socket/navbat yuqori qatlamda) ---

let navigateFn: NavigateFn | null = null;
const sessionEndListeners = new Set<(kind: SessionEndKind) => void>();

/** Shell (router) beradi. */
export function setNavigate(fn: NavigateFn): void {
  navigateFn = fn;
}

/**
 * Sessiya tugagandagi `/login` manzili (sabab bilan: `?reason=revoked`). `RequireAuth` ham shuni
 * ishlatadi: `clearSession` dan keyin u o'zining `<Navigate to="/login">` ini chizadi va lazy
 * login sahifasi yuklanib bo'lgunicha kutilayotgan `?reason=…` navigatsiyasini bosib ketardi.
 */
let loginRedirect = '/login';

export function getLoginRedirect(): string {
  return loginRedirect;
}

function navigate(to: string): void {
  if (to.startsWith('/login')) loginRedirect = to;
  if (navigateFn) navigateFn(to, { replace: true });
  else if (typeof window !== 'undefined') window.location.assign(to);
}

/** Sessiya tugaganda: kesh (`queryClient.clear`), socket, avtosaqlash navbati shu orqali tozalanadi. */
export function onSessionEnd(cb: (kind: SessionEndKind) => void): () => void {
  sessionEndListeners.add(cb);
  return () => sessionEndListeners.delete(cb);
}

function hasSession(): boolean {
  return getAccessToken() !== null || useAuthStore.getState().status !== 'anonymous';
}

/** F.4.5.2: mahalliy tozalash. Bitta tinglovchi yiqilsa qolganlari baribir ishlaydi. */
function endSession(kind: SessionEndKind): void {
  clearSession();
  // F-13: yangi buyurtma qoralamasi (sessionStorage) har chiqishda o'chadi — tinglovchi faqat lazy
  // `orders` modulida bo'lsa, u yuklanmagan tabda qoralama keyingi xodimga qolardi.
  sessionStore.clearOrderDraft();
  for (const cb of [...sessionEndListeners]) {
    try {
      cb(kind);
    } catch (e) {
      console.error('[auth] onSessionEnd tinglovchisi xato berdi', e);
    }
  }
}

// --- Tablar orasida (F.4.5.3) ---

// Boshqa tab chiqdi: mahalliy tozalash va `/login`. Qayta broadcast qilinmaydi (aks-sado sikli bo'lmasin).
listenAuthBroadcast(() => {
  if (!hasSession()) return;
  loginRedirect = '/login';
  endSession('logout');
  navigate('/login');
});

// --- Yordamchilar ---

/**
 * Sxemalar (zod + shared) faqat login/parol almashtirishda kerak — boshlang'ich yuklanishga
 * kirmaydi (F.16.9). Login sahifasi va parol formasi ularni o'zi yuklaydi, shuning uchun bu
 * `import()` amalda keshdan keladi.
 */
const loadSchemas = () => import('@azauto/shared');

function parseBody<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw validationErrorFromZod(result.error);
  return result.data;
}

/**
 * F.4.8: ekran kengligi emas, qurilma turi. PWA (o'rnatilgan ilova) yoki mobil `userAgent`
 * (telefon/planshet) — `MOBILE`, aks holda `WEB`.
 */
export function detectDeviceType(): DeviceType {
  if (typeof window === 'undefined') return 'WEB';
  const nav = window.navigator as Navigator & {
    standalone?: boolean;
    userAgentData?: { mobile?: boolean };
  };
  const standalone =
    nav.standalone === true ||
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches);
  if (standalone) return 'MOBILE';
  if (nav.userAgentData?.mobile === true) return 'MOBILE';
  const ua = nav.userAgent;
  if (/Android|iPhone|iPad|iPod|Mobile|Tablet|Silk|Kindle|Opera Mini|IEMobile/i.test(ua)) {
    return 'MOBILE';
  }
  // iPadOS 13+ o'zini Macintosh deb ko'rsatadi.
  if (/Macintosh/i.test(ua) && nav.maxTouchPoints > 1) return 'MOBILE';
  return 'WEB';
}

// --- Boot (F.4.4) ---

const BOOT_RETRY_MAX_MS = 10_000;
let bootPromise: Promise<void> | null = null;

/** Aloqa xatosidan keyin kutish: 1, 2, 4, 8, 10, 10… s yoki `online` hodisasi — qaysi biri oldin. */
function waitBeforeRetry(attempt: number): Promise<void> {
  const delay = Math.min(1000 * 2 ** attempt, BOOT_RETRY_MAX_MS);
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener('online', done);
      resolve();
    };
    const timer = setTimeout(done, delay);
    window.addEventListener('online', done);
  });
}

async function runBoot(): Promise<void> {
  if (useAuthStore.getState().status === 'authenticated') return;
  useAuthStore.setState({ status: 'booting' });
  for (let attempt = 0; ; attempt++) {
    try {
      // Xotirada token yo'q (sahifa yangilangan) — cookie bilan refresh (F.4.4.2).
      if (!getAccessToken()) await refreshAccessToken();
      const user = await api.get<AuthUser>('/auth/me');
      setUser(user);
      return;
    } catch (e) {
      // `me` paytida apiClient forceLogout qilgan bo'lsa — tugadi.
      if (useAuthStore.getState().status === 'anonymous') return;
      // F.4.4.5: cookie yo'q yoki yaroqsiz — jim `anonymous` (xato ko'rsatilmaydi, ogohlantirishsiz).
      // `/login`ga yo'naltirishni RequireAuth guard'i qiladi (asl URL yo'qolmasin).
      if (isApiError(e) && e.status === 401) {
        clearSession();
        return;
      }
      // Qaror: tarmoq xatosi/5xx/vaqt tugashida xodim chiqarib yuborilmaydi (F.4.3.7 ruhida):
      // holat `booting` qoladi va aloqa tiklanguncha qayta uriniladi. Aks holda yaroqli cookie bilan
      // ham login sahifasiga tushib qolardi. Bu paytda «Server bilan aloqa yo'q» holati
      // (`useServerUnreachable`) yoqilgan bo'ladi.
      if (isTransientError(e)) {
        await waitBeforeRetry(attempt);
        continue;
      }
      // Boshqa xato (masalan 426 CLIENT_OUTDATED) — anonymous; banner sababni ko'rsatadi.
      clearSession();
      return;
    }
  }
}

/** Ilova ochilganda bir marta (StrictMode'da ikki chaqiruv ham bitta jarayon). */
export function boot(): Promise<void> {
  startAuthBroadcast();
  bootPromise ??= runBoot().finally(() => {
    bootPromise = null;
  });
  return bootPromise;
}

// --- Login (F.4.8) ---

type LoginResponse = {
  accessToken: string;
  expiresIn: number;
  user: Pick<AuthUser, 'id' | 'name' | 'role' | 'segment' | 'permissions' | 'locale'>;
};

export async function login(input: { login: string; password: string }): Promise<void> {
  startAuthBroadcast();
  const { loginBody, normalizeLogin } = await loadSchemas();
  const body = parseBody(loginBody, {
    login: normalizeLogin(input.login),
    password: input.password,
    deviceType: detectDeviceType(),
  });
  const res = await api.post<LoginResponse>('/auth/login', { body });
  loginRedirect = '/login';
  setSession({ accessToken: res.accessToken });
  // F.4.2: holat `/auth/me` shaklida. Login javobida `login`, `extension`, `phone` yo'q,
  // shuning uchun to'liq `me` olinadi; u aloqa sabab olinmasa — login javobi shu shaklga keltiriladi.
  try {
    setUser(await api.get<AuthUser>('/auth/me'));
  } catch (e) {
    // apiClient sessiyani yopgan bo'lsa (forceLogout) — login muvaffaqiyatsiz.
    if (getAccessToken() === null) throw e;
    setUser({ ...res.user, login: body.login, extension: null, phone: null });
  }
}

// --- Chiqish (F.4.5) ---

export async function logout(): Promise<void> {
  try {
    await api.post('/auth/logout');
  } catch {
    // F.4.5.1: xato bo'lsa ham mahalliy tozalash davom etadi.
  }
  loginRedirect = '/login';
  endSession('logout');
  broadcastLogout();
  navigate('/login');
}

/** F.4.5: server sessiyani yopgan — serverga so'rov yuborilmaydi. Takroriy chaqiruv (parallel 401) jim. */
export function forceLogout(code?: string): void {
  if (!hasSession()) return;
  const to =
    code === 'AUTH_SESSION_REPLACED'
      ? '/login?reason=replaced'
      : code === 'AUTH_SESSION_REVOKED'
        ? '/login?reason=revoked'
        : '/login';
  // `endSession` dan OLDIN: holat `anonymous` bo'lgach chiziladigan `RequireAuth` ham shu manzilga.
  loginRedirect = to;
  endSession('force');
  navigate(to);
}

// Audit X-7: refresh boshqa xodim tokenini qaytarsa (boshqa tabda boshqa xodim kirgan) — bu tab
// chiqadi: store, query keshi, qoralamalar `onSessionEnd` orqali tozalanadi, login sahifasida
// «sessiya almashtirildi» xabari. Sahifa yangilansa yangi xodim bilan ochiladi.
setRefreshUserChangedHandler(() => forceLogout(USER_CHANGED_CODE));

// --- Parol almashtirish (F.4.10) ---

export async function changePassword(input: {
  currentPassword: string;
  newPassword: string;
  newPasswordConfirm: string;
}): Promise<void> {
  const { changePasswordBody } = await loadSchemas();
  const body = parseBody(changePasswordBody, input);
  const res = await api.post<{ accessToken: string; expiresIn: number }>('/auth/change-password', {
    body,
  });
  // 0.6.10: joriy qurilma yangi token bilan ishlashda davom etadi.
  setSession({ accessToken: res.accessToken });
}

/** Test muhiti (resetAppState chaqiradi). */
export function resetForTests(): void {
  bootPromise = null;
  loginRedirect = '/login';
}
