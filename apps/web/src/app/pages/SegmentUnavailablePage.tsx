import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusPage } from './StatusPage';

/** `handle.segments` ga joriy savdo turi kirmasa (masalan Pochta hisoblash — faqat Dona). */
export function SegmentUnavailablePage(): ReactNode {
  const { t } = useTranslation('shell');
  return (
    <StatusPage
      icon="grid"
      titleId="segment-unavailable-title"
      title={t('segmentUnavailable.title')}
    />
  );
}
