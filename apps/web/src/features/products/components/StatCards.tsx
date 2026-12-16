import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/ui';
import { money } from '../filter';
import { Ico, type IcoName } from '../icons';
import type { ProductsData } from '../types';

function Stat({
  icon,
  label,
  value,
  sub,
  small,
}: {
  icon: IcoName;
  label: string;
  value: ReactNode;
  sub: ReactNode;
  small?: boolean;
}) {
  return (
    <div className="pr-stat">
      <div className="pr-stat__name">
        <span className="pr-stat__icon">
          <Ico name={icon} />
        </span>
        {label}
      </div>
      <div className="pr-stat__value" data-small={small || undefined}>
        {value}
      </div>
      <div className="pr-stat__sub">{sub}</div>
    </div>
  );
}

/** 4 ta ko'rsatkich (maket `.grid-4 .stat`). */
export function StatCards({ data }: { data: ProductsData }) {
  const { t } = useTranslation('products');
  // Maket: «7,4 %» (o'nlik vergul — uz va ru).
  const percent = ((data.outOfStock / data.total) * 100).toFixed(1).replace('.', ',');
  return (
    <div className="pr-stats">
      <Stat
        icon="quti"
        label={t('stats.total')}
        value={money(data.total)}
        sub={t('stats.totalSub')}
      />
      <Stat
        icon="ogohlantirish"
        label={t('stats.out')}
        value={money(data.outOfStock)}
        sub={t('stats.outSub', { percent })}
      />
      <Stat
        icon="pul"
        label={t('stats.rate')}
        value={
          <>
            {money(data.usdRate)}
            <small>{t('stats.sum')}</small>
          </>
        }
        sub={t('stats.rateSub')}
      />
      <Stat
        icon="yangilash"
        label={t('stats.sync')}
        value={data.lastSync}
        small
        sub={
          <span className="pr-dot">
            <Badge tone={data.syncOn ? 'success' : 'warning'}>
              {t(data.syncOn ? 'stats.syncOn' : 'stats.syncOff')}
            </Badge>
          </span>
        }
      />
    </div>
  );
}
