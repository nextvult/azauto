import { describe, expect, it } from 'vitest';
import {
  autoCash,
  formatSum,
  formatUsdShort,
  matchesFilter,
  nextOrderId,
  orderRemainder,
  paidWithoutCash,
  parseAmount,
  paymentState,
} from './calc';
import { DEMO_CATALOG, DEMO_ORDERS, DEMO_RATE } from './demo';
import { draftTotals, EMPTY_PAY, initialDraft, parsePastedList, pickProducts } from './draft';

const byId = new Map(DEMO_CATALOG.products.map((p) => [p.id, p]));

describe('orders/calc', () => {
  it("so'm va dollarni maketdagidek yozadi", () => {
    expect(formatSum(1582000)).toBe('1 582 000');
    expect(formatUsdShort(605000, DEMO_RATE)).toBe('$47.83');
    expect(parseAmount('1 250 000')).toBe(1250000);
    expect(parseAmount('')).toBe(0);
  });

  it("dollar kurs bo'yicha so'mga aylanadi, naqd qolgan summani oladi", () => {
    const pay = { ...EMPTY_PAY, usd: '50', card: '500 000' };
    expect(paidWithoutCash(pay, DEMO_RATE)).toBe(50 * DEMO_RATE + 500000);
    expect(autoCash(1582000, pay, DEMO_RATE)).toBe(1582000 - 632500 - 500000);
    expect(autoCash(100, pay, DEMO_RATE)).toBe(0);
  });

  it("to'lov holati: dona — chegirma, optom — nasiya", () => {
    expect(paymentState(0, 0, 'retail')).toBe('empty');
    expect(paymentState(1000, 1000, 'retail')).toBe('full');
    expect(paymentState(1000, 900, 'retail')).toBe('discount');
    expect(paymentState(1000, 900, 'wholesale')).toBe('debt');
    expect(paymentState(1000, 1100, 'wholesale')).toBe('over');
    expect(paymentState(1000, 0, 'retail')).toBe('zero');
  });

  it('filtr: «Jarayonda» yuborilmaganlarni ham oladi', () => {
    expect(matchesFilter('notSent', 'inProgress')).toBe(true);
    expect(matchesFilter('delivered', 'inProgress')).toBe(false);
    expect(matchesFilter('delivered', 'all')).toBe(true);
  });

  it('keyingi raqam va qoldiq', () => {
    expect(nextOrderId(DEMO_ORDERS)).toBe('Z1299');
    const z = DEMO_ORDERS.find((o) => o.id === 'Z1292');
    expect(z && orderRemainder(z)).toBe(60000);
  });
});

describe('orders/draft', () => {
  it('donada naqd avtomatik qolgan summa bilan to‘ldiriladi', () => {
    const d = initialDraft('retail', DEMO_CATALOG);
    const first = DEMO_CATALOG.products.find((p) => p.mode === 'retail')!;
    const draft = {
      ...d,
      cart: [{ id: first.id, qty: 2 }],
      pay: { ...EMPTY_PAY, card: '100 000' },
    };
    const t = draftTotals(draft, 'retail', byId, DEMO_RATE, formatSum);
    expect(t.total).toBe(first.price * 2);
    expect(t.paid).toBe(t.total);
    expect(t.state).toBe('full');
    expect(t.cashShown).toBe(formatSum(first.price * 2 - 100000));
  });

  it("qo'lda kiritilgan naqd avtomatik emas — ortiqcha bo'lsa «over»", () => {
    const d = initialDraft('retail', DEMO_CATALOG);
    const first = DEMO_CATALOG.products.find((p) => p.mode === 'retail')!;
    const draft = {
      ...d,
      cart: [{ id: first.id, qty: 1 }],
      cashManual: true,
      pay: { ...EMPTY_PAY, cash: String(first.price + 1000) },
    };
    expect(draftTotals(draft, 'retail', byId, DEMO_RATE, formatSum).state).toBe('over');
  });

  it('qidiruv mashina cheklovini olib tashlaydi, mos tovarlar oldinda', () => {
    const d = initialDraft('retail', DEMO_CATALOG);
    const list = pickProducts(DEMO_CATALOG.products, 'retail', d, d.tile);
    expect(list.length).toBeGreaterThan(0);
    const all = pickProducts(DEMO_CATALOG.products, 'retail', { ...d, q: 'kolodka' }, d.tile);
    expect(all.every((p) => /kolodka/i.test(p.name))).toBe(true);
    expect(all.some((p) => !p.models.includes(d.tile ?? ''))).toBe(true);
  });

  it("ro'yxatni qatorlarga ajratadi", () => {
    expect(parsePastedList('M1203 2\nM1205 x3; M1208')).toEqual([
      { code: 'M1203', qty: 2 },
      { code: 'M1205', qty: 3 },
      { code: 'M1208', qty: 1 },
    ]);
  });
});
