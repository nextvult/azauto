import { useTranslation } from 'react-i18next';
import { availableCount, usd, uzs } from '../format';
import { useShopLocale } from '../useShopLocale';

export type Offer = {
  priceUzs: string | null;
  oldPriceUzs?: string | null | undefined;
  stock?: 'IN_STOCK' | 'LOW' | 'ON_ORDER' | undefined;
  priceUsd?: string | null | undefined;
  available?: string | undefined;
};

/**
 * Narx (8.3.3): dona/mehmon — so'm, chegirmada eski narx chizilgan; optom — dollar va so'mdagi
 * taxminiy qiymati. Narx yo'q bo'lsa — «Narx yo'q».
 */
export function PriceView({ offer, wholesale }: { offer: Offer; wholesale: boolean }) {
  const { t } = useTranslation('shopfront');
  const locale = useShopLocale();
  if (wholesale) {
    if (!offer.priceUsd) return <p className="sf-price sf-muted">{t('price.none')}</p>;
    return (
      <p className="sf-price">
        <span>{usd(offer.priceUsd, locale)}</span>
        {offer.priceUzs && (
          <span className="sf-muted sf-approx">≈ {uzs(offer.priceUzs, locale)}</span>
        )}
      </p>
    );
  }
  if (!offer.priceUzs) return <p className="sf-price sf-muted">{t('price.none')}</p>;
  return (
    <p className="sf-price">
      {offer.oldPriceUzs && (
        <del className="sf-old" aria-label={t('price.old')}>
          {uzs(offer.oldPriceUzs, locale)}
        </del>
      )}
      <span>{uzs(offer.priceUzs, locale)}</span>
    </p>
  );
}

/** Qoldiq: dona — so'z bilan (son yo'q), optom — «Omborda: N» yoki «Tugagan». */
export function StockLabel({ offer, wholesale }: { offer: Offer; wholesale: boolean }) {
  const { t } = useTranslation('shopfront');
  if (wholesale) {
    const n = availableCount(offer.available);
    return (
      <p className="sf-stock" data-tone={n ? 'ok' : 'none'}>
        {n ? t('stock.count', { count: n }) : t('stock.out')}
      </p>
    );
  }
  if (!offer.stock) return null;
  return (
    <p className="sf-stock" data-tone={offer.stock}>
      {t(`stock.${offer.stock}`)}
    </p>
  );
}
