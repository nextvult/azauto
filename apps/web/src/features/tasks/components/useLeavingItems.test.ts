import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setExitAnimationForTests } from '@/ui/presence';
import { useLeavingItems } from './useLeavingItems';

afterEach(() => {
  setExitAnimationForTests(null);
  vi.useRealTimers();
});

const a = { id: 'a' };
const b = { id: 'b' };
const c = { id: 'c' };

describe('useLeavingItems', () => {
  it("olingan qator o'z joyida `leaving` bo'lib qoladi, keyin olinadi; yangisi qo'shiladi", () => {
    setExitAnimationForTests(true);
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ items }) => useLeavingItems(items), {
      initialProps: { items: [a, b, c] },
    });
    rerender({ items: [a, c, { id: 'd' }] });
    expect(result.current.map((r) => [r.item.id, r.leaving])).toEqual([
      ['a', false],
      ['b', true],
      ['c', false],
      ['d', false],
    ]);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(result.current.map((r) => r.item.id)).toEqual(['a', 'c', 'd']);
  });

  it("animatsiya o'chiq (test/reduced-motion) — darhol olinadi", () => {
    const { result, rerender } = renderHook(({ items }) => useLeavingItems(items), {
      initialProps: { items: [a, b] },
    });
    rerender({ items: [b] });
    expect(result.current.map((r) => r.item.id)).toEqual(['b']);
  });
});
