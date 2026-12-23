import { useRef, useState, type KeyboardEvent } from 'react';
import { Link, Navigate, Outlet, useMatches, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useIsMobile } from '@/lib/useIsMobile';
import { SettingsIcon } from '../icons';
import { sectionIcon } from '../sectionIcons';
import {
  groupSections,
  searchSections,
  SETTINGS_SECTIONS,
  useVisibleSections,
  type SettingsSection,
} from '../sections';
import { SectionLinks, SectionSearch } from './SectionLinks';
import { SettingsLayoutSkeleton } from './SettingsSkeletons';
import '../settings.css';

/**
 * Bo'lim nomlari boshqa feature namespace'larida bo'lishi mumkin (`pipeline:title`): namespace'lar
 * lazy (F.12.1), shuning uchun layout ularni bir marta yuklab, keyin bolalarni chizadi.
 */
const SECTION_NAMESPACES: string[] = [
  ...new Set(
    SETTINGS_SECTIONS.flatMap((s) => [s.titleKey, s.descriptionKey, s.introKey ?? ''])
      .map((k) => k.split(':')[0] ?? '')
      .filter((ns) => ns !== '' && ns !== 'settings'),
  ),
];

function currentSection(pathname: string): SettingsSection | undefined {
  return SETTINGS_SECTIONS.find((s) => pathname === s.path || pathname.startsWith(`${s.path}/`));
}

/**
 * Bola sahifalar layout'ning o'z joylariga element qo'yadi (`useOutletContext` + `createPortal`;
 * feature'lararo import yo'q — har feature shu shaklni o'zi e'lon qiladi):
 * - `headerActions` — sahifa sarlavhasining o'ng tomoni (maket «Qaysi savdo uchun: Dona | Optom»);
 * - `headBadge` — bo'lim nomi yonidagi belgi (maket «Dona bo'limi»);
 * - `headActions` — bo'lim sarlavhasining o'ng tomoni (maket «Darhol saqlanadi», «Yangi xodim»).
 */
export type SettingsSlots = {
  headerActions: HTMLElement | null;
  headBadge: HTMLElement | null;
  headActions: HTMLElement | null;
};

/**
 * Sozlamalar layouti (maket `20-sozlamalar.html`): tepada ixcham sarlavha («Sozlamalar», izoh,
 * o'ngda bola sahifa joyi); chapda bo'limlar menyusi (qidiruv bilan), o'ngda bo'lim sarlavhasi
 * (ikonka, nom, izoh) + `<Outlet/>`. 1100 px dan tor ekranda menyu tepadagi tugmaga yig'iladi.
 *
 * Maketda alohida bosh sahifa yo'q: kompyuterda `/settings` → birinchi ruxsatli bo'lim (URL shu
 * bo'limga `replace`). Telefonda `/settings` — bo'limlar ro'yxati sahifasi; ichki bo'limda sarlavha
 * ikonkasi ro'yxatga qaytaradi. Sahifa `<h1>` i Shell yuqori panelida (`handle.title`).
 */
