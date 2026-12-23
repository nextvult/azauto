import { act, screen, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uuid } from '@/lib/uuid';
import { createMockSocket, makeUser, type MockSocket } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { registerConversationsRealtime } from '../realtime';
import { resetConversationsState } from '../testing/reset';
import type { Presence } from '../types';
import {
  PAGESHOW_REJOIN_MS,
  PING_INTERVAL_MS,
  TYPING_IDLE_MS,
  TYPING_THROTTLE_MS,
} from './channel';
import { PresenceBadge } from './PresenceBadge';
import { usePresence } from './usePresence';

const ME = makeUser();
let off: () => void;
beforeEach(() => {
  off = registerConversationsRealtime();
});
afterEach(() => {
  off();
  vi.useRealTimers();
  resetConversationsState();
});

function Probe({ id }: { id: string | null }) {
  const p = usePresence(id);
  return (
    <div>
      <PresenceBadge viewers={p.viewers} typers={p.typers} />
      <button type="button" onClick={() => p.setTyping(true)}>
        yozish
      </button>
      <button type="button" onClick={() => p.setTyping(false)}>
        to'xtash
      </button>
    </div>
  );
}

/** Probe'larni qo'shish/olib tashlash uchun tashqaridan boshqariladigan konteyner. */
let setIds: (ids: Array<string | null>) => void = () => undefined;
function Host({ initial }: { initial: Array<string | null> }) {
  const [ids, set] = useState(initial);
  useEffect(() => {
    setIds = set;
  }, [set]);
  return (
    <>
      {ids.map((id, i) => (
        <Probe key={i} id={id} />
      ))}
    </>
  );
}

const emittedOf = (socket: MockSocket, event: string) =>
  socket.emitted.filter(([e]) => e === event).map(([, p]) => p);

const view = (ids: Array<string | null>, socket = createMockSocket()) =>
  renderWithProviders(<Host initial={ids} />, { socket, user: ME });

async function joined(socket: MockSocket, id: string) {
  await waitFor(() =>
    expect(emittedOf(socket, 'conversation.join')).toContainEqual({ clientId: id }),
  );
}

const entry = (name: string, ms: number, userId = uuid()) => ({
  userId,
  name,
  expiresAt: new Date(Date.now() + ms).toISOString(),
});

