import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { makeDealCard } from '../testing/factories';
import { FRESH_MS, useFreshIds } from './freshIds';

const card = (id: string) => makeDealCard({ dealId: id });

describe('useFreshIds', () => {
  afterEach(() => vi.useRealTimers());

  it('birinchi ro‘yxat va oxiriga qo‘shilgan sahifa — yangi emas; tepaga kelgan — yangi, keyin o‘chadi', () => {
    vi.useFakeTimers();
    const a = card('a');
    const b = card('b');
    const { result, rerender } = renderHook(({ cards }) => useFreshIds(cards), {
      initialProps: { cards: [a, b] },
    });
    expect(result.current.size).toBe(0);

    rerender({ cards: [a, b, card('c')] });
    expect(result.current.size).toBe(0);

    rerender({ cards: [card('n'), a, b, card('c')] });
    expect([...result.current]).toEqual(['n']);

    act(() => {
      vi.advanceTimersByTime(FRESH_MS);
    });
    expect(result.current.size).toBe(0);
  });

  it('bo‘sh ustunga kelgan kartochka — yangi', () => {
    const { result, rerender } = renderHook(({ cards }) => useFreshIds(cards), {
      initialProps: { cards: [] as ReturnType<typeof card>[] },
    });
    rerender({ cards: [card('x')] });
    expect([...result.current]).toEqual(['x']);
  });
});
