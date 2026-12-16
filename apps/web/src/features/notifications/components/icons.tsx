import type { ReactNode } from 'react';

/**
 * Bildirishnoma ikonkalari (maket `_ikonkalar.html`, chiziqli 24×24). Faqat bezak: doim
 * `aria-hidden`, ma'noni tugma nomi yoki qator matni beradi.
 */
function Svg({ children }: { children: ReactNode }) {
  return (
    <svg
      className="nt-ico"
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

export const IconBell = () => (
  <Svg>
    <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z" />
    <path d="M10 20a2.2 2.2 0 0 0 4 0" />
  </Svg>
);

export const IconCheckDouble = () => (
  <Svg>
    <path d="M1.5 12.5l5 5L16 7" />
    <path d="M12 16.5l1 1L22.5 7" />
  </Svg>
);

const IconChat = () => (
  <Svg>
    <path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 20.5l1.5-5A8.5 8.5 0 1 1 21 11.5z" />
  </Svg>
);

const IconPhoneMissed = () => (
  <Svg>
    <path d="M5 4h3.5l1.8 4.5-2.3 1.5a11 11 0 0 0 5 5l1.5-2.3L19 14.5V18a2 2 0 0 1-2 2A13 13 0 0 1 3 6a2 2 0 0 1 2-2z" />
    <path d="M15.5 3.5l5 5" />
    <path d="M20.5 3.5l-5 5" />
  </Svg>
);

const IconFile = () => (
  <Svg>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5" />
    <path d="M9 13h6" />
    <path d="M9 17h4" />
  </Svg>
);

const IconClock = () => (
  <Svg>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3.5 2" />
  </Svg>
);

const IconUserPlus = () => (
  <Svg>
    <circle cx="9.5" cy="8" r="4" />
    <path d="M2.5 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1" />
    <path d="M19 8v6" />
    <path d="M16 11h6" />
  </Svg>
);

const IconUsers = () => (
  <Svg>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20v-.5A5.5 5.5 0 0 1 8 14h2a5.5 5.5 0 0 1 5.5 5.5v.5" />
    <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8" />
    <path d="M18.5 14a5.5 5.5 0 0 1 3 5v1" />
  </Svg>
);

const IconAt = () => (
  <Svg>
    <circle cx="12" cy="12" r="4" />
    <path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8" />
  </Svg>
);

const IconWarning = () => (
  <Svg>
    <path d="M10.3 3.9L2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
    <path d="M12 9.5V14" />
    <path d="M12 17.5h.01" />
  </Svg>
);

const IconFlag = () => (
  <Svg>
    <path d="M5 21V4" />
    <path d="M5 4h11l-2 4 2 4H5" />
  </Svg>
);

const IconBox = () => (
  <Svg>
    <path d="M21 8l-9-5-9 5v8l9 5 9-5z" />
    <path d="M3 8l9 5 9-5" />
    <path d="M12 13v8" />
  </Svg>
);

type TypeIcon = { Icon: () => ReactNode; tone?: 'danger' };

/** Tur → belgi (maket rang qoidasi: faqat muammo turlari qizil, qolgani neytral). */
const TYPE_ICON: Record<string, TypeIcon> = {
  NEW_MESSAGE: { Icon: IconChat },
  MENTION: { Icon: IconAt },
  MISSED_CALL: { Icon: IconPhoneMissed },
  FORM_SUBMITTED: { Icon: IconFile },
  NO_REPLY: { Icon: IconClock },
  NEW_DEAL: { Icon: IconUserPlus },
  DEAL_ASSIGNED: { Icon: IconUserPlus },
  STAFF_INTERVENED: { Icon: IconUsers },
  MESSAGE_FAILED: { Icon: IconWarning, tone: 'danger' },
  COMPLAINT: { Icon: IconFlag, tone: 'danger' },
  PRODUCT_REQUEST: { Icon: IconBox },
  AUTOMATION_RULE_FAILING: { Icon: IconWarning, tone: 'danger' },
  MONITOR_ALERT: { Icon: IconWarning, tone: 'danger' },
  DELIVERY_DELIVERED: { Icon: IconBox },
  DELIVERY_DELIVERED_SHORT: { Icon: IconBox },
  DELIVERY_RETURNED: { Icon: IconBox, tone: 'danger' },
  SHOP_ORDER_CREATED: { Icon: IconBox },
  SHOP_ORDER_CANCELLED: { Icon: IconBox, tone: 'danger' },
};

export function NotificationTypeIcon({ type }: { type: string }): ReactNode {
  const { Icon, tone } = TYPE_ICON[type] ?? { Icon: IconBell };
  return (
    <span className="notif-row__icon" data-tone={tone} aria-hidden="true">
      <Icon />
    </span>
  );
}
