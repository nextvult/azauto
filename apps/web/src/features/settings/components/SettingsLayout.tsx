import { Link, Outlet, useMatches } from 'react-router';
import { useTranslation } from 'react-i18next';
import type { RouteHandle } from '@/app/router';
import { Spinner } from '@/ui';
import { SETTINGS_SECTIONS, useVisibleSections } from '../sections';
import { SectionLinks } from './SectionLinks';

/**
 * Bo'lim nomlari boshqa feature namespace'larida bo'lishi mumkin (`pipeline:title`): namespace'lar
 * lazy (F.12.1), shuning uchun layout ularni bir marta yuklab, keyin bolalarni chizadi.
 */
const SECTION_NAMESPACES: string[] = [
  ...new Set(
    SETTINGS_SECTIONS.flatMap((s) => [s.titleKey, s.descriptionKey])
      .map((k) => k.split(':')[0] ?? '')
      .filter((ns) => ns !== '' && ns !== 'settings'),
  ),
];

/**
 * Sozlamalar layouti (manba 4): tepada «Boshqaruv sozlamalari» va «O'zgarishlar serverga saqlanadi».
 * Ichki sahifada — «Orqaga» (`/settings`), bo'lim nomi (eng chuqur marshrut `handle.title`) va
 * ichki navigatsiya (bo'limlar jadvalidan, ruxsat bo'yicha). Bola marshrutlar `<Outlet/>` da;
 * ruxsat tekshiruvi Shell'dagi `RouteGuards` da (har bola `handle.permission` i bilan).
 */
export default function SettingsLayout() {
  const { t, ready } = useTranslation(['settings', ...SECTION_NAMESPACES]);
  const matches = useMatches();
  const sections = useVisibleSections();
  const leaf = matches[matches.length - 1];
  const isIndex = leaf?.pathname.replace(/\/+$/, '') === '/settings';
  let title: string | undefined;
  for (const m of matches) {
    const h = m.handle as RouteHandle | undefined;
    if (h?.title) title = h.title;
  }
  // Sahifa sarlavhani o'zi chizsa (`handle.ownHeading`), layout bo'lim nomini takrorlamaydi.
  const ownHeading = (leaf?.handle as RouteHandle | undefined)?.ownHeading === true;

  if (!ready) return <Spinner label={t('common:loading')} />;

  return (
    <div className="settings-layout">
      <header className="settings-layout__header">
        {!isIndex && <Link to="/settings">{t('common:back')}</Link>}
        {!ownHeading && <h1>{isIndex || !title ? t('title') : t(title)}</h1>}
        <p className="settings-hint">{t('subtitle')}</p>
      </header>
      {!isIndex && sections.length > 0 && (
        <nav aria-label={t('sectionsNav')} className="settings-layout__nav">
          <SectionLinks sections={sections} />
        </nav>
      )}
      <div className="settings-layout__content">
        <Outlet />
      </div>
    </div>
  );
}
