import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router';
import { EmptyState } from '@/ui';
import { ClientCard } from './ClientCard';
import { cardTabPath, tabFromSlug, type CardTab } from './tabs';

/**
 * `/clients/:id/:tab?` (F.8.1): to'g'ridan-to'g'ri havola, yangilash va «orqaga» shu sahifada
 * ishlaydi. Tab — URL bo'lagi (`cars`, `purchases`, …); tab almashganda karta qayta yaratilmaydi
 * (`key` faqat id), shuning uchun avtosaqlash formasi va chat holati saqlanadi. `?open=chat` kabi
 * parametrlar tab almashganda ham qoladi.
 */
export default function ClientCardPage() {
  const { t } = useTranslation('clientCard');
  const { id, tab: slug } = useParams<{ id: string; tab?: string }>();
  const navigate = useNavigate();
  const { search } = useLocation();
  const tab = tabFromSlug(slug);
  const onTabChange = useCallback(
    (next: CardTab) => {
      if (id) void navigate({ pathname: cardTabPath(id, next), search });
    },
    [id, navigate, search],
  );
  if (!id) return <EmptyState title={t('state.notFound')} />;
  // Noma'lum bo'lak (`/clients/:id/xyz`) — asosiy tabga.
  if (!tab) return <Navigate to={{ pathname: cardTabPath(id, 'main'), search }} replace />;
  return <ClientCard key={id} clientId={id} tab={tab} onTabChange={onTabChange} />;
}
