import { Prisma } from '../../lib/prisma.js';

/**
 * Pul va son hisoblari (4.7.1, A.4.5). Hamma hisob `Decimal` bilan; `number` ga aylantirilmaydi.
 * Har ko'paytma va bo'linmadan keyin darhol `r2`; yig'indilar yaxlitlangan qiymatlardan olinadi.
 */
export type Dec = Prisma.Decimal;
export type DecInput = Prisma.Decimal | string | number;

export const D = (v: DecInput | null | undefined): Dec => new Prisma.Decimal(v ?? 0);
export const ZERO = D(0);

export const r2 = (x: Dec): Dec => x.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
export const r0 = (x: Dec): Dec => x.toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP);

export const sum = (xs: Iterable<Dec>): Dec => {
  let s = ZERO;
  for (const x of xs) s = s.plus(x);
  return s;
};
export const max0 = (x: Dec): Dec => (x.isNegative() ? ZERO : x);
export const minDec = (a: Dec, b: Dec): Dec => (a.lessThan(b) ? a : b);

/** API ko'rinishi: pul `"125000.00"`, kurs 4 xona, son 3 xonagacha (keraksiz nollarsiz). */
export const money = (x: DecInput | null | undefined): string => D(x).toFixed(2);
export const moneyOrNull = (x: DecInput | null | undefined): string | null =>
  x === null || x === undefined ? null : money(x);
export const rateOut = (x: DecInput): string => D(x).toFixed(4);
export const qtyOut = (x: DecInput): string => D(x).toDecimalPlaces(3).toString();

/** USD → so'm (`r2(amount × rate)`), so'm → USD (`r2(uzs ÷ rate)`). */
export const usdToUzs = (amount: DecInput, rate: DecInput): Dec => r2(D(amount).times(D(rate)));
export const uzsToUsd = (uzs: DecInput, rate: DecInput): Dec => r2(D(uzs).dividedBy(D(rate)));

/** Matn uchun: `1 250 000` (kasr bo'lsa `1 250 000.50`). */
export function formatUzs(x: DecInput): string {
  const v = r2(D(x));
  const [int, frac] = v.toFixed(2).split('.') as [string, string];
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return frac === '00' ? grouped : `${grouped}.${frac}`;
}
