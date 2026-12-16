import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { versionStore } from '@/api/version';
import { setSession } from '@/auth/authStore';
import { makeAccessToken, makeUser } from '@/test';
import { initPwa } from './index';
import {
  installFakeServiceWorker,
  installPushBrowser,
  uninstallFakeServiceWorker,
} from './testing';
import {
  applyUpdate,
  CONTROLLER_WAIT_MS,
  INSTALL_WAIT_MS,
  listenSwMessages,
  registerServiceWorker,
  resetForTests,
  setPwaReload,
  startUpdateChecks,
  UPDATE_INTERVAL_MS,
  watchRegistration,
} from './update';

let reload: ReturnType<typeof vi.fn<() => void>>;

beforeEach(() => {
  reload = vi.fn<() => void>();
  setPwaReload(reload);
});

afterEach(() => {
  vi.useRealTimers();
  uninstallFakeServiceWorker();
  resetForTests();
  versionStore.reset();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('Yangi versiya (F.13.4, 1-manba: SW)', () => {
  it('kutayotgan SW va boshqaruvchi bor — markUpdateAvailable', () => {
    const sw = installFakeServiceWorker();
    sw.registration.waiting = { postMessage: vi.fn() };
    watchRegistration(sw.registration as unknown as ServiceWorkerRegistration);
    expect(versionStore.get()).toBe('available');
  });

  it("birinchi o'rnatish (controller yo'q) — taklif yo'q", () => {
    const sw = installFakeServiceWorker();
    sw.container.controller = null;
    sw.registration.waiting = { postMessage: vi.fn() };
    watchRegistration(sw.registration as unknown as ServiceWorkerRegistration);
    expect(versionStore.get()).toBe('none');
  });

  it('updatefound → installed — markUpdateAvailable', () => {
    const sw = installFakeServiceWorker();
    watchRegistration(sw.registration as unknown as ServiceWorkerRegistration);
    const installing = Object.assign(new EventTarget(), { state: 'installing' });
    sw.registration.installing = installing;
    sw.registration.dispatchEvent(new Event('updatefound'));
    expect(versionStore.get()).toBe('none');
    installing.state = 'installed';
    installing.dispatchEvent(new Event('statechange'));
    expect(versionStore.get()).toBe('available');
  });

  it('«Yangilash»: SKIP_WAITING → controllerchange → qayta yuklash', async () => {
    const sw = installFakeServiceWorker();
    const postMessage = vi.fn(() => {
      sw.container.dispatchEvent(new Event('controllerchange'));
    });
    sw.registration.waiting = { postMessage };
    watchRegistration(sw.registration as unknown as ServiceWorkerRegistration);
    await applyUpdate();
    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('«Yangilash» yangi SW hali yo‘q paytda (panel X-App-Version dan): update() → o‘rnatilishini kutadi → SKIP_WAITING', async () => {
    // Brauzerda topilgan: avval darhol qayta yuklardi → yangi SW keyin `waiting` ga tushib, panel
    // qayta yuklangandan keyin yana chiqardi.
    const sw = installFakeServiceWorker();
    const postMessage = vi.fn(() => {
      sw.container.dispatchEvent(new Event('controllerchange'));
    });
    const installing = Object.assign(new EventTarget(), { state: 'installing', postMessage });
    sw.registration.update.mockImplementation(() => {
      sw.registration.installing = installing;
      return Promise.resolve();
    });
    watchRegistration(sw.registration as unknown as ServiceWorkerRegistration);
    const p = applyUpdate();
    await vi.waitFor(() => expect(sw.registration.update).toHaveBeenCalled());
    expect(reload).not.toHaveBeenCalled();
    installing.state = 'installed';
    sw.registration.installing = null;
    sw.registration.waiting = installing;
    installing.dispatchEvent(new Event('statechange'));
    await p;
    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('yangi SW topilmasa yoki o‘rnatilish cho‘zilsa — baribir qayta yuklaydi', async () => {
    vi.useFakeTimers();
    const sw = installFakeServiceWorker();
    watchRegistration(sw.registration as unknown as ServiceWorkerRegistration);
    await applyUpdate(); // update() hech narsa topmadi
    expect(reload).toHaveBeenCalledTimes(1);

    const installing = Object.assign(new EventTarget(), { state: 'installing' });
    sw.registration.update.mockImplementation(() => {
      sw.registration.installing = installing;
      return Promise.resolve();
    });
    const p = applyUpdate();
    await vi.advanceTimersByTimeAsync(INSTALL_WAIT_MS);
    await p;
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("controllerchange kelmasa ham kutib qayta yuklaydi; SW yo'q — darhol", async () => {
    vi.useFakeTimers();
    const sw = installFakeServiceWorker();
    sw.registration.waiting = { postMessage: vi.fn() };
    watchRegistration(sw.registration as unknown as ServiceWorkerRegistration);
    const p = applyUpdate();
    expect(reload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(CONTROLLER_WAIT_MS);
    await p;
    expect(reload).toHaveBeenCalledTimes(1);

    uninstallFakeServiceWorker();
    resetForTests();
    setPwaReload(reload);
    await applyUpdate();
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('har 10 daqiqada va fokusga qaytganda update()', () => {
    vi.useFakeTimers();
    const sw = installFakeServiceWorker();
    const stop = startUpdateChecks(sw.registration as unknown as ServiceWorkerRegistration);
    vi.advanceTimersByTime(UPDATE_INTERVAL_MS);
    expect(sw.registration.update).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(sw.registration.update).toHaveBeenCalledTimes(2);
    stop();
    vi.advanceTimersByTime(UPDATE_INTERVAL_MS);
    expect(sw.registration.update).toHaveBeenCalledTimes(2);
  });

  it("ro'yxatdan o'tkazish: /sw.js, scope /", async () => {
    const sw = installFakeServiceWorker();
    await registerServiceWorker();
    expect(sw.container.register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
  });

  it("SW NAVIGATE xabari — faqat ichki yo'lga o'tadi", () => {
    const sw = installFakeServiceWorker();
    const navigate = vi.fn();
    const off = listenSwMessages(navigate);
    sw.container.dispatchEvent(
      new MessageEvent('message', { data: { type: 'NAVIGATE', url: '/clients/1' } }),
    );
    for (const url of [
      '//evil.example',
      '/\\evil.example',
      '/\t/evil.example',
      'https://evil.example',
    ]) {
      sw.container.dispatchEvent(new MessageEvent('message', { data: { type: 'NAVIGATE', url } }));
    }
    off();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/clients/1');
  });
});

describe('initPwa', () => {
  it("setReloadPage ulanadi (useBanners «Yangilash» → applyUpdate); o'chirganda qaytariladi", async () => {
    const sw = installFakeServiceWorker();
    const setReloadPage = vi.fn<(fn: (() => void) | null) => void>();
    const off = initPwa({ setReloadPage, navigate: vi.fn(), registerSw: true });
    expect(setReloadPage).toHaveBeenCalledTimes(1);
    await vi.waitFor(() => expect(sw.container.register).toHaveBeenCalled());

    sw.registration.waiting = {
      postMessage: vi.fn(() => sw.container.dispatchEvent(new Event('controllerchange'))),
    };
    const reloadFn = setReloadPage.mock.calls[0]![0]!;
    reloadFn();
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    expect(sw.registration.waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });

    off();
    expect(setReloadPage).toHaveBeenLastCalledWith(null);
  });

  it("kirgan zahoti ruxsat bor bo'lsa push obunasi serverga yuboriladi", async () => {
    vi.stubEnv('VITE_PUSH_ENABLED', 'true');
    installPushBrowser('granted');
    const sw = installFakeServiceWorker();
    const { http, HttpResponse, server, API } = await import('@/test');
    const posted: unknown[] = [];
    server.use(
      http.get(`${API}/push/vapid-public-key`, () => HttpResponse.json({ publicKey: 'AQAB' })),
      http.post(`${API}/push/subscriptions`, async ({ request }) => {
        posted.push(await request.json());
        return HttpResponse.json({ id: '1' }, { status: 201 });
      }),
    );
    const off = initPwa({ setReloadPage: vi.fn(), navigate: vi.fn(), registerSw: false });
    setSession({ accessToken: makeAccessToken(), user: makeUser() });
    await vi.waitFor(() => expect(posted).toHaveLength(1));
    expect(sw.pushManager.subscribe).toHaveBeenCalled();
    off();
  });
});
