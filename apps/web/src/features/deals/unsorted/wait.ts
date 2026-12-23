import { useEffect, useState } from 'react';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export type WaitParts = { unit: 'now' | 'minutes' | 'hours' | 'days'; n: number };

/**
 * Kutish vaqti (`now - since`): 1 daqiqadan kam — «hozirgina», keyin eng katta butun birlik
 * (daqiqa/soat/kun). Kelajakdagi vaqt (soat farqi) ham «hozirgina» bo'ladi.
 */
export function waitParts(sinceIso: string, now: number): WaitParts {
  const ms = Math.max(0, now - new Date(sinceIso).getTime());
  if (ms >= DAY) return { unit: 'days', n: Math.floor(ms / DAY) };
  if (ms >= HOUR) return { unit: 'hours', n: Math.floor(ms / HOUR) };
  if (ms >= MINUTE) return { unit: 'minutes', n: Math.floor(ms / MINUTE) };
  return { unit: 'now', n: 0 };
}

/** Joriy vaqt, `intervalMs` da yangilanadi (kutish vaqti «jonli» bo'lishi uchun). */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}