describe('usePresence — join/leave/ping (F.6.3, 2.14.1)', () => {
  it('chat ochilganda `conversation.join`, yopilganda `conversation.leave`', async () => {
    const id = uuid();
    const { socket } = view([id]);
    await joined(socket, id);
    expect(emittedOf(socket, 'conversation.join')).toEqual([{ clientId: id }]);
    expect(emittedOf(socket, 'conversation.leave')).toEqual([]);
    act(() => setIds([]));
    expect(emittedOf(socket, 'conversation.leave')).toEqual([{ clientId: id }]);
  });

  it("suhbat yo'q (null) bo'lsa hech narsa yuborilmaydi", async () => {
    const { socket } = view([null]);
    await new Promise((r) => setTimeout(r, 30));
    expect(emittedOf(socket, 'conversation.join')).toEqual([]);
  });

  it("`presence.ping` har 20 s da, faqat ochiq suhbat uchun; yopilgach taymer to'xtaydi", async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const id = uuid();
    const { socket } = view([id]);
    await joined(socket, id);
    expect(emittedOf(socket, 'presence.ping')).toEqual([]);

    vi.advanceTimersByTime(PING_INTERVAL_MS - 1);
    expect(emittedOf(socket, 'presence.ping')).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(emittedOf(socket, 'presence.ping')).toEqual([{ clientId: id }]);
    vi.advanceTimersByTime(PING_INTERVAL_MS * 2);
    expect(emittedOf(socket, 'presence.ping')).toHaveLength(3);

    act(() => setIds([]));
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(PING_INTERVAL_MS * 3);
    expect(emittedOf(socket, 'presence.ping')).toHaveLength(3);
  });

  it('suhbat almashsa: eskisidan `leave`, yangisiga `join`', async () => {
    const [a, b] = [uuid(), uuid()];
    const { socket } = view([a]);
    await joined(socket, a);
    act(() => setIds([b]));
    await joined(socket, b);
    expect(emittedOf(socket, 'conversation.leave')).toEqual([{ clientId: a }]);
  });

  it('bir suhbatni ikki joy ochsa bitta `join`; oxirgisi yopilganda `leave`', async () => {
    const id = uuid();
    const { socket } = view([id, id]);
    await joined(socket, id);
    expect(emittedOf(socket, 'conversation.join')).toHaveLength(1);
    act(() => setIds([id]));
    expect(emittedOf(socket, 'conversation.leave')).toEqual([]);
    act(() => setIds([]));
    expect(emittedOf(socket, 'conversation.leave')).toEqual([{ clientId: id }]);
  });

  it("qayta ulanganda (server xonalarni yo'qotadi) qayta `join` ketadi", async () => {
    const id = uuid();
    const { socket } = view([id]);
    await joined(socket, id);
    act(() => socket.simulateReconnect());
    await waitFor(() => expect(emittedOf(socket, 'conversation.join')).toHaveLength(2));
  });

  it('sahifa tark etilsa (`pagehide`, bfcache) `leave`; keshdan qaytganda kechikib qayta `join`', async () => {
    const id = uuid();
    const { socket } = view([id]);
    await joined(socket, id);
    vi.useFakeTimers();
    act(() => {
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    });
    expect(emittedOf(socket, 'conversation.leave')).toEqual([{ clientId: id }]);
    act(() => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    // Brauzer keshdagi socketni shu paytda uzishi mumkin — darhol yuborilmaydi.
    expect(emittedOf(socket, 'conversation.join')).toHaveLength(1);
    act(() => {
      vi.advanceTimersByTime(PAGESHOW_REJOIN_MS);
    });
    expect(emittedOf(socket, 'conversation.join')).toHaveLength(2);
    // Oddiy yuklanish (`persisted: false`) qayta qo'shmaydi.
    act(() => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
      vi.advanceTimersByTime(PAGESHOW_REJOIN_MS);
    });
    expect(emittedOf(socket, 'conversation.join')).toHaveLength(2);
  });

  it("`join` ack'dagi snapshot ko'rsatiladi", async () => {
    const id = uuid();
    const socket = createMockSocket();
    const presence: Presence = { viewers: [entry('Vali', 60_000)], typers: [] };
    socket.respondTo('conversation.join', () => ({ ok: true, presence }));
    view([id], socket);
    expect(await screen.findByText('Vali ochgan')).toBeInTheDocument();
  });
});

describe('usePresence — presence.changed', () => {
  it("boshqa xodimlar ko'rinadi, o'zim chiqarib tashlanadi, yozayotgan ochgandan ustun", async () => {
    const id = uuid();
    const { socket } = view([id]);
    await joined(socket, id);
    act(() =>
      socket.serverEmit('presence.changed', {
        clientId: id,
        viewers: [entry('Vali', 60_000), entry('Men', 60_000, ME.id)],
        typers: [],
      }),
    );
    expect(await screen.findByText('Vali ochgan')).toBeInTheDocument();
    act(() =>
      socket.serverEmit('presence.changed', {
        clientId: id,
        viewers: [entry('Vali', 60_000)],
        typers: [entry('Vali', 5_000)],
      }),
    );
    expect(await screen.findByText('Vali yozyapti')).toBeInTheDocument();
    expect(screen.queryByText('Vali ochgan')).not.toBeInTheDocument();
  });

  it("boshqa suhbat hodisasi e'tiborsiz qoldiriladi", async () => {
    const id = uuid();
    const { socket } = view([id]);
    await joined(socket, id);
    act(() =>
      socket.serverEmit('presence.changed', {
        clientId: uuid(),
        viewers: [entry('Vali', 60_000)],
        typers: [],
      }),
    );
    expect(screen.queryByText('Vali ochgan')).not.toBeInTheDocument();
  });

  it("`expiresAt` o'tganda yozuv yashiriladi; snapshot ack bilan qayta olinib, hali ochiq bo'lsa qaytadi", async () => {
    const id = uuid();
    const { socket } = view([id]);
    await joined(socket, id);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    act(() =>
      socket.serverEmit('presence.changed', {
        clientId: id,
        viewers: [entry('Vali', 10_000)],
        typers: [],
      }),
    );
    expect(screen.getByText('Vali ochgan')).toBeInTheDocument();
    const before = emittedOf(socket, 'conversation.join').length;
    // Ping hodisa chiqarmaydi: qayta `join` ack'da yangi muddat keladi.
    socket.respondTo('conversation.join', () => ({
      ok: true,
      presence: { viewers: [entry('Vali', 45_000)], typers: [] },
    }));

    act(() => void vi.advanceTimersByTime(9_900));
    expect(screen.getByText('Vali ochgan')).toBeInTheDocument();
    expect(emittedOf(socket, 'conversation.join').length).toBe(before);

    await act(async () => {
      vi.advanceTimersByTime(300);
      await Promise.resolve();
    });
    expect(emittedOf(socket, 'conversation.join').length).toBe(before + 1);
    expect(screen.getByText('Vali ochgan')).toBeInTheDocument();
  });

  it("ack yangilamasa (xodim ketgan) muddati o'tgan yozuv butunlay yo'qoladi", async () => {
    const id = uuid();
    const { socket } = view([id]);
    await joined(socket, id);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    act(() =>
      socket.serverEmit('presence.changed', {
        clientId: id,
        viewers: [entry('Vali', 2_000)],
        typers: [],
      }),
    );
    socket.respondTo('conversation.join', () => ({
      ok: true,
      presence: { viewers: [], typers: [] },
    }));
    await act(async () => {
      vi.advanceTimersByTime(2_100);
      await Promise.resolve();
    });
    expect(screen.queryByText('Vali ochgan')).not.toBeInTheDocument();
  });
});

