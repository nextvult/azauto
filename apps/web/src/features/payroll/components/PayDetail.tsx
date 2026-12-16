import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, toast } from '@/ui';
import {
  manualSum,
  okladUsd,
  payTotals,
  profitShare,
  replySum,
  round2,
  taskSum,
  toSom,
  totalUsd,
} from '../calc';
import { duration, minusUsd, monthName, num, plain, usd } from '../format';
import { Ico } from '../icons';
import { usePayrollLocalUpdate } from '../queries';
import type { CourierCalc, MasterCalc, PayEmployee, PayrollData, SalaryCalc } from '../types';
import { ActionDialog, type ActionKind } from './ActionDialog';
import { Avatar, Dash } from './parts';

/** Tanlangan xodim hisobi (maket `.tafsilot`): hisob-kitob qatorlari va manba jadvali. */
export function PayDetail({ data, e }: { data: PayrollData; e: PayEmployee }) {
  const { t } = useTranslation('payroll');
  const [action, setAction] = useState<ActionKind | null>(null);
  const update = usePayrollLocalUpdate(data.month);
  const rate = data.rate;
  const closed = data.closed.some((c) => c.month === data.month);
  const c = e.calc;
  const monthWord = t(`months.${Number(data.month.slice(5)) - 1}`).toLowerCase();

  const closeMonth = () => {
    const fund = payTotals(data.employees, rate).fund;
    update((d) => {
      d.closed.unshift({
        month: d.month,
        usd: fund,
        som: toSom(fund, rate),
        rate,
        closedAt: new Date().toLocaleString(t('locale'), {
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
        }),
      });
    });
    toast.success(t('detail.closedToast', { month: monthName(t, data.month) }));
  };

  return (
    <div className="pr-card pr-detail">
      <div className="pr-card__head">
        <div className="pr-row pr-gap-3">
          <Avatar name={e.name} size="lg" />
          <div>
            <h3 className="pr-card__title">
              {t('detail.title', { name: e.name, month: monthWord })}{' '}
              <span className="pr-badge pr-badge--primary">{t('detail.selected')}</span>
            </h3>
            <p className="pr-card__hint">
              {c.kind === 'salary'
                ? t('detail.hintSalary', {
                    role: t(`roles.${e.role}`),
                    rate: num(rate),
                    state: closed ? t('state.closed') : t('state.estimate'),
                  })
                : t('detail.hintWorks', { role: t(`roles.${e.role}`), rate: num(rate) })}
            </p>
          </div>
        </div>
        <div className="pr-card__actions">
          {c.kind === 'salary' ? (
            <>
              <Button size="sm" disabled={closed} onClick={() => setAction('profit')}>
                <Ico name="tahrir" />
                <span className="pr-wide-only">{t('detail.fix')}</span>
              </Button>
              <Button size="sm" disabled={closed} onClick={() => setAction('fine')}>
                <Ico name="plus" />
                {t('detail.fine')}
              </Button>
            </>
          ) : (
            <Button size="sm" disabled={closed} onClick={() => setAction('work')}>
              <Ico name="plus" />
              {t('detail.addWork')}
            </Button>
          )}
          {closed ? (
            <Badge variant="outline">{t('state.closed')}</Badge>
          ) : (
            <Button size="sm" variant="primary" onClick={() => setAction('close')}>
              <Ico name="qulf" />
              {t('detail.closeMonth')}
            </Button>
          )}
        </div>
      </div>
      <div className="pr-detail__body">
        {c.kind === 'salary' ? (
          <SalaryDetail e={e} c={c} rate={rate} />
        ) : c.kind === 'master' ? (
          <MasterDetail e={e} c={c} rate={rate} />
        ) : (
          <CourierDetail e={e} c={c} rate={rate} />
        )}
      </div>
      <ActionDialog
        kind={action}
        e={e}
        month={monthName(t, data.month)}
        onClose={() => setAction(null)}
        onCloseMonth={closeMonth}
        onApply={(fn) => {
          update((d) => {
            const target = d.employees.find((x) => x.id === e.id);
            if (target) fn(target, d.rate);
          });
        }}
      />
    </div>
  );
}

function Line({
  n,
  name,
  hint,
  value,
  neg,
  children,
}: {
  n: number | null;
  name: string;
  hint: ReactNode;
  value: ReactNode;
  neg?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="pr-fl">
      <span className="pr-fl__n">{n}</span>
      <div className="pr-fl__m">
        <div className="pr-fl__name">{name}</div>
        <div className="pr-fl__hint">{hint}</div>
        {children}
      </div>
      <div className={`pr-fl__q${neg ? ' pr-neg' : ''}`}>{value}</div>
    </div>
  );
}

function Total({ formula, total, rate }: { formula: string; total: number; rate: number }) {
  const { t } = useTranslation('payroll');
  return (
    <div className="pr-fl pr-fl--total">
      <span className="pr-fl__n" />
      <div className="pr-fl__m">
        <div className="pr-fl__name">{t('detail.total')}</div>
        <div className="pr-fl__hint">{formula}</div>
      </div>
      <div className="pr-fl__q">
        <b>{usd(total)}</b>
        <div className="pr-sub">{t('som', { v: num(toSom(total, rate)) })}</div>
      </div>
    </div>
  );
}

