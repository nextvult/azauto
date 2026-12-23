import type { CSSProperties } from 'react';

/**
 * Ro'yxat tugmaga nisbatan `fixed` joylashadi (viewport koordinatalari). Pastda sig'masa tepaga
 * ochiladi; ikkala tomonda ham sig'masa kattaroq tomonga ochilib, balandligi cheklanadi (ichida aylanadi).
 */
export function placeList(button: HTMLElement, list: HTMLElement): CSSProperties {
  const r = button.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  // To'liq balandlik (maxHeight bilan qisilgan bo'lsa ham): mazmun + chegara (scrollHeight chegarasiz).
  const h = Math.max(list.offsetHeight, list.scrollHeight + list.offsetHeight - list.clientHeight);
  const w = list.offsetWidth;
  const gap = 4;
  const edge = 8;
  const below = vh - r.bottom - gap - edge;
  const above = r.top - gap - edge;
  // O'ng chetga tekislanadi (tugmalar odatda o'ngda); sig'masa chapga suriladi.
  const left = Math.min(Math.max(edge, r.right - w), Math.max(edge, vw - w - edge));
  const base: CSSProperties = { position: 'fixed', left, right: 'auto' };
  // Tepaga ochilsa: paydo bo'lish pastdan (trigger tomondan) — `--pop-y`, `transform-origin` (widgets.css)
  const up = { ...base, '--pop-y': '4px', '--pop-origin': 'right bottom' } as CSSProperties;
  if (h <= below) return { ...base, top: r.bottom + gap };
  if (h <= above) return { ...up, top: r.top - gap - h };
  return below >= above
    ? { ...base, top: r.bottom + gap, maxHeight: Math.max(below, 120) }
    : { ...up, top: Math.max(edge, r.top - gap - above), maxHeight: Math.max(above, 120) };
}
