// Ish stoli uchun kichik formatlash yordamchilari (kompaniya vaqt zonasida).

export type ZonedParts = {
  year: number;
  month: number; // 1–12
  day: number;
  hour: number;
  minute: number;
  weekday: number; // 0 = yakshanba
};

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = fmtCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      weekday: 'short',
      hourCycle: 'h23',
    });
    fmtCache.set(timeZone, f);
  }
  return f;
}

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const out: Record<string, string> = {};
  for (const p of partsFormatter(timeZone).formatToParts(date)) out[p.type] = p.value;
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour) % 24,
    minute: Number(out.minute),
    weekday: WEEKDAYS[out.weekday ?? 'Sun'] ?? 0,
  };
}

/** Kun raqami (yil*400 + oy*32 + kun) — ikki sanani kun bo'yicha solishtirish uchun. */
export function dayIndex(p: Pick<ZonedParts, 'year' | 'month' | 'day'>): number {
  return p.year * 400 + p.month * 32 + p.day;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const hhmm = (p: Pick<ZonedParts, 'hour' | 'minute'>) => `${pad(p.hour)}:${pad(p.minute)}`;

/** `1234567` → `1 234 567` (maket: oddiy bo'sh joy bilan guruhlash). */
export function groupDigits(n: number): string {
  const sign = n < 0 ? '-' : '';
  return sign + String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** `19_240_000` → `19,2` (mln, bitta kasr, vergul bilan). */
export function millions(n: number): string {
  return (Math.round(n / 100_000) / 10).toFixed(1).replace('.', ',');
}

/** Bosh harflar (ism-familiya → «IF»). */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? [parts[0], parts.at(-1)] : [parts[0]];
  return letters
    .map((p) => (p ? Array.from(p)[0] : ''))
    .join('')
    .toUpperCase();
}

/** Ismning birinchi so'zi (salomlashuv uchun). */
export function firstName(name: string | undefined): string {
  return name?.trim().split(/\s+/)[0] ?? '';
}
