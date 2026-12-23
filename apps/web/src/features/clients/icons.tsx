import type { ReactNode } from 'react';
import './icons.css';

// Mijozlar sahifalari ikonkalari — tasdiqlangan maket sprite'idan (maket/qismlar/_ikonkalar.html,
// 24×24, chiziq 1.6). `ui/` da umumiy `Icon` paydo bo'lguncha shu yerda; doim `aria-hidden`.
const PATHS = {
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20v-1a5.5 5.5 0 0 1 5.5-5.5h2A5.5 5.5 0 0 1 15.5 19v1" />
      <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8" />
      <path d="M18.5 14a5.5 5.5 0 0 1 3 5v1" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />
    </>
  ),
  userPlus: (
    <>
      <circle cx="9.5" cy="8" r="4" />
      <path d="M2.5 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1" />
      <path d="M19 8v6" />
      <path d="M16 11h6" />
    </>
  ),
  cart: (
    <>
      <circle cx="9" cy="20" r="1.5" />
      <circle cx="18" cy="20" r="1.5" />
      <path d="M2 3h3l2.7 12.5a1.5 1.5 0 0 0 1.5 1.2h8.5a1.5 1.5 0 0 0 1.5-1.2L21 8H6" />
    </>
  ),
  download: (
    <>
      <path d="M12 3v12" />
      <path d="M7 10.5l5 5 5-5" />
      <path d="M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V17" />
    </>
  ),
  filter: <path d="M3 5h18l-7 8.5V20l-4-2v-4.5z" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20.5 20.5L16 16" />
    </>
  ),
  star: <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z" />,
  phone: (
    <path d="M5 4h3.5l1.8 4.5-2.3 1.5a11 11 0 0 0 5 5l1.5-2.3L19 14.5V18a2 2 0 0 1-2 2A13 13 0 0 1 3 6a2 2 0 0 1 2-2z" />
  ),
  close: (
    <>
      <path d="M5.5 5.5l13 13" />
      <path d="M18.5 5.5l-13 13" />
    </>
  ),
  link: (
    <>
      <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.5-3.5a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" />
      <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.5 3.5a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5" />
      <path d="M12 7.5h.01" />
    </>
  ),
  tag: (
    <>
      <path d="M3 3h8.6a2 2 0 0 1 1.4.6l8 8a2 2 0 0 1 0 2.8l-6.6 6.6a2 2 0 0 1-2.8 0l-8-8A2 2 0 0 1 3 11.6z" />
      <circle cx="7.5" cy="7.5" r="1.2" />
    </>
  ),
  deal: (
    <>
      <rect x="3" y="3" width="5" height="18" rx="1.5" />
      <rect x="10" y="3" width="5" height="12" rx="1.5" />
      <rect x="17" y="3" width="4" height="8" rx="1.5" />
    </>
  ),
  car: (
    <>
      <path d="M5 16H3.5a1 1 0 0 1-1-1v-3.5a2 2 0 0 1 1.5-1.9L6 9l2-4.5a1 1 0 0 1 .9-.5h6.2a1 1 0 0 1 .9.5L18 9l2 .6a2 2 0 0 1 1.5 1.9V15a1 1 0 0 1-1 1H19" />
      <circle cx="7.5" cy="16.5" r="2" />
      <circle cx="16.5" cy="16.5" r="2" />
      <path d="M9.5 16h5" />
      <path d="M6 9h12" />
    </>
  ),
  shop: (
    <>
      <path d="M3 9.5L4.5 4h15L21 9.5" />
      <path d="M3 9.5a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" />
      <path d="M4.5 12.5V21h15v-8.5" />
      <path d="M10 21v-5h4v5" />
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
  pin: (
    <>
      <path d="M12 22s7.5-6.5 7.5-12.5a7.5 7.5 0 0 0-15 0C4.5 15.5 12 22 12 22z" />
      <circle cx="12" cy="9.5" r="2.8" />
    </>
  ),
  warning: (
    <>
      <path d="M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9.5v4.5" />
      <path d="M12 17.5h.01" />
    </>
  ),
  history: (
    <>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3 9" />
      <path d="M3 3.5V9h5.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  chevronLeft: <path d="M15 5l-7 7 7 7" />,
  chevronDown: <path d="M5 9l7 7 7-7" />,
  catalog: (
    <>
      <path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z" />
      <path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3" />
      <path d="M9 7.5h6" />
    </>
  ),
  more: (
    <>
      <circle cx="5.5" cy="12" r="1.2" />
      <circle cx="12" cy="12" r="1.2" />
      <circle cx="18.5" cy="12" r="1.2" />
    </>
  ),
  check: <path d="M4.5 12.5l5 5 10-11" />,
  chat: <path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 20.5l1.5-5A8.5 8.5 0 1 1 21 11.5z" />,
  file: (
    <>
      <path d="M14 2.5H6.5A2 2 0 0 0 4.5 4.5v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8z" />
      <path d="M14 2.5V8h5.5" />
      <path d="M8.5 13h7" />
      <path d="M8.5 17h5" />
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
      <path d="M12 2.5c-5.2 0-9.5 3.9-9.5 8.8 0 2.7 1.3 5 3.3 6.6V21.5l3.2-1.8c.9.2 1.9.4 3 .4 5.2 0 9.5-3.9 9.5-8.8S17.2 2.5 12 2.5z" />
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
} satisfies Record<string, ReactNode>;

export type ClientsIconName = keyof typeof PATHS;

/** Bezak ikonka: ma'nosi yonidagi matnda yoki tugmaning `aria-label` ida. */
export function ClientsIcon({
  name,
  size = 'md',
  className,
}: {
  name: ClientsIconName;
  /** xs 12 · sm 14 · md 16 · lg 21 px. */
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}) {
  return (
    <svg
      className={className ? `clients-icon ${className}` : 'clients-icon'}
      data-size={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
