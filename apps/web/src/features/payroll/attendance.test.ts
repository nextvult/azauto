import { describe, expect, it } from 'vitest';
import { i18n } from '@/i18n';
import { dailyNorm, lateness, replaceDay, workedFromSpan } from './attendance';
import { PAYROLL_DEMO } from './demo';
import { dayMonth } from './format';

describe('davomat hisobi (G-04)', () => {
  it('ishlagan vaqt manfiy bo‘lmaydi; uzun smenada tushlik ayiriladi', () => {
    expect(workedFromSpan('09:00', '09:30')).toBe(30);
    expect(workedFromSpan('09:30', '09:00')).toBe(0);
    expect(workedFromSpan('09:00', '19:00')).toBe(540);
    expect(dailyNorm('09:00', '19:00')).toBe(540);
  });

  it('kechikish 10 daqiqalik imtiyozdan keyin', () => {
    expect(lateness('09:10', '09:00')).toBe(0);
    expect(lateness('09:11', '09:00')).toBe(11);
    expect(lateness('08:50', '09:00')).toBe(0);
  });

  it('kun almashtirilsa qator jamlari kataklar bilan birga yangilanadi', () => {
    const row = structuredClone(PAYROLL_DEMO.attendance.find((a) => a.id === 'nodira')!);
    const before = { ...row };
    const old = row.days[9]!; // kech 09:26 19:10 523 L26
    replaceDay(row, 9, {
      mark: 'kech',
      in: '09:40',
      out: '18:00',
      worked: 440,
      late: 40,
      under: 100,
      via: 'manual',
    });
    expect(row.workedDays).toBe(before.workedDays);
    expect(row.workedMin).toBe(before.workedMin - (old.worked ?? 0) + 440);
    expect(row.lateMin).toBe(before.lateMin - (old.late ?? 0) + 40);
    expect(row.lateDays).toBe(before.lateDays);
    expect(row.underMin).toBe(before.underMin + 100);
    replaceDay(row, 9, { mark: 'yoq', under: 540, via: 'manual' });
    expect(row.absent).toBe(before.absent + 1);
    expect(row.workedDays).toBe(before.workedDays - 1);
    expect(row.lateDays).toBe(before.lateDays - 1);
  });
});

describe('sana: «16-dek» (G-05, Intl uz oy nomini bermaydi)', () => {
  it('uz va ru', async () => {
    const d = new Date(2026, 11, 16, 20, 31);
    await i18n.changeLanguage('uz');
    expect(dayMonth(i18n.t, d, { time: true })).toBe('16-dek 20:31');
    await i18n.changeLanguage('ru');
    expect(dayMonth(i18n.t, d)).toBe('16 дек');
    await i18n.changeLanguage('uz');
  });
});

describe('oylik namunasi ichki mosligi (G-07)', () => {
  it('kam ishlangan vaqt summasi = daqiqa × stavka ÷ kurs (har xodim)', () => {
    for (const e of PAYROLL_DEMO.employees) {
      if (e.calc.kind !== 'salary') continue;
      const c = e.calc;
      expect(c.underUsd, e.name).toBe(
        Math.round((c.underMin * c.underRate * 100) / PAYROLL_DEMO.rate) / 100,
      );
    }
  });

  it('«Mening oyligim» kunlik grafigi yig‘indisi = sotuvdan ulush', () => {
    const me = PAYROLL_DEMO.employees.find((e) => e.id === PAYROLL_DEMO.me.id)!;
    if (me.calc.kind !== 'salary') throw new Error('salary');
    const sum = PAYROLL_DEMO.me.daily.reduce((a, d) => a + d.usd, 0);
    expect(Math.round(sum * 100) / 100).toBe(me.calc.salesUsd);
    expect(PAYROLL_DEMO.me.daily.reduce((a, d) => a + d.orders, 0)).toBe(me.calc.salesOrders);
  });
});