export default function SettingsLayout() {
  const { t, ready } = useTranslation(['settings', 'nav', ...SECTION_NAMESPACES]);
  const matches = useMatches();
  const sections = useVisibleSections();
  const leaf = matches[matches.length - 1];
  const pathname = leaf?.pathname.replace(/\/+$/, '') ?? '';
  const isIndex = pathname === '/settings';
  const isMobile = useIsMobile();
  // Kompyuterda bosh sahifa o'rniga birinchi ruxsatli bo'lim (menyudagi tartib bo'yicha)
  const firstPath = groupSections(sections)[0]?.sections[0]?.path;
  const redirectTo = isIndex && !isMobile ? firstPath : undefined;
  const showNav = (!isIndex || redirectTo !== undefined) && sections.length > 0;
  const [query, setQuery] = useState('');
  // Yig'iladigan menyu qaysi bo'limda ochilgan: bo'lim almashsa o'z-o'zidan yopiq bo'ladi
  const [navOpenAt, setNavOpenAt] = useState<string | null>(null);
  const [headerActions, setHeaderActions] = useState<HTMLElement | null>(null);
  const [headBadge, setHeadBadge] = useState<HTMLElement | null>(null);
  const [headActions, setHeadActions] = useState<HTMLElement | null>(null);

  const navOpen = navOpenAt === pathname;
  const navigate = useNavigate();
  const listRef = useRef<HTMLDivElement>(null);

  // Bo'lim nomlari namespace'lari yuklanguncha — layout shaklidagi skelet (markaziy spinner emas).
  if (!ready) return <SettingsLayoutSkeleton withNav={!isMobile || !isIndex} />;

  const section = currentSection(redirectTo ?? pathname);
  const found = searchSections(sections, query, (k) => t(k));
  const intro =
    section && section.introKey !== null ? t(section.introKey ?? section.descriptionKey) : null;
  const slots: SettingsSlots = { headerActions, headBadge, headActions };

  const links = () => [...(listRef.current?.querySelectorAll<HTMLAnchorElement>('a[href]') ?? [])];
  // E-09: qidiruvdan klaviatura bilan — Enter birinchi natijani ochadi, ↓ natijalarga o'tadi.
  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    const first = found[0];
    if (e.key === 'Enter' && query.trim() !== '' && first) {
      e.preventDefault();
      void navigate(first.path);
    } else if (e.key === 'ArrowDown') {
      const link = links()[0];
      if (link) {
        e.preventDefault();
        link.focus();
      }
    }
  };
  // Natijalar ichida ↑/↓ bilan yurish; birinchisidan ↑ — qidiruvga qaytish.
  const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const all = links();
    const i = all.indexOf(document.activeElement as HTMLAnchorElement);
    if (i < 0) return;
    e.preventDefault();
    if (e.key === 'ArrowDown') all[Math.min(i + 1, all.length - 1)]?.focus();
    else if (i === 0)
      listRef.current?.parentElement
        ?.querySelector<HTMLInputElement>('input[type="search"]')
        ?.focus();
    else all[i - 1]?.focus();
  };

  return (
    <div className="settings-layout" data-index={(isIndex && !redirectTo) || undefined}>
      <header className="settings-layout__header">
        {isIndex || !isMobile ? (
          <span className="settings-layout__icon">
            <SettingsIcon name="gear" />
          </span>
        ) : (
          <Link
            to="/settings"
            className="settings-layout__icon settings-layout__back"
            aria-label={t('common:back')}
          >
            <SettingsIcon name="chevronLeft" />
          </Link>
        )}
        <div className="settings-layout__title">
          <h2>{t('nav:settings')}</h2>
          <p className="settings-layout__hint">{t('subtitle')}</p>
        </div>
        <div className="settings-layout__actions" ref={setHeaderActions} />
      </header>
      <div className="settings-layout__body" data-with-nav={showNav}>
        {showNav && (
          <nav
            aria-label={t('sectionsNav')}
            className="settings-nav"
            data-open={navOpen || undefined}
          >
            {/* Tor ekranda (≤ 1100 px) menyu shu tugmaga yig'iladi (maket .soz-nav-tugma) */}
            <button
              type="button"
              className="settings-nav__toggle"
              aria-expanded={navOpen}
              onClick={() => setNavOpenAt(navOpen ? null : pathname)}
            >
              <SettingsIcon name="gear" />
              <span className="settings-nav__toggle-name">
                {section ? t(section.titleKey) : t('sectionsNav')}
              </span>
              <span className="settings-nav__toggle-count">
                {t('sectionsCount', { count: sections.length })}
              </span>
              <SettingsIcon name="chevronDown" className="settings-nav__chevron" />
            </button>
            <SectionSearch value={query} onChange={setQuery} onKeyDown={onSearchKey} />
            {/* Klaviatura: ↑/↓ havolalar orasida (onKeyDown faqat havoladan ko'tarilgan hodisani oladi). */}
            <div className="settings-nav__list" ref={listRef} onKeyDown={onListKey}>
              {found.length === 0 ? (
                <p className="settings-nav__empty">{t('search.empty')}</p>
              ) : (
                <SectionLinks sections={found} />
              )}
            </div>
          </nav>
        )}
        {/* Bo'lim almashganda chap menyu joyida qoladi, faqat o'ng mazmun yumshoq paydo bo'ladi
            (kalit — bo'lim yo'li: bo'lim ichidagi o'tishlarda qayta animatsiya yo'q). */}
        <div className="settings-layout__content ui-reveal" key={section?.path ?? pathname}>
          {section && intro && (
            <div className="settings-head">
              <span className="settings-head__icon">
                <SettingsIcon name={sectionIcon(section.path)} />
              </span>
              <div className="settings-head__text">
                <h2 className="settings-head__title">
                  {t(section.titleKey)}
                  <span className="settings-head__badge" ref={setHeadBadge} />
                </h2>
                <p className="settings-head__intro">{intro}</p>
              </div>
              <div className="settings-head__actions" ref={setHeadActions} />
            </div>
          )}
          {redirectTo ? <Navigate to={redirectTo} replace /> : <Outlet context={slots} />}
        </div>
      </div>
    </div>
  );
}
