// Kompaniya vaqt zonasi bilan ishlash (3.2.6): «bugun», «ertaga» va `datetime-local` maydoni
// brauzer zonasida emas, `company.timezone` bo'yicha. Qo'shimcha kutubxonasiz, `Intl` bilan.

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const INPUT_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
const TIME_RE = /^(\d{2}):(\d{2})$/;

/** `timeZone` ning UTC'dan farqi (ms) berilgan payt uchun. */
function offsetMs(utcMs: number, timeZone: string): number {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  });
  const p: Record<string, number> = {};
  for (const part of f.formatToParts(new Date(utcMs))) {
    if (part.type !== 'literal') p[part.type] = Number(part.value);
  }
  const n = (k: string) => p[k] ?? 0;
  const asUtc = Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second'));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

function safeOffset(utcMs: number, timeZone: string): number {
  try {
    return offsetMs(utcMs, timeZone);
  } catch {
    return 0; // noma'lum zona: UTC
  }
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Devor soatidagi (zona bo'yicha) sana-vaqt qismlari. */
function partsAt(utcMs: number, timeZone: string) {
  const d = new Date(utcMs + safeOffset(utcMs, timeZone));
  return {
    y: d.getUTCFullYear(),
    mo: d.getUTCMonth() + 1,
    d: d.getUTCDate(),
    h: d.getUTCHours(),
    mi: d.getUTCMinutes(),
  };
}

/** `YYYY-MM-DD` — shu payt kompaniya zonasida qaysi kun. */
export function localDay(at: Date | string | number, timeZone: string): string {
  const ms = new Date(at).getTime();
  const p = partsAt(ms, timeZone);
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}`;
}

/** Kunga `n` kun qo'shadi (`YYYY-MM-DD`, zonadan mustaqil kalendar hisobi). */
export function addDays(day: string, n: number): string {
  const m = DAY_RE.exec(day);
  if (!m) return day;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + n));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Zona bo'yicha `YYYY-MM-DD` + `HH:mm` → UTC. Noto'g'ri kirish → `undefined`. */
export function zonedToUtc(day: string, time: string, timeZone: string): Date | undefined {
  const d = DAY_RE.exec(day);
  const t = TIME_RE.exec(time);
  if (!d || !t) return undefined;
  const guess = Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]));
  if (Number.isNaN(guess)) return undefined;
  // Offset chegara (DST) yaqinida o'zgarishi mumkin: topilgan payt bo'yicha qayta hisoblanadi.
  const first = guess - safeOffset(guess, timeZone);
  return new Date(guess - safeOffset(first, timeZone));
}

/** UTC ISO → `datetime-local` qiymati (`YYYY-MM-DDTHH:mm`), zona bo'yicha. */
export function toInputValue(iso: string, timeZone: string): string {
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return '';
  const p = partsAt(ms, timeZone);
  return `${p.y}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}`;
}

/** `datetime-local` qiymati (zona bo'yicha) → UTC ISO. Bo'sh/noto'g'ri → `undefined`. */
export function fromInputValue(value: string, timeZone: string): string | undefined {
  const m = INPUT_RE.exec(value);
  if (!m) return undefined;
  return zonedToUtc(`${m[1]}-${m[2]}-${m[3]}`, `${m[4]}:${m[5]}`, timeZone)?.toISOString();
}
