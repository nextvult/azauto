/**
 * Qobiq ikonkalari (maket `_ikonkalar.html`: 24×24, chiziq 1.6, uchlari yumaloq). Faqat bezak —
 * har doim `aria-hidden`; ma'no yonidagi matnda yoki tugmaning `aria-label`ida.
 * Menyu punkti ikonkasi marshrut jadvalidagi `handle.nav.icon` nomidan (`router.tsx`).
 */
import type { ReactNode } from 'react';

const PATHS = {
  // Menyu punktlari (manba 3.1 tartibida; hali ulanmagan modullar uchun ham — modul ulanganda
  // `nav.icon` shu nomlardan biri bo'ladi).
  dashboard: (
    <>
      <rect x="3" y="3" width="7" height="9" rx="1.5" />
      <rect x="14" y="3" width="7" height="5" rx="1.5" />
      <rect x="14" y="12" width="7" height="9" rx="1.5" />
      <rect x="3" y="16" width="7" height="5" rx="1.5" />
    </>
  ),
  inbox: (
    <>
      <path d="M3 5.5A2.5 2.5 0 0 1 5.5 3h8A2.5 2.5 0 0 1 16 5.5v4a2.5 2.5 0 0 1-2.5 2.5H8l-3 2.5V12a2.5 2.5 0 0 1-2-2.5z" />
      <path d="M19 9h.5A1.5 1.5 0 0 1 21 10.5V19l-3-2.5h-5.5A2.5 2.5 0 0 1 10 14" />
    </>
  ),
  deals: (
    <>
      <rect x="3" y="3" width="5" height="18" rx="1.5" />
      <rect x="10" y="3" width="5" height="12" rx="1.5" />
      <rect x="17" y="3" width="4" height="8" rx="1.5" />
    </>
  ),
  unsorted: (
    <>
      <path d="M3 13h5l1.5 2.5h5L16 13h5" />
      <path d="M5.5 5.5h13L21 13v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5z" />
    </>
  ),
  orders: (
    <>
      <path d="M5 2.5v19l2.3-1.5 2.4 1.5 2.3-1.5 2.3 1.5 2.4-1.5 2.3 1.5v-19l-2.3 1.5-2.4-1.5-2.3 1.5-2.3-1.5-2.4 1.5z" />
      <path d="M9 9h6" />
      <path d="M9 13h6" />
    </>
  ),
  payments: (
    <>
      <path d="M19 7V5a1.5 1.5 0 0 0-1.5-1.5H5A2 2 0 0 0 3 5.5 2 2 0 0 0 5 7.5h14.5A1.5 1.5 0 0 1 21 9v10a1.5 1.5 0 0 1-1.5 1.5H5A2 2 0 0 1 3 18.5v-13" />
      <circle cx="16.5" cy="14" r="1" />
    </>
  ),
  catalog: (
    <>
      <path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z" />
      <path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3" />
      <path d="M9 7.5h6" />
    </>
  ),
  postCalc: (
    <>
      <path d="M12 3v3" />
      <path d="M5 6h14" />
      <path d="M5 6l-3 7a3.5 3.5 0 0 0 6 0z" />
      <path d="M19 6l-3 7a3.5 3.5 0 0 0 6 0z" />
      <path d="M8 21h8" />
      <path d="M12 6v15" />
    </>
  ),
  delivery: (
    <>
      <path d="M2 5.5A1.5 1.5 0 0 1 3.5 4H14v12H2z" />
      <path d="M14 8h4l4 4v4h-8" />
      <circle cx="6.5" cy="17.5" r="2" />
      <circle cx="17.5" cy="17.5" r="2" />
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
  clients: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20v-1a5.5 5.5 0 0 1 5.5-5.5h2A5.5 5.5 0 0 1 15.5 19v1" />
      <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8" />
      <path d="M18.5 14a5.5 5.5 0 0 1 3 5v1" />
    </>
  ),
  users: (
    <>
      <rect x="2.5" y="4" width="19" height="16" rx="2.5" />
      <circle cx="9" cy="10.5" r="2.2" />
      <path d="M5.5 16.5a3.5 3.5 0 0 1 7 0" />
      <path d="M15 9.5h3.5" />
      <path d="M15 13h3.5" />
    </>
  ),
  analytics: (
    <>
      <path d="M4 21V12" />
      <path d="M10 21V5" />
      <path d="M16 21v-7" />
      <path d="M22 21H2" />
      <path d="M20 21V9" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.5l1.6 2.6a7.5 7.5 0 0 1 2 .8l3-.6 1.9 3.3-2 2.3a7.5 7.5 0 0 1 0 2.2l2 2.3-1.9 3.3-3-.6a7.5 7.5 0 0 1-2 .8L12 21.5l-1.6-2.6a7.5 7.5 0 0 1-2-.8l-3 .6-1.9-3.3 2-2.3a7.5 7.5 0 0 1 0-2.2l-2-2.3 1.9-3.3 3 .6a7.5 7.5 0 0 1 2-.8z" />
    </>
  ),
  /** Noma'lum `nav.icon` — punkt bo'sh qolmasin. */
  dot: <circle cx="12" cy="12" r="3.5" />,

  // Qobiq tugmalari
  plus: <path d="M12 5v14M5 12h14" />,
  check: <path d="M4.5 12.5l5 5 10-11" />,
  warning: (
    <>
      <path d="M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9.5v4.5" />
      <path d="M12 17.5h.01" />
    </>
  ),
  menu: <path d="M3.5 6h17M3.5 12h17M3.5 18h17" />,
  close: <path d="M5.5 5.5l13 13M18.5 5.5l-13 13" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20.5 20.5L16 16" />
    </>
  ),
  collapse: <path d="M12 5l-7 7 7 7M19 5l-7 7 7 7" />,
  chevronDown: <path d="M5 9l7 7 7-7" />,
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />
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
  language: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M2.5 12h19" />
      <path d="M12 2.5c2.8 2.7 4.2 5.9 4.2 9.5s-1.4 6.8-4.2 9.5c-2.8-2.7-4.2-5.9-4.2-9.5S9.2 5.2 12 2.5z" />
    </>
  ),
  moon: <path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a6.5 6.5 0 0 0 11 11z" />,
  sound: (
    <>
      <path d="M11 5L6 9H2.5v6H6l5 4z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
      <path d="M18.8 5.2a9.5 9.5 0 0 1 0 13.6" />
    </>
  ),
  logout: (
    <>
      <path d="M9 21H5.5A2 2 0 0 1 3.5 19V5a2 2 0 0 1 2-2H9" />
      <path d="M16 17l5-5-5-5" />
      <path d="M21 12H9" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type ShellIconName = keyof typeof PATHS;

function isIconName(name: string | undefined): name is ShellIconName {
  return name !== undefined && Object.hasOwn(PATHS, name);
}

export function ShellIcon({
  name,
  className,
}: {
  /** Noma'lum nom — `dot` (menyu punkti bo'sh qolmasin). */
  name: string | undefined;
  className?: string;
}): ReactNode {
  return (
    <svg
      className={className ? `shell-icon ${className}` : 'shell-icon'}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      data-icon={isIconName(name) ? name : 'dot'}
    >
      {PATHS[isIconName(name) ? name : 'dot']}
    </svg>
  );
}
