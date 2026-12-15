import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { EmptyState } from '@/ui';
import { ClientCard } from './ClientCard';

/** `/clients/:id` (F.8.1): to'g'ridan-to'g'ri havola, yangilash va «orqaga» shu sahifada ishlaydi. */
export default function ClientCardPage() {
  const { t } = useTranslation('clientCard');
  const { id } = useParams<{ id: string }>();
  if (!id) return <EmptyState title={t('state.notFound')} />;
  return <ClientCard key={id} clientId={id} />;
}
