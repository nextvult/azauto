import type { ReactNode } from 'react';

/**
 * Ikonkalar (maket `_ikonkalar.html` dagi chiziqli 24×24 belgilar). Faqat bezak: doim `aria-hidden`,
 * ma'noni yonidagi matn yoki tugma nomi beradi.
 */
const PATHS = {
  quti: (
    <>
      <path d="M21 8l-9-5-9 5v8l9 5 9-5z" />
      <path d="M3 8l9 5 9-5" />
      <path d="M12 13v8" />
    </>
  ),
  'yuklab-olish': (
    <>
      <path d="M12 3v12" />
      <path d="M7 10.5l5 5 5-5" />
      <path d="M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V17" />
    </>
  ),
  yuklash: (
    <>
      <path d="M12 15V3" />
      <path d="M7 7.5l5-5 5 5" />
      <path d="M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V17" />
    </>
  ),
  ogohlantirish: (
    <>
      <path d="M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9.5v4.5" />
      <path d="M12 17.5h.01" />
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
  yangilash: (
    <>
      <path d="M20.5 12a8.5 8.5 0 0 1-14.5 6" />
      <path d="M3.5 12A8.5 8.5 0 0 1 18 6" />
      <path d="M18.5 2.5V6.5H14.5" />
      <path d="M5.5 21.5V17.5H9.5" />
    </>
  ),
  filter: (
    <>
      <path d="M3 5h18l-7 8.5V20l-4-2v-4.5z" />
    </>
  ),
  qidiruv: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="M20.5 20.5L16 16" />
    </>
  ),
  havola: (
    <>
      <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.5-3.5a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" />
      <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.5 3.5a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
    </>
  ),
  rasm: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2.5" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <path d="M21 15.5l-5-5L5 21" />
    </>
  ),
  ombor: (
    <>
      <path d="M2.5 9.5L12 3l9.5 6.5V21h-19z" />
      <path d="M7 21v-8h10v8" />
      <path d="M7 16.5h10" />
    </>
  ),
  tarix: (
    <>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.100L3 9" />
      <path d="M3 3.5V9h5.5" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  qulf: (
    <>
      <rect x="4" y="10.5" width="16" height="10.5" rx="2.5" />
      <path d="M7.5 10.5V7a4.5 4.5 0 0 1 9 0v3.5" />
      <path d="M12 15v2" />
    </>
  ),
  fayl: (
    <>
      <path d="M14 2.5H6.5A2 2 0 0 0 4.5 4.5v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8z" />
      <path d="M14 2.5V8h5.5" />
      <path d="M8.5 13h7" />
      <path d="M8.5 17h5" />
    </>
  ),
  ong: (
    <>
      <path d="M4 12h16" />
      <path d="M14 6l6 6-6 6" />
    </>
  ),
  katalog: (
    <>
      <path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z" />
      <path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3" />
      <path d="M9 7.5h6" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IcoName = keyof typeof PATHS;

export function Ico({ name, className }: { name: IcoName; className?: string }) {
  return (
    <svg
      className={className ? `pd-ico ${className}` : 'pd-ico'}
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
