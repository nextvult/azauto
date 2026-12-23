import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/ui';

/** `/inbox` (suhbat tanlanmagan): o'ng tomon bo'sh holati. */
export default function NoChatSelected() {
  const { t } = useTranslation('conversations');
  return <EmptyState title={t('page.noChat')} description={t('page.noChatHint')} />;
}
