import { beforeEach, describe, expect, it, vi } from 'vitest';
import { storage } from '@/lib/storage';
import { reportMissingKey, resolveInitialLocale, setLocale } from './index';

/**
 * `@/i18n` brauzer xotirasidan tilni `@/lib/storage` siz o'qiydi (ochiq forma bundle'i uchun, F.14.1).
 * Ikkalasining kaliti va shakli bir xil bo'lishi shart: shu test buzilsa — ular ajralib ketgan.
 */
describe('i18n: tanlangan til xotirasi `storage` bilan bir xil', () => {
  beforeEach(() => {
    storage.remove('locale');
  });

  it('storage yozgan tilni o‘qiydi', () => {
    storage.set('locale', 'ru');
    expect(resolveInitialLocale()).toBe('ru');
  });

  it('setLocale yozgan tilni storage o‘qiydi', async () => {
    await setLocale('ru');
    expect(storage.get('locale')).toBe('ru');
    await setLocale('uz');
    expect(storage.get('locale')).toBe('uz');
  });

  it('buzilgan qiymat e’tiborsiz; user.locale va standart ishlaydi', () => {
    // eslint-disable-next-line no-restricted-properties -- buzilgan xom qiymatni qo'lda yozish
    window.localStorage.setItem('azauto.locale', '"de"');
    expect(resolveInitialLocale({ userLocale: 'ru' })).toBe('ru');
    // eslint-disable-next-line no-restricted-properties -- buzilgan xom qiymatni qo'lda yozish
    window.localStorage.setItem('azauto.locale', 'not json');
    expect(resolveInitialLocale()).toBe('uz');
  });
});

describe("reportMissingKey: namespace hali yuklanmagan bo'lsa ogohlantirish yo'q", () => {
  it("yuklanmagan namespace — jim; yuklangan va kalit yo'q — ogohlantirish", () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const loaded = new Set(['clients']);
      const inst = {
        hasLoadedNamespace: (ns: string | readonly string[]) => loaded.has(String(ns)),
      };
      expect(reportMissingKey(['ru'], 'account', 'login.submit', inst)).toBe(false);
      expect(warn).not.toHaveBeenCalled();
      expect(reportMissingKey(['ru'], 'clients', 'yoq.kalit', inst)).toBe(true);
      expect(warn).toHaveBeenCalledWith("[i18n] kalit yo'q: clients:yoq.kalit (ru)");
    } finally {
      warn.mockRestore();
    }
  });
});
