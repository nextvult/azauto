/**
 * Tanlangan element ostidagi BITTA indikator (B6): tablar chizig'i, Segmented «thumb»i. Konteynerga
 * `--ind-x`/`--ind-w` (px) va `data-ind` yoziladi, CSS esa `transform` bilan suradi (layout.css,
 * blocks.css). Birinchi o'lchashda `data-ind="off"` — joyiga sakraydi (animatsiyasiz), keyingi kadrdan
 * `on` — tanlov o'zgarsa suriladi. O'lcham o'zgarsa (shrift, kenglik, yashirin → ko'rinadigan)
 * ResizeObserver qayta o'lchaydi. Element topilmasa yoki kengligi 0 bo'lsa (jsdom) indikator yo'q.
 *
 * `from()` — oldingi joy (PageTabs: har tab alohida marshrut, yangi sahifa tablarni qayta mount qiladi):
 * indikator o'sha joydan yangi tab tomon suriladi.
 * `fade` — gorizontal aylanadigan qatorda chetlarda yumshoq mask (`data-fade="s|e|se"`): qator
 * davom etishi ko'rinadi; tanlangan element ko'rinmasa unga aylantiriladi.
 */
import { useLayoutEffect, useRef } from 'react';

export type IndicatorPos = { x: number; w: number };

export function useIndicator<T extends HTMLElement>(
  selector: string,
  key: unknown,
  opts: {
    from?: () => IndicatorPos | null | undefined;
    fade?: boolean;
    onPlace?: (p: IndicatorPos) => void;
  } = {},
) {
  const ref = useRef<T>(null);
  const optsRef = useRef(opts);
  useLayoutEffect(() => {
    optsRef.current = opts;
  });
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const { fade } = optsRef.current;
    const set = (p: IndicatorPos) => {
      box.style.setProperty('--ind-x', `${p.x}px`);
      box.style.setProperty('--ind-w', String(p.w));
    };
    const edges = () => {
      if (!fade) return;
      // Mazmun oxiri — oxirgi elementdan (scrollWidth emas: o'tish paytidagi indikator transform'i
      // ham aylanish hududiga qo'shilib, so'nish noto'g'ri qolib ketardi)
      const last = box.lastElementChild;
      const end = last instanceof HTMLElement ? last.offsetLeft + last.offsetWidth : 0;
      const max = end - box.clientWidth;
      const v = (box.scrollLeft > 1 ? 's' : '') + (box.scrollLeft < max - 1 ? 'e' : '');
      if (max > 1 && v) box.dataset.fade = v;
      else delete box.dataset.fade;
    };
    let raf = 0;
    // `initial` — shu effektning birinchi o'lchashi (mount yoki tanlov o'zgardi)
    const place = (initial: boolean) => {
      const el = box.querySelector<HTMLElement>(selector);
      if (!el?.offsetWidth) {
        delete box.dataset.ind;
        edges();
        return;
      }
      const p = { x: el.offsetLeft, w: el.offsetWidth };
      optsRef.current.onPlace?.(p);
      if (initial && fade) {
        // Tanlangan element ko'rinmasa — unga aylantiramiz (chetdan 24 px joy bilan)
        const pad = 24;
        if (p.x < box.scrollLeft) box.scrollLeft = p.x - pad;
        else if (p.x + p.w > box.scrollLeft + box.clientWidth)
          box.scrollLeft = p.x + p.w - box.clientWidth + pad;
      }
      if (!box.dataset.ind) {
        // Birinchi chizilish: joyiga sakraydi; `from` bo'lsa — eski joydan suriladi
        box.dataset.ind = 'off';
        const from = optsRef.current.from?.();
        if (from) {
          set(from);
          void box.offsetWidth;
          box.dataset.ind = 'on';
        }
      }
      set(p);
      // Keyingi kadrdan o'tish yoqiladi (StrictMode'da effekt qayta ishlasa ham — `off` qolib ketmasin)
      if (box.dataset.ind === 'off') {
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(() => {
          if (box.dataset.ind) box.dataset.ind = 'on';
        });
      }
      edges();
    };
    place(true);
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => place(false)) : null;
    if (ro) for (const el of [box, ...box.children]) ro.observe(el);
    box.addEventListener('scroll', edges, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      box.removeEventListener('scroll', edges);
    };
  }, [selector, key]);
  return ref;
}
