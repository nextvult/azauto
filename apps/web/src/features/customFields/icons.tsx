import type { ReactNode } from 'react';

/**
 * Mijoz maydonlari ikonkalari (maket `_ikonkalar.html` dagi chiziqli 24×24 belgilar). Faqat bezak:
 * doim `aria-hidden`, ma'noni tugma nomi (`aria-label`) yoki yonidagi matn beradi.
 */
const PATHS = {
  up: <path d="M6 15l6-6 6 6" />,
  down: <path d="M6 9l6 6 6-6" />,
  close: <path d="M5.5 5.5l13 13M18.5 5.5l-13 13" />,
  history: <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3 9M3 3.5V9h5.5M12 7.5V12l3 2" />,
  tag: (
    <>
      <path d="M3 3h8.6a2 2 0 0 1 1.4.6l8 8a2 2 0 0 1 0 2.8l-6.6 6.6a2 2 0 0 1-2.8 0l-8-8A2 2 0 0 1 3 11.6z" />
      <circle cx="7.5" cy="7.5" r="1.2" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5M12 7.5h.01" />
    </>
  ),
  eye: (
    <>
      <path d="M1.5 12S5.5 4.5 12 4.5 22.5 12 22.5 12 18.5 19.5 12 19.5 1.5 12 1.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export function CfIcon({ name }: { name: keyof typeof PATHS }) {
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
