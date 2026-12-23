/**
 * Ro'yxat qatori (dizayn tizimi §4.12): suhbatlar, bildirishnomalar, sozlama ro'yxatlari, Yangi
 * kelganlar uchun yagona qator — chapda avatar/ikonka, o'rtada 2 satr (nom + izoh, bir qatorda
 * kesiladi), o'ngda meta (vaqt, badge). 56 px (zich 44). `to` — havola, `onClick` — tugma,
 * ikkalasi yo'q — oddiy blok. Tanlangan: `aria-current`.
 */
import './blocks.css';
import type { MouseEvent, ReactNode } from 'react';
import { Link } from 'react-router';

export type ListRowProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Chapdagi avatar yoki ikonka (32 px). */
  leading?: ReactNode;
  /** O'ngdagi vaqt, badge. */
  meta?: ReactNode;
  /** Joriy/tanlangan qator (`aria-current`): urg'u fon + chapda 2 px chiziq. */
  selected?: boolean;
  /** `compact` — 44 px. */
  density?: 'default' | 'compact';
  /** Marshrut (havola qator). */
  to?: string;
  onClick?: (e: MouseEvent<HTMLElement>) => void;
  className?: string;
};

export function ListRow({
  title,
  subtitle,
  leading,
  meta,
  selected,
  density,
  to,
  onClick,
  className,
}: ListRowProps) {
  const common = {
    className: className ? `ui-list-row ${className}` : 'ui-list-row',
    'data-density': density === 'compact' ? 'compact' : undefined,
    'aria-current': selected ? ('true' as const) : undefined,
  };
  const content = (
    <>
      {leading !== undefined && <span className="ui-list-row__leading">{leading}</span>}
      <span className="ui-list-row__body">
        <span className="ui-list-row__title">{title}</span>
        {subtitle !== undefined && <span className="ui-list-row__subtitle">{subtitle}</span>}
      </span>
      {meta !== undefined && <span className="ui-list-row__meta">{meta}</span>}
    </>
  );
  if (to !== undefined)
    return (
      <Link {...common} to={to} onClick={onClick}>
        {content}
      </Link>
    );
  if (onClick)
    return (
      <button {...common} type="button" onClick={onClick}>
        {content}
      </button>
    );
  return <div {...common}>{content}</div>;
}
