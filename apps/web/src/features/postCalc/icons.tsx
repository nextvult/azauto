import type { ReactNode } from 'react';

/**
 * Pochta hisoblash ikonkalari (maket `_ikonkalar.html` dagi chiziqli 24×24 belgilar).
 * Faqat bezak: doim `aria-hidden`, ma'noni yonidagi matn yoki tugma nomi beradi.
 */
function Svg({ children }: { children: ReactNode }) {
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
      {children}
    </svg>
  );
}

export const IconPost = () => (
  <Svg>
    <path d="M12 3v3" />
    <path d="M5 6h14" />
    <path d="M5 6l-3 7a3.5 3.5 0 0 0 6 0z" />
    <path d="M19 6l-3 7a3.5 3.5 0 0 0 6 0z" />
    <path d="M8 21h8" />
    <path d="M12 6v15" />
  </Svg>
);
export const IconSettings = () => (
  <Svg>
    <circle cx="12" cy="12" r="3" />
    <path
      d="M12 2.5l1.6 2.6a7.5 7.5 0 0 1 2 .8l3-.6 1.9 3.3-2 2.3a7.5 7.5 0 0 1 0 2.2l2 2.3-1.9 3.3-3-.6a7.5 7.5 0 0 1-2 .8L12 21.5l-1.6-2.6a7.5 7.5 0 0 1-2-.8l-3 .6-1.9-3.3 2-2.3a7.5 7.5 0 0 1 0-2.2l-2-2.3 1.9-3.3 3 .6a7.5 7.5 0 0 1 2-.8z"
      strokeWidth="1.5"
    />
  </Svg>
);
export const IconBox = () => (
  <Svg>
    <path d="M21 8l-9-5-9 5v8l9 5 9-5z" />
    <path d="M3 8l9 5 9-5" />
    <path d="M12 13v8" />
  </Svg>
);
export const IconMinus = () => (
  <Svg>
    <path d="M5 12h14" />
  </Svg>
);
export const IconPlus = () => (
  <Svg>
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </Svg>
);
export const IconInfo = () => (
  <Svg>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5.5" />
    <path d="M12 7.5h.01" />
  </Svg>
);
export const IconMoney = () => (
  <Svg>
    <rect x="2" y="6" width="20" height="12" rx="2" />
    <circle cx="12" cy="12" r="2.5" />
    <path d="M6 12h.01" />
    <path d="M18 12h.01" />
  </Svg>
);
export const IconCopy = () => (
  <Svg>
    <rect x="8.5" y="8.5" width="12.5" height="12.5" rx="2.5" />
    <path d="M15.5 8.5V5.5A2.5 2.5 0 0 0 13 3H5.5A2.5 2.5 0 0 0 3 5.5V13a2.5 2.5 0 0 0 2.5 2.5h3" />
  </Svg>
);
export const IconCatalog = () => (
  <Svg>
    <path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H20v15H5.5A1.5 1.5 0 0 0 4 19.5z" />
    <path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H20v-3" />
    <path d="M9 7.5h6" />
  </Svg>
);
