import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, render, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { networkActivity } from '@/api/networkActivity';
import { markClientOutdated, markUpdateAvailable, versionStore } from '@/api/version';
import { setSession } from '@/auth/authStore';
import { forceLogout, logout, setNavigate } from '@/auth/session';
import { flushAllAutosaves, handleAutosaveSessionEnd } from '@/lib/autosave';
import type * as AutosaveModule from '@/lib/autosave';
import type * as SocketModule from '@/realtime/socket';
import { createTestQueryClient, makeAccessToken, setOnline, TestI18n } from '@/test';
import { Banners } from './Banners';
import { setReloadPage } from './useBanners';

const socketState = vi.hoisted(() => ({ longDisconnected: false }));

vi.mock('@/realtime/socket', async (importOriginal) => ({
  ...(await importOriginal<typeof SocketModule>()),
  useSocketLongDisconnected: () => socketState.longDisconnected,
  resetForTests: undefined, // resetAppState barcha modulda shu nomni so'raydi
}));

vi.mock('@/lib/autosave', async (importOriginal) => ({
  ...(await importOriginal<typeof AutosaveModule>()),
  flushAllAutosaves: vi.fn(() => Promise.resolve()),
  handleAutosaveSessionEnd: vi.fn(),
  resetForTests: undefined,
}));

const TEXT = {
  required: "Yangilash kerak — CRM yangi versiyasi qo'yilgan, o'zgarishlar saqlanmayapti",
  offline: "⚠ Internet aloqasi yo'q. Xabarlar aloqa tiklangach yuboriladi.",
  server: "Server bilan aloqa yo'q. O'zgarishlar aloqa tiklanganda saqlanadi.",
  timeout: 'Server javob bermadi. Internetni tekshiring.',
  slow: 'Aloqa sekin — kutilmoqda…',
  available: '✨ Yangi versiya bor',
};

function renderBanners(qc: QueryClient = createTestQueryClient()) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>
      <TestI18n>{children}</TestI18n>
    </QueryClientProvider>
  );
  return { qc, ...render(<Banners />, { wrapper }) };
}

/** Banner matnlari ekrandagi tartibda (tepadan pastga). */
function bannerTexts(): string[] {
  return [...document.querySelectorAll('.ui-banner-text')].map((n) => n.textContent ?? '');
}

beforeEach(() => {
  socketState.longDisconnected = false;
});

afterEach(() => {
  setReloadPage(null);
  vi.clearAllMocks();
});

