import { QueryObserver, type QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setQueryClient } from '@/api/queryClient';
import { createTestQueryClient } from '@/test';
import {
  attachRegistry,
  COALESCE_MS,
  flushCoalesced,
  invalidateCoalesced,
  registerRealtimeHandlers,
  resetForTests as resetRegistryForTests,
  type BindableSocket,
} from './registry';

/** Eng kichik socket: `on/off` + serverdan hodisa yuborish. */
class FakeSocket implements BindableSocket {
  private map = new Map<string, Set<(p: unknown) => void>>();
  on(event: string, fn: (...a: never[]) => void) {
    const set = this.map.get(event) ?? new Set();
    set.add(fn as (p: unknown) => void);
    this.map.set(event, set);
  }
  off(event: string, fn?: (...a: never[]) => void) {
    if (fn) this.map.get(event)?.delete(fn as (p: unknown) => void);
  }
  serverEmit(event: string, payload: unknown) {
    for (const fn of this.map.get(event) ?? []) fn(payload);
  }
  count(event: string) {
    return this.map.get(event)?.size ?? 0;
  }
}

let qc: QueryClient;

beforeEach(() => {
  qc = createTestQueryClient();
  setQueryClient(qc);
});

afterEach(() => {
  resetRegistryForTests();
  vi.useRealTimers();
});

