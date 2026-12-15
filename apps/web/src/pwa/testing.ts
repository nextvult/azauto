// Test yordamchilari: soxta `Notification`, `PushManager`, `navigator.serviceWorker` (jsdom'da yo'q).
// Faqat testlar import qiladi.
import { vi } from 'vitest';

export class FakeNotification {
  static permission: NotificationPermission = 'default';
  /** `requestPermission` qaytaradigan javob. */
  static answer: NotificationPermission = 'granted';
  static requests = 0;
  static requestPermission(): Promise<NotificationPermission> {
    FakeNotification.requests += 1;
    FakeNotification.permission = FakeNotification.answer;
    return Promise.resolve(FakeNotification.answer);
  }
}

export type FakeSubscription = {
  endpoint: string;
  toJSON(): { endpoint: string; keys: { p256dh: string; auth: string } };
  unsubscribe: ReturnType<typeof vi.fn<() => Promise<boolean>>>;
};

export function makeSubscription(endpoint = 'https://push.example/sub/1'): FakeSubscription {
  return {
    endpoint,
    toJSON: () => ({ endpoint, keys: { p256dh: 'p256-key', auth: 'auth-key' } }),
    unsubscribe: vi.fn(() => Promise.resolve(true)),
  };
}

/** Test o'zgartirishi uchun `null` ham bo'la oladigan qiymat. */
function nullable<T>(v: T): T | null {
  return v;
}

/** Soxta SW konteyneri va registration (`ready`, `pushManager`, `waiting`, hodisalar). */
export function installFakeServiceWorker(opts: { subscription?: FakeSubscription | null } = {}) {
  let subscription: FakeSubscription | null = opts.subscription ?? null;
  const pushManager = {
    getSubscription: vi.fn(() => Promise.resolve(subscription)),
    subscribe: vi.fn((_o: PushSubscriptionOptionsInit) => {
      subscription = makeSubscription();
      return Promise.resolve(subscription);
    }),
  };
  const registration = Object.assign(new EventTarget(), {
    pushManager,
    waiting: null as { postMessage: ReturnType<typeof vi.fn> } | null,
    installing: null as (EventTarget & { state: string }) | null,
    update: vi.fn(() => Promise.resolve()),
    showNotification: vi.fn(() => Promise.resolve()),
  });
  const container = Object.assign(new EventTarget(), {
    controller: nullable<object>({}),
    ready: Promise.resolve(registration),
    register: vi.fn(() => Promise.resolve(registration)),
  });
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: container });
  return {
    container,
    registration,
    pushManager,
    get subscription() {
      return subscription;
    },
  };
}

export function uninstallFakeServiceWorker(): void {
  Reflect.deleteProperty(navigator, 'serviceWorker');
}

/** `Notification` + `PushManager` (+ SW) — push qo'llab-quvvatlanadigan brauzer. */
export function installPushBrowser(permission: NotificationPermission = 'default') {
  FakeNotification.permission = permission;
  FakeNotification.answer = 'granted';
  FakeNotification.requests = 0;
  vi.stubGlobal('Notification', FakeNotification);
  vi.stubGlobal('PushManager', class {});
}
