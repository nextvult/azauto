import type { ReactNode } from 'react';
import './pages.css';

export type StatusIcon = 'search' | 'lock' | 'alert' | 'monitor' | 'grid';

const PATHS: Record<StatusIcon, ReactNode> = {
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.2-4.2" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  alert: (
    <>
      <path d="M12 3.5 2.8 19.5h18.4L12 3.5Z" />
      <path d="M12 10v4.5M12 17.5h.01" />
    </>
  ),
  monitor: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M8 20h8M12 16v4" />
    </>
  ),
  grid: (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </>
  ),
};

export type StatusPageProps = {
  icon: StatusIcon;
  /** Sarlavha elementining `id` si (`aria-labelledby`). Berilmasa sarlavha yo'q (masalan xato chegarasi). */
  titleId?: string;
  title?: ReactNode;
  text?: ReactNode;
  /** Pastki qism: havola/tugma yoki `ErrorState`. */
  children?: ReactNode;
  /** Sarlavha tegi (standart `h2`: sahifaning `h1` i yuqori panelda). */
  titleAs?: 'h2' | 'p';
};

/** Bo'sh/xato holat sahifalari uchun umumiy maket (404, 403, xato, faqat-kompyuter): markazda belgi, sarlavha, matn, amal. */
export function StatusPage({
  icon,
  titleId,
  title,
  text,
  children,
  titleAs: TitleTag = 'h2',
}: StatusPageProps): ReactNode {
  return (
    <section className="status-page" aria-labelledby={title ? titleId : undefined}>
      <span className="status-page__icon" aria-hidden="true">
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          focusable="false"
        >
          {PATHS[icon]}
        </svg>
      </span>
      {title && (
        <TitleTag id={titleId} className="status-page__title">
          {title}
        </TitleTag>
      )}
      {text && <p>{text}</p>}
      {children}
    </section>
  );
}
