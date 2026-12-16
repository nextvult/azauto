import type { ReactNode } from 'react';

// Nazorat ikonkalari — maket sprite'idan (`_ikonkalar.html`, 24×24, chiziq 1.6). Faqat bezak:
// doim `aria-hidden`, ma'noni yonidagi matn beradi.
const PATHS = {
  analytics: (
    <>
      <path d="M4 21V12" />
      <path d="M10 21V5" />
      <path d="M16 21v-7" />
      <path d="M22 21H2" />
      <path d="M20 21V9" />
    </>
  ),
  eye: (
    <>
      <path d="M1.5 12S5.5 4.5 12 4.5 22.5 12 22.5 12 18.5 19.5 12 19.5 1.5 12 1.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  filter: (
    <>
      <path d="M3 5h18l-7 8.5V20l-4-2v-4.5z" />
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
  reply: (
    <>
      <path d="M9.5 4L3.5 10l6 6" />
      <path d="M3.5 10H14a6.5 6.5 0 0 1 6.5 6.5V20" />
    </>
  ),
  phone: (
    <>
      <path d="M5 4h3.5l1.8 4.5-2.3 1.5a11 11 0 0 0 5 5l1.5-2.3L19 14.5V18a2 2 0 0 1-2 2A13 13 0 0 1 3 6a2 2 0 0 1 2-2z" />
    </>
  ),
  phoneIncoming: (
    <>
      <path d="M5 4h3.5l1.8 4.5-2.3 1.5a11 11 0 0 0 5 5l1.5-2.3L19 14.5V18a2 2 0 0 1-2 2A13 13 0 0 1 3 6a2 2 0 0 1 2-2z" />
      <path d="M20.5 3.5L15 9" />
      <path d="M15 5v4h4" />
    </>
  ),
  tasks: (
    <>
      <path d="M3.5 6l1.5 1.5L8 4.5" />
      <path d="M3.5 12.5L5 14l3-3" />
      <path d="M3.5 19l1.5 1.5 3-3" />
      <path d="M12 6h9" />
      <path d="M12 12.5h9" />
      <path d="M12 19h9" />
    </>
  ),
  warning: (
    <>
      <path d="M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9.5v4.5" />
      <path d="M12 17.5h.01" />
    </>
  ),
  robot: (
    <>
      <rect x="4" y="8" width="16" height="12" rx="3" />
      <path d="M12 8V4.5" />
      <circle cx="12" cy="3.5" r="1" />
      <circle cx="9" cy="13" r="1" fill="currentColor" />
      <circle cx="15" cy="13" r="1" fill="currentColor" />
      <path d="M9.5 17h5" />
      <path d="M2 13v2" />
      <path d="M22 13v2" />
    </>
  ),
  check: (
    <>
      <path d="M4.5 12.5l5 5 10-11" />
    </>
  ),
  bolt: (
    <>
      <path d="M13 2L4 14h7l-1 8 9-12h-7z" />
    </>
  ),
  history: (
    <>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3 9" />
      <path d="M3 3.5V9h5.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  chat: (
    <>
      <path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 20.5l1.5-5A8.5 8.5 0 1 1 21 11.5z" />
    </>
  ),
  x: (
    <>
      <path d="M5.5 5.5l13 13" />
      <path d="M18.5 5.5l-13 13" />
    </>
  ),
  shield: (
    <>
      <path d="M12 2.5l8 3v6c0 5-3.4 8.5-8 10-4.6-1.5-8-5-8-10v-6z" />
      <path d="M8.5 12l2.5 2.5 4.5-5" />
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
} satisfies Record<string, ReactNode>;

export type CtIconName = keyof typeof PATHS;

export function CtIcon({ name, className }: { name: CtIconName; className?: string }) {
  return (
    <svg
      className={className ? `ui-icon ${className}` : 'ui-icon'}
      viewBox="0 0 24 24"
      fill="none"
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
