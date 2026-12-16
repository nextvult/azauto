/**
 * Maket ikonkalari (`maket/qismlar/_ikonkalar.html`): 24×24, chiziq 1.6, uchlari yumaloq.
 * Faqat bezak — `aria-hidden`; ma'no yonidagi matnda yoki tugmaning `aria-label`ida.
 */
import type { ReactNode } from 'react';

export type PayrollIconName =
  | 'xodimlar'
  | 'pul'
  | 'soat'
  | 'foydalanuvchi'
  | 'chevron-chap'
  | 'chevron-ong'
  | 'karta'
  | 'foiz'
  | 'trend-past'
  | 'yuklab-olish'
  | 'tahrir'
  | 'plus'
  | 'qulf'
  | 'arxiv'
  | 'filter'
  | 'kalendar'
  | 'check'
  | 'x'
  | 'oy'
  | 'wifi'
  | 'joy'
  | 'telegram'
  | 'info'
  | 'koz'
  | 'chat'
  | 'vazifa'
  | 'ogohlantirish';

const PATHS: Record<PayrollIconName, ReactNode> = {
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
  soat: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  foydalanuvchi: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />
    </>
  ),
  'chevron-chap': <path d="M15 5l-7 7 7 7" />,
  'chevron-ong': <path d="M9 5l7 7-7 7" />,
  karta: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="2.5" />
      <path d="M2 10h20" />
      <path d="M6 15h4" />
    </>
  ),
  foiz: (
    <>
      <path d="M19 5L5 19" />
      <circle cx="7" cy="7" r="2.5" />
      <circle cx="17" cy="17" r="2.5" />
    </>
  ),
  'trend-past': (
    <>
      <path d="M2.5 7l6.5 6.5 4-4 8 8" />
      <path d="M15 17.5h6.5V11" />
    </>
  ),
  'yuklab-olish': (
    <>
      <path d="M12 3v12" />
      <path d="M7 10.5l5 5 5-5" />
      <path d="M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V17" />
    </>
  ),
  tahrir: (
    <>
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4.5 1.2L3.7 15.7z" />
      <path d="M14.5 5.5l3 3" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  qulf: (
    <>
      <rect x="4" y="10.5" width="16" height="10.5" rx="2.5" />
      <path d="M7.5 10.500V7a4.5 4.5 0 0 1 9 0v3.5" />
      <path d="M12 15v2" />
    </>
  ),
  arxiv: (
    <>
      <rect x="2.5" y="3.5" width="19" height="5" rx="1.5" />
      <path d="M4.5 8.500V19a1.5 1.5 0 0 0 1.5 1.500h12a1.5 1.5 0 0 0 1.5-1.500V8.5" />
      <path d="M10 12.500h4" />
    </>
  ),
  filter: <path d="M3 5h18l-7 8.5V20l-4-2v-4.5z" />,
  kalendar: (
    <>
      <rect x="3" y="4.5" width="18" height="16.5" rx="2.5" />
      <path d="M3 10h18" />
      <path d="M8 2.5v4" />
      <path d="M16 2.5v4" />
    </>
  ),
  check: <path d="M4.5 12.5l5 5 10-11" />,
  x: (
    <>
      <path d="M5.5 5.5l13 13" />
      <path d="M18.5 5.5l-13 13" />
    </>
  ),
  oy: <path d="M20.5 14.500A8.5 8.5 0 1 1 9.5 3.500a6.5 6.5 0 0 0 11 11z" />,
  wifi: (
    <>
      <path d="M2 8.800a15 15 0 0 1 20 0" />
      <path d="M5 12.500a10.5 10.5 0 0 1 14 0" />
      <path d="M8.5 16a5.5 5.5 0 0 1 7 0" />
      <path d="M12 20h.01" strokeWidth="2.2" />
    </>
  ),
  joy: (
    <>
      <path d="M12 22s7.5-6.5 7.5-12.5a7.5 7.5 0 0 0-15 0C4.5 15.5 12 22 12 22z" />
      <circle cx="12" cy="9.5" r="2.8" />
    </>
  ),
  telegram: (
    <>
      <path d="M21.5 3.5L2.5 11l5.5 2 2 6.5 3-4 5 3.5z" />
      <path d="M8 13l8-5.5-5.5 7.5" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5" />
      <path d="M12 7.5h.01" />
    </>
  ),
  koz: (
    <>
      <path d="M1.5 12S5.5 4.5 12 4.5 22.5 12 22.5 12 18.5 19.5 12 19.5 1.5 12 1.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  chat: <path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 20.5l1.5-5A8.5 8.5 0 1 1 21 11.5z" />,
  vazifa: (
    <>
      <path d="M3.5 6l1.5 1.5L8 4.5" />
      <path d="M3.5 12.5L5 14l3-3" />
      <path d="M3.5 19l1.5 1.5 3-3" />
      <path d="M12 6h9" />
      <path d="M12 12.5h9" />
      <path d="M12 19h9" />
    </>
  ),
  ogohlantirish: (
    <>
      <path d="M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9.5v4.5" />
      <path d="M12 17.5h.01" />
    </>
  ),
};

export function Ico({ name, className }: { name: PayrollIconName; className?: string }) {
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
