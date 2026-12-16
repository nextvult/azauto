import type { ReactNode } from 'react';

/** Maketdagi chiziqli ikonkalar (24x24, `currentColor`). Bezak: `aria-hidden`. */
export type IconName =
  | 'chat'
  | 'kanban'
  | 'users'
  | 'tasks'
  | 'eye'
  | 'eyeOff'
  | 'moon'
  | 'shield'
  | 'info'
  | 'logout'
  | 'monitor'
  | 'phone';

const PATHS: Record<IconName, ReactNode> = {
  chat: (
    <>
      <path d="M3 5.5A2.5 2.5 0 0 1 5.5 3h8A2.5 2.5 0 0 1 16 5.5v4a2.5 2.5 0 0 1-2.5 2.5H8l-3 2.5V12a2.5 2.5 0 0 1-2-2.5z" />
      <path d="M19 9h.5A1.5 1.5 0 0 1 21 10.5V19l-3-2.5h-5.5A2.5 2.5 0 0 1 10 14" />
    </>
  ),
  kanban: (
    <>
      <rect x="3" y="3" width="5" height="18" rx="1.5" />
      <rect x="10" y="3" width="5" height="12" rx="1.5" />
      <rect x="17" y="3" width="4" height="8" rx="1.5" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20v-1a5.5 5.5 0 0 1 5.5-5.5h2A5.5 5.5 0 0 1 15.5 19v1M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14a5.5 5.5 0 0 1 3 5v1" />
    </>
  ),
  tasks: (
    <path d="M3.5 6l1.5 1.5L8 4.5M3.5 12.5L5 14l3-3M3.5 19l1.5 1.5 3-3M12 6h9M12 12.5h9M12 19h9" />
  ),
  eye: (
    <>
      <path d="M1.5 12S5.5 4.5 12 4.5 22.5 12 22.5 12 18.5 19.5 12 19.5 1.5 12 1.5 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: (
    <path d="M9.9 5a10 10 0 0 1 2.1-.5C18.5 4.5 22.5 12 22.5 12a17 17 0 0 1-2.8 3.8M6.6 6.6A16 16 0 0 0 1.5 12S5.5 19.5 12 19.5a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M2 2l20 20" />
  ),
  moon: <path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a6.5 6.5 0 0 0 11 11z" />,
  shield: <path d="M12 2.5l8 3v6c0 5-3.4 8.5-8 10-4.6-1.5-8-5-8-10v-6zM8.5 12l2.5 2.5 4.5-5" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5M12 7.5h.01" />
    </>
  ),
  logout: <path d="M9 21H5.5A2 2 0 0 1 3.5 19V5a2 2 0 0 1 2-2H9M16 17l5-5-5-5M21 12H9" />,
  monitor: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
  phone: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="2.5" />
      <path d="M11 18h2" />
    </>
  ),
};

export function Icon({ name, size = 16 }: { name: IconName; size?: number }): ReactNode {
  return (
    <svg
      className="auth-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
