import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/** `handle.segments` ga joriy savdo turi kirmasa (masalan Pochta hisoblash — faqat Dona). */
export function SegmentUnavailablePage(): ReactNode {
  const { t } = useTranslation('shell');
  return (
    <section className="page-message" aria-labelledby="segment-unavailable-title">
      <h2 id="segment-unavailable-title">{t('segmentUnavailable.title')}</h2>
    </section>
  );
}
