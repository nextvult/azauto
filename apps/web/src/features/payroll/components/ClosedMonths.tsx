import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog, toast } from '@/ui';
import { downloadCsv } from '../csv';
import { monthName, num, usd } from '../format';
import { Ico } from '../icons';
import type { ClosedMonth, PayrollData } from '../types';
import { Section } from './parts';

/** Yopilgan oylar (maket: qotirilgan hisob, «Ochish» va CSV). */
export function ClosedMonths({ data }: { data: PayrollData }) {
  const { t } = useTranslation('payroll');
  const [open, setOpen] = useState<ClosedMonth | null>(null);
  const csv = (c: ClosedMonth) => {
    downloadCsv(`oylik-${c.month}.csv`, [
      [t('closed.month'), t('closed.usd'), t('closed.som'), t('closed.rate'), t('closed.at')],
      [monthName(t, c.month), c.usd.toFixed(2), String(c.som), String(c.rate), c.closedAt ?? ''],
    ]);
    toast.success(t('csvDone'));
  };
  return (
    <Section icon="arxiv" title={t('closed.title')} hint={t('closed.hint')}>
      <div className="pr-table-wrap">
        <table className="pr-table pr-table--dense">
          <caption className="pr-sr">{t('closed.title')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('closed.month')}</th>
              <th scope="col" className="pr-num">
                {t('closed.usd')}
              </th>
              <th scope="col" className="pr-num">
                {t('closed.som')}
              </th>
              <th scope="col" className="pr-num">
                {t('closed.rate')}
              </th>
              <th scope="col">{t('closed.at')}</th>
              <th scope="col">
                <span className="pr-sr">{t('closed.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {data.closed.map((c) => (
              <tr key={c.month}>
                <td>
                  <b>{monthName(t, c.month)}</b>
                  {c.from && (
                    <span className="pr-faint">
                      {' '}
                      ·{' '}
                      {t('closed.from', {
                        day: c.from,
                        month: monthName(t, c.month).split(' ')[0],
                      })}
                    </span>
                  )}
                </td>
                <td className="pr-num">{usd(c.usd)}</td>
                <td className="pr-num">{num(c.som)}</td>
                <td className="pr-num">{num(c.rate)}</td>
                <td>{c.closedAt}</td>
                <td className="pr-num">
                  <Button size="sm" variant="ghost" onClick={() => setOpen(c)}>
                    {t('closed.open')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="pr-icon-btn"
                    aria-label={t('closed.csvOf', { month: monthName(t, c.month) })}
                    title={t('closed.csv')}
                    onClick={() => csv(c)}
                  >
                    <Ico name="yuklab-olish" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Dialog
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open ? monthName(t, open.month) : ''}
        description={t('closed.dialogHint')}
        width={460}
        footer={<Button onClick={() => setOpen(null)}>{t('close')}</Button>}
      >
        {open && (
          <dl className="pr-dl">
            <dt>{t('closed.usd')}</dt>
            <dd>{usd(open.usd)}</dd>
            <dt>{t('closed.som')}</dt>
            <dd>{num(open.som)}</dd>
            <dt>{t('closed.rate')}</dt>
            <dd>{num(open.rate)}</dd>
            {open.closedAt && (
              <>
                <dt>{t('closed.at')}</dt>
                <dd>{open.closedAt}</dd>
              </>
            )}
          </dl>
        )}
      </Dialog>
    </Section>
  );
}
