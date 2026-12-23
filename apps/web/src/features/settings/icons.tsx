import type { ReactNode } from 'react';

/**
 * Sozlamalar ikonkalari (maket `_ikonkalar.html` dagi chiziqli 24×24 belgilar). Faqat bezak:
 * doim `aria-hidden`, ma'noni yonidagi matn yoki tugma nomi beradi.
 */
const PATHS = {
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.5l1.6 2.6a7.5 7.5 0 0 1 2 .8l3-.6 1.9 3.3-2 2.3a7.5 7.5 0 0 1 0 2.2l2 2.3-1.9 3.3-3-.6a7.5 7.5 0 0 1-2 .8L12 21.5l-1.6-2.6a7.5 7.5 0 0 1-2-.8l-3 .6-1.9-3.3 2-2.3a7.5 7.5 0 0 1 0-2.2l-2-2.3 1.9-3.3 3 .6a7.5 7.5 0 0 1 2-.8z" />
    </>
  ),
  store: (
    <>
      <path d="M3 9.5L4.5 4h15L21 9.5" />
      <path d="M3 9.5a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" />
      <path d="M4.5 12.5V21h15v-8.5" />
      <path d="M10 21v-5h4v5" />
    </>
  ),
  lock: (
    <>
      <rect x="4" y="10.5" width="16" height="10.5" rx="2.5" />
      <path d="M7.5 10.5V7a4.5 4.5 0 0 1 9 0v3.5" />
      <path d="M12 15v2" />
    </>
  ),
  list: <path d="M3.5 6h17M3.5 12h17M3.5 18h17" />,
  pipeline: (
    <>
      <rect x="3" y="3" width="5" height="18" rx="1.5" />
      <rect x="10" y="3" width="5" height="12" rx="1.5" />
      <rect x="17" y="3" width="4" height="8" rx="1.5" />
    </>
  ),
  sort: <path d="M7 20V4M3.5 7.5L7 4l3.5 3.5M17 4v16M13.5 16.5L17 20l3.5-3.5" />,
  filter: <path d="M3 5h18l-7 8.5V20l-4-2v-4.5z" />,
  tag: (
    <>
      <path d="M3 3h8.6a2 2 0 0 1 1.4.6l8 8a2 2 0 0 1 0 2.8l-6.6 6.6a2 2 0 0 1-2.8 0l-8-8A2 2 0 0 1 3 11.6z" />
      <circle cx="7.5" cy="7.5" r="1.2" />
    </>
  ),
  userPlus: (
    <>
      <circle cx="9.5" cy="8" r="4" />
      <path d="M2.5 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1M19 8v6M16 11h6" />
    </>
  ),
  shield: (
    <>
      <path d="M12 2.5l8 3v6c0 5-3.4 8.5-8 10-4.6-1.5-8-5-8-10v-6z" />
      <path d="M8.5 12l2.5 2.5 4.5-5" />
    </>
  ),
  reply: <path d="M9.5 4L3.5 10l6 6M3.5 10H14a6.5 6.5 0 0 1 6.5 6.5V20" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20.5 20.5L16 16" />
    </>
  ),
  chevronDown: <path d="M5 9l7 7 7-7" />,
  chevronLeft: <path d="M15 5l-7 7 7 7" />,
  history: <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3 9M3 3.5V9h5.5M12 7.5V12l3 2" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5M12 7.5h.01" />
    </>
  ),
  up: <path d="M6 15l6-6 6 6" />,
  down: <path d="M6 9l6 6 6-6" />,
  close: <path d="M5.5 5.5l13 13M18.5 5.5l-13 13" />,
  plus: <path d="M12 5v14M5 12h14" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </>
  ),
  key: (
    <>
      <circle cx="7.5" cy="15.5" r="4.5" />
      <path d="M10.7 12.3L21 2M17 6l3 3M14 9l2.5 2.5" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type SettingsIconName = keyof typeof PATHS;

export function SettingsIcon({ name, className }: { name: SettingsIconName; className?: string }) {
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
