/**
 * Chiqish animatsiyasi (silliqlik): yopilgan element darhol DOM'dan olinmaydi — `EXIT_MS` davomida
 * `data-state="closed"` bilan qoladi (widgets.css: opacity/transform o'tishi), keyin olinadi.
 * `animationend`/`transitionend` ga bog'lanmaydi (taymer): hodisa kelmasa ham element osilib qolmaydi.
 * Testda (vitest, `MODE === 'test'`) va `prefers-reduced-motion` da chiqish darhol — testlar animatsiya
 * kutmaydi, mavjud «yopildi → yo'q» tekshiruvlari o'zgarmaydi.
 */
import { useEffect, useState } from 'react';

/** `--duration-fast` (tokens.css) bilan teng. */
export const EXIT_MS = 120;

let exitOverride: boolean | null = null;
/** Faqat testlar uchun: chiqish animatsiyasini majburan yoqish/o'chirish (`null` — standart). */
export function setExitAnimationForTests(enabled: boolean | null): void {
  exitOverride = enabled;
}

/** Chiqish animatsiyasi ishlatiladimi (test muhiti va «harakatni kamaytirish» da — yo'q). */
export function exitAnimationEnabled(): boolean {
  if (exitOverride !== null) return exitOverride;
  if (import.meta.env.MODE === 'test') return false;
  return !(
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export type Presence = {
  /** Chizish kerakmi (ochiq yoki yopilayotgan). */
  mounted: boolean;
  /** Yopilmoqda: `data-state="closed"`, `inert` — bosilmaydi, fokus kirmaydi. */
  closing: boolean;
};

/** `open` false bo'lgach `EXIT_MS` davomida `closing` bilan chizib turadi. */
export function usePresence(open: boolean, ms: number = EXIT_MS): Presence {
  const [closing, setClosing] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);
  // Render paytida holatni moslash (effektdan oldin, oraliq «yo'q» kadrisiz).
  if (prevOpen !== open) {
    setPrevOpen(open);
    setClosing(!open && exitAnimationEnabled());
  }
  useEffect(() => {
    if (!closing) return;
    const id = setTimeout(() => setClosing(false), ms);
    return () => clearTimeout(id);
  }, [closing, ms]);
  return { mounted: open || closing, closing: closing && !open };
}

/**
 * Oyna holati qiymat bilan (`null` — yopiq, masalan tahrirlanayotgan yozuv): yopilgach EXIT_MS
 * davomida OXIRGI qiymat qaytadi (`open: false`) — oyna mazmuni chiqish animatsiyasida bo'shab
 * qolmaydi; keyin `value: null`. Ishlatish: `const { value, open } = usePresenceValue(editing);`
 * → `<Dialog open={open}>{value && <Form item={value} />}</Dialog>`.
 */
export function usePresenceValue<T>(live: T | null): { value: T | null; open: boolean } {
  const [last, setLast] = useState<T | null>(live);
  if (live !== null && last !== live) setLast(live);
  const open = live !== null;
  const { mounted } = usePresence(open);
  return { value: open ? live : mounted ? last : null, open };
}
