import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDebouncedValue } from './useDebouncedValue';
import { useSearchTerm } from './useSearchQuery';

function advance(ms: number): void {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useDebouncedValue', () => {
  it('T14: qiymat ms jim turgandan keyin yangilanadi', () => {
    const { result, rerender } = renderHook(({ v }) => useDebouncedValue(v, 250), {
      initialProps: { v: 'a' },
    });
    rerender({ v: 'ab' });
    expect(result.current).toBe('a');
    advance(249);
    expect(result.current).toBe('a');
    advance(1);
    expect(result.current).toBe('ab');
  });
});

describe('useSearchTerm', () => {
  it("T27: 1 belgi — enabled false (so'rov yo'q)", () => {
    const { result } = renderHook(() => useSearchTerm('a'));
    expect(result.current.enabled).toBe(false);
    advance(1000);
    expect(result.current.enabled).toBe(false);
  });

  it('T27: bo\'shliqlar trim qilinadi: " a " hali 1 belgi', () => {
    const { result } = renderHook(() => useSearchTerm('  a  '));
    advance(1000);
    expect(result.current).toEqual({ term: 'a', enabled: false });
  });

  it('T27: yozilganda 2 belgi va 250 ms dan keyin enabled true, term trim qilingan', () => {
    const { result, rerender } = renderHook(({ raw }) => useSearchTerm(raw), {
      initialProps: { raw: '' },
    });
    rerender({ raw: '  ab ' });
    advance(249);
    expect(result.current.enabled).toBe(false);
    advance(1);
    expect(result.current).toEqual({ term: 'ab', enabled: true });
  });

  it("T27: boshlang'ich qiymat (masalan URL'dan) kutilmasdan ishlaydi", () => {
    const { result } = renderHook(() => useSearchTerm('ab'));
    expect(result.current).toEqual({ term: 'ab', enabled: true });
  });

  it("T27: matn 1 belgigacha qisqarsa, debounce kutilmay enabled false bo'ladi", () => {
    const { result, rerender } = renderHook(({ raw }) => useSearchTerm(raw), {
      initialProps: { raw: 'abc' },
    });
    advance(250);
    expect(result.current.enabled).toBe(true);
    rerender({ raw: 'a' });
    expect(result.current.enabled).toBe(false);
  });

  it("T27: tez yozishda faqat oxirgi qiymat term bo'ladi", () => {
    const { result, rerender } = renderHook(({ raw }) => useSearchTerm(raw), {
      initialProps: { raw: 'ab' },
    });
    advance(250);
    rerender({ raw: 'abc' });
    advance(100);
    rerender({ raw: 'abcd' });
    advance(249);
    expect(result.current.term).toBe('ab');
    advance(1);
    expect(result.current.term).toBe('abcd');
  });
});