describe('usePresence — yozish belgisi (2.14.1)', () => {
  it('`typing:true` har 3 s dan tez emas; 5 s jimlikdan keyin avtomatik `false`', async () => {
    const id = uuid();
    const { socket } = view([id]);
    await joined(socket, id);
    vi.useFakeTimers({
      toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'Date'],
    });
    const press = () => act(() => void screen.getByRole('button', { name: 'yozish' }).click());

    press();
    press();
    vi.advanceTimersByTime(1000);
    press();
    expect(emittedOf(socket, 'presence.typing')).toEqual([{ clientId: id, typing: true }]);

    vi.advanceTimersByTime(TYPING_THROTTLE_MS);
    press();
    expect(emittedOf(socket, 'presence.typing')).toHaveLength(2);

    vi.advanceTimersByTime(TYPING_IDLE_MS);
    expect(emittedOf(socket, 'presence.typing').at(-1)).toEqual({ clientId: id, typing: false });
    expect(emittedOf(socket, 'presence.typing')).toHaveLength(3);
  });

  it("yuborilganda (`setTyping(false)`) darhol `false`, yozilmagan bo'lsa hech narsa; yopilganda ham `false`", async () => {
    const id = uuid();
    const { socket } = view([id]);
    await joined(socket, id);
    act(() => void screen.getByRole('button', { name: "to'xtash" }).click());
    expect(emittedOf(socket, 'presence.typing')).toEqual([]);

    act(() => void screen.getByRole('button', { name: 'yozish' }).click());
    act(() => void screen.getByRole('button', { name: "to'xtash" }).click());
    expect(emittedOf(socket, 'presence.typing')).toEqual([
      { clientId: id, typing: true },
      { clientId: id, typing: false },
    ]);

    act(() => void screen.getByRole('button', { name: 'yozish' }).click());
    act(() => setIds([]));
    expect(emittedOf(socket, 'presence.typing').at(-1)).toEqual({ clientId: id, typing: false });
  });
});

describe('PresenceBadge', () => {
  const p = (name: string | null) => ({
    userId: uuid(),
    name,
    expiresAt: '2030-01-01T00:00:00.000Z',
  });

  it("bo'sh bo'lsa hech narsa chizmaydi", () => {
    const { container } = renderWithProviders(<PresenceBadge viewers={[]} typers={[]} />);
    expect(container.querySelector('.presence-badge')).toBeNull();
  });

  it("to'liq ko'rinish: «ikkalangiz yozmang»; ismsiz xodim «Xodim»; takroriy ism birlashadi", () => {
    const { rerender } = renderWithProviders(
      <PresenceBadge variant="full" viewers={[]} typers={[p('Ali')]} />,
    );
    expect(
      screen.getByText('Ali hozir shu mijozga yozyapti — ikkalangiz yozmang'),
    ).toBeInTheDocument();
    rerender(
      <PresenceBadge variant="full" viewers={[p(null), p('Vali'), p('Vali')]} typers={[]} />,
    );
    expect(screen.getByText('Xodim, Vali ham shu mijozni ochgan')).toBeInTheDocument();
  });
});
