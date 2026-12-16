import { describe, expect, it } from 'vitest';
import { formatDate, formatMoney, formatNumber } from './format';

describe('format (F.12.1)', () => {
  it('sana kompaniya vaqt zonasida, brauzer zonasida emas', () => {
    // 2026-01-01T20:30Z — Toshkentda (UTC+5) ertasi kun 01:30.
    const iso = '2026-01-01T20:30:00.000Z';
    expect(formatDate(iso, { locale: 'ru', timeZone: 'Asia/Tashkent', style: 'date' })).toBe(
      '02.01.2026',
    );
    expect(formatDate(iso, { locale: 'ru', timeZone: 'Asia/Tashkent', style: 'time' })).toBe(
      '01:30',
    );
    expect(formatDate(iso, { locale: 'ru', timeZone: 'UTC', style: 'time' })).toBe('20:30');
  });

  it('uz va ru sanalari bir xil uslubda: «16.12.2026» va «16.12.2026 06:52»', () => {
    const iso = '2026-12-16T01:52:00.000Z';
    for (const locale of ['uz', 'ru']) {
      const o = { locale, timeZone: 'Asia/Tashkent' };
      expect(formatDate(iso, { ...o, style: 'date' })).toBe('16.12.2026');
      expect(formatDate(iso, { ...o, style: 'datetime' })).toBe('16.12.2026 06:52');
      expect(formatDate(iso, o)).toBe('16.12.2026 06:52');
    }
  });

  it('noto’g’ri sana — bo’sh satr', () => {
    expect(formatDate('yo’q', { locale: 'uz', timeZone: 'UTC' })).toBe('');
  });

  it('pul satri number ga aylantirilmaydi: katta Decimal aniqligi saqlanadi', () => {
    const big = '12345678901234567.89';
    const out = formatMoney(big, { locale: 'ru' });
    // Number(big) = 12345678901234568 — aniqlik yo'qolgan bo'lardi.
    expect(out.replace(/\s/g, '')).toBe('12345678901234567,89');
  });

  it('valyuta bilan va noto’g’ri qiymat o’zgarmay qaytadi', () => {
    expect(formatMoney('1500000', { locale: 'ru', currency: 'UZS' })).toMatch(/1\s500\s000/);
    expect(formatMoney('abc', { locale: 'uz' })).toBe('abc');
  });

  it('UZS foydalanuvchi tilida, butun summa kasrsiz (Chrome «UZS 0.00» bermasin)', () => {
    const ws = (s: string) => s.replace(/\s/g, ' ');
    expect(ws(formatMoney('31000000.00', { locale: 'uz', currency: 'UZS' }))).toBe(
      "31 000 000 so'm",
    );
    expect(ws(formatMoney('0.00', { locale: 'ru', currency: 'UZS' }))).toBe('0 сум');
    expect(ws(formatMoney('1250000.5', { locale: 'uz', currency: 'UZS' }))).toBe(
      "1 250 000,50 so'm",
    );
    expect(ws(formatMoney('1200.00', { locale: 'uz', currency: 'USD' }))).toBe('1 200 $');
    expect(ws(formatMoney('1250000', { locale: 'uz' }))).toBe('1 250 000');
  });

  it('son: guruhlash joriy tilda', () => {
    expect(formatNumber(1234567, 'uz').replace(/\s/g, ' ')).toBe('1 234 567');
    expect(formatNumber(1234567, 'ru').replace(/\s/g, ' ')).toBe('1 234 567');
    expect(formatNumber('42', 'uz')).toMatch(/42/);
  });
});
