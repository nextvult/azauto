import type { ReactNode } from 'react';

/** To'lovlar ikonkalari (maket `_ikonkalar.html`, chiziqli 24×24). Faqat bezak: `aria-hidden`. */
function Svg({ children }: { children: ReactNode }) {
  return (
    <svg className="ui-icon pay-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

export const IconPayment = () => (
  <Svg>
    <path d="M19 7V5a1.5 1.5 0 0 0-1.5-1.5H5A2 2 0 0 0 3 5.5v0A2 2 0 0 0 5 7.5h14.5A1.5 1.5 0 0 1 21 9v10a1.5 1.5 0 0 1-1.5 1.5H5A2 2 0 0 1 3 18.5v-13" />
    <circle cx="16.5" cy="14" r="1" fill="currentColor" />
  </Svg>
);
export const IconSearch = () => (
  <Svg>
    <circle cx="11" cy="11" r="7" />
    <path d="M20.5 20.5L16 16" />
  </Svg>
);
export const IconReceipt = () => (
  <Svg>
    <path d="M5 2.5v19l2.3-1.5 2.4 1.5 2.3-1.5 2.3 1.5 2.4-1.5 2.3 1.5v-19l-2.3 1.5-2.4-1.5-2.3 1.5-2.3-1.5-2.4 1.5z" />
    <path d="M9 9h6" />
    <path d="M9 13h6" />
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
export const IconClock = () => (
  <Svg>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3.5 2" />
  </Svg>
);
export const IconWarning = () => (
  <Svg>
    <path d="M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
    <path d="M12 9.5v4.5" />
    <path d="M12 17.5h.01" />
  </Svg>
);
export const IconInfo = () => (
  <Svg>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5.5" />
    <path d="M12 7.5h.01" />
  </Svg>
);
export const IconFilter = () => (
  <Svg>
    <path d="M3 5h18l-7 8.5V20l-4-2v-4.5z" />
  </Svg>
);
export const IconCheck = () => (
  <Svg>
    <path d="M4.5 12.5l5 5 10-11" />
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
    <path d="M2 13v2" />
    <path d="M22 13v2" />
  </Svg>
);
export const IconLink = () => (
  <Svg>
    <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.5-3.5a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" />
    <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.5 3.5a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
  </Svg>
);
export const IconChat = () => (
  <Svg>
    <path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 20.5l1.5-5A8.5 8.5 0 1 1 21 11.5z" />
  </Svg>
);

/** Chek rasmi o'rnidagi chizma (maket `.chek-svg`): haqiqiy rasm API bilan keladi. */
export const ReceiptThumb = () => (
  <svg className="pay-receipt-svg" viewBox="0 0 60 80" aria-hidden="true" focusable="false">
    <rect className="pay-c-bg" x="2" y="2" width="56" height="76" rx="4" />
    <rect className="pay-c-head" x="8" y="8" width="18" height="5" rx="2" />
    <rect className="pay-c-line" x="8" y="20" width="30" height="3" rx="1.5" />
    <rect className="pay-c-sum" x="8" y="28" width="38" height="7" rx="2" />
    <rect className="pay-c-line" x="8" y="42" width="44" height="3" rx="1.5" />
    <rect className="pay-c-line" x="8" y="49" width="36" height="3" rx="1.5" />
    <rect className="pay-c-line" x="8" y="56" width="40" height="3" rx="1.5" />
    <circle className="pay-c-stamp" cx="46" cy="68" r="5" />
  </svg>
);
