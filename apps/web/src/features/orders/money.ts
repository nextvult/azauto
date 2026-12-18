/**
 * Buyurtma puli (sof funksiyalar). API pulni satr qilib beradi (`"125000.00"`, kurs `"12650.0000"`,
 * 4.7.1); hisob `number` ga aylantirilmaydi — tiyinda (`bigint`) olib boriladi. Yaxlitlash backend
 * bilan bir xil: `ROUND_HALF_UP`, har ko'paytmadan keyin darhol 2 xonagacha.
 */

/** `"1250000.5"` → 125000050n (tiyin). Noto'g'ri satr — `null`. */
export function toTiyin(s: string): bigint | null {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(s.trim());
  if (!m) return null;
  return BigInt(m[1] ?? '0') * 100n + BigInt((m[2] ?? '').padEnd(2, '0'));
}

/** Tiyin → API satri (`"1250000.50"`). */
export function fromTiyin(t: bigint): string {
  const neg = t < 0n;
  const a = neg ? -t : t;
  return `${neg ? '-' : ''}${a / 100n}.${String(a % 100n).padStart(2, '0')}`;
}

/** Kurs `"12650.0000"` → 126500000n (1/10 000 so'm). */
function rateUnits(rate: string): bigint {
  const m = /^(\d+)(?:\.(\d{1,4}))?$/.exec(rate.trim());
  if (!m) return 0n;
  return BigInt(m[1] ?? '0') * 10_000n + BigInt((m[2] ?? '').padEnd(4, '0'));
}

/** `r2(usd × rate)`: dollar sentlari → so'm tiyinlari (4.7.3, ROUND_HALF_UP). */
export function usdCentsToTiyin(cents: bigint, rate: string): bigint {
  const raw = cents * rateUnits(rate); // tiyin × 10 000
  return (raw + 5_000n) / 10_000n;
}

/** `r2(uzs ÷ rate)`: so'm tiyinlari → dollar satri (`"123.11"`, ROUND_HALF_UP). */
export function tiyinToUsd(t: bigint, rate: string): string {
  const r = rateUnits(rate);
  if (r === 0n) return '0.00';
  const cents = (t * 10_000n * 2n + r) / (2n * r);
  return fromTiyin(cents);
}

/** `r2(qty × price)`: butun son × narx. */
export function lineTotal(qty: number, unitPriceUzs: string): bigint {
  return BigInt(Math.max(0, Math.trunc(qty))) * (toTiyin(unitPriceUzs) ?? 0n);
}

const group = (int: string) => int.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/** Ekranda: `1 250 000` (kasr bo'lsa `1 250 000,50`). Satr `number` ga aylantirilmaydi. */
export function formatSum(v: string | bigint | null | undefined): string {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'bigint' ? fromTiyin(v) : v;
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s.trim());
  if (!m) return s;
  const frac = (m[3] ?? '').replace(/0+$/, '');
  return `${m[1]}${group(m[2] ?? '0')}${frac ? `,${frac.padEnd(2, '0')}` : ''}`;
}

/** Dollar: `$47.83` (butun bo'lsa `$50`). */
export function formatUsd(v: string | null | undefined): string {
  if (!v) return '';
  const m = /^(\d+)(?:\.(\d+))?$/.exec(v.trim());
  if (!m) return `$${v}`;
  const frac = (m[2] ?? '').padEnd(2, '0').slice(0, 2);
  return `$${group(m[1] ?? '0')}${frac === '00' ? '' : `.${frac}`}`;
}

/** Kurs: `12 650` (kasr bo'lsa 4 xonagacha). */
export function formatRate(rate: string | null | undefined): string {
  if (!rate) return '';
  const [int = '0', frac = ''] = rate.split('.');
  const f = frac.replace(/0+$/, '');
  return `${group(int)}${f ? `,${f}` : ''}`;
}

// ─── To'lov maydonlari (ekrandagi yozuv) ────────────────────────────────────────────────────────

const clean = (s: string) => s.replace(/\s/g, '');

/** Maydon noto'g'ri yozilganmi (bo'sh — to'g'ri): son, 2 xonagacha (backend `amountField`). */
export function isAmountInvalid(s: string, _currency: 'UZS' | 'USD'): boolean {
  const c = clean(s).replace(',', '.');
  return c !== '' && !/^\d{1,12}(\.\d{1,2})?$/.test(c);
}

/** Yozuv → API satri (`"150000"`, `"12.5"`); bo'sh yoki noto'g'ri — `null`. */
export function amountOf(s: string, currency: 'UZS' | 'USD'): string | null {
  const c = clean(s).replace(',', '.');
  if (c === '' || isAmountInvalid(c, currency)) return null;
  return c;
}

/** Yozuv → so'm tiyinlari (dollar kurs bo'yicha). */
export function inputTiyin(s: string, currency: 'UZS' | 'USD', rate: string): bigint {
  const a = amountOf(s, currency);
  if (!a) return 0n;
  const t = toTiyin(a) ?? 0n;
  return currency === 'USD' ? usdCentsToTiyin(t, rate) : t;
}

/** Ism → bosh harflar (avatar). */
export function initials(name: string): string {
  const parts = name
    .replace(/[«»"'()]/g, '')
    .split(/\s+/)
    .filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?';
}
