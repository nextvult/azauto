import { useTranslation } from 'react-i18next';
import { Dialog } from '@/ui';
import { ClientCard } from './ClientCard';

/**
 * Modal-route (F.8.3): ro'yxat/doska ustida kartani oyna sifatida ochish. Ulanishi — ro'yxat
 * yoki doska (`location.state.background`) tomonida; URL baribir `/clients/:id`.
 */
export function ClientCardDialog({ clientId, onClose }: { clientId: string; onClose: () => void }) {
  const { t } = useTranslation('clientCard');
  return (
    <Dialog open onClose={onClose} title={t('title')}>
      <ClientCard clientId={clientId} onClose={onClose} />
    </Dialog>
  );
}
