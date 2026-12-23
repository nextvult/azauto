import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  clientVersion,
  compareVersions,
  isValidVersion,
  markClientOutdated,
  markUpdateAvailable,
  observeVersionHeaders,
  useVersionState,
  versionStore,
} from './version';

const current = clientVersion()!;

function headers(h: Record<string, string>) {
  return new Headers(h);
}

/** Joriy versiyadan katta/kichik versiya. */
function bump(v: string, d: number) {
  const [a, b, c] = v.split('-')[0]!.split('.').map(Number);
  return `${a}.${b}.${(c ?? 0) + d}`;
}

describe('compareVersions (semver)', () => {
  it('raqamli taqqoslash, prerelease < release, v-prefiks', () => {
    expect(compareVersions('1.2.3', '1.2.3')).toBe(0);
    expect(compareVersions('1.10.0', '1.9.9')).toBe(1);
    expect(compareVersions('1.2.3', '2.0.0')).toBe(-1);
    expect(compareVersions('v1.2.3', '1.2.3')).toBe(0);
    expect(compareVersions('1.2.3-beta', '1.2.3')).toBe(-1);
    expect(compareVersions('1.2.3', '1.2.3-beta')).toBe(1);
    expect(compareVersions('1.2.3-alpha', '1.2.3-beta')).toBe(-1);
    expect(compareVersions('1.2.3-beta', '1.2.3-alpha')).toBe(1);
    expect(compareVersions('1.2.3-rc', '1.2.3-rc')).toBe(0);
  });

  it('isValidVersion', () => {
    expect(isValidVersion('1.2.3')).toBe(true);
    expect(isValidVersion('1.2.3-rc.1')).toBe(true);
    expect(isValidVersion('1.2')).toBe(false);
    expect(isValidVersion('abc')).toBe(false);
  });
});

describe('versionStore (F.13.4)', () => {
  it("VITE_APP_VERSION o'rnatilgan", () => {
    expect(current).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('X-App-Version teng → none; farq qiladi → available; yopilsa shu versiya uchun qayta chiqmaydi', () => {
    const { result } = renderHook(() => useVersionState());
    act(() => observeVersionHeaders(headers({ 'X-App-Version': current })));
    expect(result.current).toBe('none');

    act(() => observeVersionHeaders(headers({ 'X-App-Version': bump(current, 1) })));
    expect(result.current).toBe('available');

    act(() => versionStore.dismiss());
    expect(result.current).toBe('none');
    act(() => observeVersionHeaders(headers({ 'X-App-Version': bump(current, 1) })));
    expect(result.current).toBe('none');

    act(() => observeVersionHeaders(headers({ 'X-App-Version': bump(current, 2) })));
    expect(result.current).toBe('available');
  });

  it("X-Min-Client-Version > joriy → required; yopib bo'lmaydi va qaytmaydi", () => {
    observeVersionHeaders(
      headers({ 'X-Min-Client-Version': bump(current, 1), 'X-App-Version': bump(current, 1) }),
    );
    expect(versionStore.get()).toBe('required');
    versionStore.dismiss();
    expect(versionStore.get()).toBe('required');
    observeVersionHeaders(headers({ 'X-App-Version': current }));
    expect(versionStore.get()).toBe('required');
  });

  it('X-Min-Client-Version ≤ joriy → required emas', () => {
    observeVersionHeaders(headers({ 'X-Min-Client-Version': current, 'X-App-Version': current }));
    expect(versionStore.get()).toBe('none');
    observeVersionHeaders(headers({ 'X-Min-Client-Version': 'yaroqsiz' }));
    expect(versionStore.get()).toBe('none');
  });

  it("sarlavhasiz javob holatni o'zgartirmaydi", () => {
    markUpdateAvailable();
    observeVersionHeaders(headers({}));
    expect(versionStore.get()).toBe('available');
  });

  it('426 → markClientOutdated → required', () => {
    markClientOutdated();
    expect(versionStore.get()).toBe('required');
  });

  it('SW yangilanishi (markUpdateAvailable) faqat none dan available ga', () => {
    markUpdateAvailable();
    expect(versionStore.get()).toBe('available');
    markClientOutdated();
    markUpdateAvailable();
    expect(versionStore.get()).toBe('required');
  });

  it('subscribe/unsubscribe va reset', () => {
    const cb = vi.fn();
    const off = versionStore.subscribe(cb);
    markUpdateAvailable();
    expect(cb).toHaveBeenCalledTimes(1);
    off();
    versionStore.reset();
    expect(cb).toHaveBeenCalledTimes(1);
    expect(versionStore.get()).toBe('none');
  });
});
