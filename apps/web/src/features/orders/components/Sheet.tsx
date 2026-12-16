/**
 * Yon panel (maket `.drawer`) va keng oyna (maket `.modal` — «Yangi buyurtma») uchun umumiy qobiq:
 * `role="dialog"`, `aria-modal`, Esc (oyna steki), fokus tuzog'i, yopilganda fokus qaytadi.
 * `ui/Dialog` dan farqi — sarlavha va tanani chaqiruvchi o'zi chizadi (maketdagi nostandart sarlavha:
 * segment, kurs, holat belgisi). `ui` ga `Drawer` so'rovi: moslash/ui-sorovlar.md (N2).
 */
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useEscStack } from '@/lib/hotkeys';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function trapTab(e: KeyboardEvent<HTMLDivElement>): void {
  if (e.key !== 'Tab') return;
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)];
  const first = items[0];
  const last = items[items.length - 1];
  if (!first || !last) {
    e.preventDefault();
    return;
  }
  const active = document.activeElement;
  if (e.shiftKey && (active === first || active === e.currentTarget)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && active === last) {
    e.preventDefault();
    first.focus();
  }
}

export type SheetProps = {
  open: boolean;
  onClose: () => void;
  /** Esc bosilganda (berilmasa — `onClose`). Forma oynasi qoralamani saqlab yopish uchun. */
  onEscape?: () => void;
  /** `drawer` — o'ngdan chiquvchi panel, `modal` — markazdagi katta oyna. */
  variant: 'drawer' | 'modal';
  labelledBy: string;
  describedBy?: string;
  className?: string;
  /** Fon bosilganda yopilsinmi (forma oynasida — yo'q). */
  dismissOnOverlay?: boolean;
  /** Ochilganda fokus oladigan element selektori (berilmasa — panelning o'zi). */
  initialFocus?: string;
  children: ReactNode;
};

export function Sheet({
  open,
  onClose,
  onEscape,
  variant,
  labelledBy,
  describedBy,
  className,
  dismissOnOverlay = true,
  initialFocus,
  children,
}: SheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  useEscStack(onEscape ?? onClose, open);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    const target = initialFocus ? panel?.querySelector<HTMLElement>(initialFocus) : null;
    (target ?? panel)?.focus({ preventScroll: true });
    return () => previous?.focus({ preventScroll: true });
    // Faqat ochilish/yopilishda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div
      className="or-sheet-overlay"
      data-variant={variant}
      onMouseDown={(e) => {
        if (dismissOnOverlay && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className={className ? `or-sheet ${className}` : 'or-sheet'}
        data-variant={variant}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        tabIndex={-1}
        onKeyDown={trapTab}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
