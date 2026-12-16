/** Sahifa ikonkalari (maket `_ikonkalar.html` dan; 24×24, chiziqli, `currentColor`). Bezak — `aria-hidden`. */
import type { ReactNode } from 'react';

const PATHS = {
  courier: (
    <>
      <path d="M2 5.5A1.5 1.5 0 0 1 3.5 4H14v12H2z" />
      <path d="M14 8h4l4 4v4h-8" />
      <circle cx="6.5" cy="17.5" r="2" />
      <circle cx="17.5" cy="17.5" r="2" />
    </>
  ),
  master: (
    <>
      <path
        d="M14.7 6.3a4 4 0 0 0 5 5L21 9.5a1 1 0 0 0 0-1.4l-2-2a1 1 0 0 0-1.4 0l-1.1 1.1-1.4-1.4 1.1-1.1a1 1 0 0 0 0-1.4A4 4 0 0 0 14.7 6.3z"
        transform="translate(-1 0)"
      />
      <path d="M13 9.5l-9.3 9.3a1.8 1.8 0 0 0 2.5 2.5l9.3-9.3" />
    </>
  ),
  checkDouble: (
    <>
      <path d="M1.5 12.5l5 5L16 7" />
      <path d="M12 16.5l1 1L22.5 7" />
    </>
  ),
  reply: (
    <>
      <path d="M9.5 4L3.5 10l6 6" />
      <path d="M3.5 10H14a6.5 6.5 0 0 1 6.5 6.5V20" />
    </>
  ),
  money: (
    <>
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M6 12h.01" />
      <path d="M18 12h.01" />
    </>
  ),
  filter: <path d="M3 5h18l-7 8.5V20l-4-2v-4.5z" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5" />
      <path d="M12 7.5h.01" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  staff: (
    <>
      <rect x="2.5" y="4" width="19" height="16" rx="2.5" />
      <circle cx="9" cy="10.5" r="2.2" />
      <path d="M5.5 16.5a3.5 3.5 0 0 1 7 0" />
      <path d="M15 9.5h3.5" />
      <path d="M15 13h3.5" />
    </>
  ),
  refresh: (
    <>
      <path d="M20.5 12a8.5 8.5 0 0 1-14.5 6" />
      <path d="M3.5 12A8.5 8.5 0 0 1 18 6" />
      <path d="M18.5 2.5V6.5H14.5" />
      <path d="M5.5 21.5V17.5H9.5" />
    </>
  ),
  x: (
    <>
      <path d="M5.5 5.5l13 13" />
      <path d="M18.5 5.5l-13 13" />
    </>
  ),
  check: <path d="M4.5 12.5l5 5 10-11" />,
  calendar: (
    <>
      <rect x="3" y="4.5" width="18" height="16.5" rx="2.5" />
      <path d="M3 10h18" />
      <path d="M8 2.5v4" />
      <path d="M16 2.5v4" />
    </>
  ),
  place: (
    <>
      <path d="M12 22s7.5-6.5 7.5-12.5a7.5 7.5 0 0 0-15 0C4.5 15.5 12 22 12 22z" />
      <circle cx="12" cy="9.5" r="2.8" />
    </>
  ),
  chat: <path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 20.5l1.5-5A8.5 8.5 0 1 1 21 11.5z" />,
  send: (
    <>
      <path d="M21.5 2.5L10.5 13.5" />
      <path d="M21.5 2.5l-7 19-4-8-8-4z" />
    </>
  ),
  edit: (
    <>
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4.5 1.2L3.7 15.7z" />
      <path d="M14.5 5.5l3 3" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type DlIconName = keyof typeof PATHS;

export function DlIcon({ name, className }: { name: DlIconName; className?: string }) {
  return (
    <svg
      className={className ? `dl-ico ${className}` : 'dl-ico'}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
