import type { ReactNode } from 'react';

/**
 * Xodimlar sahifasi ikonkalari (maket `_ikonkalar.html` dagi chiziqli 24×24 belgilar). Faqat bezak:
 * doim `aria-hidden`, ma'noni tugma nomi (`aria-label`) yoki yonidagi matn beradi.
 */
const PATHS = {
  pencil: (
    <>
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4.5 1.2L3.7 15.7z" />
      <path d="M14.5 5.5l3 3" />
    </>
  ),
  devices: (
    <>
      <rect x="2.5" y="4.5" width="14" height="10" rx="1.5" />
      <path d="M6 18.5h7M9.5 14.5v4" />
      <rect x="17.5" y="9" width="4" height="10.5" rx="1" />
    </>
  ),
  trash: (
    <path d="M3 6h18M8 6V4a1.5 1.5 0 0 1 1.5-1.5h5A1.5 1.5 0 0 1 16 4v2M5.5 6l1 14a1.5 1.5 0 0 0 1.5 1.5h8a1.5 1.5 0 0 0 1.5-1.5l1-14M10 11v6M14 11v6" />
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  staff: (
    <>
      <rect x="2.5" y="4.5" width="19" height="15" rx="2" />
      <circle cx="8.5" cy="11" r="2.2" />
      <path d="M5 16.5a3.8 3.8 0 0 1 7 0M14.5 10h4M14.5 13.5h3" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20.5 20.5L16 16" />
    </>
  ),
  phone: (
    <path d="M5 3.5h3.5l1.5 4.5-2.2 1.4a12 12 0 0 0 6.8 6.8l1.4-2.2 4.5 1.5V19a1.5 1.5 0 0 1-1.6 1.5A17 17 0 0 1 3.5 5.1 1.5 1.5 0 0 1 5 3.5z" />
  ),
} satisfies Record<string, ReactNode>;

export function UsersIcon({ name, className }: { name: keyof typeof PATHS; className?: string }) {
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
