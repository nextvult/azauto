import { useTranslation } from 'react-i18next';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import type { ClientCard } from '../../types';
import { useCardFormat } from '../format';
import type { ClientFormProps } from '../fieldError';
import { SelectField, TextField } from './MainTab';

/**
 * Manba 6.5 «Do'kon» tab (faqat `WHOLESALE`, F.9.6): optom profili — avtosaqlash bilan (F.11.1).
 * «Qarz (1C)» integratsiyalarda qo'shiladi (1.4.6).
 */
export function ShopTab({ card, ...props }: ClientFormProps & { card: ClientCard }) {
  const { t } = useTranslation('clientCard');
  const fmt = useCardFormat();
  const { data: settings } = usePublicSettingsQuery();
  const priceTypes = (settings?.['wholesale.priceTypes'] ?? []).map((p) => ({
    value: p.code,
    label: p.name,
  }));
  return (
    <div className="client-card__shop">
      <TextField {...props} field="wp.shopName" label={t('shop.shopName')} />
      <SelectField
        {...props}
        field="wp.priceType"
        label={t('shop.priceType')}
        options={priceTypes}
      />
      <TextField {...props} field="wp.market" label={t('shop.market')} />
      <TextField {...props} field="wp.forVehicles" label={t('shop.forVehicles')} />
      <TextField {...props} field="wp.monthlyVolume" label={t('shop.monthlyVolume')} />
      <dl className="client-card__facts">
        <dt>{t('purchases.total')}</dt>
        <dd>
          {t('purchases.summary', {
            sum: fmt.money(card.purchasesSumUzs),
            count: card.purchasesCount,
          })}
        </dd>
      </dl>
    </div>
  );
}
