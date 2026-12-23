import { describe, expect, it } from 'vitest';
import { parseFilter, isRangeValid } from './filter';
import { formatPct, sourceName } from './format';

const t = ((k: string, o?: { defaultValue?: string }) =>
  ({
    'analytics:sources.unknown': "Noma'lum",
    'analytics:sources.ls.CHANNEL_TELEGRAM': 'Telegram',
  })[k] ??
  o?.defaultValue ??
  k) as never;

describe('analytics format (tz/09 7.3.2)', () => {
  it('foiz: 0 < x < 10 — 1 xona, aks holda butun; null — «—»', () => {
    expect(formatPct(0.34, 'uz')).toBe('0,3%');
    expect(formatPct(9.96, 'uz')).toBe('10,0%');
    expect(formatPct(18.4, 'uz')).toBe('18%');
    expect(formatPct(0, 'uz')).toBe('0%');
    expect(formatPct(100, 'ru')).toBe('100%');
    expect(formatPct(null, 'uz')).toBe('—');
  });

  it('manba nomi: guruh — joriy tilda; xom kalit — sozlamadagi nom, lid manbasi turi, «Noma`lum»', () => {
    const ctx = { locale: 'uz', sources: [{ code: 'Olx', name: 'OLX e`lon' }], t };
    const g = { key: 'TG', isGroup: true, name: null, nameUz: 'Telegram', nameRu: 'Телеграм' };
    expect(sourceName(g, ctx)).toBe('Telegram');
    expect(sourceName(g, { ...ctx, locale: 'ru' })).toBe('Телеграм');
    const raw = (name: string) => ({ key: name, isGroup: false, name, nameUz: null, nameRu: null });
    expect(sourceName(raw('code:olx'), ctx)).toBe('OLX e`lon');
    expect(sourceName(raw('code:yoq'), ctx)).toBe('yoq');
    expect(sourceName(raw('ls:CHANNEL:TELEGRAM'), ctx)).toBe('Telegram');
    expect(sourceName(raw('unknown'), ctx)).toBe("Noma'lum");
  });

  it('filtr URL dan: standart oy yozilmaydi, oraliq ikkalasi birga va from ≤ to', () => {
    expect(parseFilter(new URLSearchParams('preset=7d'))).toEqual({ preset: '7d' });
    expect(parseFilter(new URLSearchParams('preset=month'))).toEqual({});
    expect(parseFilter(new URLSearchParams('preset=xx'))).toEqual({});
    expect(parseFilter(new URLSearchParams('from=2026-12-01&to=2026-12-10&preset=7d'))).toEqual({
      from: '2026-12-01',
      to: '2026-12-10',
    });
    expect(parseFilter(new URLSearchParams('from=2026-12-10&to=2026-12-01'))).toEqual({});
    expect(parseFilter(new URLSearchParams('userId=bad'))).toEqual({});
    expect(isRangeValid('2026-12-01', '2026-12-01')).toBe(true);
    expect(isRangeValid('2026-12-02', '2026-12-01')).toBe(false);
  });
});
