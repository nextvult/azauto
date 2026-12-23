import { useTranslation } from 'react-i18next';
import { Badge } from '@/ui';
import { money } from '../filter';
import type { ProductsData } from '../types';

/**
 * Baza xulosasi — jadval oyog'ida bitta xira satr (avval 4 ta katta ko'rsatkich kartasi edi):
 * jami, tugaganlar, dollar kursi, oxirgi sinxronlash; namuna ma'lumot bo'lsa belgi.
 */
export function ProductsSummary({ data }: { data: ProductsData }) {
  const { t } = useTranslation('products');
  // «7,4 %» (o'nlik vergul — uz va ru).
  const percent = ((data.outOfStock / data.total) * 100).toFixed(1).replace('.', ',');
  return (
    <span className="pd-summary">
      <span>{t('stats.total', { count: money(data.total) })}</span>
      <span>{t('stats.out', { count: money(data.outOfStock), percent })}</span>
      <span>{t('stats.rate', { rate: money(data.usdRate) })}</span>
      <span>{t('stats.sync', { time: data.lastSync })}</span>
      <Badge tone="warning">{t('demo')}</Badge>
      {!data.syncOn && (
        <Badge dot tone="warning">
          {t('stats.syncOff')}
        </Badge>
      )}
    </span>
  );
}
