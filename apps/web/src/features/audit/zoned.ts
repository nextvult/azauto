/** Kompaniya vaqt zonasidagi kun chegarasi → UTC (backend `from`/`to` ISO sanani kutadi). */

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

/**
 * `YYYY-MM-DD` kunining boshi (`00:00:00.000`) yoki oxiri (`23:59:59.999`) `timeZone` bo'yicha,
 * UTC ISO satr sifatida. Noto'g'ri sana yoki zona bo'lsa `undefined` / UTC bilan hisoblanadi.
 */
export function zonedDayBoundary(
  date: string,
  timeZone: string,
  edge: 'start' | 'end',
): string | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return undefined;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const guess =
    edge === 'start' ? Date.UTC(y, mo - 1, d, 0, 0, 0, 0) : Date.UTC(y, mo - 1, d, 23, 59, 59, 999);
  if (Number.isNaN(guess)) return undefined;
  try {
    const first = guess - offsetMs(guess, timeZone);
    // Offset chegara (DST) yaqinida o'zgarishi mumkin: topilgan payt bo'yicha qayta hisoblanadi.
    return new Date(guess - offsetMs(first, timeZone)).toISOString();
  } catch {
    return new Date(guess).toISOString(); // noma'lum zona: UTC
  }
}
