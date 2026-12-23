/**
 * Sahifa havola-tablari (§4.6: 40 px, 13/500, tanlangani 600 + 2 px chiziq; telefonda gorizontal
 * aylanadi, sinmaydi): har tab — marshrut
 * (`NavLink`, faoli `aria-current="page"`). Katalog ↔ Tovar bazasi, Xodimlar ↔ Oylik va h.k.
 * Tugma-tablar (bir sahifa ichida) — `Tabs`.
 */
import './layout.css';
import { useLayoutEffect, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router';
import { useIndicator, type IndicatorPos } from './useIndicator';

/**
 * Tab havolasi bosilgach (sichqoncha/klaviatura) yangi sahifa o'z `PageTabs` ini qayta mount qiladi
 * (har tab — alohida marshrut) va fokus `body` ga tushib qolardi. Bosilgan tab shu yerda eslanadi;
 * yangi mount'da xuddi shu nomli tablar qatori o'sha `to` li havolaga fokusni qaytaradi. Faqat shu
 * PageTabs'dan boshlangan o'tishda va qisqa vaqt ichida (boshqa yo'l bilan kelinganda fokus o'g'irlanmaydi).
 */
let pending: { label: string; to: string; at: number; pos?: IndicatorPos | undefined } | null =
  null;
const PENDING_MS = 5000;
/**
 * Har tablar qatori (`label`) indikatorining oxirgi joyi. Bosish paytidagisi `pending.pos` ga yoziladi:
 * yangi sahifa tablari chiziqni shu joydan suradi (o'tish paytida eski qator ham yangi yo'l bilan
 * qayta chizilib `lastPos` ni yangilab qo'yishi mumkin — shuning uchun bosish paytidagi qiymat).
 */
const lastPos = new Map<string, IndicatorPos>();

export type PageTabItem = {
  to: string;
  label: ReactNode;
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
  const { pathname } = useLocation();
  // Shu qatordan tab bosilib kelindimi — unda chiziq eski tab joyidan yangisiga suriladi (B6)
  const navRef = useIndicator<HTMLElement>('[aria-current="page"]', pathname, {
    from: () => {
      const p = pending;
      return p && p.label === label && Date.now() - p.at <= PENDING_MS ? p.pos : null;
    },
    fade: true,
    onPlace: (pos) => lastPos.set(label, pos),
  });
  useLayoutEffect(() => {
    const p = pending;
    if (!p || p.label !== label) return;
    pending = null;
    if (Date.now() - p.at > PENDING_MS) return;
    const links = navRef.current?.querySelectorAll<HTMLAnchorElement>('a[data-to]');
    const target = [...(links ?? [])].find((a) => a.dataset.to === p.to);
    if (target && document.activeElement !== target) target.focus({ preventScroll: true });
  }, [label, navRef]);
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
            pending = { label, to: i.to, at: Date.now(), pos: lastPos.get(label) };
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
