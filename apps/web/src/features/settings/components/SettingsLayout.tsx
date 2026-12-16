import { useState } from 'react';
import { Link, Outlet, useMatches } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useIsMobile } from '@/lib/useIsMobile';
import { Spinner } from '@/ui';
import { SettingsIcon } from '../icons';
import { sectionIcon } from '../sectionIcons';
import {
  searchSections,
  SETTINGS_SECTIONS,
  useVisibleSections,
  type SettingsSection,
} from '../sections';
import { SectionLinks, SectionSearch } from './SectionLinks';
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
 * Sozlamalar layouti (manba 4, maket «Sozlamalar»): tepada «O'zgarishlar serverga saqlanadi»;
 * ichki sahifada — «Orqaga» (`/settings`), chapda yopishqoq bo'limlar menyusi (qidiruv bilan;
 * telefonda yig'iladigan blok) va o'ngda bo'lim sarlavhasi (ikonka, nom, izoh) + `<Outlet/>`.
 * Sahifa nomi `<h1>` sifatida Shell'ning yuqori panelida (`handle.title`) — bu yerda takrorlanmaydi. Ruxsat tekshiruvi `RouteGuards` da.
 */
export default function SettingsLayout() {
  const { t, ready } = useTranslation(['settings', ...SECTION_NAMESPACES]);
  const matches = useMatches();
  const sections = useVisibleSections();
  const leaf = matches[matches.length - 1];
  const pathname = leaf?.pathname.replace(/\/+$/, '') ?? '';
  const isIndex = pathname === '/settings';
  const isMobile = useIsMobile();
  const showNav = !isIndex && sections.length > 0;
  const [query, setQuery] = useState('');

  if (!ready) return <Spinner label={t('common:loading')} />;

  const section = isIndex ? undefined : currentSection(pathname);
  const found = searchSections(sections, query, (k) => t(k));
  const intro =
    section && section.introKey !== null ? t(section.introKey ?? section.descriptionKey) : null;

  const navBody = (
    <>
      <SectionSearch value={query} onChange={setQuery} />
      <div className="settings-nav__list">
        {found.length === 0 ? (
          <p className="settings-nav__empty">{t('search.empty')}</p>
        ) : (
          <SectionLinks sections={found} variant="nav" />
        )}
      </div>
    </>
  );

  return (
    <div className="settings-layout" data-index={isIndex || undefined}>
      <header className="settings-layout__header">
        {isIndex ? (
          <span className="settings-layout__icon">
            <SettingsIcon name="gear" />
          </span>
        ) : (
          <Link to="/settings" className="settings-layout__back">
            <SettingsIcon name="chevronLeft" />
            {t('common:back')}
          </Link>
        )}
        <p className="settings-hint">{t('subtitle')}</p>
      </header>
      <div className="settings-layout__body" data-with-nav={showNav && !isMobile}>
        {showNav &&
          (isMobile ? (
            // Telefonda ustma-ust: bo'limlar yig'ilgan, kontentni pastga surmaydi. Bo'lim almashsa yopiladi.
            <details key={pathname} className="settings-nav settings-nav--mobile">
              <summary className="settings-nav__toggle">
                <SettingsIcon name={section ? sectionIcon(section.path) : 'gear'} />
                <span className="settings-nav__toggle-name">
                  {section ? t(section.titleKey) : t('sectionsNav')}
                </span>
                <SettingsIcon name="chevronDown" className="settings-nav__chevron" />
              </summary>
              <nav aria-label={t('sectionsNav')}>{navBody}</nav>
            </details>
          ) : (
            <nav aria-label={t('sectionsNav')} className="settings-nav">
              {navBody}
            </nav>
          ))}
        <div className="settings-layout__content">
          {/* Bo'lim nomi yuqori paneldagi `<h1>` da — bu yerda faqat ikonka va izoh (takror yo'q). */}
          {section && intro && (
            <div className="settings-head">
              <span className="settings-head__icon">
                <SettingsIcon name={sectionIcon(section.path)} />
              </span>
              <p className="settings-head__intro">{intro}</p>
            </div>
          )}
          <Outlet />
        </div>
      </div>
    </div>
  );
}
