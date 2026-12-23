import type { ReactNode } from 'react';

/**
 * Buyurtmalar ikonkalari (maket `_ikonkalar.html` dagi chiziqli 24×24 belgilar). Faqat bezak:
 * doim `aria-hidden`, ma'noni yonidagi matn yoki tugma nomi beradi.
 */
function Svg({ children }: { children: ReactNode }) {
  return (
    <svg
      className="or-ico"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

export const IconReceipt = () => (
  <Svg>
    <path d="M5 2.5v19l2.3-1.5 2.4 1.5 2.3-1.5 2.3 1.5 2.4-1.5 2.3 1.5v-19l-2.3 1.5-2.4-1.5-2.3 1.5-2.3-1.5-2.4 1.5z" />
    <path d="M9 9h6" />
    <path d="M9 13h6" />
  </Svg>
);

export const IconBoard = () => (
  <Svg>
    <rect x="3" y="3" width="5" height="18" rx="1.5" />
    <rect x="10" y="3" width="5" height="12" rx="1.5" />
    <rect x="17" y="3" width="4" height="8" rx="1.5" />
  </Svg>
);

export const IconFilter = () => (
  <Svg>
    <path d="M3 5h18l-7 8.5V20l-4-2v-4.5z" />
  </Svg>
);

export const IconPlus = () => (
  <Svg>
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </Svg>
);

export const IconClose = () => (
  <Svg>
    <path d="M5.5 5.5l13 13" />
    <path d="M18.5 5.5l-13 13" />
  </Svg>
);

export const IconCheck = () => (
  <Svg>
    <path d="M4.5 12.5l5 5 10-11" />
  </Svg>
);

export const IconUsers = () => (
  <Svg>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20v-1a5.5 5.5 0 0 1 5.5-5.5h2A5.5 5.5 0 0 1 15.5 19v1" />
    <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8" />
    <path d="M18.5 14a5.5 5.5 0 0 1 3 5v1" />
  </Svg>
);

export const IconBox = () => (
  <Svg>
    <path d="M21 8l-9-5-9 5v8l9 5 9-5z" />
    <path d="M3 8l9 5 9-5" />
    <path d="M12 13v8" />
  </Svg>
);

export const IconCash = () => (
  <Svg>
    <rect x="2" y="6" width="20" height="12" rx="2" />
    <circle cx="12" cy="12" r="2.5" />
    <path d="M6 12h.01" />
    <path d="M18 12h.01" />
  </Svg>
);

export const IconCard = () => (
  <Svg>
    <rect x="2" y="5" width="20" height="14" rx="2.5" />
    <path d="M2 10h20" />
    <path d="M6 15h4" />
  </Svg>
);

export const IconLink = () => (
  <Svg>
    <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.5-3.5a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" />
    <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.5 3.5a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
  </Svg>
);

export const IconTruck = () => (
  <Svg>
    <path d="M2 5.5A1.5 1.5 0 0 1 3.5 4H14v12H2z" />
    <path d="M14 8h4l4 4v4h-8" />
    <circle cx="6.5" cy="17.5" r="2" />
    <circle cx="17.5" cy="17.5" r="2" />
  </Svg>
);

export const IconWarning = () => (
  <Svg>
    <path d="M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
    <path d="M12 9.5v4.5" />
    <path d="M12 17.5h.01" />
  </Svg>
);

export const IconCopy = () => (
  <Svg>
    <rect x="8.5" y="8.5" width="12.5" height="12.5" rx="2.5" />
    <path d="M15.5 8.5V5.5A2.5 2.5 0 0 0 13 3H5.5A2.5 2.5 0 0 0 3 5.5V13a2.5 2.5 0 0 0 2.5 2.5h3" />
  </Svg>
);

export const IconChat = () => (
  <Svg>
    <path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 20.5l1.5-5A8.5 8.5 0 1 1 21 11.5z" />
  </Svg>
);

export const IconLock = () => (
  <Svg>
    <rect x="4" y="10.5" width="16" height="10.5" rx="2.5" />
    <path d="M7.5 10.5V7a4.5 4.5 0 0 1 9 0v3.5" />
    <path d="M12 15v2" />
  </Svg>
);

export const IconRefresh = () => (
  <Svg>
    <path d="M20.5 12a8.5 8.5 0 0 1-14.5 6" />
    <path d="M3.5 12A8.5 8.5 0 0 1 18 6" />
    <path d="M18.5 2.5V6.5H14.5" />
    <path d="M5.5 21.5V17.5H9.5" />
  </Svg>
);

export const IconPhone = () => (
  <Svg>
    <path d="M5 4h3.5l1.8 4.5-2.3 1.5a11 11 0 0 0 5 5l1.5-2.3L19 14.5V18a2 2 0 0 1-2 2A13 13 0 0 1 3 6a2 2 0 0 1 2-2z" />
  </Svg>
);

export const IconInstagram = () => (
  <Svg>
    <rect x="3" y="3" width="18" height="18" rx="5.5" />
    <circle cx="12" cy="12" r="4" />
    <path d="M17.5 6.5h.01" strokeWidth="2.2" />
  </Svg>
);

export const IconTelegram = () => (
  <Svg>
    <path d="M21.5 3.5L2.5 11l5.5 2 2 6.5 3-4 5 3.5z" />
    <path d="M8 13l8-5.5-5.5 7.5" />
  </Svg>
);

export const IconUser = () => (
  <Svg>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />
  </Svg>
);

export const IconCar = () => (
  <Svg>
    <path d="M5 16H3.5a1 1 0 0 1-1-1v-3.5a2 2 0 0 1 1.5-1.9L6 9l2-4.5a1 1 0 0 1 .9-.5h6.2a1 1 0 0 1 .9.5L18 9l2 .6a2 2 0 0 1 1.5 1.9V15a1 1 0 0 1-1 1H19" />
    <circle cx="7.5" cy="16.5" r="2" />
    <circle cx="16.5" cy="16.5" r="2" />
    <path d="M9.5 16h5" />
    <path d="M6 9h12" />
  </Svg>
);

export const IconChevronLeft = () => (
  <Svg>
    <path d="M15 5l-7 7 7 7" />
  </Svg>
);

export const IconChevronRight = () => (
  <Svg>
    <path d="M9 5l7 7-7 7" />
  </Svg>
);

export const IconSearch = () => (
  <Svg>
    <circle cx="11" cy="11" r="7" />
    <path d="M20.5 20.5L16 16" />
  </Svg>
);

export const IconInfo = () => (
  <Svg>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5.5" />
    <path d="M12 7.5h.01" />
  </Svg>
);

export const IconMinus = () => (
  <Svg>
    <path d="M5 12h14" />
  </Svg>
);

export const IconTrash = () => (
  <Svg>
    <path d="M3 6h18" />
    <path d="M8 6V4a1.5 1.5 0 0 1 1.5-1.5h5A1.5 1.5 0 0 1 16 4v2" />
    <path d="M5.5 6l1 14a1.5 1.5 0 0 0 1.5 1.5h8a1.5 1.5 0 0 0 1.5-1.5l1-14" />
    <path d="M10 11v6" />
    <path d="M14 11v6" />
  </Svg>
);

export const IconPencil = () => (
  <Svg>
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4.5 1.2L3.7 15.7z" />
    <path d="M14.5 5.5l3 3" />
  </Svg>
);

export const IconBolt = () => (
  <Svg>
    <path d="M13 2L4 14h7l-1 8 9-12h-7z" />
  </Svg>
);

export const IconWallet = () => (
  <Svg>
    <path d="M19 7V5a1.5 1.5 0 0 0-1.5-1.5H5A2 2 0 0 0 3 5.5v0A2 2 0 0 0 5 7.5h14.5A1.5 1.5 0 0 1 21 9v10a1.5 1.5 0 0 1-1.5 1.5H5A2 2 0 0 1 3 18.5v-13" />
    <circle cx="16.5" cy="14" r="1" fill="currentColor" />
  </Svg>
);

export const IconSend = () => (
  <Svg>
    <path d="M21.5 2.5L10.5 13.5" />
    <path d="M21.5 2.5l-7 19-4-8-8-4z" />
  </Svg>
);

export const IconShop = () => (
  <Svg>
    <path d="M3 9.5L4.5 4h15L21 9.5" />
    <path d="M3 9.5a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" />
    <path d="M4.5 12.5V21h15v-8.5" />
    <path d="M10 21v-5h4v5" />
  </Svg>
);

export const IconWarehouse = () => (
  <Svg>
    <path d="M2.5 9.5L12 3l9.5 6.5V21h-19z" />
    <path d="M7 21v-8h10v8" />
    <path d="M7 16.5h10" />
  </Svg>
);

export const IconFile = () => (
  <Svg>
    <path d="M14 2.5H6.5A2 2 0 0 0 4.5 4.5v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8z" />
    <path d="M14 2.5V8h5.5" />
    <path d="M8.5 13h7" />
    <path d="M8.5 17h5" />
  </Svg>
);

export const IconUserPlus = () => (
  <Svg>
    <circle cx="9.5" cy="8" r="4" />
    <path d="M2.5 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1" />
    <path d="M19 8v6" />
    <path d="M16 11h6" />
  </Svg>
);

export const IconPin = () => (
  <Svg>
    <path d="M12 22s7.5-6.5 7.5-12.5a7.5 7.5 0 0 0-15 0C4.5 15.5 12 22 12 22z" />
    <circle cx="12" cy="9.5" r="2.8" />
  </Svg>
);
