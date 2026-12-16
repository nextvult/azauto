/**
 * Sahifa havola-tablari (maket `.tabs-sahifa`: 46 px, 15/600, 3 px chiziq): har tab — marshrut
 * (`NavLink`, faoli `aria-current="page"`). Katalog ↔ Tovar bazasi, Xodimlar ↔ Oylik va h.k.
 * Tugma-tablar (bir sahifa ichida) — `Tabs`.
 */
import type { ReactNode } from 'react';
import { NavLink } from 'react-router';

export type PageTabItem = {
  to: string;
  label: ReactNode;
  /** Ikonka (16 px, bezak). */
  icon?: ReactNode;
  /** Ixtiyoriy sanoq (maket `.tab-son`); `countTone: 'attention'` — qizil diqqat tusi. */
  count?: ReactNode;
  countTone?: 'attention';
  /** Faqat aniq yo'lda faol (ichki yo'llarda emas). Standart `true`. */
  end?: boolean;
};

export type PageTabsProps = {
  items: readonly PageTabItem[];
  /** `nav` nomi (tarjima qilingan). */
  label: string;
};

export function PageTabs({ items, label }: PageTabsProps) {
  return (
    <nav className="ui-page-tabs" aria-label={label}>
      {items.map((i) => (
        <NavLink key={i.to} to={i.to} end={i.end ?? true} className="ui-page-tabs__link">
          {i.icon}
          {i.label}
          {i.count !== undefined && (
            <span className="ui-tab-badge" data-tone={i.countTone}>
              {i.count}
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  );
}
