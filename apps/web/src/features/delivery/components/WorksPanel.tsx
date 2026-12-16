import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button, Input, Select } from '@/ui';
import { dayOf, daysBetween, money, monthOf } from '../format';
import { DlIcon } from '../icons';
import type { Master, MasterWork, Period, WorkStatus } from '../types';
import { Avatar, Chips, PeriodSwitch, Section } from './shared';

type StatusFilter = 'all' | WorkStatus;

export type WorksPanelProps = {
  today: string;
  masters: readonly Master[];
  works: readonly MasterWork[];
  onAdd: () => void;
  onConfirm: (work: MasterWork) => void;
  onDelete: (work: MasterWork) => void;
};

/** «15-dekabr, 2026» yoki «15.12.2026» → shu oydagi ISO sana; tushunarsiz bo'lsa `null`. */
function parseDay(raw: string, today: string): string | null {
  const m = /(\d{1,2})/.exec(raw);
  if (!m) return null;
  const day = Number(m[1]);
  if (day < 1 || day > 31) return null;
  return `${today.slice(0, 8)}${String(day).padStart(2, '0')}`;
}

export function WorksPanel({ today, masters, works, onAdd, onConfirm, onDelete }: WorksPanelProps) {
  const { t } = useTranslation('delivery');
  const monthsShort = t('monthsShort').split(',');
  const monthsLong = t('monthsLong').split(',');
  const monthsTitle = t('monthsTitle').split(',');
  // Standart «Shu oy»: oylik hisobi oy bo'yicha (maketdagi jadvalda oyning hamma ishlari).
  const [period, setPeriod] = useState<Period>('month');
  const [dateText, setDateText] = useState(() =>
    t('dateLong', {
      day: dayOf(today),
      month: monthsLong[monthOf(today)],
      year: today.slice(0, 4),
    }),
  );
  const [masterId, setMasterId] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');

  const anchor = parseDay(dateText, today) ?? today;
  const inPeriod = (w: MasterWork) => {
    const diff = daysBetween(anchor, w.date);
    if (period === 'today') return diff === 0;
    if (period === 'week') return diff >= 0 && diff <= 6;
    return monthOf(w.date) === monthOf(anchor) && diff >= 0;
  };
  const scoped = works.filter((w) => inPeriod(w) && (!masterId || w.masterId === masterId));
  const visible = status === 'all' ? scoped : scoped.filter((w) => w.status === status);
  const byId = new Map(masters.map((m) => [m.id, m]));

  return (
    <>
      <Section
        icon="master"
        title={t('masters.title')}
        count={masters.length}
        hint={t('masters.hint', {
          month: t('monthYear', { month: monthsTitle[monthOf(today)], year: today.slice(0, 4) }),
        })}
        className="dl-mb"
      >
        <div className="dl-masters">
          {masters.map((m) => {
            const mine = works.filter((w) => w.masterId === m.id);
            const todays = mine.filter((w) => w.date === today);
            const pending = mine.filter((w) => w.status === 'pending');
            return (
              <div className="dl-master" key={m.id}>
                <div className="dl-master__head">
                  <Avatar initials={m.initials} size="lg" presence="online" />
                  <div className="dl-grow">
                    <div className="dl-master__name">{m.name}</div>
                    <div className="dl-master__sub">
                      {t('masters.today', {
                        count: todays.length,
                        sum: money(todays.reduce((s, w) => s + w.price, 0)),
                      })}
                    </div>
                  </div>
                  <Link
                    className="ui-button"
                    data-variant="secondary"
                    data-size="sm"
                    to="/payroll"
                    aria-label={`${t('masters.salary')}: ${m.name}`}
                  >
                    <DlIcon name="money" />
                    {t('masters.salary')}
                  </Link>
                </div>
                <div className="dl-master__body">
                  <div className="dl-line">
                    <span>{t('masters.services')}</span>
                    <b>
                      {t('masters.servicesValue', { count: m.monthCount, sum: money(m.monthSum) })}
                    </b>
                  </div>
                  <div className="dl-line">
                    <span>{t('masters.share')}</span>
                    <b>{m.percent} %</b>
                  </div>
                  <div className="dl-line">
                    <span>{t('masters.pending')}</span>
                    <b>
                      <span className="ui-badge">
                        {t('masters.pendingValue', {
                          count: pending.length,
                          sum: money(pending.reduce((s, w) => s + w.masterPay, 0)),
                        })}
                      </span>
                    </b>
                  </div>
                  <div className="dl-line">
                    <span>{t('masters.fines')}</span>
                    <b className={m.fines > 0 ? 'dl-debt' : undefined}>
                      {m.fines > 0 ? `−${money(m.fines)}` : '0'}
                    </b>
                  </div>
                  <div className="dl-total">
                    <span className="dl-muted">{t('masters.total')}</span>
                    <b>
                      {money(m.monthSum - m.fines)} <small>{t('som')}</small>
                    </b>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </Section>

      <div className="dl-filters">
        <span className="dl-filters__label">
          <DlIcon name="filter" />
          {t('filter.label')}
        </span>
        <div className="dl-fgroup">
          <span className="dl-fname">{t('filter.period')}</span>
          <PeriodSwitch
            value={period}
            onChange={setPeriod}
            label={t('filter.period')}
            labels={{ today: t('filter.today'), week: t('filter.week'), month: t('filter.month') }}
          />
          <label className="dl-input-ico">
            <DlIcon name="calendar" />
            <Input
              className="dl-date"
              value={dateText}
              onChange={(e) => setDateText(e.target.value)}
              aria-label={t('filter.date')}
            />
          </label>
        </div>
        <span className="dl-sep" />
        <Select
          className="dl-master-select"
          aria-label={t('filter.master')}
          value={masterId}
          onChange={(e) => setMasterId(e.target.value)}
          placeholder={t('filter.allMasters')}
          options={masters.map((m) => ({ value: m.id, label: m.name }))}
        />
        <span className="dl-sep" />
        <div className="dl-fgroup">
          <span className="dl-fname">{t('filter.status')}</span>
          <Chips
            label={t('filter.status')}
            value={status}
            onChange={setStatus}
            items={[
              { value: 'all', label: t('works.all') },
              { value: 'confirmed', label: t('works.confirmed') },
              {
                value: 'pending',
                label: t('works.pending'),
                count: scoped.filter((w) => w.status === 'pending').length,
              },
            ]}
          />
        </div>
      </div>

      <Section
        icon="master"
        title={t('works.title')}
        count={visible.length}
        hint={t('works.hint')}
        actions={
          <Button variant="primary" onClick={onAdd}>
            <DlIcon name="plus" />
            {t('works.add')}
          </Button>
        }
        footer={<span className="dl-foot-note">{t('works.footer')}</span>}
      >
        <div className="dl-legend">
          <div className="dl-legend__items">
            <span className="dl-legend__item" data-c="strong">
              {t('works.legend')}
            </span>
          </div>
        </div>
        <div className="dl-table-wrap">
          <table className="dl-table dl-table--works">
            <thead>
              <tr>
                <th scope="col">{t('works.date')}</th>
                <th scope="col">{t('works.master')}</th>
                <th scope="col">{t('works.client')}</th>
                <th scope="col">{t('works.work')}</th>
                <th scope="col" className="dl-num">
                  {t('works.price')}
                </th>
                <th scope="col" className="dl-num">
                  {t('works.pay')}
                </th>
                <th scope="col">{t('works.status')}</th>
                <th scope="col">
                  <span className="ui-visually-hidden">{t('works.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.length === 0 && (
                <tr className="dl-group-row">
                  <td colSpan={8}>
                    <div className="dl-empty" role="status">
                      <span className="dl-empty__icon">
                        <DlIcon name="master" />
                      </span>
                      <h3>{t('works.emptyTitle')}</h3>
                      <p>{t('empty.text')}</p>
                    </div>
                  </td>
                </tr>
              )}
              {visible.map((w) => {
                const m = byId.get(w.masterId);
                return (
                  <tr key={w.id} data-pending={w.status === 'pending' || undefined}>
                    <td className="dl-nowrap dl-tnum">
                      {t('dateTime', {
                        day: dayOf(w.date),
                        month: monthsShort[monthOf(w.date)],
                        time: w.time,
                      })}
                    </td>
                    <td>
                      <div className="dl-person">
                        {m && <Avatar initials={m.initials} size="sm" />}
                        {m?.short}
                      </div>
                    </td>
                    <td>
                      <span className="dl-client">{w.client}</span>
                      <div className="dl-car">{w.car}</div>
                    </td>
                    <td>
                      {w.title}
                      {w.free && <span className="dl-muted"> {t('works.freeMark')}</span>}
                    </td>
                    <td className="dl-num dl-nowrap">{money(w.price)}</td>
                    <td
                      className={
                        w.status === 'pending' ? 'dl-num dl-nowrap dl-muted' : 'dl-num dl-nowrap'
                      }
                    >
                      {money(w.masterPay)}
                    </td>
                    <td>
                      <span
                        className="ui-badge dl-dot"
                        data-tone={w.status === 'pending' ? 'warning' : undefined}
                      >
                        {t(w.status === 'pending' ? 'works.pending' : 'works.confirmed')}
                      </span>
                    </td>
                    <td className="dl-narrow">
                      <span className="dl-row-actions">
                        {w.status === 'pending' && (
                          <Button size="sm" onClick={() => onConfirm(w)}>
                            <DlIcon name="check" />
                            {t('works.confirm')}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          data-icon-only=""
                          className="dl-icon-btn"
                          aria-label={`${t('works.delete')}: ${w.title}`}
                          title={t('works.delete')}
                          onClick={() => onDelete(w)}
                        >
                          <DlIcon name="x" />
                        </Button>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>
    </>
  );
}