describe('T23: sekin aloqa bosqichlari (F.10, F.10.2)', () => {
  it('T23: 0,3 s → yupqa chiziq; 4 s → «Aloqa sekin» pastda; 15 s → «Server javob bermadi» + Qayta urinish', async () => {
    vi.useFakeTimers();
    renderBanners();
    let id = 0;
    act(() => {
      id = networkActivity.begin();
    });

    act(() => void vi.advanceTimersByTime(299));
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(1));
    expect(screen.getByRole('progressbar', { name: "So'rov bajarilmoqda…" })).toBeInTheDocument();
    expect(screen.queryByText(TEXT.slow)).not.toBeInTheDocument();

    act(() => void vi.advanceTimersByTime(3700));
    const slow = screen.getByRole('status');
    expect(slow).toHaveTextContent(TEXT.slow);
    expect(slow.closest('[data-banner-region]')).toHaveAttribute('data-banner-region', 'bottom');
    expect(screen.getByRole('progressbar')).toBeInTheDocument();

    act(() => void vi.advanceTimersByTime(11_000));
    const timeout = screen.getByRole('alert');
    expect(timeout).toHaveTextContent(TEXT.timeout);
    expect(within(timeout).getByRole('button', { name: 'Qayta urinish' })).toBeInTheDocument();
    expect(screen.queryByText(TEXT.slow)).not.toBeInTheDocument();

    // So'rov tugadi (server javob berdi) — hammasi yo'qoladi.
    act(() => networkActivity.end(id, 'ok', false));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it("T23: «Qayta urinish» xato bergan query'larni refetch qiladi va avtosaqlash navbatini yuboradi", async () => {
    const user = userEvent.setup();
    const { qc } = renderBanners();
    const refetch = vi.spyOn(qc, 'refetchQueries');
    act(() => networkActivity.end(networkActivity.begin(), 'timeout', false));
    await user.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    expect(refetch).toHaveBeenCalledTimes(1);
    const filters = refetch.mock.calls[0]![0] as { predicate: (q: unknown) => boolean };
    expect(filters.predicate({ state: { status: 'error' } })).toBe(true);
    expect(filters.predicate({ state: { status: 'success' } })).toBe(false);
    expect(flushAllAutosaves).toHaveBeenCalledTimes(1);
  });
});

describe('T23: offline (F.10)', () => {
  it("T23: offline hodisasi → banner; online → yo'qoladi va faol query'lar bekor qilinadi", () => {
    const { qc } = renderBanners();
    const invalidate = vi.spyOn(qc, 'invalidateQueries');
    expect(screen.queryByText(TEXT.offline)).not.toBeInTheDocument();

    act(() => setOnline(false));
    expect(screen.getByRole('alert')).toHaveTextContent(TEXT.offline);
    expect(invalidate).not.toHaveBeenCalled();

    act(() => setOnline(true));
    expect(screen.queryByText(TEXT.offline)).not.toBeInTheDocument();
    expect(invalidate).toHaveBeenCalledTimes(1);
  });
});

describe("Server bilan aloqa yo'q (F.10, F.11.4)", () => {
  it("saqlash so'rovi NETWORK bilan tugasa chiqadi, muvaffaqiyatda yo'qoladi", () => {
    renderBanners();
    act(() => networkActivity.end(networkActivity.begin(), 'network', true));
    expect(screen.getByRole('alert')).toHaveTextContent(TEXT.server);
    act(() => networkActivity.end(networkActivity.begin(), 'ok', true));
    expect(screen.queryByText(TEXT.server)).not.toBeInTheDocument();
  });

  it("socket > 10 s uzilgan bo'lsa ham chiqadi", () => {
    socketState.longDisconnected = true;
    renderBanners();
    expect(screen.getByRole('alert')).toHaveTextContent(TEXT.server);
  });
});

describe("versiya banner'lari (F.13.4)", () => {
  it("majburiy «Yangilash kerak»: qizil, yopib bo'lmaydi, «Yangilash» sahifani qayta yuklaydi", async () => {
    const reload = vi.fn();
    setReloadPage(reload);
    const user = userEvent.setup();
    renderBanners();
    act(() => markClientOutdated());
    const banner = screen.getByRole('alert');
    expect(banner).toHaveTextContent(TEXT.required);
    expect(banner).toHaveAttribute('data-tone', 'danger');
    expect(within(banner).queryByRole('button', { name: 'Yopish' })).not.toBeInTheDocument();
    act(() => versionStore.dismiss()); // majburiy holat yopilmaydi
    expect(screen.getByText(TEXT.required)).toBeInTheDocument();
    await user.click(within(banner).getByRole('button', { name: 'Yangilash' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("yangi versiya: yopsa bo'ladi; «Yangilash» avval navbatni yuboradi, keyin qayta yuklaydi", async () => {
    const order: string[] = [];
    vi.mocked(flushAllAutosaves).mockImplementation(async () => {
      order.push('flush');
    });
    setReloadPage(() => order.push('reload'));
    const user = userEvent.setup();
    renderBanners();
    act(() => markUpdateAvailable());
    const banner = screen.getByRole('status');
    expect(banner).toHaveTextContent(TEXT.available);
    await user.click(within(banner).getByRole('button', { name: 'Yangilash' }));
    expect(order).toEqual(['flush', 'reload']);

    await user.click(within(banner).getByRole('button', { name: 'Yopish' }));
    expect(screen.queryByText(TEXT.available)).not.toBeInTheDocument();
  });
});

describe('T23: ustuvorlik (F.10)', () => {
  it("Yangilash kerak → Offline → Server bilan aloqa yo'q → Server javob bermadi → Sekin aloqa", () => {
    vi.useFakeTimers();
    socketState.longDisconnected = true;
    renderBanners();
    act(() => {
      networkActivity.begin();
      vi.advanceTimersByTime(4000);
    });
    act(() => {
      setOnline(false);
      markClientOutdated();
    });
    expect(bannerTexts()).toEqual([TEXT.required, TEXT.offline, TEXT.server, TEXT.slow]);

    act(() => networkActivity.end(networkActivity.begin(), 'timeout', false));
    expect(bannerTexts()).toEqual([TEXT.required, TEXT.offline, TEXT.server, TEXT.timeout]);
  });

  it('yangi versiya (yengil) eng pastda', () => {
    socketState.longDisconnected = true;
    renderBanners();
    act(() => {
      markUpdateAvailable();
      setOnline(false);
    });
    expect(bannerTexts()).toEqual([TEXT.offline, TEXT.server, TEXT.available]);
  });
});

describe('sessiya tugashi → avtosaqlash navbati (F.11.4)', () => {
  it("forceLogout → handleAutosaveSessionEnd('force'); logout → 'logout'", async () => {
    setNavigate(vi.fn());
    const { unmount } = renderBanners();
    act(() => {
      setSession({ accessToken: makeAccessToken() });
      forceLogout('AUTH_SESSION_REVOKED');
    });
    expect(handleAutosaveSessionEnd).toHaveBeenCalledWith('force');

    await act(async () => {
      setSession({ accessToken: makeAccessToken() });
      await logout();
    });
    expect(handleAutosaveSessionEnd).toHaveBeenLastCalledWith('logout');

    // Banners yo'qolsa obuna ham olinadi.
    unmount();
    vi.mocked(handleAutosaveSessionEnd).mockClear();
    act(() => {
      setSession({ accessToken: makeAccessToken() });
      forceLogout();
    });
    expect(handleAutosaveSessionEnd).not.toHaveBeenCalled();
  });
});
