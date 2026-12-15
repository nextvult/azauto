import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setQueryClient } from '@/api/queryClient';
import { forceLogout } from '@/auth/session';
import { createTestQueryClient } from '@/test';
import { revokeReasonToCode, registerCoreHandlers, settingsKeysToInvalidate } from './core';
import {
  COALESCE_MS,
  attachRegistry,
  resetForTests as resetRegistryForTests,
  type BindableSocket,
} from '../registry';
import { isSoundEnabled, playSound, setSoundPlayer, SOUND_BY_EVENT } from '../sounds';
import { storage } from '@/lib/storage';

vi.mock(import('@/auth/session'), async (importOriginal) => ({
  ...(await importOriginal()),
  forceLogout: vi.fn(),
}));

class FakeSocket implements BindableSocket {
  private map = new Map<string, Array<(p: unknown) => void>>();
  on(event: string, fn: (...a: never[]) => void) {
    this.map.set(event, [...(this.map.get(event) ?? []), fn as (p: unknown) => void]);
  }
  off() {}
  serverEmit(event: string, payload: unknown) {
    for (const fn of this.map.get(event) ?? []) fn(payload);
  }
}

let socket: FakeSocket;
let invalidate: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers();
  const qc = createTestQueryClient();
  setQueryClient(qc);
  invalidate = vi.spyOn(qc, 'invalidateQueries');
  socket = new FakeSocket();
  attachRegistry(socket);
  registerCoreHandlers();
});

afterEach(() => {
  resetRegistryForTests();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('session.revoked', () => {
  it("T7: REPLACED → forceLogout('AUTH_SESSION_REPLACED')", () => {
    socket.serverEmit('session.revoked', { reason: 'REPLACED' });
    expect(forceLogout).toHaveBeenCalledExactlyOnceWith('AUTH_SESSION_REPLACED');
  });

  it('T7: LOGOUT (boshqa tabdan) → sababsiz forceLogout()', () => {
    socket.serverEmit('session.revoked', { reason: 'LOGOUT' });
    expect(forceLogout).toHaveBeenCalledExactlyOnceWith();
  });

  it.each(['PASSWORD_CHANGED', 'ADMIN_ACTION', 'USER_CHANGED', 'REUSE_DETECTED', 'EXPIRED'])(
    "T7: %s → forceLogout('AUTH_SESSION_REVOKED')",
    (reason) => {
      socket.serverEmit('session.revoked', { reason });
      expect(forceLogout).toHaveBeenCalledExactlyOnceWith('AUTH_SESSION_REVOKED');
    },
  );

  it('T7: revokeReasonToCode xaritasi', () => {
    expect(revokeReasonToCode('REPLACED')).toBe('AUTH_SESSION_REPLACED');
    expect(revokeReasonToCode('LOGOUT')).toBeUndefined();
    expect(revokeReasonToCode('whatever')).toBe('AUTH_SESSION_REVOKED');
  });
});

describe('settings.updated', () => {
  const emit = async (keys: string[]) => {
    socket.serverEmit('settings.updated', { keys });
    await vi.advanceTimersByTimeAsync(COALESCE_MS);
  };

  it.each([
    ['company.name'],
    ['company.timezone'],
    ['deals.lostReasons'],
    ['clients.phoneFormat'],
    ['vehicles.types'],
  ])('T19: %s → faqat settings.public', async (key) => {
    await emit([key]);
    expect(invalidate).toHaveBeenCalledExactlyOnceWith({ queryKey: ['settings', 'public'] });
  });

  it("T19: leads.* va noma'lum kalit → butun settings", async () => {
    await emit(['leads.roundRobin']);
    expect(invalidate).toHaveBeenCalledExactlyOnceWith({ queryKey: ['settings'] });
  });

  it('T19: aralash kalitlar bitta keng bekor qilishga keladi; `me` bekor qilinmaydi', async () => {
    await emit(['company.name', 'leads.roundRobin']);
    expect(invalidate).toHaveBeenCalledExactlyOnceWith({ queryKey: ['settings'] });
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ['auth', 'me'] });
  });

  it("T19: bo'sh keys hech narsa bekor qilmaydi", async () => {
    await emit([]);
    expect(invalidate).not.toHaveBeenCalled();
    expect(settingsKeysToInvalidate([])).toEqual([]);
  });
});

describe('sounds (F0)', () => {
  it('T19: xaritada faqat form.submitted va deal.created (F.12.3)', () => {
    expect(SOUND_BY_EVENT).toEqual({ 'form.submitted': 'form', 'deal.created': 'message' });
  });

  it("T19: ovoz o'chiq yoki hali tanlanmagan bo'lsa no-op; hodisalar xato bermaydi", () => {
    expect(isSoundEnabled()).toBe(false);
    expect(() => playSound('form')).not.toThrow();
    storage.set('sound', true);
    expect(isSoundEnabled()).toBe(true);
    expect(() =>
      socket.serverEmit('form.submitted', { clientId: 'c', dealId: null }),
    ).not.toThrow();
    expect(() =>
      socket.serverEmit('deal.created', { dealId: 'd', clientId: 'c', status: 'UNSORTED' }),
    ).not.toThrow();
  });

  it("setSoundPlayer: ulangan ijrochi faqat ovoz yoqiq bo'lsa chaqiriladi", () => {
    const player = vi.fn();
    setSoundPlayer(player);
    playSound('form');
    expect(player).not.toHaveBeenCalled();
    storage.set('sound', true);
    socket.serverEmit('form.submitted', { clientId: 'c', dealId: null });
    expect(player).toHaveBeenCalledWith('form');
    setSoundPlayer(null);
    playSound('message');
    expect(player).toHaveBeenCalledOnce();
  });
});
