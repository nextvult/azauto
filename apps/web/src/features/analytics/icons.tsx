import type { ReactNode } from 'react';

// Analitika ikonkalari — maket sprite'idan (`_ikonkalar.html`, 24×24, chiziq 1.6). Faqat bezak:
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
  chat: (
    <>
      <path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 20.5l1.5-5A8.5 8.5 0 1 1 21 11.5z" />
    </>
  ),
  checkDouble: (
    <>
      <path d="M1.5 12.5l5 5L16 7" />
      <path d="M12 16.5l1 1L22.5 7" />
    </>
  ),
  percent: (
    <>
      <path d="M19 5L5 19" />
      <circle cx="7" cy="7" r="2.5" />
      <circle cx="17" cy="17" r="2.5" />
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
  trendUp: (
    <>
      <path d="M2.5 17l6.5-6.5 4 4 8-8" />
      <path d="M15 6.5h6.5V13" />
    </>
  ),
  trendDown: (
    <>
      <path d="M2.5 7l6.5 6.5 4-4 8 8" />
      <path d="M15 17.5h6.5V11" />
    </>
  ),
  bolt: (
    <>
      <path d="M13 2L4 14h7l-1 8 9-12h-7z" />
    </>
  ),
  warning: (
    <>
      <path d="M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9.5v4.5" />
      <path d="M12 17.5h.01" />
    </>
  ),
  chart: (
    <>
      <path d="M3 3v18h18" />
      <path d="M7 15l4-4 3 3 6-7" />
    </>
  ),
  pin: (
    <>
      <path d="M12 22s7.5-6.5 7.5-12.5a7.5 7.5 0 0 0-15 0C4.5 15.5 12 22 12 22z" />
      <circle cx="12" cy="9.5" r="2.8" />
    </>
  ),
  check: (
    <>
      <path d="M4.5 12.5l5 5 10-11" />
    </>
  ),
  x: (
    <>
      <path d="M5.5 5.5l13 13" />
      <path d="M18.5 5.5l-13 13" />
    </>
  ),
  instagram: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="5.5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M17.5 6.5h.01" strokeWidth="2.2" />
    </>
  ),
  telegram: (
    <>
      <path d="M21.5 3.5L2.5 11l5.5 2 2 6.5 3-4 5 3.5z" />
      <path d="M8 13l8-5.5-5.5 7.5" />
    </>
  ),
  phone: (
    <>
      <path d="M5 4h3.5l1.8 4.5-2.3 1.5a11 11 0 0 0 5 5l1.5-2.3L19 14.5V18a2 2 0 0 1-2 2A13 13 0 0 1 3 6a2 2 0 0 1 2-2z" />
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
      <path d="M12 2.5c-5.2 0-9.5 3.9-9.5 8.8 0 2.7 1.3 5 3.3 6.6V21.5l3.2-1.8c.9.2 1.9.4 3 .4 5.2 0 9.5-3.9 9.5-8.8S17.2 2.5 12 2.5z" />
      <path d="M6.5 13.5l3.5-4 2.5 2.5 3.5-3.5-3.5 4.5-2.5-2.5z" />
    </>
  ),
  star: (
    <>
      <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5" />
      <path d="M12 7.5h.01" />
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
  card: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="2.5" />
      <path d="M2 10h20" />
      <path d="M6 15h4" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type AnIconName = keyof typeof PATHS;

export function AnIcon({ name, className }: { name: AnIconName; className?: string }) {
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
