import {
  MutationObserver,
  QueryClientProvider,
  QueryObserver,
  useQuery,
} from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import type * as Session from '@/auth/session';
import type * as Ui from '@/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/errors';
import { API, apiError, http, HttpResponse, makeUser, server } from '@/test';

const mocks = vi.hoisted(() => ({
  forceLogout: vi.fn(),
  sessionEnd: [] as Array<(kind: 'logout' | 'force') => void>,
  toastError: vi.fn(),
}));

vi.mock('@/auth/session', async (importOriginal) => ({
  ...(await importOriginal<typeof Session>()),
  forceLogout: mocks.forceLogout,
  onSessionEnd: (cb: (kind: 'logout' | 'force') => void) => {
    mocks.sessionEnd.push(cb);
    return () => {};
  },
}));
vi.mock('@/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof Ui>()),
  toast: { success: vi.fn(), info: vi.fn(), error: mocks.toastError },
}));

const { createQueryClient, getQueryClient, setQueryClient } = await import('./queryClient');
const { authKeys } = await import('./keys');

const err = (status: number, code: string) => new ApiError({ status, code });

beforeEach(() => {
  mocks.forceLogout.mockClear();
  mocks.toastError.mockClear();
  mocks.sessionEnd.length = 0;
});

/** Query'ni kuzatuvchi bilan ishga tushiradi (fetchQuery retry'ni o'chirib qo'yadi). */
function observe(
  client: QueryClient,
  queryFn: () => Promise<unknown>,
  meta?: { silent?: boolean },
) {
  const observer = new QueryObserver(client, {
    queryKey: ['t-retry', Math.random()],
    queryFn,
    ...(meta ? { meta } : {}),
  });
  const unsubscribe = observer.subscribe(() => {});
  return unsubscribe;
}

describe('createQueryClient: standart qiymatlar (F.5.1)', () => {
  it('T13: staleTime 30 s, gcTime 30 daqiqa, focus/reconnect da qayta olish', () => {
    const o = createQueryClient().getDefaultOptions();
    expect(o.queries?.staleTime).toBe(30_000);
    expect(o.queries?.gcTime).toBe(30 * 60_000);
    expect(o.queries?.refetchOnWindowFocus).toBe(true);
    expect(o.queries?.refetchOnReconnect).toBe(true);
    expect(o.mutations?.retry).toBe(0);
  });

  it('T13: getQueryClient bitta nusxa, setQueryClient almashtiradi', () => {
    const a = getQueryClient();
    expect(getQueryClient()).toBe(a);
    const b = createQueryClient();
    setQueryClient(b);
    expect(getQueryClient()).toBe(b);
  });
});

