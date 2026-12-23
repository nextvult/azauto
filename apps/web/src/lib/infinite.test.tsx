import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { API, createTestQueryClient, http, HttpResponse, server } from '@/test';
import { useFlatItems, useInfiniteList, useInfiniteScroll, type Page } from './infinite';

type Item = { id: string; name: string };

function wrapperFor(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

describe('useInfiniteList / useFlatItems', () => {
  it('T14: nextCursor bilan keyingi sahifa olinadi, takroriy id olib tashlanadi', async () => {
    const seen: Array<{ cursor: string | null; limit: string | null }> = [];
    server.use(
      http.get(`${API}/things`, ({ request }) => {
        const url = new URL(request.url);
        const cursor = url.searchParams.get('cursor');
        seen.push({ cursor, limit: url.searchParams.get('limit') });
        const page: Page<Item> = cursor
          ? {
              items: [
                { id: 'b', name: 'B-yangi' },
                { id: 'c', name: 'C' },
              ],
              nextCursor: null,
            }
          : {
              items: [
                { id: 'a', name: 'A' },
                { id: 'b', name: 'B' },
              ],
              nextCursor: 'c1',
            };
        return HttpResponse.json(page);
      }),
    );
    const { result } = renderHook(
      () => {
        const q = useInfiniteList<Item>({
          queryKey: ['t14', 'plain'],
          path: '/things',
          limit: 2,
        });
        return { q, items: useFlatItems(q.data) };
      },
      { wrapper: wrapperFor(createTestQueryClient()) },
    );

    await waitFor(() => expect(result.current.items.map((i) => i.id)).toEqual(['a', 'b']));
    expect(result.current.q.hasNextPage).toBe(true);

    await act(() => result.current.q.fetchNextPage());
    await waitFor(() => expect(result.current.items.map((i) => i.id)).toEqual(['a', 'b', 'c']));
    // takror `b` — birinchisi qoldi
    expect(result.current.items.find((i) => i.id === 'b')?.name).toBe('B');
    expect(result.current.q.hasNextPage).toBe(false);
    expect(seen).toEqual([
      { cursor: null, limit: '2' },
      { cursor: 'c1', limit: '2' },
    ]);
  });

  it("T14: filtr o'zgarsa ro'yxat boshidan (kursorsiz) boshlanadi, undefined filtr yuborilmaydi", async () => {
    const urls: URL[] = [];
    server.use(
      http.get(`${API}/things`, ({ request }) => {
        const url = new URL(request.url);
        urls.push(url);
        const q = url.searchParams.get('q');
        return HttpResponse.json({
          items: [{ id: q ?? 'all', name: 'x' }],
          nextCursor: 'next',
        } satisfies Page<Item>);
      }),
    );
    const { result, rerender } = renderHook(
      ({ q }: { q?: string }) => {
        const query = useInfiniteList<Item>({
          queryKey: ['t14', 'filter', { q }],
          path: '/things',
          filters: { q, owner: undefined },
          limit: 20,
        });
        return { query, items: useFlatItems(query.data) };
      },
      { wrapper: wrapperFor(createTestQueryClient()), initialProps: {} },
    );
    await waitFor(() => expect(result.current.items.map((i) => i.id)).toEqual(['all']));
    await act(() => result.current.query.fetchNextPage());
    expect(urls.at(-1)?.searchParams.get('cursor')).toBe('next');

    rerender({ q: 'ali' });
    await waitFor(() => expect(result.current.items.map((i) => i.id)).toEqual(['ali']));
    const last = urls.at(-1);
    expect(last?.searchParams.get('cursor')).toBeNull();
    expect(last?.searchParams.get('q')).toBe('ali');
    expect(last?.searchParams.has('owner')).toBe(false);
  });

  it("T14: useFlatItems data yo'q bo'lsa bo'sh massiv", () => {
    const { result } = renderHook(() => useFlatItems<Item>(undefined));
    expect(result.current).toEqual([]);
  });
});

describe('useInfiniteScroll', () => {
  type Observer = {
    cb: IntersectionObserverCallback;
    observed: Element[];
    disconnected: boolean;
  };
  let observers: Observer[];
  const OriginalIO = globalThis.IntersectionObserver;

  beforeEach(() => {
    observers = [];
    class FakeIO {
      private readonly rec: Observer;
      constructor(cb: IntersectionObserverCallback) {
        this.rec = { cb, observed: [], disconnected: false };
        observers.push(this.rec);
      }
      observe(el: Element) {
        this.rec.observed.push(el);
      }
      unobserve() {}
      disconnect() {
        this.rec.disconnected = true;
      }
    }
    globalThis.IntersectionObserver = FakeIO as unknown as typeof IntersectionObserver;
  });
  afterEach(() => {
    globalThis.IntersectionObserver = OriginalIO;
  });

  function intersect(isIntersecting: boolean) {
    const o = observers.at(-1);
    if (!o) throw new Error("observer yo'q");
    act(() => {
      o.cb([{ isIntersecting } as IntersectionObserverEntry], {} as IntersectionObserver);
    });
  }

  function Harness(props: {
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    fetchNextPage: () => unknown;
  }) {
    const ref = useInfiniteScroll(props);
    return <div ref={ref} data-testid="sentinel" />;
  }

  it("T14: sentinel ko'rinsa fetchNextPage chaqiriladi", () => {
    const fetchNextPage = vi.fn(() => new Promise(() => {}));
    render(<Harness hasNextPage isFetchingNextPage={false} fetchNextPage={fetchNextPage} />);
    expect(screen.getByTestId('sentinel')).toBeInTheDocument();
    intersect(true);
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
    // Ketayotgan so'rov bekor qilinmaydi (tugma bilan bir vaqtda bo'lsa ERR_ABORTED bo'lmasin).
    expect(fetchNextPage).toHaveBeenCalledWith({ cancelRefetch: false });
  });

  it('T14: ikki marta bir vaqtda chaqirmaydi (state hali yangilanmagan oraliqda ham)', () => {
    const fetchNextPage = vi.fn(() => new Promise(() => {}));
    render(<Harness hasNextPage isFetchingNextPage={false} fetchNextPage={fetchNextPage} />);
    intersect(true);
    intersect(true);
    intersect(true);
    expect(fetchNextPage).toHaveBeenCalledTimes(1);
  });

  it("T14: isFetchingNextPage bo'lsa chaqirmaydi", () => {
    const fetchNextPage = vi.fn();
    render(<Harness hasNextPage isFetchingNextPage fetchNextPage={fetchNextPage} />);
    intersect(true);
    expect(fetchNextPage).not.toHaveBeenCalled();
  });

  it("T14: keyingi sahifa yo'q yoki sentinel ko'rinmasa chaqirmaydi", () => {
    const fetchNextPage = vi.fn();
    const { rerender } = render(
      <Harness hasNextPage={false} isFetchingNextPage={false} fetchNextPage={fetchNextPage} />,
    );
    intersect(true);
    rerender(<Harness hasNextPage isFetchingNextPage={false} fetchNextPage={fetchNextPage} />);
    intersect(false);
    expect(fetchNextPage).not.toHaveBeenCalled();
  });

  it("T14: yuklash tugagach qulf ochiladi va keyingi ko'rinishda yana chaqiriladi", async () => {
    const fetchNextPage = vi.fn(() => Promise.resolve({ isError: false }));
    render(<Harness hasNextPage isFetchingNextPage={false} fetchNextPage={fetchNextPage} />);
    intersect(true);
    await waitFor(() => expect(fetchNextPage).toHaveBeenCalledTimes(1));
    await act(async () => {});
    intersect(true);
    expect(fetchNextPage).toHaveBeenCalledTimes(2);
  });

  it('T14: unmount da observer uziladi', () => {
    const { unmount } = render(
      <Harness hasNextPage isFetchingNextPage={false} fetchNextPage={vi.fn()} />,
    );
    unmount();
    expect(observers.every((o) => o.disconnected)).toBe(true);
  });
});
