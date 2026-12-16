import type { ReactNode } from 'react';

/**
 * Ikonkalar (maket `_ikonkalar.html` dagi chiziqli 24×24 belgilar). Faqat bezak: doim `aria-hidden`,
 * ma'noni yonidagi matn yoki tugma nomi beradi.
 */
const PATHS = {
  katalog: (
    <>
      <path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z" />
      <path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3" />
      <path d="M9 7.5h6" />
    </>
  ),
  baza: (
    <>
      <ellipse cx="12" cy="5.5" rx="8" ry="3" />
      <path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13" />
      <path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
    </>
  ),
  havola: (
    <>
      <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.5-3.5a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" />
      <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.5 3.5a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </>
  ),
  qidiruv: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20.5 20.5L16 16" />
    </>
  ),
  robot: (
    <>
      <rect x="4" y="8" width="16" height="12" rx="3" />
      <path d="M12 8V4.5" />
      <circle cx="12" cy="3.5" r="1" />
      <circle cx="9" cy="13" r="1" fill="currentColor" />
      <circle cx="15" cy="13" r="1" fill="currentColor" />
      <path d="M9.5 17h5" />
      <path d="M2 13v2" />
      <path d="M22 13v2" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5" />
      <path d="M12 7.5h.01" />
    </>
  ),
  tahrir: (
    <>
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4.5 1.2L3.7 15.7z" />
      <path d="M14.5 5.5l3 3" />
    </>
  ),
  quti: (
    <>
      <path d="M21 8l-9-5-9 5v8l9 5 9-5z" />
      <path d="M3 8l9 5 9-5" />
      <path d="M12 13v8" />
    </>
  ),
  nusxa: (
    <>
      <rect x="8.5" y="8.5" width="12.5" height="12.5" rx="2.5" />
      <path d="M15.5 8.5V5.5A2.5 2.5 0 0 0 13 3H5.5A2.5 2.5 0 0 0 3 5.5V13a2.5 2.5 0 0 0 2.5 2.5h3" />
    </>
  ),
  kengaytirish: (
    <>
      <path d="M3 9V4.5A1.5 1.5 0 0 1 4.5 3H9" />
      <path d="M15 3h4.5A1.5 1.5 0 0 1 21 4.5V9" />
      <path d="M21 15v4.5a1.5 1.5 0 0 1-1.5 1.5H15" />
      <path d="M9 21H4.5A1.5 1.5 0 0 1 3 19.5V15" />
    </>
  ),
  mashina: (
    <>
      <path d="M5 16H3.5a1 1 0 0 1-1-1v-3.5a2 2 0 0 1 1.5-1.9L6 9l2-4.5a1 1 0 0 1 .9-.5h6.2a1 1 0 0 1 .9.5L18 9l2 .6a2 2 0 0 1 1.5 1.9V15a1 1 0 0 1-1 1H19" />
      <circle cx="7.5" cy="16.5" r="2" />
      <circle cx="16.5" cy="16.5" r="2" />
      <path d="M9.5 16h5" />
      <path d="M6 9h12" />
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
  yuborish: (
    <>
      <path d="M21.5 2.5L10.5 13.5" />
      <path d="M21.5 2.5l-7 19-4-8-8-4z" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IcoName = keyof typeof PATHS;

export function Ico({ name, className }: { name: IcoName; className?: string }) {
  return (
    <svg
      className={className ? `ct-ico ${className}` : 'ct-ico'}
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
