/**
 * Maket ikonkalari (`maket/qismlar/_ikonkalar.html`): 24×24, chiziq 1.6, uchlari yumaloq.
 * Faqat bezak — `aria-hidden`; ma'no yonidagi matnda yoki tugmaning `aria-label`ida.
 */
import type { ReactNode } from 'react';

export type StaffIconName =
  | 'xodimlar'
  | 'pul'
  | 'kalendar'
  | 'check'
  | 'soat'
  | 'ogohlantirish'
  | 'oy'
  | 'filter'
  | 'qidiruv'
  | 'foydalanuvchi-plus'
  | 'foydalanuvchi'
  | 'tahrir'
  | 'doira-nuqta'
  | 'qalqon'
  | 'chiqish'
  | 'telefon'
  | 'dokon'
  | 'tarix'
  | 'chevron-chap'
  | 'chevron-ong'
  | 'tashqi'
  | 'kalit'
  | 'info'
  | 'telegram'
  | 'arxiv';

const PATHS: Record<StaffIconName, ReactNode> = {
  arxiv: (
    <>
      <rect x="2.5" y="3.5" width="19" height="5" rx="1.5" />
      <path d="M4.5 8.5V19a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5V8.5" />
      <path d="M10 12.5h4" />
    </>
  ),
  xodimlar: (
    <>
      <rect x="2.5" y="4" width="19" height="16" rx="2.5" />
      <circle cx="9" cy="10.5" r="2.2" />
      <path d="M5.5 16.5a3.5 3.5 0 0 1 7 0" />
      <path d="M15 9.5h3.5" />
      <path d="M15 13h3.5" />
    </>
  ),
  pul: (
    <>
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <circle cx="12" cy="12" r="2.5" />
      <path d="M6 12h.01" />
      <path d="M18 12h.01" />
    </>
  ),
  kalendar: (
    <>
      <rect x="3" y="4.5" width="18" height="16.5" rx="2.5" />
      <path d="M3 10h18" />
      <path d="M8 2.5v4" />
      <path d="M16 2.5v4" />
    </>
  ),
  check: <path d="M4.5 12.5l5 5 10-11" />,
  soat: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  ogohlantirish: (
    <>
      <path d="M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9.5v4.5" />
      <path d="M12 17.5h.01" />
    </>
  ),
  oy: <path d="M20.5 14.500A8.5 8.5 0 1 1 9.5 3.500a6.5 6.5 0 0 0 11 11z" />,
  filter: <path d="M3 5h18l-7 8.5V20l-4-2v-4.5z" />,
  qidiruv: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20.5 20.5L16 16" />
    </>
  ),
  'foydalanuvchi-plus': (
    <>
      <circle cx="9.5" cy="8" r="4" />
      <path d="M2.5 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1" />
      <path d="M19 8v6" />
      <path d="M16 11h6" />
    </>
  ),
  foydalanuvchi: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />
    </>
  ),
  tahrir: (
    <>
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4.5 1.2L3.7 15.7z" />
      <path d="M14.5 5.5l3 3" />
    </>
  ),
  'doira-nuqta': (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="2.5" fill="currentColor" />
    </>
  ),
  qalqon: (
    <>
      <path d="M12 2.500l8 3v6c0 5-3.4 8.5-8 10-4.6-1.5-8-5-8-10v-6z" />
      <path d="M8.5 12l2.5 2.5 4.5-5" />
    </>
  ),
  chiqish: (
    <>
      <path d="M9 21H5.500A2 2 0 0 1 3.5 19V5a2 2 0 0 1 2-2H9" />
      <path d="M16 17l5-5-5-5" />
      <path d="M21 12H9" />
    </>
  ),
  telefon: (
    <path d="M5 4h3.5l1.8 4.5-2.3 1.5a11 11 0 0 0 5 5l1.5-2.3L19 14.5V18a2 2 0 0 1-2 2A13 13 0 0 1 3 6a2 2 0 0 1 2-2z" />
  ),
  dokon: (
    <>
      <path d="M3 9.500L4.5 4h15L21 9.5" />
      <path d="M3 9.500a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" />
      <path d="M4.5 12.500V21h15v-8.5" />
      <path d="M10 21v-5h4v5" />
    </>
  ),
  tarix: (
    <>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.100L3 9" />
      <path d="M3 3.500V9h5.5" />
      <path d="M12 7.500V12l3 2" />
    </>
  ),
  'chevron-chap': <path d="M15 5l-7 7 7 7" />,
  'chevron-ong': <path d="M9 5l7 7-7 7" />,
  tashqi: (
    <>
      <path d="M18 13.500V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5.5" />
      <path d="M15 3h6v6" />
      <path d="M10 14L21 3" />
    </>
  ),
  kalit: (
    <>
      <circle cx="7.5" cy="15.5" r="4.5" />
      <path d="M10.7 12.300L21 2" />
      <path d="M17 6l3 3" />
      <path d="M14 9l2.5 2.5" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5" />
      <path d="M12 7.5h.01" />
    </>
  ),
  telegram: (
    <>
      <path d="M21.5 3.5L2.5 11l5.5 2 2 6.5 3-4 5 3.5z" />
      <path d="M8 13l8-5.5-5.5 7.5" />
    </>
  ),
};

export function Ico({ name, className }: { name: StaffIconName; className?: string }) {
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
