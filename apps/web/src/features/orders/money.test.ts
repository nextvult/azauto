import { settingDefault } from '@azauto/shared';
import { describe, expect, it } from 'vitest';
import { draftBody, draftTotals, initialDraft, type CartLine } from './draft';
import {
  formatRate,
  formatSum,
  formatUsd,
  fromTiyin,
  inputTiyin,
  isAmountInvalid,
  tiyinToUsd,
  toTiyin,
  usdCentsToTiyin,
} from './money';

const methods = settingDefault('orders.paymentMethods');
const line = (over: Partial<CartLine> = {}): CartLine => ({
  productId: 'p1',
  qty: 2,
  name: 'Kalodka',
  brand: 'Brembo',
  code: 'D1660',
  unitPriceUzs: '175000.50',
  listPriceUzs: '175000.50',
  discountPercent: 0,
  priceUsd: '13.83',
  available: '5',
  ...over,
});

describe('money', () => {
  it('tiyin: satr ↔ bigint, number ga aylantirilmaydi', () => {
    expect(toTiyin('1250000.5')).toBe(125000050n);
    expect(toTiyin('abc')).toBeNull();
    expect(fromTiyin(125000050n)).toBe('1250000.50');
  });

  it('USD → so‘m: r2(amount × rate), ROUND_HALF_UP', () => {
    // 0.01 $ × 12650.5555 = 126.505555 → 126.51
    expect(usdCentsToTiyin(1n, '12650.5555')).toBe(12651n);
    expect(inputTiyin('10', 'USD', '12650.0000')).toBe(12650000n);
    expect(tiyinToUsd(35000000n, '12650.0000')).toBe('27.67');
  });

  it('formatlash', () => {
    expect(formatSum('1250000.00')).toBe('1 250 000');
    expect(formatSum('1250000.50')).toBe('1 250 000,50');
    expect(formatUsd('27.60')).toBe('$27.60');
    expect(formatUsd('50.00')).toBe('$50');
    expect(formatRate('12650.0000')).toBe('12 650');
  });

  it('yozuv tekshiruvi: son, 2 xonagacha', () => {
    expect(isAmountInvalid('150 000', 'UZS')).toBe(false);
    expect(isAmountInvalid('1.555', 'UZS')).toBe(true);
    expect(isAmountInvalid('1a', 'UZS')).toBe(true);
    expect(isAmountInvalid('12,50', 'USD')).toBe(false);
    expect(isAmountInvalid('12.555', 'USD')).toBe(true);
  });
});

describe('draft', () => {
  it('donada naqd avtomatik qolgan summaga; tana 4.8.1 shaklida', () => {
    const d = {
      ...initialDraft('RETAIL'),
      client: { id: 'c1', number: 1, name: 'A', phone: '+998', ownerName: null, channel: null },
      cart: [line()],
      pay: { CARD: '100000' },
    };
    const t = draftTotals(d, methods, '12650.0000');
    expect(t.total).toBe(35000100n);
    expect(t.cashShown).toBe('250001');
    expect(t.state).toBe('full');
    expect(draftBody(d, methods, t.cashShown)).toEqual({
      clientId: 'c1',
      items: [{ productId: 'p1', quantity: '2' }],
      payments: [
        { method: 'CASH', amount: '250001' },
        { method: 'CARD', amount: '100000' },
      ],
    });
  });

  it('optomda naqd avtomatik emas: to‘lovsiz — nasiya; firma usulida firma majburiy', () => {
    const d = { ...initialDraft('WHOLESALE'), cart: [line()], pay: { FIRM: '1000' } };
    const t = draftTotals(d, methods, '12650.0000');
    expect(t.cashShown).toBe('');
    expect(t.state).toBe('debt');
    expect(t.firmMissing).toBe(true);
  });

  it('to‘lov jamidan ko‘p — over; donada nol — zero', () => {
    const base = { ...initialDraft('RETAIL'), cart: [line({ qty: 1, unitPriceUzs: '1000.00' })] };
    expect(draftTotals({ ...base, pay: { CARD: '2000' } }, methods, '1').state).toBe('over');
    expect(draftTotals({ ...base, cashManual: true, pay: { CASH: '0' } }, methods, '1').state).toBe(
      'zero',
    );
  });
});
