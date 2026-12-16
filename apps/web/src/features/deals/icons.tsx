import type { ReactNode, SVGProps } from 'react';

// Savdo sahifalari ikonkalari (maketdagi chiziqli to'plamdan, inline SVG). Hammasi bezak:
// `aria-hidden`, ma'no yonidagi matn yoki tugma nomida. Rang — `currentColor`.

type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'>;

function Svg({ children, className, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className ? `deal-ico ${className}` : 'deal-ico'}
      {...rest}
    >
      {children}
    </svg>
  );
}

export const DotsIcon = (p: IconProps) => (
  <Svg {...p}>
    {/* Bitta path (uch nuqta): doskada har kartochkada chiziladi — DOM ixcham bo'lsin. */}
    <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth={2.4} />
  </Svg>
);

export const SearchIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="M20.5 20.5L16 16" />
  </Svg>
);

export const FilterIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 5h18l-7 8.5V20l-4-2v-4.5z" />
  </Svg>
);

export const ChevronRightIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 5l7 7-7 7" />
  </Svg>
);

export const BoardIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="3" width="5" height="18" rx="1.5" />
    <rect x="10" y="3" width="5" height="12" rx="1.5" />
    <rect x="17" y="3" width="4" height="8" rx="1.5" />
  </Svg>
);

/** Maket `i-yuklab-olish` — «Yangi kelganlar» belgisi. */
export const IncomingIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3v12" />
    <path d="M7 10.5l5 5 5-5" />
    <path d="M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V17" />
  </Svg>
);

export const ExpandIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 9V4.5A1.5 1.5 0 0 1 4.5 3H9" />
    <path d="M15 3h4.5A1.5 1.5 0 0 1 21 4.5V9" />
    <path d="M21 15v4.5a1.5 1.5 0 0 1-1.5 1.5H15" />
    <path d="M9 21H4.5A1.5 1.5 0 0 1 3 19.5V15" />
  </Svg>
);

export const CheckIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4.5 12.5l5 5 10-11" />
  </Svg>
);

export const XIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5.5 5.5l13 13" />
    <path d="M18.5 5.5l-13 13" />
  </Svg>
);

export const ShieldIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 2.5l8 3v6c0 5-3.4 8.5-8 10-4.6-1.5-8-5-8-10v-6z" />
    <path d="M8.5 12l2.5 2.5 4.5-5" />
  </Svg>
);

export const MoneyIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="2" y="6" width="20" height="12" rx="2" />
    <circle cx="12" cy="12" r="2.5" />
    <path d="M6 12h.01" />
    <path d="M18 12h.01" />
  </Svg>
);

export const PhoneIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 4h3.5l1.8 4.5-2.3 1.5a11 11 0 0 0 5 5l1.5-2.3L19 14.5V18a2 2 0 0 1-2 2A13 13 0 0 1 3 6a2 2 0 0 1 2-2z" />
  </Svg>
);

export const CarIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 16H3.5a1 1 0 0 1-1-1v-3.5a2 2 0 0 1 1.5-1.9L6 9l2-4.5a1 1 0 0 1 .9-.5h6.2a1 1 0 0 1 .9.5L18 9l2 .6a2 2 0 0 1 1.5 1.9V15a1 1 0 0 1-1 1H19" />
    <circle cx="7.5" cy="16.5" r="2" />
    <circle cx="16.5" cy="16.5" r="2" />
    <path d="M9.5 16h5" />
    <path d="M6 9h12" />
  </Svg>
);

export const InfoIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5.5" />
    <path d="M12 7.5h.01" />
  </Svg>
);

export const UserPlusIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="9.5" cy="8" r="4" />
    <path d="M2.5 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1" />
    <path d="M19 8v6" />
    <path d="M16 11h6" />
  </Svg>
);

export const WarningIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M10.3 4.2L2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z" />
    <path d="M12 9.5v4" />
    <path d="M12 17h.01" strokeWidth={2.2} />
  </Svg>
);

const CHANNEL_PATHS: Record<string, ReactNode> = {
  TELEGRAM: (
    <>
      <path d="M21.5 3.5L2.5 11l5.5 2 2 6.5 3-4 5 3.5z" />
      <path d="M8 13l8-5.5-5.5 7.5" />
    </>
  ),
  INSTAGRAM: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="5.5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M17.5 6.5h.01" strokeWidth={2.2} />
    </>
  ),
  WHATSAPP: (
    <>
      <path d="M3 21l1.5-5A9 9 0 1 1 8 19.5z" />
      <path d="M9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.5-2-1-1 .8a4.5 4.5 0 0 1-2.3-2.3l.8-1-1-2z" />
    </>
  ),
  MESSENGER: (
    <>
      <path d="M12 2.5c-5.2 0-9.5 3.9-9.5 8.8 0 2.7 1.3 5 3.3 6.6v3.6l3.2-1.8c.9.2 1.9.4 3 .4 5.2 0 9.5-3.9 9.5-8.8S17.2 2.5 12 2.5z" />
      <path d="M6.5 13.5l3.5-4 2.5 2.5 3.5-3.5-3.5 4.5-2.5-2.5z" />
    </>
  ),
  SMS: (
    <>
      <rect x="2.5" y="4" width="19" height="13.5" rx="2.5" />
      <path d="M8 17.5L7 21.5l5-4" />
      <path d="M7.5 9.5h9" />
      <path d="M7.5 12.5h5" />
    </>
  ),
  PHONE: (
    <path d="M5 4h3.5l1.8 4.5-2.3 1.5a11 11 0 0 0 5 5l1.5-2.3L19 14.5V18a2 2 0 0 1-2 2A13 13 0 0 1 3 6a2 2 0 0 1 2-2z" />
  ),
  FORM: (
    <>
      <path d="M14 2.5H6.5A2 2 0 0 0 4.5 4.5v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8z" />
      <path d="M14 2.5V8h5.5" />
      <path d="M8.5 13h7" />
      <path d="M8.5 17h5" />
    </>
  ),
};
CHANNEL_PATHS.TELEGRAM_BUSINESS = CHANNEL_PATHS.TELEGRAM;

const CHAT_PATH = <path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.5L3 20.5l1.5-5A8.5 8.5 0 1 1 21 11.5z" />;

/** Kanal belgisi (neytral doira ichida ikonka). Noma'lum kanal — umumiy «suhbat» ikonkasi. */
export function ChannelIcon({ channel, large }: { channel: string | null; large?: boolean }) {
  return (
    <span className={large ? 'deal-channel deal-channel--lg' : 'deal-channel'} aria-hidden="true">
      <Svg>{(channel && CHANNEL_PATHS[channel]) ?? CHAT_PATH}</Svg>
    </span>
  );
}
