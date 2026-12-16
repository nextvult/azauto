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

/**
 * Sana qismlari ru-RU qoidasi bilan olinadi: Chrome'ning ICU to'plamida `uz` sana ma'lumoti yo'q
 * («2026-12-16 06:52» chiqadi). Ikkala tilda ham bir xil: «16.12.2026» va «16.12.2026 06:52».
 */
export function formatDate(
  iso: string,
  opts: { locale: string; timeZone: string; style?: 'date' | 'time' | 'datetime' },
): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const style = opts.style ?? 'datetime';
  const f = cached(
    `d|${opts.timeZone}|${style}`,
    () => new Intl.DateTimeFormat('ru-RU', { ...DATE_STYLES[style], timeZone: opts.timeZone }),
  );
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    f.formatToParts(d).find((p) => p.type === type)?.value ?? '';
  const date = `${part('day')}.${part('month')}.${part('year')}`;
  const time = `${part('hour')}:${part('minute')}`;
  if (style === 'date') return date;
  if (style === 'time') return time;
  return `${date} ${time}`;
}

/**
 * Qisqa oy nomlari (G-05): Chrome ICU `uz` da oy nomi yo'q (`month: 'short'` → «M12»), shuning uchun
 * `Intl`/`toLocaleString` bilan oy NOMI olinmaydi — shu jadval va `formatDayMonth` ishlatiladi.
 */
export const MONTHS_SHORT: Readonly<Record<'uz' | 'ru', readonly string[]>> = {
  uz: ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'],
  ru: ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'],
};

/**
 * «16-dek» / «16 дек» (ixtiyoriy vaqt: «16-dek, 14:05»; boshqa yil bo'lsa yil qo'shiladi:
 * «16-dek 2025»). Kompaniya vaqt zonasida (`timeZone`), berilmasa brauzer zonasida.
 */
export function formatDayMonth(
  value: string | Date,
  opts: { locale: string; timeZone?: string; time?: boolean; now?: Date },
): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return '';
  const tz = opts.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const f = cached(
    `dm|${tz}`,
    () =>
      new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }),
  );
  const parts = (x: Date) => {
    const p = f.formatToParts(x);
    const get = (type: Intl.DateTimeFormatPartTypes) => p.find((q) => q.type === type)?.value ?? '';
    return {
      y: get('year'),
      m: Number(get('month')),
      d: get('day'),
      hh: get('hour'),
      mm: get('minute'),
    };
  };
  const p = parts(d);
  const lang = opts.locale === 'ru' ? 'ru' : 'uz';
  const month = MONTHS_SHORT[lang][p.m - 1] ?? '';
  let out = lang === 'ru' ? `${p.d} ${month}` : `${p.d}-${month}`;
  if (p.y !== parts(opts.now ?? new Date()).y) out += ` ${p.y}`;
  if (opts.time) out += `, ${p.hh}:${p.mm}`;
  return out;
}

const DECIMAL_RE = /^-?\d+(\.\d+)?$/;

/**
 * Son formati uchun til. Chrome'ning ICU to'plamida `uz` son belgilari yo'q (natija «1,250,000.5»,
 * ingliz uslubi), shuning uchun `uz` da `ru-RU` qoidasi olinadi: o'zbek yozuvidagi bilan bir xil
 * (guruh — bo'sh joy, kasr — vergul) va hamma brauzerda barqaror.
 */
function numberLocale(locale: string): string {
  return locale === 'uz' ? 'ru-RU' : intlLocale(locale);
}

/** Valyuta nomi foydalanuvchi tilida (Intl `UZS` kodini ko'rsatadi). Ro'yxatda yo'q — Intl belgisi. */
const CURRENCY_LABELS: Record<string, Record<string, string>> = {
  UZS: { uz: "so'm", ru: 'сум' },
};

/** Son va valyuta nomi orasida bo'linmaydigan bo'sh joy (satr oxirida ajralib qolmasin). */
const NBSP = '\u00a0';

/** Butun summa kasrsiz («31 000 000»), kasri bor — ikki xona («1 250 000,50»). */
const MONEY_DIGITS = {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  trailingZeroDisplay: 'stripIfInteger',
} as const satisfies Intl.NumberFormatOptions;

/**
 * Pul: satr `Decimal` aniqligini yo'qotmasdan (masalan `"12345678901234567.89"`).
 * `UZS` → «31 000 000 so'm» / «31 000 000 сум»; boshqa valyuta — Intl belgisi («1 200 $»).
 */
export function formatMoney(decimal: string, opts: { locale: string; currency?: string }): string {
  const value = decimal.trim();
  if (!DECIMAL_RE.test(value)) return decimal;
  const label = opts.currency ? CURRENCY_LABELS[opts.currency]?.[opts.locale] : undefined;
  const intlCurrency = opts.currency && !label ? opts.currency : '';
  const f = cached(
    `m|${opts.locale}|${intlCurrency}`,
    () =>
      new Intl.NumberFormat(
        numberLocale(opts.locale),
        intlCurrency
          ? {
              style: 'currency',
              currency: intlCurrency,
              currencyDisplay: 'narrowSymbol',
              ...MONEY_DIGITS,
            }
          : MONEY_DIGITS,
      ),
  );
  const out = f.format(value as Intl.StringNumericLiteral);
  return label ? `${out}${NBSP}${label}` : out;
}

export function formatNumber(n: number | string, locale: string): string {
  const f = cached(`n|${locale}`, () => new Intl.NumberFormat(numberLocale(locale)));
  if (typeof n === 'string') {
    const v = n.trim();
    return DECIMAL_RE.test(v) ? f.format(v as Intl.StringNumericLiteral) : n;
  }
  return f.format(n);
}