describe('retry qoidasi (F.5.1, fake timers)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['5xx', err(503, 'INTERNAL')],
    ['NETWORK', err(0, 'NETWORK')],
    ['TIMEOUT', err(0, 'TIMEOUT')],
  ])('T13: %s da 2 marta qayta uriladi (1 s, 2 s), jami 3 chaqiruv', async (_n, e) => {
    const client = createQueryClient();
    const fn = vi.fn().mockRejectedValue(e);
    const stop = observe(client, fn);
    await vi.advanceTimersByTimeAsync(0);
    expect(fn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(999);
    expect(fn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fn).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1999);
    expect(fn).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(fn).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fn).toHaveBeenCalledTimes(3);
    stop();
  });

  it("T13: 4xx da qayta urinish yo'q", async () => {
    const client = createQueryClient();
    const fn = vi.fn().mockRejectedValue(err(404, 'NOT_FOUND'));
    const stop = observe(client, fn);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fn).toHaveBeenCalledTimes(1);
    stop();
  });

  it("T13: ApiError bo'lmagan xato qayta urilmaydi", async () => {
    const client = createQueryClient();
    const fn = vi.fn().mockRejectedValue(new TypeError('x'));
    const stop = observe(client, fn);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fn).toHaveBeenCalledTimes(1);
    stop();
  });

  it('T13: mutatsiya 5xx/NETWORK da ham qayta yuborilmaydi', async () => {
    const client = createQueryClient();
    const fn = vi.fn().mockRejectedValue(err(503, 'INTERNAL'));
    const m = new MutationObserver(client, { mutationFn: fn });
    await expect(m.mutate(undefined)).rejects.toBeInstanceOf(ApiError);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('global xato ushlagich (F.5.1.1)', () => {
  it("T6: 401 AUTH_SESSION_REPLACED → forceLogout(kod), toast yo'q", async () => {
    const client = createQueryClient();
    observe(client, () => Promise.reject(err(401, 'AUTH_SESSION_REPLACED')));
    await waitFor(() => expect(mocks.forceLogout).toHaveBeenCalledWith('AUTH_SESSION_REPLACED'));
    expect(mocks.toastError).not.toHaveBeenCalled();
  });

  it('T6: 401 AUTH_SESSION_REVOKED — mutatsiyada ham forceLogout', async () => {
    const client = createQueryClient();
    const m = new MutationObserver(client, {
      mutationFn: () => Promise.reject(err(401, 'AUTH_SESSION_REVOKED')),
    });
    await expect(m.mutate(undefined)).rejects.toBeInstanceOf(ApiError);
    expect(mocks.forceLogout).toHaveBeenCalledWith('AUTH_SESSION_REVOKED');
  });

  it('T6: boshqa 401 (AUTH_TOKEN_EXPIRED) forceLogout chaqirmaydi', async () => {
    const client = createQueryClient();
    observe(client, () => Promise.reject(err(401, 'AUTH_TOKEN_EXPIRED')));
    await vi.waitFor(() => expect(client.getQueryCache().getAll()[0]?.state.status).toBe('error'));
    expect(mocks.forceLogout).not.toHaveBeenCalled();
  });

  it('T11: 403 FORBIDDEN → toast va /auth/me qayta olinadi', async () => {
    const client = createQueryClient();
    let meCalls = 0;
    server.use(
      http.get(`${API}/auth/me`, () => {
        meCalls++;
        return HttpResponse.json(makeUser());
      }),
      http.get(`${API}/secret`, () => apiError(403, 'FORBIDDEN')),
    );
    const { api } = await import('@/api/client');
    const { setSession } = await import('@/auth/authStore');
    const { makeAccessToken } = await import('@/test');
    setSession({ accessToken: makeAccessToken(), user: makeUser() });

    // `me` keshda (faol kuzatuvchi bilan) turibdi
    const meObserver = new QueryObserver(client, {
      queryKey: authKeys.me,
      queryFn: () => api.get('/auth/me'),
    });
    const stop = meObserver.subscribe(() => {});
    await waitFor(() => expect(meCalls).toBe(1));

    observe(client, () => api.get('/secret'));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(meCalls).toBe(2));
    stop();
  });

  it("T11: 403 da `me` ning o'zi 403 bersa sikl yo'q", async () => {
    const client = createQueryClient();
    const fn = vi.fn().mockRejectedValue(err(403, 'FORBIDDEN'));
    const stop = new QueryObserver(client, { queryKey: authKeys.me, queryFn: fn }).subscribe(
      () => {},
    );
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 50));
    expect(fn).toHaveBeenCalledTimes(1);
    stop();
  });

  it("T11: meta.silent bo'lsa 403 toast chiqmaydi, lekin `me` yangilanadi", async () => {
    const client = createQueryClient();
    const meFn = vi.fn().mockResolvedValue({});
    const stopMe = new QueryObserver(client, { queryKey: authKeys.me, queryFn: meFn }).subscribe(
      () => {},
    );
    await waitFor(() => expect(meFn).toHaveBeenCalledTimes(1));
    observe(client, () => Promise.reject(err(403, 'FORBIDDEN')), { silent: true });
    await waitFor(() => expect(meFn).toHaveBeenCalledTimes(2));
    expect(mocks.toastError).not.toHaveBeenCalled();
    stopMe();
  });

  it("T23: NETWORK/TIMEOUT va boshqa xatolarda global toast yo'q (banner / hook hal qiladi)", async () => {
    const client = createQueryClient();
    for (const e of [
      err(0, 'NETWORK'),
      err(0, 'TIMEOUT'),
      err(404, 'NOT_FOUND'),
      err(409, 'CONFLICT'),
    ]) {
      const m = new MutationObserver(client, { mutationFn: () => Promise.reject(e) });
      await expect(m.mutate(undefined)).rejects.toBe(e);
    }
    expect(mocks.toastError).not.toHaveBeenCalled();
    expect(mocks.forceLogout).not.toHaveBeenCalled();
  });

  it('T3: sessiya tugaganda kesh tozalanadi', async () => {
    const client = createQueryClient();
    client.setQueryData(['x'], 1);
    expect(client.getQueryCache().getAll()).toHaveLength(1);
    expect(mocks.sessionEnd).toHaveLength(1);
    mocks.sessionEnd[0]?.('force');
    expect(client.getQueryCache().getAll()).toHaveLength(0);
  });
});

describe('hook ichida (renderHook)', () => {
  it("T11: useQuery 5xx da standart retry bilan ishlaydi (fake timer'siz: 4xx darhol xato)", async () => {
    const client = createQueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(
      () =>
        useQuery({
          queryKey: ['t-hook'],
          queryFn: () => Promise.reject(err(422, 'VALIDATION_ERROR')),
        }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.failureCount).toBe(1);
  });
});
