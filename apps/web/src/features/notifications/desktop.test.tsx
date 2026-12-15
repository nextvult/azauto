import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage } from '@/lib/storage';
import { server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { NotificationsPanel } from './components/NotificationsPanel';
import { resetForTests as resetOpener } from './open';
import { registerNotificationsRealtime } from './realtime';
import { resetForTests as resetSound, setSoundBackend } from './sound';
import { createNotificationsServer } from './testing/handlers';
import { makeNotification } from './testing/factories';

class FakeNotification {
  static permission: NotificationPermission = 'granted';
  static created: FakeNotification[] = [];
  onclick: (() => void) | null = null;
  closed = false;
  constructor(
    readonly title: string,
    readonly options: NotificationOptions,
  ) {
    FakeNotification.created.push(this);
  }
  close() {
    this.closed = true;
  }
}

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => (hidden ? 'hidden' : 'visible'),
  });
}

const played: string[] = [];
let off: (() => void) | null = null;

beforeEach(() => {
  FakeNotification.created = [];
  FakeNotification.permission = 'granted';
  vi.stubGlobal('Notification', FakeNotification);
  played.length = 0;
  setSoundBackend({ unlock: () => undefined, play: (k) => played.push(k) });
  off = registerNotificationsRealtime();
  window.dispatchEvent(new Event('pointerdown')); // ovoz «ochildi»
});

afterEach(() => {
  off?.();
  vi.unstubAllGlobals();
  setHidden(false);
  resetOpener();
  resetSound();
});

function setup(sound: boolean) {
  storage.set('sound', sound);
  const srv = createNotificationsServer({ items: [], badges: { notificationsUnread: 0 } });
  server.use(...srv.handlers);
  return { ...renderWithProviders(<NotificationsPanel />, { route: '/deals' }), srv };
}

describe('Ekran bildirishnomasi va ovoz (F.13.6, F.12.3)', () => {
  it("sahifa ko'rinib turibdi — ovoz chalinadi, ekran bildirishnomasi yo'q", async () => {
    const { socket } = setup(true);
    await screen.findByRole('button', { name: 'Bildirishnomalar' });
    socket.serverEmit('notification.created', makeNotification({ type: 'MISSED_CALL' }));
    await screen.findByText(/Javobsiz qo'ng'iroq/);
    expect(played).toEqual(['alert']);
    expect(FakeNotification.created).toHaveLength(0);
  });

  it("orqa fonda — new Notification; bosilsa mijoz ochiladi va o'qilgan bo'ladi", async () => {
    const { socket, router, srv } = setup(true);
    await screen.findByRole('button', { name: 'Bildirishnomalar' });
    setHidden(true);
    const n = makeNotification({ type: 'COMPLAINT', client: { id: 'c5', name: 'Ali' } });
    socket.serverEmit('notification.created', n);

    await waitFor(() => expect(FakeNotification.created).toHaveLength(1));
    const shown = FakeNotification.created[0]!;
    expect(shown.title).toBe('Ali');
    expect(shown.options).toMatchObject({ body: 'Yangi shikoyat', tag: `client:c5:COMPLAINT` });
    // Orqa fonda signal emas — bildirishnomaning o'z ovozi bor.
    expect(played).toEqual([]);

    const focus = vi.spyOn(window, 'focus').mockImplementation(() => undefined);
    shown.onclick?.();
    expect(focus).toHaveBeenCalled();
    expect(shown.closed).toBe(true);
    await waitFor(() => expect(router.state.location.pathname).toBe('/clients/c5'));
    await waitFor(() => expect(srv.calls.read).toEqual([n.id]));
  });

  it("ovoz o'chiq — orqa fonda ham ekran bildirishnomasi yo'q, signal yo'q", async () => {
    const { socket } = setup(false);
    await screen.findByRole('button', { name: 'Bildirishnomalar' });
    setHidden(true);
    socket.serverEmit('notification.created', makeNotification({ type: 'NEW_MESSAGE' }));
    await screen.findByText(/Yangi xabar/);
    expect(FakeNotification.created).toHaveLength(0);
    expect(played).toEqual([]);
  });
});
