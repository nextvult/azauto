/**
 * Sana, son va pul formatlash (F.12.1). Vaqt UTC'da keladi, ko'rsatish KOMPANIYA vaqt zonasida
 * (`company.timezone`), brauzer zonasida emas. Pul `Decimal` satr bo'lib keladi va `number` ga
 * aylantirilmaydi (F.8.5): `Intl.NumberFormat.format` satrni aniq o'nlik sifatida qabul qiladi.
 */

/** Ilova tili → to'liq BCP 47 tegi (`uz` lotin yozuvi). */
export function intlLocale(locale: string): string {
  if (locale === 'uz') return 'uz-Latn-UZ';
  if (locale === 'ru') return 'ru-RU';
  return locale;
}

const DATE_STYLES = {
  date: { year: 'numeric', month: '2-digit', day: '2-digit' },
  time: { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' },
  datetime: {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;

const cache = new Map<string, Intl.DateTimeFormat | Intl.NumberFormat>();
function cached<T extends Intl.DateTimeFormat | Intl.NumberFormat>(key: string, make: () => T): T {
  let f = cache.get(key);
  if (!f) {
    f = make();
    cache.set(key, f);
  }
  return f as T;
}

export function formatDate(
  iso: string,
  opts: { locale: string; timeZone: string; style?: 'date' | 'time' | 'datetime' },
): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const style = opts.style ?? 'datetime';
  const f = cached(
    `d|${opts.locale}|${opts.timeZone}|${style}`,
    () =>
      new Intl.DateTimeFormat(intlLocale(opts.locale), {
        ...DATE_STYLES[style],
        timeZone: opts.timeZone,
      }),
  );
  return f.format(d);
}

const DECIMAL_RE = /^-?\d+(\.\d+)?$/;

/** Pul: satr `Decimal` aniqligini yo'qotmasdan (masalan `"12345678901234567.89"`). */
export function formatMoney(decimal: string, opts: { locale: string; currency?: string }): string {
  const value = decimal.trim();
  if (!DECIMAL_RE.test(value)) return decimal;
  const f = cached(
    `m|${opts.locale}|${opts.currency ?? ''}`,
    () =>
      new Intl.NumberFormat(
        intlLocale(opts.locale),
        opts.currency
          ? { style: 'currency', currency: opts.currency, maximumFractionDigits: 2 }
          : { maximumFractionDigits: 2 },
      ),
  );
  return f.format(value as Intl.StringNumericLiteral);
}

export function formatNumber(n: number | string, locale: string): string {
  const f = cached(`n|${locale}`, () => new Intl.NumberFormat(intlLocale(locale)));
  if (typeof n === 'string') {
    const v = n.trim();
    return DECIMAL_RE.test(v) ? f.format(v as Intl.StringNumericLiteral) : n;
  }
  return f.format(n);
}
