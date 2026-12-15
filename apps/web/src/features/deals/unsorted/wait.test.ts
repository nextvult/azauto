import { renderHook, act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useNow, waitParts } from './wait';

const NOW = Date.parse('2026-12-15T12:00:00.000Z');
const ago = (ms: number) => new Date(NOW - ms).toISOString();

describe('waitParts (F.8.6 kutish vaqti)', () => {
  it('chegaralar: 1 daqiqadan kam — hozirgina; keyin daqiqa, soat, kun (butun, pastga)', () => {
    expect(waitParts(ago(0), NOW)).toEqual({ unit: 'now', n: 0 });
    expect(waitParts(ago(59_999), NOW)).toEqual({ unit: 'now', n: 0 });
    expect(waitParts(ago(60_000), NOW)).toEqual({ unit: 'minutes', n: 1 });
    expect(waitParts(ago(59 * 60_000 + 59_000), NOW)).toEqual({ unit: 'minutes', n: 59 });
    expect(waitParts(ago(3_600_000), NOW)).toEqual({ unit: 'hours', n: 1 });
    expect(waitParts(ago(23 * 3_600_000 + 1), NOW)).toEqual({ unit: 'hours', n: 23 });
    expect(waitParts(ago(48 * 3_600_000), NOW)).toEqual({ unit: 'days', n: 2 });
  });

  it('kelajakdagi vaqt (soat farqi) — hozirgina', () => {
    expect(waitParts(new Date(NOW + 5 * 60_000).toISOString(), NOW)).toEqual({
      unit: 'now',
      n: 0,
    });
  });
});

describe('useNow', () => {
  afterEach(() => vi.useRealTimers());

  it("berilgan oraliqda yangilanadi va unmount da taymer to'xtaydi", () => {
    vi.useFakeTimers({ now: NOW });
    const { result, unmount } = renderHook(() => useNow(1000));
    expect(result.current).toBe(NOW);
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(result.current).toBe(NOW + 3000);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
