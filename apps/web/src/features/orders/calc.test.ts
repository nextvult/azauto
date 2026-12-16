import { describe, expect, it } from 'vitest';
import {
  autoCash,
  formatSum,
  formatUsdShort,
  isAmountInvalid,
  matchesFilter,
  nextOrderId,
  orderRemainder,
  paidWithoutCash,
  parseAmount,
  parseUsdCents,
  paymentLinkDefault,
  paymentState,
  usdToSom,
} from './calc';
import { DEMO_CATALOG, DEMO_ORDERS, DEMO_RATE } from './demo';
import {
  draftPayments,
  draftTotals,
  EMPTY_PAY,
  initialDraft,
  parsePastedList,
  pickProducts,
} from './draft';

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

describe('orders/calc — pul butun birliklarda (F-01, F-15)', () => {
  it("dollar sentga, so'm butun songa o'qiladi; noto'g'ri yozuv 0 va xato", () => {
    expect(parseUsdCents('0.333')).toBe(0);
    expect(isAmountInvalid('0.333', 'usd')).toBe(true);
    expect(parseUsdCents('0.33')).toBe(33);
    expect(parseUsdCents('2,37')).toBe(237);
    expect(parseUsdCents('0.01')).toBe(1);
    expect(parseUsdCents('12')).toBe(1200);
    expect(parseUsdCents('1.5')).toBe(150);
    expect(parseUsdCents('1.50.333')).toBe(0);
    expect(isAmountInvalid('1.50.333', 'usd')).toBe(true);
    expect(parseAmount('12abc')).toBe(0);
    expect(isAmountInvalid('12abc')).toBe(true);
    expect(isAmountInvalid('-500')).toBe(true);
    expect(isAmountInvalid('1,5')).toBe(true);
    expect(isAmountInvalid('1 500 000')).toBe(false);
    expect(isAmountInvalid('')).toBe(false);
    expect(parseAmount('999 999 999 999')).toBe(999_999_999_999);
  });

  it("dollar so'mga bitta joyda yaxlitlanadi", () => {
    expect(usdToSom(33, 12650)).toBe(4175); // 0.33 × 12 650 = 4 174.5 → 4 175
    expect(usdToSom(237, 12650)).toBe(29981); // 2.37 × 12 650 = 29 980.5 → 29 981
    expect(usdToSom(1, 12650)).toBe(127); // 0.01 × 12 650 = 126.5 → 127
    expect(usdToSom(100_000_000, 12650)).toBe(12_650_000_000);
    expect(Number.isInteger(usdToSom(33, DEMO_RATE))).toBe(true);
  });

  it.each(['0.33', '2.37', '0.01', '45', '0.5', '1000'])(
    "kasrli dollar %s $ bilan avtomatik naqd aniq qolgan summa — «to'liq to'landi»",
    (usd) => {
      const d = initialDraft('retail', DEMO_CATALOG);
      const p = DEMO_CATALOG.products.find((x) => x.mode === 'retail')!;
      const qty = Math.ceil((Number(usd) * DEMO_RATE) / p.price) + 1;
      const draft = { ...d, cart: [{ id: p.id, qty }], pay: { ...EMPTY_PAY, usd } };
      const t = draftTotals(draft, 'retail', byId, DEMO_RATE, formatSum);
      expect(t.state).toBe('full');
      expect(t.paid).toBe(t.total);
      expect(t.invalid).toEqual([]);
      // Saqlanadigan to'lovlar yig'indisi ham aynan jami.
      const sum = draftPayments(draft, t.cashShown, DEMO_RATE).reduce((s, x) => s + x.amount, 0);
      expect(sum).toBe(t.total);
    },
  );

  it("noto'g'ri yozilgan maydon ro'yxatga tushadi (saqlash bloklanadi)", () => {
    const d = initialDraft('retail', DEMO_CATALOG);
    const p = DEMO_CATALOG.products.find((x) => x.mode === 'retail')!;
    const draft = {
      ...d,
      cart: [{ id: p.id, qty: 1 }],
      pay: { ...EMPTY_PAY, card: '12abc', usd: '0.333' },
    };
    expect(draftTotals(draft, 'retail', byId, DEMO_RATE, formatSum).invalid).toEqual([
      'usd',
      'card',
    ]);
  });
});

describe("orders/calc — to'lov havolasi (F-02)", () => {
  it("standart summa — to'lanmagan qism; to'liq to'langanda 0", () => {
    const z1298 = DEMO_ORDERS.find((o) => o.id === 'Z1298')!;
    const z1292 = DEMO_ORDERS.find((o) => o.id === 'Z1292')!;
    expect(paymentLinkDefault(z1298)).toBe(0);
    expect(paymentLinkDefault(z1292)).toBe(60000);
    const unpaid = { items: [{ name: 'x', qty: 1, price: 500000 }], payments: [] };
    expect(paymentLinkDefault(unpaid)).toBe(500000);
  });
});
