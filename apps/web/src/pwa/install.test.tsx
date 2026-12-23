import { act, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/renderWithProviders';
import { InstallSection } from './components/InstallSection';
import { SystemMenuSection } from './components/SystemMenuSection';
import { captureInstallPrompt, resetForTests, useInstallPrompt } from './install';

function fireBeforeInstall(outcome: 'accepted' | 'dismissed' = 'accepted') {
  const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
    prompt: vi.fn(() => Promise.resolve()),
    userChoice: Promise.resolve({ outcome }),
  });
  act(() => {
    window.dispatchEvent(e);
  });
  return e;
}

function setUserAgent(ua: string) {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => ua });
}

const realUa = navigator.userAgent;
let off: () => void = () => undefined;

beforeEach(() => {
  off = captureInstallPrompt();
});

afterEach(() => {
  off();
  resetForTests();
  setUserAgent(realUa);
  vi.restoreAllMocks();
});

describe('useInstallPrompt (F.13.3)', () => {
  it("beforeinstallprompt ushlanadi; prompt() bir marta; o'rnatilgach tugma yo'q", async () => {
    const { result } = renderHook(() => useInstallPrompt());
    expect(result.current.canInstall).toBe(false);

    const e = fireBeforeInstall('accepted');
    expect(e.defaultPrevented).toBe(true);
    expect(result.current.canInstall).toBe(true);

    let outcome: string | undefined;
    await act(async () => {
      outcome = await result.current.promptInstall();
    });
    expect(outcome).toBe('accepted');
    expect(e.prompt).toHaveBeenCalledTimes(1);
    expect(result.current.canInstall).toBe(false);
    await expect(result.current.promptInstall()).resolves.toBe('unavailable');
  });

  it('appinstalled — tugma yashiriladi', () => {
    const { result } = renderHook(() => useInstallPrompt());
    fireBeforeInstall();
    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });
    expect(result.current.canInstall).toBe(false);
  });

  it("standalone rejimda o'rnatish taklifi yo'q", () => {
    const mm = vi
      .spyOn(window, 'matchMedia')
      .mockImplementation((q: string) => ({ matches: q.includes('standalone') }) as MediaQueryList);
    const { result } = renderHook(() => useInstallPrompt());
    fireBeforeInstall();
    expect(result.current.isStandalone).toBe(true);
    expect(result.current.canInstall).toBe(false);
    mm.mockRestore();
  });
});

describe('InstallSection («Mening akkauntim»)', () => {
  it('Chromium: tugma bosilsa prompt()', async () => {
    const { user } = renderWithProviders(<InstallSection />);
    expect(
      screen.queryByRole('heading', { name: "Ilova qilib o'rnatish" }),
    ).not.toBeInTheDocument();
    const e = fireBeforeInstall('dismissed');
    await user.click(await screen.findByRole('button', { name: "Ilova qilib o'rnatish" }));
    expect(e.prompt).toHaveBeenCalled();
    expect(await screen.findByText("O'rnatish bekor qilindi")).toBeInTheDocument();
  });

  it("iOS: tugma ham, ko'rsatma matni ham yo'q (F.1.5)", () => {
    setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit Safari');
    renderWithProviders(<InstallSection />);
    expect(screen.queryByText(/«Bosh ekranga qo'shish»/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: "Ilova qilib o'rnatish" })).not.toBeInTheDocument();
  });
});

describe('SystemMenuSection (xodim menyusi «Tizim»)', () => {
  it("hali o'rnatilmagan — «Ilova qilib o'rnatish»; ko'rsatadigan narsa yo'q — bo'lim yo'q", async () => {
    const { user } = renderWithProviders(<SystemMenuSection />);
    expect(screen.queryByRole('region', { name: 'Tizim' })).not.toBeInTheDocument();
    const e = fireBeforeInstall();
    await user.click(await screen.findByRole('button', { name: "Ilova qilib o'rnatish" }));
    expect(e.prompt).toHaveBeenCalled();
  });
});
