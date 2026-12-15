import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { API, apiError, http, HttpResponse, server } from '@/test';
import { api, setSegmentProvider } from './client';
import { networkActivity, useNetworkStage, useServerUnreachable } from './networkActivity';

beforeEach(() => {
  setSegmentProvider(() => undefined);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'performance'] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('T23: sekin aloqa bosqichlari (F.10.2)', () => {
  it('T23: 0,3 s → slow1, 4 s → slow2, 15 s → timeout; tugagach idle', async () => {
    const { result } = renderHook(() => useNetworkStage());
    const id = networkActivity.begin();
    expect(result.current).toBe('idle');

    await act(() => vi.advanceTimersByTimeAsync(299));
    expect(result.current).toBe('idle');
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(result.current).toBe('slow1');
    await act(() => vi.advanceTimersByTimeAsync(3_700));
    expect(result.current).toBe('slow2');
    await act(() => vi.advanceTimersByTimeAsync(11_000));
    expect(result.current).toBe('timeout');

    act(() => networkActivity.end(id, 'ok', false));
    expect(result.current).toBe('idle');
  });

  it("T23: faol so'rov yo'q bo'lsa taymer yo'q (setInterval ishlatilmaydi)", () => {
    const interval = vi.spyOn(globalThis, 'setInterval');
    expect(vi.getTimerCount()).toBe(0);
    const id = networkActivity.begin();
    expect(vi.getTimerCount()).toBe(1);
    networkActivity.end(id, 'ok', false);
    expect(vi.getTimerCount()).toBe(0);
    expect(interval).not.toHaveBeenCalled();
  });

  it("T23: eng eski so'rov tugasa keyingisining vaqti bo'yicha hisoblanadi", async () => {
    const a = networkActivity.begin();
    await vi.advanceTimersByTimeAsync(3_000);
    const b = networkActivity.begin();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(networkActivity.getStage()).toBe('slow2'); // a: 4 s
    networkActivity.end(a, 'ok', false);
    expect(networkActivity.getStage()).toBe('slow1'); // b: 1 s
    await vi.advanceTimersByTimeAsync(3_000);
    expect(networkActivity.getStage()).toBe('slow2'); // b: 4 s
    networkActivity.end(b, 'ok', false);
    expect(networkActivity.getStage()).toBe('idle');
  });

  it("T23: TIMEOUT bilan tugagan so'rov — «server javob bermadi» server javob berguncha qoladi", () => {
    const a = networkActivity.begin();
    networkActivity.end(a, 'timeout', false);
    expect(networkActivity.getStage()).toBe('timeout');
    const b = networkActivity.begin();
    networkActivity.end(b, 'aborted', false);
    expect(networkActivity.getStage()).toBe('timeout');
    const c = networkActivity.begin();
    networkActivity.end(c, 'http', false); // server javob berdi (4xx ham)
    expect(networkActivity.getStage()).toBe('idle');
  });

  it("T23: apiClient o'lchaydi — sekin so'rov slow1/slow2, javobdan keyin idle", async () => {
    let release: () => void = () => {};
    server.use(
      http.get(`${API}/slow`, async () => {
        await new Promise<void>((r) => (release = r));
        return HttpResponse.json({ ok: true });
      }),
    );
    const p = api.get('/slow');
    await vi.advanceTimersByTimeAsync(300);
    expect(networkActivity.getStage()).toBe('slow1');
    expect(networkActivity.activeCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(3_700);
    expect(networkActivity.getStage()).toBe('slow2');
    release();
    await expect(p).resolves.toEqual({ ok: true });
    expect(networkActivity.getStage()).toBe('idle');
    expect(networkActivity.activeCount()).toBe(0);
  });

  it('T23: apiClient vaqt tugashi → timeout bosqichi', async () => {
    server.use(http.get(`${API}/hang`, () => new Promise<Response>(() => {})));
    const p = api.get('/hang').catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(15_000);
    await expect(p).resolves.toMatchObject({ code: 'TIMEOUT' });
    expect(networkActivity.getStage()).toBe('timeout');
  });

  it('reset hammasini tozalaydi', () => {
    networkActivity.begin();
    networkActivity.end(networkActivity.begin(), 'network', true);
    networkActivity.reset();
    expect(networkActivity.getStage()).toBe('idle');
    expect(networkActivity.isServerUnreachable()).toBe(false);
    expect(networkActivity.activeCount()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("useServerUnreachable (F.10 «Server bilan aloqa yo'q»)", () => {
  it("yozuvchi so'rov NETWORK/5xx bilan tugasa true; muvaffaqiyatli so'rovdan keyin false", async () => {
    vi.useRealTimers();
    const { result } = renderHook(() => useServerUnreachable());
    server.use(
      http.patch(`${API}/clients/1`, () => HttpResponse.error()),
      http.post(`${API}/clients/2`, () => apiError(503, 'INTERNAL')),
      http.get(`${API}/down`, () => HttpResponse.error()),
      http.get(`${API}/ok`, () => HttpResponse.json({})),
    );

    await act(() => api.get('/down').catch(() => {}));
    expect(result.current).toBe(false); // o'quvchi so'rov hisobga olinmaydi

    await act(() => api.patch('/clients/1', { body: {} }).catch(() => {}));
    expect(result.current).toBe(true);

    await act(() => api.get('/ok'));
    expect(result.current).toBe(false);

    await act(() => api.post('/clients/2', { body: {} }).catch(() => {}));
    expect(result.current).toBe(true);
  });

  it("4xx javob holatni o'zgartirmaydi", () => {
    networkActivity.end(networkActivity.begin(), 'network', true);
    networkActivity.end(networkActivity.begin(), 'http', true);
    expect(networkActivity.isServerUnreachable()).toBe(true);
  });
});
