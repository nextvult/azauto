/**
 * Oyna (F.1.2): `role="dialog"`, `aria-modal`, sarlavha `aria-labelledby` bilan.
 * Esc — oyna steki orqali (F.12.5): ichma-ich oynalarda faqat eng ustkisi yopiladi.
 * Ochilganda fokus oyna ichiga o'tadi, yopilganda oldingi elementga qaytadi.
 */
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useEscStack } from '@/lib/hotkeys';
import { useIsMobile } from '@/lib/useIsMobile';
import { Button } from './Button';
import { useHistoryBack } from './historyBack';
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
  /** Kenglik: sm 400, md 560, lg 800, xl 1120 px (dizayn tizimi §4.17). */
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Aniq kenglik (px) — maketdagi nostandart oyna uchun (masalan 520). `size` dan ustun. */
  width?: number;
  /** Sarlavha ostidagi izoh (maket `.modal-bosh .card-izoh`); `aria-describedby` bilan bog'lanadi. */
  description?: ReactNode;
  /** Sarlavha va yopish tugmasi orasidagi qo'shimcha joy (segment, kurs belgisi va h.k.). */
  headerExtra?: ReactNode;
  /** `right` — o'ngdan chiquvchi panel (maket `.drawer`, standart kengligi 480 px). */
  placement?: 'center' | 'right';
  /**
   * Saqlanmagan o'zgarish bor (forma «dirty»). `true` bo'lsa Esc, fon bosish va «×» — HAMMASI bitta
   * yo'ldan: avval tasdiq oynasi («O'zgarishlar saqlanmagan. Yopilsinmi?»), «Yopish» bosilsa
   * `onClose`. `dismissOnOverlay={false}` endi shart emas (dirty bo'lsa fon ham tasdiq so'raydi).
   */
  dirty?: boolean;
  /** «Bekor qilish» kabi o'z tugmangiz uchun: `closeRef.current()` — `dirty` ni hisobga olib yopadi. */
  closeRef?: { current: (() => void) | null };
};

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Oyna yopilganda fokus qaytadigan joy (A-03). Ochgan element DOM'da bo'lsa — o'zi. Menyu bandi
 * bo'lsa — menyuni ochgan tugma (`data-trigger`). Ular yo'qolgan bo'lsa (qator/kartochka o'chdi) —
 * ochilish paytida yozib olingan ajdodlardan DOM'da qolgan eng yaqin fokuslanadigani, oxiri `<main>`.
 * Hech biri bo'lmasa `null` (fokus `<body>` ga tushmasligi uchun chaqiruvchi tegmaydi).
 */
function captureFocusReturn(): () => HTMLElement | null {
  let previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const trigger = previous?.closest<HTMLElement>('[role="menu"][data-trigger]')?.dataset.trigger;
  if (trigger) previous = document.getElementById(trigger) ?? previous;
  if (previous === document.body) previous = null;
  const ancestors: HTMLElement[] = [];
  for (let el = previous?.parentElement; el && el !== document.body; el = el.parentElement)
    ancestors.push(el);
  return () => {
    if (previous?.isConnected) return previous;
    for (const el of ancestors)
      if (el.isConnected && (el.matches(FOCUSABLE) || el.hasAttribute('tabindex'))) return el;
    return document.querySelector<HTMLElement>('main[tabindex]') ?? null;
  };
}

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
    dirty = false,
  } = closing ? snapshot : props;
  const { t } = useTranslation('common');
  const titleId = useId();
  const descriptionId = `${titleId}-desc`;
  const panelRef = useRef<HTMLDivElement>(null);
  // Yagona yopish yo'li (Esc, fon, «×», `closeRef`): dirty bo'lsa avval tasdiq.
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const requestClose = () => {
    if (dirty) setConfirmDiscard(true);
    else onClose();
  };
  if (!open && confirmDiscard) setConfirmDiscard(false);
  const { closeRef } = props;
  useLayoutEffect(() => {
    if (!closeRef) return;
    closeRef.current = open ? requestClose : null;
  });
  useEscStack(requestClose, open && !confirmDiscard);
  // B4: telefonda brauzer «Orqaga» oynani yopadi (ui/historyBack.ts). Faqat telefonda: kompyuterda
  // «Orqaga» sahifa o'tishi deb kutiladi, oyna esa Esc/✕ bilan yopiladi va tarix ifloslanmaydi.
  // Dirty bo'lsa tasdiq ochiladi va oyna belgisi tarixda qayta qo'yiladi (`false`).
  const isMobile = useIsMobile();
  useHistoryBack(open && isMobile, () => {
    if (dirty) {
      setConfirmDiscard(true);
      return false;
    }
    onClose();
  });

  useEffect(() => {
    if (!open) return;
    const returnTarget = captureFocusReturn();
    const panel = panelRef.current;
    const first = panel?.querySelector<HTMLElement>(
      'input, select, textarea, button:not([data-dialog-close]), [href], [tabindex]:not([tabindex="-1"])',
    );
    (first ?? panel)?.focus();
    return () => {
      // Boshqa joyga ataylab ko'chirilgan fokusni (masalan yangi oyna) tortib olmaymiz.
      const active = document.activeElement;
      if (active && active !== document.body && !panel?.contains(active)) return;
      returnTarget()?.focus({ preventScroll: true });
    };
  }, [open]);

  if (!mounted) return null;
  return createPortal(
    <div
      className="ui-dialog-overlay"
      data-placement={placement === 'right' ? 'right' : undefined}
      data-state={closing ? 'closed' : undefined}
      // G-03: yopilayotgan oynaning FONI chiqish animatsiyasi tugaguncha bosishlarni yutadi (inert
      // emas — inert element bosishni ostidagi elementga o'tkazib yuboradi). Mazmun esa inert.
      onMouseDown={(e) => {
        // Fon bosilishi: `dismissOnOverlay={false}` bo'lsa e'tiborsiz; dirty bo'lsa tasdiq.
        if (!closing && dismissOnOverlay && e.target === e.currentTarget) requestClose();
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
        inert={closing}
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
            onClick={requestClose}
          >
            <Icon name="close" />
          </button>
        </header>
        <div className="ui-dialog-body">{children}</div>
        {footer && <footer className="ui-dialog-footer">{footer}</footer>}
      </div>
      {/* Tasdiq — o'sha portal ichida (oyna stekining ustida, Esc faqat uni yopadi). */}
      <Dialog
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        size="sm"
        title={t('discard.title')}
        footer={
          <>
            <Button onClick={() => setConfirmDiscard(false)}>{t('discard.keep')}</Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirmDiscard(false);
                onClose();
              }}
            >
              {t('discard.close')}
            </Button>
          </>
        }
      >
        <p>{t('discard.text')}</p>
      </Dialog>
    </div>,
    document.body,
  );
}

export type DrawerProps = Omit<DialogProps, 'placement' | 'size'>;

/** O'ngdan chiquvchi panel (maket `.drawer`): `Dialog` ning o'zi (Esc steki, fokus tuzog'i). */
export function Drawer({ width = 480, ...props }: DrawerProps) {
  return <Dialog {...props} width={width} placement="right" />;
}
