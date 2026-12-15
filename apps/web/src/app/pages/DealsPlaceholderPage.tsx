import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/** F0 joy-sahifasi: Savdo doskasi F3 da (`features/deals`) shu marshrutga qo'yiladi. */
export default function DealsPlaceholderPage(): ReactNode {
  const { t } = useTranslation('shell');
  return (
    <section className="page-message">
      <p>{t('placeholder.text')}</p>
    </section>
  );
}
