import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from './icons';
import { EXIT_MS, exitAnimationEnabled } from './presence';
import { toastStore, useToasts, type ToastItem } from './toast';

const ICON = { success: 'success', error: 'danger', info: 'info' } as const;

type Row = ToastItem & { leaving?: true };

/** Yopilgan toast o'z joyida `leaving` bo'lib qoladi (EXIT_MS so'nadi), yangilari oxiriga qo'shiladi. */
function merge(rows: readonly Row[], list: readonly ToastItem[]): Row[] {
  const byId = new Map(list.map((i) => [i.id, i]));
  const kept = rows.map((r): Row => byId.get(r.id) ?? (r.leaving ? r : { ...r, leaving: true }));
  const known = new Set(rows.map((r) => r.id));
  return [...kept, ...list.filter((i) => !known.has(i.id))];
}

/**
 * Toast pastki o'ng burchakda chiqadi. Shu joyda ochiq oyna/panelning pastki amal qatori (Dialog/Drawer
 * `footer`) yoki `data-toast-avoid` belgili panel bo'lsa, toastlar uning ustiga ko'tariladi — aks holda
 * «Saqlash», «Yopish» kabi tugmalar ~5 s bosilmay qoladi (G-12).
 */
const AVOID = '.ui-dialog-overlay:not([data-state="closed"]) .ui-dialog-footer, [data-toast-avoid]';
/** Ekran pastidan shu masofadagi panellargina hisobga olinadi (yuqoridagilar toastga xalaqit bermaydi). */
const NEAR_BOTTOM_PX = 160;
const GAP_PX = 8;

/** Toaster uchun `bottom` (px) yoki `null` — standart CSS joylashuvi. */
function toasterBottomOffset(): number | null {
  const h = window.innerHeight;
  let top = h;
  for (const el of document.querySelectorAll(AVOID)) {
    const r = el.getBoundingClientRect();
    if (r.height > 0 && r.bottom > h - NEAR_BOTTOM_PX && r.top < top) top = r.top;
  }
  return top < h ? Math.round(h - top + GAP_PX) : null;
}

/**
 * Stek siljishi (FLIP): toast qo'shilsa/olinsa qolganlari yangi joyiga sakramaydi — eski joyidan
 * `transform` bilan suriladi (layout animatsiyasi yo'q). Test va «harakatni kamaytirish» da yo'q.
 */
function useStackShift(rows: readonly Row[]) {
  const ref = useRef<HTMLDivElement>(null);
  const tops = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const next = new Map<string, number>();
    const animate = exitAnimationEnabled();
    for (const el of box.children) {
      if (!(el instanceof HTMLElement) || !el.dataset.id) continue;
      const top = el.getBoundingClientRect().top;
      const prev = tops.current.get(el.dataset.id);
      next.set(el.dataset.id, top);
      if (animate && prev !== undefined && Math.abs(prev - top) > 1)
        el.animate?.([{ transform: `translateY(${prev - top}px)` }, { transform: 'none' }], {
          duration: 240,
          easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
        });
    }
    tops.current = next;
  }, [rows]);
  return ref;
}

/** Ilovada bir marta (providers ichida) qo'yiladi. Xato — `role="alert"`, boshqalari — `role="status"`. */
export function Toaster() {
  const list = useToasts();
  const { t } = useTranslation('common');
  const [rows, setRows] = useState<readonly Row[]>(list);
  const [prev, setPrev] = useState(list);
  if (prev !== list) {
    setPrev(list);
    setRows((r) => (exitAnimationEnabled() ? merge(r, list) : list));
  }
  const hasLeaving = rows.some((r) => r.leaving);
  useEffect(() => {
    if (!hasLeaving) return;
    const id = setTimeout(() => setRows((r) => r.filter((x) => !x.leaving)), EXIT_MS);
    return () => clearTimeout(id);
  }, [hasLeaving]);
  const stackRef = useStackShift(rows);
  const [bottom, setBottom] = useState<number | null>(null);
  const visible = rows.length > 0;
  // Yangi toast chiqqanda (va oyna o'lchami o'zgarganda) pastdagi panel qayta o'lchanadi.
  useLayoutEffect(() => {
    if (!visible) return;
    const measure = () => setBottom(toasterBottomOffset());
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [visible, list]);
  return (
    <div
      ref={stackRef}
      className="ui-toaster"
      style={visible && bottom !== null ? { bottom } : undefined}
    >
      {rows.map((item) => (
        <div
          key={item.id}
          data-id={item.id}
          className="ui-toast"
          data-tone={item.tone}
          data-state={item.leaving ? 'closed' : undefined}
          aria-hidden={item.leaving}
          inert={item.leaving}
          role={item.leaving ? undefined : item.tone === 'error' ? 'alert' : 'status'}
        >
          <Icon name={ICON[item.tone]} className="ui-toast-icon" />
          <span className="ui-toast-text">{item.message}</span>
          <button
            type="button"
            className="ui-icon-button"
            aria-label={t('close')}
            onClick={() => toastStore.dismiss(item.id)}
          >
            <Icon name="close" />
          </button>
        </div>
      ))}
    </div>
  );
}
