/**
 * Oyna (F.1.2): `role="dialog"`, `aria-modal`, sarlavha `aria-labelledby` bilan.
 * Esc — oyna steki orqali (F.12.5): ichma-ich oynalarda faqat eng ustkisi yopiladi.
 * Ochilganda fokus oyna ichiga o'tadi, yopilganda oldingi elementga qaytadi.
 */
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useEscStack } from '@/lib/hotkeys';
import { Icon } from './icons';

export type DialogProps = {
  open: boolean;
  onClose: () => void;
  /** Tarjima qilingan sarlavha. */
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Fon bosilganda yopilmasin (masalan saqlanmagan forma). */
  dismissOnOverlay?: boolean;
  /** Kenglik: `sm` 420 px (tasdiqlash), `md` 560 px (standart, forma), `lg` 880 px. */
  size?: 'sm' | 'md' | 'lg';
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

export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
  dismissOnOverlay = true,
  size = 'md',
}: DialogProps) {
  const { t } = useTranslation('common');
  const titleId = useId();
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

  if (!open) return null;
  return createPortal(
    <div
      className="ui-dialog-overlay"
      onMouseDown={(e) => {
        if (dismissOnOverlay && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="ui-dialog"
        data-size={size}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={trapTab}
      >
        <header className="ui-dialog-header">
          <h2 id={titleId}>{title}</h2>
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
