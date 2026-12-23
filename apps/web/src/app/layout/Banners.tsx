// Aloqa/versiya banner'lari ko'rinishi (F.10). Holat `useBanners` da; bu yerda faqat `@/ui` o'ramlari.
import { useTranslation } from 'react-i18next';
import { Banner } from '@/ui';
import { useBanners, useSlowProgress, type BannerItem } from './useBanners';

function renderItem(item: BannerItem, t: (key: string) => string) {
  return (
    <Banner
      key={item.kind}
      tone={item.tone}
      role={item.role}
      onClose={item.onClose}
      action={
        item.action ? { label: t(item.action.label), onClick: item.action.onClick } : undefined
      }
    >
      {t(item.message)}
    </Banner>
  );
}

export function Banners() {
  const { t } = useTranslation('banners');
  const items = useBanners();
  const slow = useSlowProgress();
  const top = items.filter((i) => i.placement === 'top');
  const bottom = items.filter((i) => i.placement === 'bottom');

  return (
    <>
      {/* Sekin aloqa (1): tepadagi yupqa chiziq; ko'rinishini dizayn qatlami beradi (F.1.2). */}
      {slow && <div role="progressbar" aria-label={t('progress')} data-banner="slow-progress" />}
      {top.length > 0 && <div data-banner-region="top">{top.map((i) => renderItem(i, t))}</div>}
      {bottom.length > 0 && (
        <div data-banner-region="bottom">{bottom.map((i) => renderItem(i, t))}</div>
      )}
    </>
  );
}
