/**
 * Raqam 0 dan qiymatgacha «sanaladi» (B6, KPI): ~600 ms ease-out, `requestAnimationFrame`. Faqat
 * birinchi ko'rinishda (mount); keyingi o'zgarishlar darhol. Test muhiti va «harakatni kamaytirish» da
 * darhol yakuniy qiymat. Formatlash — `format` (masalan `formatNumber`, so'm).
 */
import { useEffect, useRef, useState } from 'react';
import { exitAnimationEnabled } from './presence';

export type CountUpProps = {
  value: number;
  /** Ko'rsatish formati (butun songa yaxlitlangan qiymat beriladi). Standart — `String`. */
  format?: (n: number) => string;
  /** Davomiylik, ms. */
  duration?: number;
};

export function CountUp({ value, format = String, duration = 600 }: CountUpProps) {
  const [shown, setShown] = useState(() => (exitAnimationEnabled() ? 0 : value));
  // Joriy ko'rinayotgan qiymat (animatsiya o'rtasida qiymat o'zgarsa — shu yerdan davom etadi)
  const current = useRef(shown);
  const done = useRef(false);
  useEffect(() => {
    const from = current.current;
    if (done.current || from === value) {
      done.current = true;
      current.current = value;
      setShown(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      // rAF vaqti `start` dan oldin bo'lishi mumkin — manfiy ("-0") bo'lmasin
      const p = Math.min(1, Math.max(0, (now - start) / duration));
      current.current = from + (value - from) * (1 - (1 - p) ** 3);
      setShown(current.current);
      if (p < 1) raf = requestAnimationFrame(tick);
      else done.current = true;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return <>{format(Math.round(shown))}</>;
}
