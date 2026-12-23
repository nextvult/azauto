import { useTranslation } from 'react-i18next';
import { VisuallyHidden } from '@/ui';
import { Icon } from '../icons';

/**
 * `/inbox` (suhbat tanlanmagan): o'ng tomon — matnsiz bo'sh sirt va juda xira ikonka (F.1.5).
 * Holat matni faqat ekran o'quvchi uchun.
 */
export default function NoChatSelected() {
  const { t } = useTranslation('conversations');
  return (
    <div className="conversations__idle" role="status">
      <Icon name="chat" className="conversations__idle-icon" />
      <VisuallyHidden>{t('page.noChat')}</VisuallyHidden>
    </div>
  );
}
