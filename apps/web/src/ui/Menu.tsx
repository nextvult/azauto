/**
 * Ochiladigan menyu (WAI-ARIA menu button): tugma `aria-haspopup`/`aria-expanded`, ro'yxat `role="menu"`,
 * bandlar `role="menuitem"`. ↑/↓ bilan yurish, Esc (oyna steki) va tashqariga bosish bilan yopiladi.
 */
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useEscStack } from '@/lib/hotkeys';
import { usePresence } from './presence';

export type MenuItem = {
  key: string;
  label: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  /** Tanlanadigan band (til, tema): `menuitemradio`/`menuitemcheckbox` uchun holat. */
  checked?: boolean;
  /** Chapdagi ikonka (bezak; 16 px, `--color-text-muted`). */
  icon?: ReactNode;
  /** `danger` — xavfli amal (maket `.dd-band.xavfli`: qizil matn, hoverda och qizil fon). */
  tone?: 'danger';
  /** Banddan oldin ajratgich chiziq (maket `.dd-ajratgich`). */
  separatorBefore?: boolean;
  /** Guruh sarlavhasi (maket `.dd-sarlavha`): shu banddan oldin chiziladi (bir xil qiymatlar ketma-ket bo'lsa bir marta). */
  group?: string;
};

export type MenuProps = {
  /** Tugma ichidagi ko'rinish. */
  trigger: ReactNode;
  /** Tugma nomi (tarjima qilingan; ikonka tugmasi uchun majburiy ma'no). */
  label: string;
  items: readonly MenuItem[];
};

/** Ro'yxat tugmaga nisbatan `fixed` joylashadi: aylanuvchi ustun/karta ichida qirqilmaydi. */
function placeList(button: HTMLElement, list: HTMLElement): CSSProperties {
  const r = button.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const h = list.offsetHeight;
  const w = list.offsetWidth;
  const gap = 4;
  const below = vh - r.bottom;
  const top = below < h + gap && r.top > below ? Math.max(8, r.top - gap - h) : r.bottom + gap;
  // O'ng chetga tekislanadi (tugmalar odatda o'ngda); sig'masa chapga suriladi.
  const left = Math.min(Math.max(8, r.right - w), Math.max(8, vw - w - 8));
  return { position: 'fixed', top, left, right: 'auto' };
}

export function Menu({ trigger, label, items }: MenuProps) {
  const [open, setOpen] = useState(false);
  const [listStyle, setListStyle] = useState<CSSProperties | undefined>(undefined);
  const listRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  // Yopilganda ro'yxat EXIT_MS davomida so'nib ketadi (ui/presence.ts), bosilmaydi.
  const { mounted, closing } = usePresence(open);

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };
  useEscStack(close, open);

  useEffect(() => {
    if (!open) return;
    itemRefs.current.find((el) => el && !el.disabled)?.focus();
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      if (buttonRef.current && listRef.current)
        setListStyle(placeList(buttonRef.current, listRef.current));
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const els = itemRefs.current.filter((el): el is HTMLButtonElement => !!el && !el.disabled);
    const idx = els.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      e.key === 'ArrowDown' ? (idx + 1) % els.length : (idx - 1 + els.length) % els.length;
    els[next]?.focus();
  };

  return (
    <div className="ui-menu" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label}
        onClick={() => setOpen((v) => !v)}
      >
        {trigger}
      </button>
      {mounted && (
        <div
          ref={listRef}
          id={id}
          role="menu"
          aria-label={label}
          className="ui-menu-list"
          style={listStyle}
          data-placed={listStyle ? true : undefined}
          data-state={closing ? 'closed' : undefined}
          inert={closing}
          onKeyDown={onKeyDown}
        >
          {items.map((item, i) => [
            item.separatorBefore && i > 0 && (
              <div key={`${item.key}-sep`} className="ui-menu-separator" role="separator" />
            ),
            item.group && item.group !== items[i - 1]?.group && (
              <div key={`${item.key}-group`} className="ui-menu-group-title" role="presentation">
                {item.group}
              </div>
            ),
            <button
              key={item.key}
              ref={(el) => {
                itemRefs.current[i] = el;
              }}
              type="button"
              role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
              aria-checked={item.checked}
              disabled={item.disabled}
              data-tone={item.tone}
              tabIndex={-1}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
            >
              {item.icon && (
                <span className="ui-menu-item__icon" aria-hidden="true">
                  {item.icon}
                </span>
              )}
              {item.label}
            </button>,
          ])}
        </div>
      )}
    </div>
  );
}