describe('registerRealtimeHandlers', () => {
  it("T19: bir hodisaga bir nechta feature ro'yxatdan o'tadi va hammasi ishlaydi", () => {
    const socket = new FakeSocket();
    attachRegistry(socket);
    const a = vi.fn();
    const b = vi.fn();
    registerRealtimeHandlers({ 'client.created': a });
    registerRealtimeHandlers({ 'client.created': b });

    socket.serverEmit('client.created', { clientId: 'c1' });

    expect(a).toHaveBeenCalledWith(
      { clientId: 'c1' },
      expect.objectContaining({ queryClient: qc }),
    );
    expect(b).toHaveBeenCalledTimes(1);
    // Hodisaga bitta umumiy tinglovchi (har feature uchun alohida emas).
    expect(socket.count('client.created')).toBe(1);
  });

  it("T19: qaytgan funksiya faqat o'z handlerini o'chiradi; oxirgisi ketsa tinglovchi ham olinadi", () => {
    const socket = new FakeSocket();
    attachRegistry(socket);
    const a = vi.fn();
    const b = vi.fn();
    const offA = registerRealtimeHandlers({ 'deal.created': a });
    const offB = registerRealtimeHandlers({ 'deal.created': b });

    offA();
    offA(); // ikkinchi chaqiruv zarar bermaydi
    socket.serverEmit('deal.created', { dealId: 'd' });
    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledTimes(1);

    offB();
    expect(socket.count('deal.created')).toBe(0);
    socket.serverEmit('deal.created', { dealId: 'd' });
    expect(b).toHaveBeenCalledTimes(1);
  });

  it("T19: socket ulanishidan oldin va keyin ro'yxatdan o'tgan handlerlar ham bog'lanadi", () => {
    const before = vi.fn();
    registerRealtimeHandlers({ 'task.due': before });

    const socket = new FakeSocket();
    attachRegistry(socket);
    const after = vi.fn();
    registerRealtimeHandlers({ 'badges.changed': after });

    socket.serverEmit('task.due', { taskId: 't', clientId: 'c' });
    socket.serverEmit('badges.changed', { keys: ['tasks'] });
    expect(before).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledTimes(1);
  });

  it('T19: bitta handler xato bersa qolganlari ishlayveradi', () => {
    const socket = new FakeSocket();
    attachRegistry(socket);
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const ok = vi.fn();
    registerRealtimeHandlers({
      'client.merged': () => {
        throw new Error('boom');
      },
    });
    registerRealtimeHandlers({ 'client.merged': ok });

    socket.serverEmit('client.merged', { primaryId: 'a', secondaryId: 'b' });
    expect(ok).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("T19: handler ichidagi ctx.invalidate yig'iladi", async () => {
    vi.useFakeTimers();
    const socket = new FakeSocket();
    attachRegistry(socket);
    const spy = vi.spyOn(qc, 'invalidateQueries');
    registerRealtimeHandlers({
      'client.updated': (_p, ctx) => ctx.invalidate(['clients', 'list']),
    });
    for (let i = 0; i < 5; i++)
      socket.serverEmit('client.updated', { clientId: `c${i}`, fields: [] });
    await vi.advanceTimersByTimeAsync(COALESCE_MS);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('invalidateCoalesced', () => {
  it('T19: 30 ta bir xil key 300 ms oynada 1 ta bekor qilishga birlashadi (F.6.2.1)', async () => {
    vi.useFakeTimers();
    const spy = vi.spyOn(qc, 'invalidateQueries');

    for (let i = 0; i < 30; i++) invalidateCoalesced(['clients', 'list', 'RETAIL']);
    expect(spy).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(COALESCE_MS - 1);
    expect(spy).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith({ queryKey: ['clients', 'list', 'RETAIL'] });
  });

  it('T19: har xil key alohida bekor qilinadi; oyna tugagach yangisi yangi oyna ochadi', async () => {
    vi.useFakeTimers();
    const spy = vi.spyOn(qc, 'invalidateQueries');

    invalidateCoalesced(['a']);
    invalidateCoalesced(['b']);
    invalidateCoalesced(['a']);
    await vi.advanceTimersByTimeAsync(COALESCE_MS);
    expect(spy).toHaveBeenCalledTimes(2);

    invalidateCoalesced(['a']);
    await vi.advanceTimersByTimeAsync(COALESCE_MS);
    expect(spy).toHaveBeenCalledTimes(3);
  });

  it("T19: oyna birinchi chaqiruvdan boshlanadi: hodisalar to'xtamasa ham kechikib ketmaydi", async () => {
    vi.useFakeTimers();
    const spy = vi.spyOn(qc, 'invalidateQueries');
    invalidateCoalesced(['a']);
    for (let i = 0; i < 5; i++) {
      await vi.advanceTimersByTimeAsync(COALESCE_MS / 5);
      invalidateCoalesced(['a']);
    }
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("T19: flushCoalesced darhol bajaradi, bo'sh bo'lsa hech narsa qilmaydi", () => {
    vi.useFakeTimers();
    const spy = vi.spyOn(qc, 'invalidateQueries');
    flushCoalesced();
    expect(spy).not.toHaveBeenCalled();
    invalidateCoalesced(['a']);
    flushCoalesced();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("T19: faol observer yo'q bo'lsa query faqat eskirgan deb belgilanadi, so'rov ketmaydi (F.6.2.4)", async () => {
    vi.useFakeTimers();
    const queryFn = vi.fn(() => Promise.resolve('data'));
    const key = ['closed-page'] as const;
    await qc.fetchQuery({ queryKey: key, queryFn });
    expect(queryFn).toHaveBeenCalledTimes(1);

    invalidateCoalesced(key);
    await vi.advanceTimersByTimeAsync(COALESCE_MS);

    expect(queryFn).toHaveBeenCalledTimes(1);
    expect(qc.getQueryState(key)?.isInvalidated).toBe(true);
  });

  it("T19: faol observer bo'lsa bekor qilingach qayta olinadi", async () => {
    vi.useFakeTimers();
    const queryFn = vi.fn(() => Promise.resolve('data'));
    const key = ['open-page'] as const;
    const observer = new QueryObserver(qc, { queryKey: key, queryFn });
    const unsub = observer.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(queryFn).toHaveBeenCalledTimes(1);

    invalidateCoalesced(key);
    await vi.advanceTimersByTimeAsync(COALESCE_MS);

    expect(queryFn).toHaveBeenCalledTimes(2);
    unsub();
  });
});
