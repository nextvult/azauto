import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/ui';
import { SectionLinks, SectionSearch } from '../components/SectionLinks';
import { searchSections, useVisibleSections } from '../sections';

/**
 * F.8.1 `/settings` (telefonda; kompyuterda layout birinchi bo'limga o'tkazadi): bo'limlar ro'yxati
 * va qidiruv (manba 4: «Sozlama qidirish…» bo'lim nomi bo'yicha filtrlaydi) — maket ichki menyusi
 * (`.soz-nav`) ko'rinishida. Ruxsatsiz bo'lim ko'rinmaydi.
 */
export default function SettingsIndexPage() {
  const { t } = useTranslation('settings');
  const [query, setQuery] = useState('');
  const visible = useVisibleSections();
  const found = searchSections(visible, query, (k) => t(k));

  return (
    <div className="settings-index">
      <nav className="settings-nav" aria-label={t('sectionsNav')}>
        <SectionSearch value={query} onChange={setQuery} />
        <div className="settings-nav__list">
          {visible.length === 0 ? (
            <EmptyState title={t('noSections')} />
          ) : found.length === 0 ? (
            <p className="settings-nav__empty">{t('search.empty')}</p>
          ) : (
            <SectionLinks sections={found} />
          )}
        </div>
      </nav>
    </div>
  );
}
