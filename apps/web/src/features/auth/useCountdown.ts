import { useCallback, useEffect, useState } from 'react';

const TICK_MS = 1000;

type State = { until: number; remaining: number } | null;

/**
 * Teskari sanoq (F.4.8: `429` da tugmada). `start(soniya)` — hodisa ichida chaqiriladi.
 * `remaining` — qolgan soniyalar; 0 — sanoq yo'q yoki tugadi. Taymer faqat sanoq ketayotganda.
 * Hisob devor soatidan (`Date.now()`): tab fonda uxlab qolsa ham to'g'ri qoladi.
 */
export function useCountdown(): { remaining: number; start(seconds: number): void } {
  const [state, setState] = useState<State>(null);

  const start = useCallback((seconds: number) => {
    const s = Math.max(0, Math.ceil(seconds));
    setState(s > 0 ? { until: Date.now() + s * 1000, remaining: s } : null);
  }, []);

  const until = state?.until ?? null;
  useEffect(() => {
    if (until === null) return;
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setState(remaining > 0 ? { until, remaining } : null);
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [until]);

  return { remaining: state?.remaining ?? 0, start };
}

/** 905 → «15:05», 59 → «00:59». */
export function formatCountdown(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
