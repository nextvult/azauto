/**
 * Ochiladigan menyu (WAI-ARIA menu button): tugma `aria-haspopup`/`aria-expanded`, ro'yxat `role="menu"`,
 * bandlar `role="menuitem"`. ↑/↓ bilan yurish, Esc (oyna steki), Tab va tashqariga bosish bilan yopiladi.
 * Ro'yxat `document.body` ga PORTAL orqali chiziladi (Dialog kabi): ajdodda `transform`/`filter`/
 * `opacity` (animatsiya, `<Refreshing>`) bo'lsa ham `position: fixed` tugmaga nisbatan to'g'ri turadi
 * va ustun/karta `overflow` i qirqmaydi.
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
import { createPortal } from 'react-dom';
import { useEscStack } from '@/lib/hotkeys';
import { placeList } from './placement';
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

export function Menu({ trigger, label, items }: MenuProps) {
  const [open, setOpen] = useState(false);
  const [listStyle, setListStyle] = useState<CSSProperties | undefined>(undefined);
  const listRef = useRef<HTMLDivElement>(null);
  const id = useId();
  const buttonId = `${id}-trigger`;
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
      const target = e.target as Node;
      if (rootRef.current?.contains(target) || listRef.current?.contains(target)) return;
      setOpen(false);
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
    if (e.key === 'Tab') {
      // Tab menyuni yopadi (WAI-ARIA menu button). Fokus tugmaga qaytadi va brauzerning odatiy
      // Tab harakati tugmadan keyingi/oldingi elementga o'tkazadi (ro'yxat body oxirida turadi).
      setOpen(false);
      buttonRef.current?.focus();
      return;
    }
    const els = itemRefs.current.filter((el): el is HTMLButtonElement => !!el && !el.disabled);
    let next: number;
    const idx = els.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown') next = (idx + 1) % els.length;
    else if (e.key === 'ArrowUp') next = (idx - 1 + els.length) % els.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = els.length - 1;
    else return;
    e.preventDefault();
    els[next]?.focus();
  };

  return (
    <div className="ui-menu" ref={rootRef}>
      <button
        ref={buttonRef}
        id={buttonId}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label}
        onClick={() => setOpen((v) => !v)}
      >
        {trigger}
      </button>
      {mounted &&
        createPortal(
          <div
            ref={listRef}
            id={id}
            role="menu"
            aria-label={label}
            className="ui-menu-list"
            data-trigger={buttonId}
            style={listStyle}
            data-placed={listStyle ? true : undefined}
            data-state={closing ? 'closed' : undefined}
            // G-03: yopilayotgan ro'yxat bosishni yutadi (inert emas — aks holda ikkinchi bosish
            // ostidagi elementga tushadi); bandlar bu paytda hech narsa qilmaydi.
            aria-hidden={closing || undefined}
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
                  if (closing) return;
                  setOpen(false);
                  // Fokus avval tugmaga qaytadi: band ochgan oyna yopilganda fokus shu tugmaga qaytsin
                  // (band DOM'dan chiqib ketadi). Amal o'zi fokusni ko'chirsa, u ustun.
                  buttonRef.current?.focus();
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
          </div>,
          document.body,
        )}
    </div>
  );
}
