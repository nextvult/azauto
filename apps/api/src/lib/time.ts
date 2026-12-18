/**
 * Kompaniya vaqt zonasi yordamchilari (A.4.6). Bazada hamma vaqt UTC (`timestamptz`);
 * «bugun», «ish vaqti», «soat 19:30» kabi hisoblar `company.timezone` bo'yicha qilinadi.
 * Funksiyalar sof: zona parametr bilan beriladi (`getCompanyTimezone()` — settings servisida).
 */
export const DEFAULT_TIMEZONE = 'Asia/Tashkent';

export interface ZonedParts {
  year: number;
  month: number; // 1–12
  day: number;
  hour: number;
  minute: number;
  second: number;
  /** 1 = dushanba … 7 = yakshanba (ISO). */
  weekday: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      weekday: 'short',
    });
    formatters.set(tz, f);
  }
  return f;
}

const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

export function zonedParts(date: Date, tz: string): ZonedParts {
  const parts: Record<string, string> = {};
  for (const p of formatter(tz).formatToParts(date)) parts[p.type] = p.value;
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
    weekday: WEEKDAYS[parts.weekday ?? ''] ?? 0,
  };
}

/** Zonaning UTC'dan farqi (daqiqa). Toshkent: +300. */
export function tzOffsetMinutes(date: Date, tz: string): number {
  const p = zonedParts(date, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Mahalliy sana `YYYY-MM-DD`. */
export function localDate(date: Date, tz: string): string {
  const p = zonedParts(date, tz);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** Mahalliy vaqt `HH:mm`. */
export function localTime(date: Date, tz: string): string {
  const p = zonedParts(date, tz);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

/** Mahalliy sana va vaqtni (`YYYY-MM-DD`, `HH:mm[:ss]`) UTC lahzaga o'girish. */
export function zonedTimeToUtc(dateStr: string, timeStr: string, tz: string): Date {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  const tm = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(timeStr);
  if (!dm || !tm) throw new Error(`Noto'g'ri sana/vaqt: ${dateStr} ${timeStr}`);
  const guess = Date.UTC(+dm[1]!, +dm[2]! - 1, +dm[3]!, +tm[1]!, +tm[2]!, +(tm[3] ?? 0));
  let result = guess - tzOffsetMinutes(new Date(guess), tz) * 60000;
  // DST chegarasida ofset o'zgargan bo'lsa bir marta tuzatamiz.
  const corrected = guess - tzOffsetMinutes(new Date(result), tz) * 60000;
  if (corrected !== result) result = corrected;
  return new Date(result);
}

/** Mahalliy kun boshi (00:00) UTC lahza sifatida. */
export function startOfLocalDay(date: Date, tz: string): Date {
  return zonedTimeToUtc(localDate(date, tz), '00:00', tz);
}

/** `YYYY-MM-DD` ga n kun qo'shish (taqvim bo'yicha). */
export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Ish vaqti ichidami (`start` kiradi, `end` kirmaydi). */
export function isWithinWorkHours(
  date: Date,
  tz: string,
  hours: { start: string; end: string },
): boolean {
  const t = localTime(date, tz);
  return t >= hours.start && t < hours.end;
}

// --- 6-modul --- (S.2.5, 6.4.8): oynalar. `w.start > w.end` — oyna yarim tundan o'tadi.

export interface TimeWindow {
  start: string;
  end: string;
}

/** Yarim ochiq oyna `[start, end)` ichidami. */
export function isWithin(w: TimeWindow, at: Date, tz: string): boolean {
  const t = localTime(at, tz);
  return w.start < w.end ? t >= w.start && t < w.end : t >= w.start || t < w.end;
}

/** Oyna ochiq bo'lsa `at`, aks holda keyingi ochilish lahzasi. */
export function nextOpenAt(w: TimeWindow, at: Date, tz: string): Date {
  if (isWithin(w, at, tz)) return at;
  const today = zonedTimeToUtc(localDate(at, tz), w.start, tz);
  return today.getTime() > at.getTime() ? today : tomorrowAt(w.start, at, tz);
}

/** Bugungi `time` hali kelmagan bo'lsa bugun, aks holda ertaga shu soat. */
export function nextLocalTime(time: string, at: Date, tz: string): Date {
  const today = zonedTimeToUtc(localDate(at, tz), time, tz);
  return today.getTime() > at.getTime() ? today : tomorrowAt(time, at, tz);
}

/** Ertangi kun shu soat. */
export function tomorrowAt(time: string, at: Date, tz: string): Date {
  return zonedTimeToUtc(addDays(localDate(at, tz), 1), time, tz);
}
