/**
 * Oyna (F.1.2): `role="dialog"`, `aria-modal`, sarlavha `aria-labelledby` bilan.
 * Esc — oyna steki orqali (F.12.5): ichma-ich oynalarda faqat eng ustkisi yopiladi.
 * Ochilganda fokus oyna ichiga o'tadi, yopilganda oldingi elementga qaytadi.
 */
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useEscStack } from '@/lib/hotkeys';

export type DialogProps = {
  open: boolean;
  onClose: () => void;
  /** Tarjima qilingan sarlavha. */
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Fon bosilganda yopilmasin (masalan saqlanmagan forma). */
  dismissOnOverlay?: boolean;
};

export function Dialog({
  open,
  onClose,
  title,
  children,
  footer,
  dismissOnOverlay = true,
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
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
      >
        <header className="ui-dialog-header">
          <h2 id={titleId}>{title}</h2>
          <button type="button" data-dialog-close aria-label={t('close')} onClick={onClose}>
            ×
          </button>
        </header>
        <div className="ui-dialog-body">{children}</div>
        {footer && <footer className="ui-dialog-footer">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}
