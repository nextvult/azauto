import { useTranslation } from 'react-i18next';
import { Skeleton, SkeletonGroup, SkeletonSection } from '@/ui';

/**
 * Sozlamalar yuklanish skeletlari (silliqlik). Haqiqiy layout klasslari bilan chiziladi
 * (`settings-layout`, `settings-nav`, `settings-card`): o'lcham va chegaralar mazmun bilan bir
 * xil, shuning uchun ma'lumot kelganda sahifa siljimaydi.
 */

const NAV_WIDTHS = ['72%', '58%', '80%', '64%', '70%', '52%', '76%', '60%', '68%'];

/** Bo'lim sahifasi (forma): kartalar ustma-ust. */
export function SettingsPageSkeleton({ cards = [3, 2] }: { cards?: number[] }) {
  const { t } = useTranslation('common');
  return (
    <SkeletonGroup label={t('loading')} className="settings-stack">
      {cards.map((rows, i) => (
        <SkeletonSection key={i} className="settings-card" rows={rows} rowHeight={66} />
      ))}
    </SkeletonGroup>
  );
}

/**
 * Sozlamalar layoutining o'zi (birinchi kirishda bo'lim nomlari namespace'lari yuklanguncha):
 * sarlavha, chap bo'limlar menyusi va o'ng mazmun — keyingi chizilish bilan bir xil joyda.
 */
export function SettingsLayoutSkeleton({ withNav }: { withNav: boolean }) {
  const { t } = useTranslation('common');
  return (
    <div className="settings-layout">
      <SkeletonGroup label={t('loading')} gap={14}>
        <div className="settings-layout__header">
          <Skeleton shape="block" width={36} height={36} />
          <Skeleton width={140} height={18} />
          <Skeleton width={260} height={12} />
        </div>
        <div className="settings-layout__body" data-with-nav={withNav}>
          {withNav && (
            <div className="settings-nav">
              <div style={{ padding: '14px 14px 6px' }}>
                <Skeleton shape="block" width="100%" height={36} />
              </div>
              <div style={{ display: 'grid', gap: 18, padding: '12px 20px' }}>
                {NAV_WIDTHS.map((w, i) => (
                  <Skeleton key={i} width={w} height={12} />
                ))}
              </div>
            </div>
          )}
          <div className="settings-layout__content">
            <div className="settings-head">
              <Skeleton shape="block" width={42} height={42} />
              <div style={{ display: 'grid', gap: 8, flex: 1 }}>
                <Skeleton width={200} height={16} />
                <Skeleton width="60%" height={11} />
              </div>
            </div>
            <div className="settings-stack">
              <SkeletonSection className="settings-card" rows={3} rowHeight={66} />
            </div>
          </div>
        </div>
      </SkeletonGroup>
    </div>
  );
}
