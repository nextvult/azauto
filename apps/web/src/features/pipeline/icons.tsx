import type { ReactNode } from 'react';

/**
 * Voronka sozlamalari ikonkalari (maket `_ikonkalar.html` dagi chiziqli 24×24 belgilar). Faqat bezak:
 * doim `aria-hidden`, ma'noni tugma nomi (`aria-label`) yoki yonidagi matn beradi.
 */
const PATHS = {
  up: <path d="M6 15l6-6 6 6" />,
  down: <path d="M6 9l6 6 6-6" />,
  close: <path d="M5.5 5.5l13 13M18.5 5.5l-13 13" />,
  plus: <path d="M12 5v14M5 12h14" />,
  refresh: (
    <path d="M20.5 12a8.5 8.5 0 0 1-14.5 6M3.5 12A8.5 8.5 0 0 1 18 6M18.5 2.5v4h-4M5.5 21.5v-4h4" />
  ),
  bolt: <path d="M13 2L4 14h7l-1 8 9-12h-7z" />,
  check: <path d="M4.5 12.5l5 5 10-11" />,
  arrowRight: <path d="M4 12h16M14 6l6 6-6 6" />,
  staff: (
    <>
      <rect x="2.5" y="4" width="19" height="16" rx="2.5" />
      <circle cx="9" cy="10.5" r="2.2" />
      <path d="M5.5 16.5a3.5 3.5 0 0 1 7 0M15 9.5h3.5M15 13h3.5" />
    </>
  ),
  history: <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3 9M3 3.5V9h5.5M12 7.5V12l3 2" />,
  lock: (
    <>
      <rect x="4" y="10.5" width="16" height="10.5" rx="2.5" />
      <path d="M7.5 10.5V7a4.5 4.5 0 0 1 9 0v3.5" />
    </>
  ),
  pipeline: (
    <>
      <rect x="3" y="3" width="5" height="18" rx="1.5" />
      <rect x="10" y="3" width="5" height="12" rx="1.5" />
      <rect x="17" y="3" width="4" height="8" rx="1.5" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.2a6.5 6.5 0 0 1 3.5 5.8" />
    </>
  ),
  sort: <path d="M7 20V4M3.5 7.5L7 4l3.5 3.5M17 4v16M13.5 16.5L17 20l3.5-3.5" />,
} satisfies Record<string, ReactNode>;

export function PipelineIcon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg
      className="ui-icon"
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
