import type { ReactNode } from 'react';

// Suhbatlar sahifasi ikonkalari (maket `_ikonkalar.html` dan, 24×24, chiziqli). Faqat bezak:
// `aria-hidden`, ma'no matnda yoki tugma nomida beriladi.

const PATHS = {
  chat: (
    <>
      <path d="M3 5.5A2.5 2.5 0 0 1 5.5 3h8A2.5 2.5 0 0 1 16 5.5v4a2.5 2.5 0 0 1-2.5 2.5H8l-3 2.5V12a2.5 2.5 0 0 1-2-2.5z" />
      <path d="M19 9h.5A1.5 1.5 0 0 1 21 10.5V19l-3-2.5h-5.5A2.5 2.5 0 0 1 10 14" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20.5 20.5L16 16" />
    </>
  ),
  telegram: (
    <>
      <path d="M21.5 3.5L2.5 11l5.5 2 2 6.5 3-4 5 3.5z" />
      <path d="M8 13l8-5.5-5.5 7.5" />
    </>
  ),
  instagram: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="5.5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M17.5 6.5h.01" strokeWidth="2.2" />
    </>
  ),
  whatsapp: (
    <>
      <path d="M3 21l1.5-5A9 9 0 1 1 8 19.5z" />
      <path d="M9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.5-2-1-1 .8a4.5 4.5 0 0 1-2.3-2.3l.8-1-1-2z" />
    </>
  ),
  messenger: (
    <>
      <path d="M12 2.5c-5.2 0-9.5 3.9-9.5 8.8 0 2.7 1.3 5 3.3 6.6v3.6l3.2-1.8c.9.2 1.9.4 3 .4 5.2 0 9.5-3.9 9.5-8.8S17.2 2.5 12 2.5z" />
      <path d="M6.5 13.5l3.5-4 2.5 2.5 3.5-3.5-3.5 4.5-2.5-2.5z" />
    </>
  ),
  sms: (
    <>
      <rect x="2.5" y="4" width="19" height="13.5" rx="2.5" />
      <path d="M8 17.5L7 21.5l5-4" />
      <path d="M7.5 9.5h9" />
      <path d="M7.5 12.5h5" />
    </>
  ),
  phone: (
    <path d="M5 4h3.5l1.8 4.5-2.3 1.5a11 11 0 0 0 5 5l1.5-2.3L19 14.5V18a2 2 0 0 1-2 2A13 13 0 0 1 3 6a2 2 0 0 1 2-2z" />
  ),
  file: (
    <>
      <path d="M14 2.5H6.5A2 2 0 0 0 4.5 4.5v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8z" />
      <path d="M14 2.5V8h5.5" />
      <path d="M8.5 13h7" />
      <path d="M8.5 17h5" />
    </>
  ),
  eye: (
    <>
      <path d="M1.5 12S5.5 4.5 12 4.5 22.5 12 22.5 12 18.5 19.5 12 19.5 1.5 12 1.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  pencil: (
    <>
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4.5 1.2L3.7 15.7z" />
      <path d="M14.5 5.5l3 3" />
    </>
  ),
  check: <path d="M4.5 12.5l5 5 10-11" />,
  checks: (
    <>
      <path d="M1.5 12.5l5 5L16 7" />
      <path d="M12 16.5l1 1L22.5 7" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  alert: (
    <>
      <path d="M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9.5v4.5" />
      <path d="M12 17.5h.01" />
    </>
  ),
  reply: (
    <>
      <path d="M9.5 4L3.5 10l6 6" />
      <path d="M3.5 10H14a6.5 6.5 0 0 1 6.5 6.5V20" />
    </>
  ),
  send: (
    <>
      <path d="M21.5 2.5L10.5 13.5" />
      <path d="M21.5 2.5l-7 19-4-8-8-4z" />
    </>
  ),
  attach: (
    <path d="M20.5 11.5l-8.2 8.2a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8" />
  ),
  lock: (
    <>
      <rect x="4" y="10.5" width="16" height="10.5" rx="2.5" />
      <path d="M7.5 10.5V7a4.5 4.5 0 0 1 9 0v3.5" />
      <path d="M12 15v2" />
    </>
  ),
  shield: (
    <>
      <path d="M12 2.8l7.5 3v5.7c0 4.6-3.1 8.4-7.5 9.7-4.4-1.3-7.5-5.1-7.5-9.7V5.8z" />
      <path d="M9 12l2 2 4-4" />
    </>
  ),
  close: (
    <>
      <path d="M5.5 5.5l13 13" />
      <path d="M18.5 5.5l-13 13" />
    </>
  ),
  more: (
    <>
      <circle cx="12" cy="5" r="1" fill="currentColor" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
      <circle cx="12" cy="19" r="1" fill="currentColor" />
    </>
  ),
  back: (
    <>
      <path d="M20 12H4" />
      <path d="M10 6l-6 6 6 6" />
    </>
  ),
  down: (
    <>
      <path d="M12 4v16" />
      <path d="M6 14l6 6 6-6" />
    </>
  ),
  up: <path d="M5 15l7-7 7 7" />,
  filter: <path d="M3 5h18l-7 8.5V20l-4-2v-4.5z" />,
  download: (
    <>
      <path d="M12 3v12" />
      <path d="M7 10.5l5 5 5-5" />
      <path d="M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V17" />
    </>
  ),
  copy: (
    <>
      <rect x="8.5" y="8.5" width="12.5" height="12.5" rx="2.5" />
      <path d="M15.5 8.5V5.5A2.5 2.5 0 0 0 13 3H5.5A2.5 2.5 0 0 0 3 5.5V13a2.5 2.5 0 0 0 2.5 2.5h3" />
    </>
  ),
  chevronRight: <path d="M9 5l7 7-7 7" />,
  chevronDown: <path d="M5 9l7 7 7-7" />,
  star: <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z" />,
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  className,
  filled = false,
}: {
  name: IconName;
  className?: string;
  /** Ichi to'ldirilgan (masalan «Muhim» yulduzi). */
  filled?: boolean;
}) {
  return (
    <svg
      className={className ? `cv-ico ${className}` : 'cv-ico'}
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
