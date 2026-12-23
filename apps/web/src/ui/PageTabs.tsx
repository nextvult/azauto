/**
 * Sahifa havola-tablari (§4.6: 40 px, 13/500, tanlangani 600 + 2 px chiziq; telefonda gorizontal
 * aylanadi, sinmaydi): har tab — marshrut
 * (`NavLink`, faoli `aria-current="page"`). Katalog ↔ Tovar bazasi, Xodimlar ↔ Oylik va h.k.
 * Tugma-tablar (bir sahifa ichida) — `Tabs`.
 */
import './layout.css';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { NavLink } from 'react-router';

/**
 * Tab havolasi bosilgach (sichqoncha/klaviatura) yangi sahifa o'z `PageTabs` ini qayta mount qiladi
 * (har tab — alohida marshrut) va fokus `body` ga tushib qolardi. Bosilgan tab shu yerda eslanadi;
 * yangi mount'da xuddi shu nomli tablar qatori o'sha `to` li havolaga fokusni qaytaradi. Faqat shu
 * PageTabs'dan boshlangan o'tishda va qisqa vaqt ichida (boshqa yo'l bilan kelinganda fokus o'g'irlanmaydi).
 */
let pending: { label: string; to: string; at: number } | null = null;
const PENDING_MS = 5000;

export type PageTabItem = {
  to: string;
  label: ReactNode;
  /** ESKI: e'tiborsiz qoldiriladi (tablar ikonkasiz, yagona uslub). Olib tashlanadi. */
  icon?: ReactNode;
  /** Ixtiyoriy sanoq: nomdan keyin kulrang raqam; `countTone: 'attention'` — qizil raqam. */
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
  const navRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const p = pending;
    if (!p || p.label !== label) return;
    pending = null;
    if (Date.now() - p.at > PENDING_MS) return;
    const links = navRef.current?.querySelectorAll<HTMLAnchorElement>('a[data-to]');
    const target = [...(links ?? [])].find((a) => a.dataset.to === p.to);
    if (target && document.activeElement !== target) target.focus({ preventScroll: true });
  }, [label]);
  return (
    <nav ref={navRef} className="ui-page-tabs" aria-label={label}>
      {items.map((i) => (
        <NavLink
          key={i.to}
          to={i.to}
          end={i.end ?? true}
          className="ui-page-tabs__link"
          data-to={i.to}
          onClick={() => {
            pending = { label, to: i.to, at: Date.now() };
          }}
        >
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
