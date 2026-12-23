import { useSearchParams } from 'react-router';

// Oy tanlash (manba 3-bo'lim, tz/07 5.10.1): joriy oydan 24 oy orqaga va 3 oy oldinga. Tanlangan oy
// URL'da (`?oy=YYYY-MM`): F5 va tablar orasida saqlanadi. Joriy oy — parametrsiz.

export const MONTHS_BACK = 24;
export const MONTHS_AHEAD = 3;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Mahalliy sana `YYYY-MM-DD`. */
export function localDay(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function currentMonth(d: Date = new Date()): string {
  return localDay(d).slice(0, 7);
}

export function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${pad((idx % 12) + 1)}`;
}

/** `YYYY-MM-DD` ga `n` kun qo'shadi (UTC kalendar bo'yicha). */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Tanlanadigan oylar, eskisidan yangisiga. */
export function monthRange(now: string = currentMonth()): string[] {
  const out: string[] = [];
  for (let i = -MONTHS_BACK; i <= MONTHS_AHEAD; i += 1) out.push(addMonths(now, i));
  return out;
}

/** `?oy=` parametri (oraliqdan tashqari yoki noto'g'ri bo'lsa — joriy oy). */
export function useMonthParam(): [string, (ym: string) => void] {
  const [params, setParams] = useSearchParams();
  const now = currentMonth();
  const raw = params.get('oy');
  const month = raw && monthRange(now).includes(raw) ? raw : now;
  const set = (ym: string) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (ym === now) next.delete('oy');
        else next.set('oy', ym);
        return next;
      },
      { replace: true },
    );
  return [month, set];
}
