import { api } from '@/api/client';
import { ApiError } from '@/api/errors';
import { getAccessToken, getAccessTokenReceivedAt, setSession, useAuthStore } from './authStore';
import { decodeJwtPayload, getJwtExp, getJwtIat } from './jwt';

/** F.4.3.9: `exp`ga shuncha qolganda oldindan yangilanadi. */
const REFRESH_BEFORE_EXP_MS = 60_000;

type RefreshResponse = { accessToken: string; expiresIn: number };

/** F.4.3.4: bitta umumiy promise — bir vaqtda kelgan 401'lar yangi refresh boshlamaydi. */
let inflight: Promise<string> | null = null;

/** Refresh boshqa xodimning tokenini qaytarganda chaqiriladi (`session.ts` ulaydi: majburiy chiqish). */
let onUserChanged: (() => void) | null = null;
export function setRefreshUserChangedHandler(handler: (() => void) | null): void {
  onUserChanged = handler;
}

/** Xodim almashganini bildiruvchi kod (`AUTH_SESSION_*` — global ishlovchi ham chiqaradi). */
export const USER_CHANGED_CODE = 'AUTH_SESSION_REPLACED';

async function doRefresh(): Promise<string> {
  // Cookie `rt` brauzer tomonidan yuboriladi (F.4.2); `/auth/refresh` 401 sikliga kirmaydi (F.4.3.8).
  const res = await api.post<RefreshResponse>('/auth/refresh');
  if (typeof res?.accessToken !== 'string' || !res.accessToken) {
    throw new ApiError({ status: 500, code: 'INTERNAL', message: 'refresh: accessToken yoq' });
  }
  // Xavfsizlik (audit X-7): refresh cookie hamma tab uchun umumiy. Boshqa tabda BOSHQA xodim kirgan
  // bo'lsa, bu tab uning tokenini oladi, lekin store/kesh eski xodimniki — aralashmasin: token
  // saqlanmaydi, sessiya tugatiladi (kesh va store'lar `onSessionEnd` orqali tozalanadi).
  const sub = decodeJwtPayload(res.accessToken)?.sub;
  const current = useAuthStore.getState().user?.id;
  if (typeof sub === 'string' && current && sub !== current) {
    onUserChanged?.();
    throw new ApiError({
      status: 401,
      code: USER_CHANGED_CODE,
      message: 'refresh: xodim almashgan',
    });
  }
  setSession({ accessToken: res.accessToken });
  return res.accessToken;
}

/** Yangi access token. Xato — `ApiError` (401 bo'lsa sessiya tugagan). Yon ta'sir: faqat token yoziladi. */
export function refreshAccessToken(): Promise<string> {
  inflight ??= doRefresh().finally(() => {
    inflight = null;
  });
  return inflight;
}

/**
 * Token yana qancha amal qiladi (ms). Kompyuter soati server soatidan farq qilishi mumkin (soat
 * oldinda/orqada, uyqudan uyg'ongan tab), shuning uchun `exp` mahalliy `Date.now()` bilan
 * to'g'ridan-to'g'ri solishtirilmaydi: umr (`exp − iat`, ikkalasi server soatida) olinadi va
 * token qabul qilingandan beri o'tgan mahalliy vaqt ayriladi — soat farqi qisqarib ketadi.
 * `iat` bo'lmasa — eski usul (`exp − now`). Muddat noma'lum bo'lsa `null`.
 */
export function tokenRemainingMs(
  token: string,
  receivedAt: number,
  now: number = Date.now(),
): number | null {
  const exp = getJwtExp(token);
  if (exp === null) return null;
  const iat = getJwtIat(token);
  if (iat === null || exp <= iat || receivedAt <= 0) return exp * 1000 - now;
  // Soat orqaga surilsa o'tgan vaqt manfiy bo'lmasin (bu holda server 401 beradi → refresh).
  const elapsed = Math.max(0, now - receivedAt);
  return (exp - iat) * 1000 - elapsed;
}

/** Token muddati tugashiga ≤ 60 s qolgan bo'lsa refresh (bir xil single-flight orqali). */
export async function ensureFreshToken(): Promise<void> {
  const token = getAccessToken();
  if (!token) return;
  const remaining = tokenRemainingMs(token, getAccessTokenReceivedAt());
  if (remaining === null || remaining > REFRESH_BEFORE_EXP_MS) return;
  await refreshAccessToken();
}

/** Test muhiti (resetAppState chaqiradi). */
export function resetForTests(): void {
  inflight = null;
}
