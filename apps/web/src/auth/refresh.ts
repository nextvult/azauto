import { api } from '@/api/client';
import { ApiError } from '@/api/errors';
import { getAccessToken, setSession } from './authStore';
import { getJwtExp } from './jwt';

/** F.4.3.9: `exp`ga shuncha qolganda oldindan yangilanadi. */
const REFRESH_BEFORE_EXP_MS = 60_000;

type RefreshResponse = { accessToken: string; expiresIn: number };

/** F.4.3.4: bitta umumiy promise — bir vaqtda kelgan 401'lar yangi refresh boshlamaydi. */
let inflight: Promise<string> | null = null;

async function doRefresh(): Promise<string> {
  // Cookie `rt` brauzer tomonidan yuboriladi (F.4.2); `/auth/refresh` 401 sikliga kirmaydi (F.4.3.8).
  const res = await api.post<RefreshResponse>('/auth/refresh');
  if (typeof res?.accessToken !== 'string' || !res.accessToken) {
    throw new ApiError({ status: 500, code: 'INTERNAL', message: 'refresh: accessToken yoq' });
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

/** Token muddati tugashiga ≤ 60 s qolgan bo'lsa refresh (bir xil single-flight orqali). */
export async function ensureFreshToken(): Promise<void> {
  const token = getAccessToken();
  if (!token) return;
  const exp = getJwtExp(token);
  if (exp === null) return;
  if (exp * 1000 - Date.now() > REFRESH_BEFORE_EXP_MS) return;
  await refreshAccessToken();
}

/** Test muhiti (resetAppState chaqiradi). */
export function resetForTests(): void {
  inflight = null;
}
