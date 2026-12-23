/**
 * Ichki ikonkalar (maket uslubi: 24×24, chiziq 1.6, uchlari yumaloq). Faqat bezak — har doim
 * `aria-hidden`; ma'no tugmaning `aria-label`ida yoki yonidagi matnda.
 */
import type { ReactNode } from 'react';

export type IconName = 'close' | 'info' | 'warning' | 'danger' | 'success' | 'inbox' | 'filter';

const PATHS: Record<IconName, ReactNode> = {
  close: <path d="M6 6l12 12M18 6L6 18" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8h.01" />
    </>
  ),
  warning: (
    <>
      <path d="M10.3 3.9L2.4 17.6A2 2 0 004.1 20.6h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" />
      <path d="M12 9v4M12 17h.01" />
    </>
  ),
  danger: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5M12 16.5h.01" />
    </>
  ),
  success: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.5l2.7 2.7L16 9.8" />
    </>
  ),
  inbox: (
    <>
      <path d="M3 13h5l1.5 2.5h5L16 13h5" />
      <path d="M5.5 5.5h13L21 13v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5z" />
    </>
  ),
  filter: <path d="M4 6h16M7 12h10M10 18h4" />,
};

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg
      className={className ? `ui-icon ${className}` : 'ui-icon'}
      viewBox="0 0 24 24"
      width="18"
      height="18"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
