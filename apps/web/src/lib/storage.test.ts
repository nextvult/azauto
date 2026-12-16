import { afterEach, describe, expect, it, vi } from 'vitest';
import { sessionStore, storage } from './storage';

afterEach(() => vi.restoreAllMocks());

describe('storage (F.2.2)', () => {
  it('tiplangan kalitlar: yozish va o’qish', () => {
    storage.set('theme', 'light');
    storage.set('sound', true);
    storage.set('segment', 'WHOLESALE');
    expect(storage.get('theme')).toBe('light');
    expect(storage.get('sound')).toBe(true);
    expect(storage.get('segment')).toBe('WHOLESALE');
    storage.remove('theme');
    expect(storage.get('theme')).toBeNull();
  });

  it('buzilgan qiymat — null (yiqilmaydi)', () => {
    localStorage.setItem('azauto.locale', '"de"');
    localStorage.setItem('azauto.sound', '{buzuq');
    expect(storage.get('locale')).toBeNull();
    expect(storage.get('sound')).toBeNull();
  });

  it('noto‘g‘ri tur — null (zod’siz tekshiruv, F.16.9)', () => {
    localStorage.setItem('azauto.sound', '"true"');
    localStorage.setItem('azauto.segment', '"retail"');
    localStorage.setItem('azauto.pushAskedAt', '-5');
    localStorage.setItem('azauto.menuCollapsed', '1');
    expect(storage.get('sound')).toBeNull();
    expect(storage.get('segment')).toBeNull();
    expect(storage.get('pushAskedAt')).toBeNull();
    expect(storage.get('menuCollapsed')).toBeNull();
    localStorage.setItem('azauto.pushAskedAt', '1700000000000');
    expect(storage.get('pushAskedAt')).toBe(1700000000000);
    sessionStorage.setItem('azauto.pendingChanges', '[{"entity":"client","id":1,"fields":{}}]');
    expect(sessionStore.getPendingChanges()).toEqual([]);
    sessionStorage.setItem('azauto.pendingChanges', '{"entity":"client"}');
    expect(sessionStore.getPendingChanges()).toEqual([]);
  });

  it('xotira taqiqlangan brauzerda xatosiz ishlaydi', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(() => storage.set('theme', 'dark')).not.toThrow();
    expect(storage.get('theme')).toBeNull();
    expect(sessionStore.getPendingChanges()).toEqual([]);
  });

  it('F.11.4: pendingChanges faqat sessionStorage da', () => {
    const v = [{ entity: 'client', id: 'c1', fields: { name: 'Ali' } }];
    sessionStore.setPendingChanges(v);
    expect(sessionStore.getPendingChanges()).toEqual(v);
    expect(localStorage.getItem('azauto.pendingChanges')).toBeNull();
    sessionStore.clearPendingChanges();
    expect(sessionStore.getPendingChanges()).toEqual([]);
  });

  it('token uchun kalit yo’q (A.6) — tur darajasida', () => {
    // @ts-expect-error — `accessToken` kaliti mavjud emas
    storage.set('accessToken', 'x');
    expect(true).toBe(true);
  });

  it("buyurtma qoralamasi: xodimga bog'langan, begona xodimda null va o'chadi", () => {
    sessionStore.setOrderDraft('u1', { mode: 'retail' });
    expect(sessionStore.getOrderDraft('u1')).toEqual({ mode: 'retail' });
    expect(sessionStore.getOrderDraft('u2')).toBeNull();
    expect(sessionStore.getOrderDraft('u1')).toBeNull();
    sessionStore.setOrderDraft('u1', { mode: 'wholesale' });
    sessionStore.clearOrderDraft();
    expect(sessionStore.getOrderDraft('u1')).toBeNull();
  });
});
