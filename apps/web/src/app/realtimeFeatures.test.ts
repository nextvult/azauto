import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { clearSession, setSession } from '@/auth/authStore';
import { makeAccessToken, makeUser } from '@/test';
import {
  FEATURE_REALTIME,
  type FeatureRealtimeLoader,
  startFeatureRealtime,
  useFeatureRealtime,
} from './realtimeFeatures';

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('realtimeFeatures', () => {
  it("hammasi ro'yxatdan o'tadi, to'xtatilganda o'chiriladi", async () => {
    const offA = vi.fn();
    const offB = vi.fn();
    const stop = startFeatureRealtime([() => Promise.resolve(offA), () => Promise.resolve(offB)]);
    await flush();
    expect(offA).not.toHaveBeenCalled();
    stop();
    expect(offA).toHaveBeenCalledOnce();
    expect(offB).toHaveBeenCalledOnce();
    stop(); // takror — hech narsa
    expect(offA).toHaveBeenCalledOnce();
  });

  it("to'xtatilgandan keyin kech yuklangan handler darhol o'chiriladi", async () => {
    let resolve!: (off: () => void) => void;
    const off = vi.fn();
    const stop = startFeatureRealtime([() => new Promise((r) => (resolve = r))]);
    stop();
    resolve(off);
    await flush();
    expect(off).toHaveBeenCalledOnce();
  });

  it('bitta feature yuklanmasa qolganlari ishlayveradi', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const off = vi.fn();
    const stop = startFeatureRealtime([
      () => Promise.reject(new Error('chunk')),
      () => Promise.resolve(off),
    ]);
    await flush();
    expect(error).toHaveBeenCalledOnce();
    stop();
    expect(off).toHaveBeenCalledOnce();
    error.mockRestore();
  });

  it("haqiqiy ro'yxat: har feature modul yuklanadi va o'chirish funksiyasi qaytadi", async () => {
    for (const load of FEATURE_REALTIME) {
      const off = await load();
      expect(typeof off).toBe('function');
      off();
    }
  });

  it("useFeatureRealtime: kirganda yoqiladi, chiqishda o'chiriladi", async () => {
    const off = vi.fn();
    const loaders: FeatureRealtimeLoader[] = [vi.fn(() => Promise.resolve(off))];
    clearSession();
    renderHook(() => useFeatureRealtime(loaders));
    expect(loaders[0]).not.toHaveBeenCalled();
    act(() => setSession({ accessToken: makeAccessToken(), user: makeUser() }));
    expect(loaders[0]).toHaveBeenCalledOnce();
    await act(flush);
    act(() => clearSession());
    expect(off).toHaveBeenCalledOnce();
  });
});
