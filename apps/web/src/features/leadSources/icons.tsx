import type { ReactNode } from 'react';

/**
 * Lid manbalari ikonkalari (maket `_ikonkalar.html` dagi chiziqli 24×24 belgilar). Faqat bezak:
 * doim `aria-hidden`, ma'noni tugma nomi (`aria-label`) yoki yonidagi matn beradi.
 */
const PATHS = {
  link: (
    <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4L11.8 5.8M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.4-1.4" />
  ),
  external: (
    <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
  ),
  pause: <path d="M9 5v14M15 5v14" />,
  play: <path d="M7 4.5v15l12-7.5z" />,
  pencil: (
    <>
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4.5 1.2L3.7 15.7z" />
      <path d="M14.5 5.5l3 3" />
    </>
  ),
  trash: (
    <path d="M3 6h18M8 6V4a1.5 1.5 0 0 1 1.5-1.5h5A1.5 1.5 0 0 1 16 4v2M5.5 6l1 14a1.5 1.5 0 0 0 1.5 1.5h8a1.5 1.5 0 0 0 1.5-1.5l1-14M10 11v6M14 11v6" />
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  chevronRight: <path d="M9 5l7 7-7 7" />,
  check: <path d="M4.5 12.5l5 5 10-11" />,
  telegram: <path d="M21.5 3.5L2.5 11l5.5 2 2 6.5 3-4 5 3.5zM8 13l8-5.5-5.5 7.5" />,
  instagram: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="5.5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M17.5 6.5h.01" />
    </>
  ),
  whatsapp: (
    <path d="M3 21l1.5-5A9 9 0 1 1 8 19.5zM9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.5-2-1-1 .8a4.5 4.5 0 0 1-2.3-2.3l.8-1-1-2z" />
  ),
  messenger: (
    <path d="M12 2.5c-5.2 0-9.5 3.9-9.5 8.8 0 2.7 1.3 5 3.3 6.6v3.6l3.2-1.8c.9.2 1.9.4 3 .4 5.2 0 9.5-3.9 9.5-8.8S17.2 2.5 12 2.5zM6.5 13.5l3.5-4 2.5 2.5 3.5-3.5-3.5 4.5-2.5-2.5z" />
  ),
  phone: (
    <path d="M5 4h3.5l1.8 4.5-2.3 1.5a11 11 0 0 0 5 5l1.5-2.3L19 14.5V18a2 2 0 0 1-2 2A13 13 0 0 1 3 6a2 2 0 0 1 2-2z" />
  ),
  up: <path d="M6 15l6-6 6 6" />,
  down: <path d="M6 9l6 6 6-6" />,
  close: <path d="M5.5 5.5l13 13M18.5 5.5l-13 13" />,
  filter: <path d="M3 5h18l-7 8.5V20l-4-2v-4.5z" />,
  chat: <path d="M4 5.5h16v11H9l-5 4z" />,
  file: (
    <>
      <path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h6" />
    </>
  ),
  eye: (
    <>
      <path d="M1.5 12S5.5 4.5 12 4.5 22.5 12 22.5 12 18.5 19.5 12 19.5 1.5 12 1.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export function LsIcon({ name }: { name: keyof typeof PATHS }) {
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
