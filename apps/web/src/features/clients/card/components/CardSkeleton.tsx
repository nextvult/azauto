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
 * Mijoz kartasi yuklanayotganda (manba 6, F.8.3): haqiqiy `.client-card` tuzilishi — kimligi,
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

  const head = (
    <header className="client-card__header">
      <SkeletonGroup
        className="client-card__who"
        label={t('state.loading')}
        gap={8}
        style={{ display: 'grid' }}
      >
        <Skeleton width={180} height={16} />
        <Skeleton width={220} height={12} style={{ maxWidth: '100%' }} />
      </SkeletonGroup>
    </header>
  );

  return (
    <article className="client-card" data-layout="full" aria-busy="true">
      {isMobile && head}
      <div className="client-card__body" data-side={hasSide || undefined}>
        {(!isMobile || infoFirst) && (
          <div className="client-card__info">
            {!isMobile && head}
            <SkeletonGroup gap={0} style={{ minHeight: 0 }}>
              <div style={{ display: 'grid', gap: 12, padding: 16 }}>
                <Skeleton shape="block" height={6} />
                <Skeleton shape="block" height={30} />
              </div>
            </SkeletonGroup>
            {!isMobile && !bare && <ClientCardSlot name="tasks" {...slotProps} />}
            <SkeletonGroup gap={0} style={{ minHeight: 0 }}>
              <div style={{ display: 'grid', gap: 12, padding: 16 }}>
                <Skeleton width="60%" height={14} />
                {Array.from({ length: FIELD_ROWS }, (_, i) => (
                  <div
                    key={i}
                    style={{ display: 'grid', gridTemplateColumns: '104px 1fr', gap: 10 }}
                  >
                    <Skeleton width="70%" height={12} />
                    <Skeleton width={i % 2 ? '45%' : '65%'} height={12} />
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
                {isMobile && <ClientCardSlot name="tasks" {...slotProps} />}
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
