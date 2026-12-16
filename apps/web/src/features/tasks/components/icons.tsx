import type { ReactNode } from 'react';

/**
 * Vazifalar ikonkalari (maket `_ikonkalar.html` dagi chiziqli 24×24 belgilar). Faqat bezak:
 * doim `aria-hidden`, ma'noni yonidagi matn yoki tugma nomi beradi.
 */
function Svg({ children }: { children: ReactNode }) {
  return (
    <svg
      className="tk-ico"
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

export const IconCheck = () => (
  <Svg>
    <path d="M4.5 12.5l5 5 10-11" />
  </Svg>
);

export const IconClock = () => (
  <Svg>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3.5 2" />
  </Svg>
);

export const IconPencil = () => (
  <Svg>
    <path d="M4 20h4L19 9l-4-4L4 16z" />
    <path d="M13.5 6.5l4 4" />
  </Svg>
);

export const IconRobot = () => (
  <Svg>
    <rect x="4" y="8" width="16" height="12" rx="3" />
    <path d="M12 8V4.5" />
    <circle cx="12" cy="3.5" r="1" />
    <circle cx="9" cy="13" r="1" fill="currentColor" />
    <circle cx="15" cy="13" r="1" fill="currentColor" />
    <path d="M9.5 17h5" />
  </Svg>
);

export const IconRepeat = () => (
  <Svg>
    <path d="M20.5 12a8.5 8.5 0 0 1-14.5 6" />
    <path d="M3.5 12A8.5 8.5 0 0 1 18 6" />
    <path d="M18.5 2.5v4h-4" />
    <path d="M5.5 21.5v-4h4" />
  </Svg>
);

export const IconWarning = () => (
  <Svg>
    <path d="M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
    <path d="M12 9.5V14" />
    <path d="M12 17.5h.01" />
  </Svg>
);

export const IconCalendar = () => (
  <Svg>
    <rect x="3" y="4.5" width="18" height="16.5" rx="2.5" />
    <path d="M3 10h18" />
    <path d="M8 2.5v4" />
    <path d="M16 2.5v4" />
  </Svg>
);

export const IconPlus = () => (
  <Svg>
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </Svg>
);

export const IconSearch = () => (
  <Svg>
    <circle cx="11" cy="11" r="7" />
    <path d="M20.5 20.5L16 16" />
  </Svg>
);

export const IconFilter = () => (
  <Svg>
    <path d="M3 5h18l-7 8.5V20l-4-2v-4.5z" />
  </Svg>
);

export const IconList = () => (
  <Svg>
    <path d="M3.5 6l1.5 1.5L8 4.5" />
    <path d="M3.5 12.5L5 14l3-3" />
    <path d="M3.5 19l1.5 1.5 3-3" />
    <path d="M12 6h9" />
    <path d="M12 12.5h9" />
    <path d="M12 19h9" />
  </Svg>
);

export const IconPhone = () => (
  <Svg>
    <path d="M5 4h3.5l1.8 4.5-2.3 1.5a11 11 0 0 0 5 5l1.5-2.3L19 14.5V18a2 2 0 0 1-2 2A13 13 0 0 1 3 6a2 2 0 0 1 2-2z" />
  </Svg>
);

export const IconMessage = () => (
  <Svg>
    <path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 20.5l1.5-5A8.5 8.5 0 1 1 21 11.5z" />
  </Svg>
);

export const IconInfo = () => (
  <Svg>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5.5" />
    <path d="M12 7.5h.01" />
  </Svg>
);
