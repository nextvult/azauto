import { useState } from 'react';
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

type SortKey = 'name' | 'leads' | 'sold' | 'conv' | 'reply' | 'amount';
type Sort = { key: SortKey; dir: 'asc' | 'desc' } | null;

const VALUE: Record<SortKey, (r: StaffRow) => number | string> = {
  name: (r) => r.name,
  leads: (r) => r.leads,
  sold: (r) => r.sold,
  conv: conversion,
  reply: (r) => r.firstReplyMin,
  amount: (r) => r.amount,
};

function sortRows(rows: readonly StaffRow[], sort: Sort): readonly StaffRow[] {
  if (!sort) return rows;
  const get = VALUE[sort.key];
  const sign = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = get(a);
    const y = get(b);
    return (
      sign *
      (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y)))
    );
  });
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
  const [sort, setSort] = useState<Sort>(null);
  const sorted = sortRows(rows, sort);
  // Ustun bosilsa: sonlar — kattadan kichikka, ism — alifbo bo'yicha; yana bosilsa — teskari.
  const head = (key: SortKey, label: string, tip?: string) => {
    const active = sort?.key === key;
    const dir = active ? sort.dir : undefined;
    return (
      <th
        scope="col"
        className={key === 'name' ? undefined : 'an-num'}
        title={tip}
        aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : undefined}
      >
        <button
          type="button"
          className="an-sort"
          onClick={() =>
            setSort(
              active
                ? { key, dir: sort.dir === 'asc' ? 'desc' : 'asc' }
                : { key, dir: key === 'name' ? 'asc' : 'desc' },
            )
          }
        >
          {label}
          <span aria-hidden="true">{dir === 'asc' ? '↑' : dir === 'desc' ? '↓' : '↕'}</span>
        </button>
      </th>
    );
  };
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
              {head('name', t('staff.colStaff'))}
              {head('leads', t('staff.colLeads'), t('staff.colLeadsTip'))}
              {head('sold', t('staff.colSold'), t('staff.colSoldTip'))}
              {head('conv', t('staff.colConversion'), t('staff.colConversionTip'))}
              {head('reply', t('staff.colReply'), t('staff.colReplyTip'))}
              {head('amount', t('staff.colAmount'))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => {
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
