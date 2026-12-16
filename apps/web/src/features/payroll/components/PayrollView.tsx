import { useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Banner, Button, toast } from '@/ui';
import {
  baseUsd,
  fundSom,
  manualSum,
  payTotals,
  profitShare,
  replySum,
  taskSum,
  toSom,
  totalUsd,
} from '../calc';
import { duration, minusUsd, monthName, num, usd } from '../format';
import { Ico } from '../icons';
import type { PayEmployee, PayrollData } from '../types';
import { downloadCsv } from '../csv';
import { Dash, Person, Section, Stat } from './parts';
import { PayDetail } from './PayDetail';
import '../pay.css';

const XODIM = 'xodim';

/** «Oylik» ko'rinishi (admin): fond, xodimlar jadvali, tanlangan xodim hisobi. Yopilgan oylar — `/payroll/closed`. */
export function PayrollView({ data }: { data: PayrollData }) {
  const { t } = useTranslation('payroll');
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  // Tanlangan xodim URL'da (`?xodim=<id>`): havola bilan ulashiladi, «orqaga» panelni yopadi.
  const selectedId = params.get(XODIM) ?? '';
  const select = (id: string) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        next.set(XODIM, id);
        return next;
      },
      // Panel ochiqligida boshqa qator — tarixni ko'paytirmaydi (bitta «orqaga» yopadi).
      { replace: Boolean(selectedId), state: { [XODIM]: true }, preventScrollReset: true },
    );
  const close = () => {
    if ((location.state as Record<string, unknown> | null)?.[XODIM]) void navigate(-1);
    else
      setParams(
        (p) => {
          const next = new URLSearchParams(p);
          next.delete(XODIM);
          return next;
        },
        { replace: true, preventScrollReset: true },
      );
  };
  const rate = data.rate;
  const tot = payTotals(data.employees, rate);
  const month = monthName(t, data.month, true);
  const closed = data.closed.some((c) => c.month === data.month);
  const selected = data.employees.find((e) => e.id === selectedId);
  // Yopilayotgan panel oxirgi xodim bilan chiqib ketadi (chiqish animatsiyasi, `Drawer open`).
  const [shown, setShown] = useState(selected);
  if (selected && selected !== shown) setShown(selected);

  const exportCsv = () => {
    downloadCsv(`oylik-${data.month}.csv`, [
      [
        t('table.employee'),
        t('table.base'),
        t('table.sales'),
        t('table.profit'),
        t('table.under'),
        t('table.reply'),
        t('table.task'),
        t('table.manual'),
        t('table.total'),
        t('table.totalSom'),
      ],
      ...data.employees.map((e) => {
        const c = e.calc;
        const s = c.kind === 'salary';
        return [
          e.name,
          baseUsd(e, rate).toFixed(2),
          s ? c.salesUsd.toFixed(2) : '',
          s ? profitShare(c).toFixed(2) : '',
          // Jadvaldagi «—» bilan bir xil: nol ushlanma — bo'sh katak.
          s && c.underUsd ? (-c.underUsd).toFixed(2) : '',
          s && replySum(c) ? (-replySum(c)).toFixed(2) : '',
          s && taskSum(c) ? (-taskSum(c)).toFixed(2) : '',
          manualSum(e) ? (-manualSum(e)).toFixed(2) : '',
          totalUsd(e, rate).toFixed(2),
          String(toSom(totalUsd(e, rate), rate)),
        ];
      }),
    ]);
    toast.success(t('csvDone'));
  };

  const roleSummary = [
    tot.byRole.operator && t('stats.operators', { count: tot.byRole.operator }),
    tot.byRole.wholesale && t('stats.wholesale', { count: tot.byRole.wholesale }),
    tot.byRole.master && t('stats.master', { count: tot.byRole.master }),
    tot.byRole.courier && t('stats.courier', { count: tot.byRole.courier }),
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      {selectedId && !selected && (
        // Xodimlar/Nazorat sahifalaridan kelgan haqiqiy xodim namunada yo'q (backend kelguncha).
        <Banner tone="info" onClose={close}>
          {t('notInDemo')}
        </Banner>
      )}
      <div className="pr-stats">
        <Stat
          className="pr-stat--fund"
          icon="pul"
          label={t('stats.fund', { month })}
          value={usd(tot.fund)}
          foot={t('stats.fundFoot', {
            som: num(fundSom(data.employees, rate)),
            rate: num(rate),
            state: closed ? t('state.closed') : t('state.open'),
          })}
        />
        <Stat
          icon="karta"
          label={t('stats.base')}
          value={usd(tot.oklad + tot.works)}
          foot={t('stats.baseFoot', { oklad: usd(tot.oklad), works: usd(tot.works) })}
        />
        <Stat
          icon="foiz"
          label={t('stats.shares')}
          value={usd(tot.sales + tot.profit)}
          foot={t('stats.sharesFoot', { sales: usd(tot.sales), profit: usd(tot.profit) })}
        />
        <Stat
          icon="trend-past"
          label={t('stats.deductions')}
          value={minusUsd(tot.deductions)}
          negative
          foot={t('stats.deductionsFoot')}
        />
        <Stat
          icon="xodimlar"
          label={t('stats.counted')}
          value={tot.count}
          unit={t('stats.pcs')}
          foot={roleSummary}
        />
      </div>

      <Section
        icon="xodimlar"
        title={
          <>
            {t('table.title')}{' '}
            <span className="pr-badge">{t('table.count', { count: tot.count })}</span>
          </>
        }
        hint={t('table.hint', {
          month: t(`months.${Number(data.month.slice(5)) - 1}`),
          count: tot.count,
        })}
        actions={
          <Button size="sm" onClick={exportCsv}>
            <Ico name="yuklab-olish" />
            {t('csv')}
          </Button>
        }
        footer={
          <>
            <span>
              <b>{t('table.formulaTotal')}</b> {t('table.formula')}
            </span>
            <span className="pr-ml-auto">{t('table.rules')}</span>
          </>
        }
      >
        <div className="pr-table-wrap">
          <table className="pr-table pr-table--pay">
            <caption className="pr-sr">{t('table.title')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('table.employee')}</th>
                <Th tip={t('table.baseTip')}>{t('table.base')}</Th>
                <Th tip={t('table.salesTip')}>{t('table.sales')}</Th>
                <Th tip={t('table.profitTip')}>{t('table.profit')}</Th>
                <Th tip={t('table.underTip')}>{t('table.under')}</Th>
                <Th tip={t('table.replyTip')}>{t('table.reply')}</Th>
                <Th tip={t('table.taskTip')}>{t('table.task')}</Th>
                <Th tip={t('table.manualTip')}>{t('table.manual')}</Th>
                <Th tip={t('table.totalTip')}>{t('table.total')}</Th>
              </tr>
            </thead>
            <tbody>
              {data.employees.map((e) => (
                <PayRow
                  key={e.id}
                  e={e}
                  rate={rate}
                  selected={e.id === selectedId}
                  onSelect={() => select(e.id)}
                />
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>{t('table.footer', { count: tot.count })}</td>
                <td className="pr-num">{usd(tot.oklad + tot.works)}</td>
                <td className="pr-num">{usd(tot.sales)}</td>
                <td className="pr-num">{usd(tot.profit)}</td>
                <td className="pr-num pr-neg">{minusUsd(tot.under)}</td>
                <td className="pr-num pr-neg">{minusUsd(tot.reply)}</td>
                <td className="pr-num pr-neg">{minusUsd(tot.task)}</td>
                <td className="pr-num pr-neg">{minusUsd(tot.manual)}</td>
                <td className="pr-num">
                  <b>{usd(tot.fund)}</b>
                  <div className="pr-sub">
                    {t('som', { v: num(fundSom(data.employees, rate)) })}
                  </div>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Section>

      {shown && <PayDetail data={data} e={shown} open={Boolean(selected)} onClose={close} />}
    </>
  );
}

function Th({ tip, children }: { tip: string; children: string }) {
  return (
    <th scope="col" className="pr-num">
      <span className="pr-tip" title={tip}>
        {children}
      </span>
    </th>
  );
}

function Neg({ usd: v, sub }: { usd: number; sub: string }) {
  if (!v) return <Dash />;
  return (
    <>
      <span className="pr-neg">{minusUsd(v)}</span>
      <div className="pr-sub">{sub}</div>
    </>
  );
}

function PayRow({
  e,
  rate,
  selected,
  onSelect,
}: {
  e: PayEmployee;
  rate: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation('payroll');
  const c = e.calc;
  const total = totalUsd(e, rate);
  const manual = manualSum(e);
  return (
    <tr data-selected={selected || undefined} onClick={onSelect}>
      <td>
        <button type="button" className="pr-rowbtn" aria-pressed={selected}>
          <Person name={e.name} role={e.role} />
        </button>
      </td>
      {c.kind === 'salary' ? (
        <>
          <td className="pr-num">{usd(baseUsd(e, rate))}</td>
          <td className="pr-num">{usd(c.salesUsd)}</td>
          <td className="pr-num">{usd(profitShare(c))}</td>
          <td className="pr-num">
            <Neg usd={c.underUsd} sub={duration(t, c.underMin)} />
          </td>
          <td className="pr-num">
            <Neg usd={replySum(c)} sub={t('pcs', { count: c.reply.length })} />
          </td>
          <td className="pr-num">
            <Neg usd={taskSum(c)} sub={t('pcs', { count: c.tasks.length })} />
          </td>
        </>
      ) : (
        <>
          <td className="pr-num">
            <span
              title={t(c.kind === 'master' ? 'table.worksTip' : 'table.deliveriesTip', {
                som: num(c.kind === 'master' ? c.worksSom : Math.round(c.deliveriesUsd * rate)),
              })}
            >
              {usd(baseUsd(e, rate))}
            </span>
            <div className="pr-sub">{t('table.works')}</div>
          </td>
          <td className="pr-num">
            <Dash />
          </td>
          <td className="pr-num">
            <Dash />
          </td>
          <td className="pr-num">
            <Dash />
          </td>
          <td className="pr-num">
            <Dash />
          </td>
          <td className="pr-num">
            <Dash />
          </td>
        </>
      )}
      <td className="pr-num">
        <Neg usd={manual} sub={t('pcs', { count: c.manual.length })} />
      </td>
      <td className="pr-num pr-total">
        <b>{usd(total)}</b>
        <div className="pr-sub">{t('som', { v: num(toSom(total, rate)) })}</div>
      </td>
    </tr>
  );
}
