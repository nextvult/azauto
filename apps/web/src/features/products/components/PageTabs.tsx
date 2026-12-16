import { useTranslation } from 'react-i18next';
import { PageTabs as UiPageTabs } from '@/ui';
import { Ico } from '../icons';

/**
 * Sahifa bo'limlari «Katalog / Tovar bazasi» (maket `.tabs-sahifa`, `ui/PageTabs`). «Katalog»
 * tafsilot sahifasida (`/catalog/item/:id`) ham faol.
 */
export function PageTabs() {
  const { t } = useTranslation('products');
  return (
    <UiPageTabs
      label={t('tabs.label')}
      items={[
        { to: '/catalog', label: t('tabs.catalog'), icon: <Ico name="katalog" />, end: false },
        { to: '/products', label: t('tabs.products'), icon: <Ico name="quti" /> },
      ]}
    />
  );
}
