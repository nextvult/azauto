import { useTranslation } from 'react-i18next';
import { useLocale } from '@/app/preferences';
import { Badge } from '@/ui';
import type { StaffRow } from '../demo';
import { initials, num } from '../helpers';
import { AnIcon } from '../icons';
import { Card } from './Card';

const FAST_MIN = 5;
const SLOW_MIN = 30;

function conversion(r: StaffRow): number {
  return r.leads ? Math.round((r.sold / r.leads) * 100) : 0;
}

/** «Xodimlar»: murojaat, sotildi, konversiya, birinchi javob, summa; eng yaxshisi ajratilgan. */
export function StaffTable({
  rows,
  filtered,
  span = 'an-span-8',
}: {
  rows: readonly StaffRow[];
  filtered: boolean;
  span?: string;
}) {
  const { t } = useTranslation('analytics');
  const { locale } = useLocale();
  const best = rows.reduce<StaffRow | null>((a, r) => (!a || r.amount > a.amount ? r : a), null);
  const maxConv = Math.max(10, Math.ceil(Math.max(...rows.map(conversion), 0) / 10) * 10);
  const total = rows.reduce(
    (a, r) => ({ leads: a.leads + r.leads, sold: a.sold + r.sold, amount: a.amount + r.amount }),
    { leads: 0, sold: 0, amount: 0 },
  );
  const reply = (min: number) => {
    const text = t('staff.minutes', { value: num(min, locale) });
    if (min <= FAST_MIN)
      return (
        <Badge>
          <AnIcon name="check" />
          {text}
        </Badge>
      );
    if (min > SLOW_MIN)
      return (
        <Badge tone="danger">
          <AnIcon name="warning" />
          {text}
        </Badge>
      );
    return text;
  };

  return (
    <Card
      icon="staff"
      className={span}
      title={t('staff.title')}
      description={t('staff.description')}
      footer={
        <div className="an-table-legend">
          <span>
            <Badge tone="info">
              <AnIcon name="star" />
              {t('staff.best')}
            </Badge>
            {t('staff.legendBest')}
          </span>
          <span>
            <Badge>{t('staff.legendFast')}</Badge>
            {t('staff.legendFastText')}
          </span>
          <span>
            <Badge tone="danger">{t('staff.legendSlow')}</Badge>
            {t('staff.legendSlowText')}
          </span>
        </div>
      }
    >
      <div className="an-table-wrap" role="region" aria-label={t('staff.title')} tabIndex={0}>
        <table className="ui-table an-table">
          <thead>
            <tr>
              <th scope="col">{t('staff.colStaff')}</th>
              <th scope="col" className="an-num" title={t('staff.colLeadsTip')}>
                {t('staff.colLeads')}
              </th>
              <th scope="col" className="an-num" title={t('staff.colSoldTip')}>
                {t('staff.colSold')}
              </th>
              <th scope="col" className="an-num" title={t('staff.colConversionTip')}>
                {t('staff.colConversion')}
              </th>
              <th scope="col" className="an-num" title={t('staff.colReplyTip')}>
                {t('staff.colReply')}
              </th>
              <th scope="col" className="an-num">
                {t('staff.colAmount')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const isBest = !filtered && r === best;
              const conv = conversion(r);
              return (
                <tr key={r.id} className={isBest ? 'an-table__best' : undefined}>
                  <td>
                    <div className="an-person">
                      <span className="an-avatar" aria-hidden="true">
                        {initials(r.name)}
                      </span>
                      {isBest ? (
                        <div>
                          <div className="an-person__name">{r.name}</div>
                          <Badge tone="info">
                            <AnIcon name="star" />
                            {t('staff.best')}
                          </Badge>
                        </div>
                      ) : (
                        <div className="an-person__name">{r.name}</div>
                      )}
                    </div>
                  </td>
                  <td className="an-num">{num(r.leads, locale)}</td>
                  <td className="an-num">{num(r.sold, locale)}</td>
                  <td className="an-num">
                    <span className="an-conv">
                      <span className="an-conv__track" aria-hidden="true">
                        <i style={{ width: `${Math.round((conv / maxConv) * 100)}%` }} />
                      </span>
                      {isBest ? <b>{conv}%</b> : `${conv}%`}
                    </span>
                  </td>
                  <td className="an-num">{reply(r.firstReplyMin)}</td>
                  <td className="an-num">
                    {isBest ? <b>{num(r.amount, locale)}</b> : num(r.amount, locale)}
                  </td>
                </tr>
              );
            })}
          </tbody>
          {!filtered && (
            <tfoot>
              <tr>
                <td>{t('staff.total')}</td>
                <td className="an-num">{num(total.leads, locale)}</td>
                <td className="an-num">{num(total.sold, locale)}</td>
                <td className="an-num">
                  {total.leads ? Math.round((total.sold / total.leads) * 100) : 0}%
                </td>
                <td className="an-num">—</td>
                <td className="an-num">{num(total.amount, locale)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </Card>
  );
}
