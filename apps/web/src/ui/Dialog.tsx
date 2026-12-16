/**
 * Oyna (F.1.2): `role="dialog"`, `aria-modal`, sarlavha `aria-labelledby` bilan.
 * Esc — oyna steki orqali (F.12.5): ichma-ich oynalarda faqat eng ustkisi yopiladi.
 * Ochilganda fokus oyna ichiga o'tadi, yopilganda oldingi elementga qaytadi.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useEscStack } from '@/lib/hotkeys';
import { Icon } from './icons';
import { usePresence } from './presence';

export type DialogProps = {
  open: boolean;
  onClose: () => void;
  /** Tarjima qilingan sarlavha. */
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Fon bosilganda yopilmasin (masalan saqlanmagan forma). */
  dismissOnOverlay?: boolean;
  /** Kenglik: `sm` 420 px (tasdiqlash), `md` 600 px (standart, forma), `lg` 880 px. */
  size?: 'sm' | 'md' | 'lg';
  /** Aniq kenglik (px) — maketdagi nostandart oyna uchun (masalan 520). `size` dan ustun. */
  width?: number;
  /** Sarlavha ostidagi izoh (maket `.modal-bosh .card-izoh`); `aria-describedby` bilan bog'lanadi. */
  description?: ReactNode;
  /** Sarlavha va yopish tugmasi orasidagi qo'shimcha joy (segment, kurs belgisi va h.k.). */
  headerExtra?: ReactNode;
  /** `right` — o'ngdan chiquvchi panel (maket `.drawer`, standart kengligi 480 px). */
  placement?: 'center' | 'right';
};

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Tab/Shift+Tab oyna ichida aylanadi (fokus tuzog'i, WAI-ARIA dialog). */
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

export function Dialog(props: DialogProps) {
  const { open, onClose } = props;
  // Chiqish animatsiyasi (ui/presence.ts): yopilgach EXIT_MS davomida OXIRGI ochiq holatdagi mazmun
  // bilan chiziladi — chaqiruvchi `children` ni darhol `null` qilsa ham oyna «bo'shab» qolmaydi.
  const { mounted, closing } = usePresence(open);
  const [snapshot, setSnapshot] = useState(props);
  if (open && snapshot !== props) setSnapshot(props);
  const {
    title,
    children,
    footer,
    dismissOnOverlay = true,
    size = 'md',
    width,
    description,
    headerExtra,
    placement = 'center',
  } = closing ? snapshot : props;
  const { t } = useTranslation('common');
  const titleId = useId();
  const descriptionId = `${titleId}-desc`;
  const panelRef = useRef<HTMLDivElement>(null);
  useEscStack(onClose, open);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    const first = panel?.querySelector<HTMLElement>(
      'input, select, textarea, button:not([data-dialog-close]), [href], [tabindex]:not([tabindex="-1"])',
    );
    (first ?? panel)?.focus();
    return () => previous?.focus();
  }, [open]);

  if (!mounted) return null;
  return createPortal(
    <div
      className="ui-dialog-overlay"
      data-placement={placement === 'right' ? 'right' : undefined}
      data-state={closing ? 'closed' : undefined}
      inert={closing}
      onMouseDown={(e) => {
        if (!closing && dismissOnOverlay && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="ui-dialog"
        data-size={size}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        data-placement={placement === 'right' ? 'right' : undefined}
        style={width ? { maxWidth: width } : undefined}
        tabIndex={-1}
        onKeyDown={trapTab}
      >
        <header className="ui-dialog-header">
          <div className="ui-dialog-heading">
            <h2 id={titleId}>{title}</h2>
            {description && (
              <p id={descriptionId} className="ui-dialog-description">
                {description}
              </p>
            )}
          </div>
          {headerExtra && <div className="ui-dialog-extra">{headerExtra}</div>}
          <button
            type="button"
            className="ui-icon-button"
            data-dialog-close
            aria-label={t('close')}
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </header>
        <div className="ui-dialog-body">{children}</div>
        {footer && <footer className="ui-dialog-footer">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export type DrawerProps = Omit<DialogProps, 'placement' | 'size'>;

/** O'ngdan chiquvchi panel (maket `.drawer`): `Dialog` ning o'zi (Esc steki, fokus tuzog'i). */
export function Drawer({ width = 480, ...props }: DrawerProps) {
  return <Dialog {...props} width={width} placement="right" />;
}
