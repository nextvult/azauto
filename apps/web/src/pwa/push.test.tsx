import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage } from '@/lib/storage';
import { API, apiErrorOf, http, HttpResponse, server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { PushPrompt } from './components/PushPrompt';
import {
  deferPushAsk,
  dropLocalPushSubscription,
  enablePush,
  isPushActive,
  PUSH_ASK_DELAY_MS,
  PUSH_ASK_PAUSE_MS,
  requestNotificationPermission,
  resetForTests,
  shouldAskPush,
  syncPushSubscription,
  unsubscribePush,
  urlBase64ToUint8Array,
} from './push';
import {
  FakeNotification,
  installFakeServiceWorker,
  installPushBrowser,
  makeSubscription,
  uninstallFakeServiceWorker,
} from './testing';

const VAPID =
  'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';

function pushApi() {
  const posted: unknown[] = [];
  const deleted: unknown[] = [];
  server.use(
    http.get(`${API}/push/vapid-public-key`, () => HttpResponse.json({ publicKey: VAPID })),
    http.post(`${API}/push/subscriptions`, async ({ request }) => {
      posted.push(await request.json());
      return HttpResponse.json({ id: 's1' }, { status: 201 });
    }),
    http.delete(`${API}/push/subscriptions`, async ({ request }) => {
      deleted.push(await request.json());
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return { posted, deleted };
}

beforeEach(() => {
  vi.stubEnv('VITE_PUSH_ENABLED', 'true');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  uninstallFakeServiceWorker();
  resetForTests();
});

describe('shouldAskPush (F.13.5)', () => {
  it("bayroq, qo'llab-quvvatlash, ruxsat va 3 kunlik «Keyin»", () => {
    const now = 10 * PUSH_ASK_PAUSE_MS;
    // Brauzer qo'llamaydi.
    expect(shouldAskPush(now)).toBe(false);

    installPushBrowser('default');
    installFakeServiceWorker();
    expect(shouldAskPush(now)).toBe(true);

    deferPushAsk(now);
    expect(storage.get('pushAskedAt')).toBe(now);
    expect(shouldAskPush(now + PUSH_ASK_PAUSE_MS - 1)).toBe(false);
    expect(shouldAskPush(now + PUSH_ASK_PAUSE_MS)).toBe(true);

    FakeNotification.permission = 'denied';
    expect(shouldAskPush(now + PUSH_ASK_PAUSE_MS)).toBe(false);
    FakeNotification.permission = 'granted';
    expect(shouldAskPush(now + PUSH_ASK_PAUSE_MS)).toBe(false);
  });

  it("F.16.8: VITE_PUSH_ENABLED=false — taklif yo'q", () => {
    vi.stubEnv('VITE_PUSH_ENABLED', 'false');
    installPushBrowser('default');
    installFakeServiceWorker();
    expect(shouldAskPush()).toBe(false);
  });
});

describe('Push oqimi (F.13.5, 3.17.3)', () => {
  it('«Yoqish»: ruxsat → VAPID kalit → subscribe → POST /push/subscriptions', async () => {
    installPushBrowser('default');
    const sw = installFakeServiceWorker();
    const { posted } = pushApi();

    await expect(enablePush()).resolves.toBe('granted');

    expect(FakeNotification.requests).toBe(1);
    const opts = sw.pushManager.subscribe.mock.calls[0]![0];
    expect(opts.userVisibleOnly).toBe(true);
    expect(opts.applicationServerKey).toEqual(urlBase64ToUint8Array(VAPID));
    expect(posted).toEqual([
      {
        type: 'WEBPUSH',
        endpoint: 'https://push.example/sub/1',
        keys: { p256dh: 'p256-key', auth: 'auth-key' },
      },
    ]);
    expect(isPushActive()).toBe(true);
  });

  it("rad etildi — obuna yo'q; javobsiz yopildi — «Keyin» kabi", async () => {
    installPushBrowser('default');
    const sw = installFakeServiceWorker();
    pushApi();
    FakeNotification.answer = 'denied';
    await expect(enablePush()).resolves.toBe('denied');
    expect(sw.pushManager.subscribe).not.toHaveBeenCalled();

    FakeNotification.permission = 'default';
    FakeNotification.answer = 'default';
    await expect(enablePush()).resolves.toBe('default');
    expect(storage.get('pushAskedAt')).not.toBeNull();
  });

  it("ruxsat allaqachon bor — so'ralmaydi; mavjud obuna qayta ishlatiladi (sync)", async () => {
    installPushBrowser('granted');
    const sw = installFakeServiceWorker({ subscription: makeSubscription('https://p/2') });
    const { posted } = pushApi();
    await expect(requestNotificationPermission()).resolves.toBe('granted');
    await syncPushSubscription();
    expect(FakeNotification.requests).toBe(0);
    expect(sw.pushManager.subscribe).not.toHaveBeenCalled();
    expect(posted).toHaveLength(1);
    expect(posted[0]).toMatchObject({ endpoint: 'https://p/2' });
  });

  it('bekor qilish: DELETE { endpoint } va brauzer obunasi', async () => {
    installPushBrowser('granted');
    const sub = makeSubscription('https://p/3');
    installFakeServiceWorker({ subscription: sub });
    const { deleted } = pushApi();
    await unsubscribePush();
    expect(deleted).toEqual([{ endpoint: 'https://p/3' }]);
    expect(sub.unsubscribe).toHaveBeenCalled();
    expect(isPushActive()).toBe(false);
  });

  it("chiqishda faqat brauzer obunasi (token yo'q — server o'zi o'chiradi, 3.17.4)", async () => {
    installPushBrowser('granted');
    const sub = makeSubscription();
    installFakeServiceWorker({ subscription: sub });
    await dropLocalPushSubscription();
    expect(sub.unsubscribe).toHaveBeenCalled();
  });
});

describe('PushPrompt (manba 5.4)', () => {
  it('~4 s dan keyin taklif; «Yoqish» → obuna va xabar', async () => {
    installPushBrowser('default');
    installFakeServiceWorker();
    const { posted } = pushApi();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { user } = renderWithProviders(<PushPrompt />);

    act(() => {
      vi.advanceTimersByTime(PUSH_ASK_DELAY_MS - 100);
    });
    expect(screen.queryByText(/bildirishnoma bo'lib kelsinmi/)).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(await screen.findByText(/bildirishnoma bo'lib kelsinmi/)).toBeInTheDocument();
    vi.useRealTimers();

    await user.click(screen.getByRole('button', { name: 'Yoqish' }));
    expect(await screen.findByText('Bildirishnomalar yoqildi')).toBeInTheDocument();
    expect(posted).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Yoqish' })).not.toBeInTheDocument();
  });

  it('«Keyin» — yopiladi va vaqt belgisi yoziladi', async () => {
    installPushBrowser('default');
    installFakeServiceWorker();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { user } = renderWithProviders(<PushPrompt />);
    act(() => {
      vi.advanceTimersByTime(PUSH_ASK_DELAY_MS);
    });
    await screen.findByText(/bildirishnoma bo'lib kelsinmi/);
    vi.useRealTimers();
    await user.click(screen.getByRole('button', { name: 'Keyin' }));
    expect(screen.queryByText(/bildirishnoma bo'lib kelsinmi/)).not.toBeInTheDocument();
    expect(storage.get('pushAskedAt')).not.toBeNull();
  });

  it('server xatosi — xato matni', async () => {
    installPushBrowser('default');
    installFakeServiceWorker();
    server.use(
      http.get(`${API}/push/vapid-public-key`, () => HttpResponse.json({ publicKey: VAPID })),
      http.post(`${API}/push/subscriptions`, () => apiErrorOf('PUSH_SUBSCRIPTION_INVALID')),
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { user } = renderWithProviders(<PushPrompt />);
    act(() => {
      vi.advanceTimersByTime(PUSH_ASK_DELAY_MS);
    });
    await screen.findByText(/bildirishnoma bo'lib kelsinmi/);
    vi.useRealTimers();
    await user.click(screen.getByRole('button', { name: 'Yoqish' }));
    expect(await screen.findByText("Push obunasi noto'g'ri.")).toBeInTheDocument();
  });

  it("ruxsat rad etilgan yoki brauzer qo'llamaydi — taklif yo'q", async () => {
    installPushBrowser('denied');
    installFakeServiceWorker();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderWithProviders(<PushPrompt />);
    act(() => {
      vi.advanceTimersByTime(PUSH_ASK_DELAY_MS * 2);
    });
    await waitFor(() =>
      expect(screen.queryByText(/bildirishnoma bo'lib kelsinmi/)).not.toBeInTheDocument(),
    );
  });
});
