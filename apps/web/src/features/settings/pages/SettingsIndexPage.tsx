import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState, Field, Input } from '@/ui';
import { SectionLinks } from '../components/SectionLinks';
import { searchSections, useVisibleSections } from '../sections';

/**
 * F.8.1 `/settings`: bo'limlar ro'yxati va qidiruv (manba 4: «Sozlama qidirish…» bo'lim nomi
 * bo'yicha filtrlaydi). Ruxsatsiz bo'lim ko'rinmaydi.
 */
export default function SettingsIndexPage() {
  const { t } = useTranslation('settings');
  const [query, setQuery] = useState('');
  const visible = useVisibleSections();
  const found = searchSections(visible, query, (k) => t(k));

  return (
    <div className="settings-index">
      <Field label={t('search.label')}>
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('search.placeholder')}
        />
      </Field>
      {visible.length === 0 ? (
        <EmptyState title={t('noSections')} />
      ) : found.length === 0 ? (
        <EmptyState title={t('search.empty')} />
      ) : (
        <SectionLinks sections={found} withDescriptions />
      )}
    </div>
  );
}