function More({ head, rows }: { head: ReactNode[]; rows: ReactNode[][] }) {
  const { t } = useTranslation('payroll');
  if (!rows.length) return null;
  return (
    <details className="pr-more">
      <summary>{t('detail.more')}</summary>
      <table className="pr-mini">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className={i >= head.length - 2 ? 'pr-num' : undefined}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j} className={j >= r.length - 2 ? 'pr-num' : undefined}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

const neg = (v: number) => <span className="pr-neg">{minusUsd(v)}</span>;

function SalaryDetail({ e, c, rate }: { e: PayEmployee; c: SalaryCalc; rate: number }) {
  const { t } = useTranslation('payroll');
  const oklad = okladUsd(c, rate);
  const profit = profitShare(c);
  const rs = replySum(c);
  const ts = taskSum(c);
  const ms = manualSum(e);
  const total = totalUsd(e, rate);
  const salesFromList = round2(c.orders.reduce((a, o) => a + o.usd, 0) + c.restOrders.usd);
  return (
    <>
      <div className="pr-col">
        <div className="pr-col__head">{t('detail.calcUsd')}</div>
        <div className="pr-fl__group">{t('detail.plus')}</div>
        <Line
          n={1}
          name={t('detail.oklad')}
          hint={t('detail.okladHint', { som: num(c.okladSom), rate: num(rate) })}
          value={usd(oklad)}
        />
        <Line
          n={2}
          name={t('detail.sales')}
          hint={t('detail.salesHint', { count: c.salesOrders })}
          value={usd(c.salesUsd)}
        />
        <Line
          n={3}
          name={t('detail.profit')}
          hint={t('detail.profitHint', { profit: usd(c.profitUsd), pct: c.profitPct })}
          value={usd(profit)}
        />
        <div className="pr-fl__group" data-tone="minus">
          {t('detail.minus')}
        </div>
        <Line
          n={4}
          name={t('detail.under')}
          hint={t('detail.underHint', { time: duration(t, c.underMin), rate: c.underRate })}
          value={minusUsd(c.underUsd)}
          neg
        />
        <Line
          n={5}
          name={t('detail.reply')}
          hint={t('detail.replyHint', { count: c.reply.length })}
          value={rs ? minusUsd(rs) : usd(0)}
          neg={rs > 0}
        >
          <More
            head={[t('detail.time'), t('detail.client'), t('detail.answer'), t('detail.penalty')]}
            rows={c.reply.map((x) => [
              x.at,
              x.client,
              x.replyMin === null ? (
                <span className="pr-danger">{t('detail.noAnswer')}</span>
              ) : (
                t('fmt.min', { m: x.replyMin })
              ),
              neg(x.usd),
            ])}
          />
        </Line>
        <Line
          n={6}
          name={t('detail.task')}
          hint={t('detail.taskHint', { count: c.tasks.length })}
          value={ts ? minusUsd(ts) : usd(0)}
          neg={ts > 0}
        >
          <More
            head={[
              t('detail.taskCol'),
              t('detail.client'),
              t('detail.due'),
              t('detail.delay'),
              t('detail.penalty'),
            ]}
            rows={c.tasks.map((x) => [
              x.task,
              x.client,
              x.due,
              t(x.open ? 'detail.daysOpen' : 'detail.days', { count: x.days }),
              neg(x.usd),
            ])}
          />
        </Line>
        <Line
          n={7}
          name={t('detail.manual')}
          hint={t('pcs', { count: c.manual.length })}
          value={ms ? minusUsd(ms) : usd(0)}
          neg={ms > 0}
        >
          <More
            head={[t('detail.time'), t('detail.reason'), t('detail.sum')]}
            rows={c.manual.map((x) => [x.date, x.reason, neg(x.usd)])}
          />
        </Line>
        <Total
          total={total}
          rate={rate}
          formula={`${plain(oklad)} + ${plain(c.salesUsd)} + ${plain(profit)} − ${plain(c.underUsd)} − (${plain(rs)} + ${plain(ts)} + ${plain(ms)})`}
        />
        <p className="pr-fl__hint pr-mt-2">{t('detail.formula')}</p>
      </div>
      <div className="pr-col">
        <div className="pr-col__head">{t('detail.ordersTitle')}</div>
        <table className="pr-table pr-table--dense pr-ord">
          <caption className="pr-sr">{t('detail.ordersTitle')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('detail.order')}</th>
              <th scope="col" className="pr-num">
                {t('detail.paid')}
              </th>
              <th scope="col">{t('detail.brands')}</th>
              <th scope="col" className="pr-num">
                {t('detail.share')}
              </th>
            </tr>
          </thead>
          <tbody>
            {c.orders.map((o) => (
              <tr key={o.no}>
                <td>
                  <b>{o.no}</b> <span className="pr-faint">· {o.date}</span>
                </td>
                <td className="pr-num">
                  {num(o.paid)}
                  <div className="pr-sub">
                    {o.pct}% / {num(o.full)}
                  </div>
                </td>
                <td className="pr-sm">{o.brands}</td>
                <td className="pr-num">
                  <b>{usd(o.usd)}</b>
                </td>
              </tr>
            ))}
            {c.restOrders.count > 0 && (
              <tr className="pr-ord__rest">
                <td colSpan={3} className="pr-muted">
                  {t('detail.restOrders', { count: c.restOrders.count })}
                </td>
                <td className="pr-num">
                  <b>{usd(c.restOrders.usd)}</b>
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3}>
                <b>{t('detail.salesTotal')}</b>
              </td>
              <td className="pr-num">
                <b>{usd(salesFromList)}</b>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}

function MasterDetail({ e, c, rate }: { e: PayEmployee; c: MasterCalc; rate: number }) {
  const { t } = useTranslation('payroll');
  const ms = manualSum(e);
  const total = totalUsd(e, rate);
  return (
    <>
      <div className="pr-col">
        <div className="pr-col__head">{t('detail.calc')}</div>
        <Line
          n={1}
          name={t('detail.worksDone')}
          hint={t('detail.worksDoneHint', { count: c.worksCount, som: num(c.worksSom) })}
          value={usd(c.worksUsd)}
        />
        <Line
          n={2}
          name={t('detail.pending')}
          hint={t('detail.pendingHint', { count: c.pendingCount, som: num(c.pendingSom) })}
          value={<Dash />}
        />
        <Line n={3} name={t('detail.oklad')} hint={t('detail.noOklad')} value={<Dash />} />
        <Line
          n={4}
          name={t('detail.manual')}
          hint={t('pcs', { count: c.manual.length })}
          value={ms ? minusUsd(ms) : <Dash />}
          neg={ms > 0}
        />
        <Total
          total={total}
          rate={rate}
          formula={ms ? `${plain(c.worksUsd)} − ${plain(ms)}` : plain(c.worksUsd)}
        />
      </div>
      <div className="pr-col">
        <div className="pr-col__head">{t('detail.worksList')}</div>
        <table className="pr-table pr-table--dense pr-ord">
          <caption className="pr-sr">{t('detail.worksList')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('detail.date')}</th>
              <th scope="col">{t('detail.work')}</th>
              <th scope="col">{t('detail.addedBy')}</th>
              <th scope="col" className="pr-num">
                {t('detail.sumSom')}
              </th>
            </tr>
          </thead>
          <tbody>
            {c.works.map((w, i) => (
              <tr key={i}>
                <td>{w.at}</td>
                <td>
                  {w.title} {w.car && <span className="pr-faint">· {w.car}</span>}
                </td>
                <td className="pr-faint">{t('detail.byBot', { name: w.by })}</td>
                <td className="pr-num">
                  <b>{num(w.som)}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function CourierDetail({ e, c, rate }: { e: PayEmployee; c: CourierCalc; rate: number }) {
  const { t } = useTranslation('payroll');
  const ms = manualSum(e);
  const total = totalUsd(e, rate);
  return (
    <>
      <div className="pr-col">
        <div className="pr-col__head">{t('detail.calc')}</div>
        <Line
          n={1}
          name={t('detail.deliveries')}
          hint={t('detail.deliveriesHint', { done: c.delivered, back: c.returned, way: c.onWay })}
          value={usd(c.deliveriesUsd)}
        />
        <Line
          n={2}
          name={t('detail.cash')}
          hint={t('detail.cashHint')}
          value={t('som', { v: num(c.cashSom) })}
        />
        <Line
          n={3}
          name={t('detail.manual')}
          hint={
            ms
              ? `${t('pcs', { count: c.manual.length })} · ${t('som', { v: num(toSom(ms, rate)) })}`
              : t('pcs', { count: 0 })
          }
          value={ms ? minusUsd(ms) : <Dash />}
          neg={ms > 0}
        />
        <Total
          total={total}
          rate={rate}
          formula={ms ? `${plain(c.deliveriesUsd)} − ${plain(ms)}` : plain(c.deliveriesUsd)}
        />
      </div>
      <div className="pr-col">
        <div className="pr-col__head">{t('detail.deliveries')}</div>
        <table className="pr-table pr-table--dense pr-ord">
          <caption className="pr-sr">{t('detail.deliveries')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('detail.date')}</th>
              <th scope="col">{t('detail.zone')}</th>
              <th scope="col">{t('detail.basis')}</th>
              <th scope="col" className="pr-num">
                {t('detail.pay')}
              </th>
            </tr>
          </thead>
          <tbody>
            {c.deliveries.map((d, i) => (
              <tr key={i}>
                <td>{d.date}</td>
                <td>
                  {d.zone} <Badge tone="success">{t('detail.delivered')}</Badge>
                </td>
                <td className="pr-faint">{t('detail.zonePrice')}</td>
                <td className="pr-num">
                  <b>{num(d.som)}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
