import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createTestQueryClient, TestI18n } from '@/test';
import { GlobalFetchIndicator } from './GlobalFetchIndicator';

function setup() {
  const qc = createTestQueryClient();
  render(
    <QueryClientProvider client={qc}>
      <TestI18n>
        <GlobalFetchIndicator />
      </TestI18n>
    </QueryClientProvider>,
  );
  return qc;
}

describe('GlobalFetchIndicator (F.5.6)', () => {
  it("so'rov yo'q — hech narsa; yuklanayotganda «Ma'lumot yuklanmoqda…»", async () => {
    const qc = setup();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    let finish!: (v: number) => void;
    let p!: Promise<number>;
    act(() => {
      p = qc.fetchQuery({
        queryKey: ['t', 1],
        queryFn: () => new Promise<number>((r) => (finish = r)),
      });
    });
    // TanStack Query xabarlarni keyingi tick'da yetkazadi (notifyManager).
    expect(await screen.findByRole('status')).toHaveTextContent("Ma'lumot yuklanmoqda…");

    await act(async () => {
      finish(1);
      await p;
    });
    await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  });

  it("qayta urinish paytida «Ma'lumot to'liq yuklanmadi — qayta urinilmoqda…»", async () => {
    vi.useFakeTimers();
    const qc = setup();
    let attempt = 0;
    let p!: Promise<unknown>;
    act(() => {
      p = qc
        .fetchQuery({
          queryKey: ['t', 2],
          retry: 1,
          retryDelay: 1000,
          queryFn: () => {
            attempt += 1;
            return attempt === 1 ? Promise.reject(new Error('NETWORK')) : Promise.resolve('ok');
          },
        })
        .catch(() => undefined);
    });
    await act(async () => vi.advanceTimersByTimeAsync(10));
    expect(screen.getByRole('status')).toHaveTextContent(
      "Ma'lumot to'liq yuklanmadi — qayta urinilmoqda…",
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
      await p;
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
