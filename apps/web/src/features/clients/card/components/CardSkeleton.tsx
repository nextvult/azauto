import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router';
import { useSegment } from '@/app/segmentStore';
import { useIsMobile } from '@/lib/useIsMobile';
import { Skeleton, SkeletonGroup } from '@/ui';
import { useHasClientCardSlot } from '../slotRegistry';
import { ClientCardSlot } from '../slots';
import { opensChat, type CardTab } from '../tabs';

const FIELD_ROWS = 6;

/**
 * Mijoz kartasi yuklanayotganda (manba 6, F.8.3): haqiqiy `.client-card` tuzilishi — sarlavha,
 * ma'lumot ustuni skeleti va O'NG TOMONDA HAQIQIY chat/vazifa slotlari. Chat faqat `clientId` ga
 * bog'liq, shuning uchun u karta javobini kutmay o'z so'rovlarini parallel boshlaydi (avval
 * «karta → chat → tarix» zanjiri edi: sekin tarmoqda ~3,7 s). Karta kelganda slotlar keshdan darhol
 * chiziladi.
 */
export function CardSkeleton({
  clientId,
  tab,
  bare = false,
}: {
  clientId: string;
  tab: CardTab | undefined;
  /** Karta mavjudligi hali noma'lum (404 tekshiruvi): slotlar so'rov yubormasin (B-07). */
  bare?: boolean;
}) {
  const { t } = useTranslation('clientCard');
  const isMobile = useIsMobile();
  const segment = useSegment();
  const hasSide = useHasClientCardSlot('orders');
  // CardView bilan bir xil: telefonda ichki tab havolasi — ma'lumot ustuni, aks holda chat.
  const { search } = useLocation();
  const infoFirst = isMobile && tab !== undefined && tab !== 'main' && !opensChat(search);
  const slotProps = { clientId, segment, dealId: null };

  return (
    <article className="client-card" data-layout="full" aria-busy="true">
      <header className="client-card__header">
        <SkeletonGroup
          className="client-card__who"
          label={t('state.loading')}
          gap={12}
          style={{ display: 'flex' }}
        >
          <Skeleton shape="circle" width={40} />
          <div style={{ display: 'grid', gap: 8, flex: 1 }}>
            <Skeleton width={200} height={18} />
            <Skeleton width={260} height={12} style={{ maxWidth: '100%' }} />
          </div>
        </SkeletonGroup>
      </header>
      <div className="client-card__body" data-side={hasSide || undefined}>
        {(!isMobile || infoFirst) && (
          <div className="client-card__info">
            <SkeletonGroup gap={0} style={{ minHeight: 0 }}>
              <div className="client-card__col-head">
                <Skeleton shape="block" width={30} height={30} />
                <div style={{ display: 'grid', gap: 6, flex: 1 }}>
                  <Skeleton width="55%" height={13} />
                  <Skeleton width="80%" height={10} />
                </div>
              </div>
              <div style={{ display: 'grid', gap: 14, padding: 16 }}>
                <Skeleton shape="block" height={72} />
                <Skeleton shape="block" height={34} />
                {Array.from({ length: FIELD_ROWS }, (_, i) => (
                  <div
                    key={i}
                    style={{ display: 'grid', gridTemplateColumns: '104px 1fr', gap: 10 }}
                  >
                    <Skeleton width="70%" height={12} />
                    <Skeleton shape="block" height={30} />
                  </div>
                ))}
              </div>
            </SkeletonGroup>
          </div>
        )}
        {(!isMobile || !infoFirst) && (
          <div className="client-card__center">
            {!bare && (
              <>
                <ClientCardSlot name="tasks" {...slotProps} />
                <ClientCardSlot name="chat" {...slotProps} />
              </>
            )}
          </div>
        )}
        {!isMobile && hasSide && <aside className="client-card__side" />}
      </div>
    </article>
  );
}
