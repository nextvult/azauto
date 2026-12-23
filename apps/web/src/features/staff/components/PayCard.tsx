import type { PayrollCardResponse, PayrollDetailComponent } from '@azauto/shared';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { usePermission } from '@/auth/usePermission';
import {
  Badge,
  Button,
  Chip,
  ErrorState,
  Refreshing,
  Section,
  SkeletonGroup,
  SkeletonSection,
} from '@/ui';
import { useStaffFormat } from '../format';
import { Ico } from '../icons';
import { currentMonth } from '../month';
import { usePayrollCard, usePayrollDetails } from '../queries';
import { CloseMonthDialog, FineDialog, ProfitDialog } from './PayActions';
import { PayDetailsDialog } from './PayDetailsDialog';
import { Avatar } from './parts';

type Action = 'profit' | 'fine' | 'close' | null;

/**
 * Xodim oylik kartasi (manba 05 § 5.6, tz/07 5.12.13): Oklad, Sotuvdan ulush, Foydadan ulush,
 * Kam ishlangan vaqt, Javob kechikishi, Vazifa kechikishi, Qo'lda jarimalar, Jami ($ va so'm).
 * Admin (`payroll.manage`): «Tuzatish» (foyda), «Jarima», «Oyni yopish». Yopilgan oyda snapshot,
 * admin «Joriy hisob» bilan `?live=true` ni ko'radi (5.12.13). Hisob faqat serverda (5.9.1).
 */
export function PayCard({ userId, name, month }: { userId: string; name: string; month: string }) {
  const { t } = useTranslation('payroll');
  const f = useStaffFormat();
  const canManage = usePermission('payroll.manage');
  const canAll = usePermission('payroll.readAll');
  const [live, setLive] = useState(false);
  const [action, setAction] = useState<Action>(null);
  const [details, setDetails] = useState<PayrollDetailComponent | null>(null);
  const card = usePayrollCard(userId, month, live && canAll);

  if (card.isPending)
    return (
      <SkeletonGroup label={t('loading')}>
        <SkeletonSection body={420} />
      </SkeletonGroup>
    );
  if (card.isError) return <ErrorState onRetry={() => void card.refetch()} />;
  const c = card.data;
  const closed = c.state === 'CLOSED';
  const cmp = c.components;
  const canClose = canManage && month <= currentMonth();

  const actions = (
    <>
      {closed ? (
        <Badge tone="success">
          {t('state.closedVersion', {
            v: c.closure?.version ?? '',
            date: c.closure ? f.date(c.closure.closedAt) : '',
          })}
        </Badge>
      ) : (
        <Badge>{t('state.live')}</Badge>
      )}
      {canAll && (closed || live) && (
        <Chip pressed={live} onClick={() => setLive((v) => !v)}>
          {t('card.liveToggle')}
        </Chip>
      )}
      {canManage && cmp.profitShare && (
        <Button size="sm" onClick={() => setAction('profit')}>
          <Ico name="tahrir" />
          {t('card.fix')}
        </Button>
      )}
      {canClose && (
        <Button size="sm" variant="primary" onClick={() => setAction('close')}>
          <Ico name="qulf" />
          {t('card.close')}
        </Button>
      )}
    </>
  );

  return (
    <Section
      className="st-pay"
      icon={<Avatar name={name} />}
      title={t('card.title', { name, month: f.month(month) })}
      actions={actions}
    >
      <Refreshing busy={card.isPlaceholderData}>
        <PayLines
          c={c}
          onDetails={setDetails}
          onFine={canManage ? () => setAction('fine') : null}
        />
        {cmp.salesShare && <SalesOrders userId={userId} month={month} live={live && canAll} />}
      </Refreshing>
      <ProfitDialog
        open={action === 'profit'}
        onClose={() => setAction(null)}
        userId={userId}
        month={month}
        current={cmp.profitShare?.profitUsd ?? '0'}
      />
      <FineDialog
        open={action === 'fine'}
        onClose={() => setAction(null)}
        userId={userId}
        month={month}
      />
      <CloseMonthDialog
        open={action === 'close'}
        onClose={() => setAction(null)}
        userId={userId}
        name={name}
        month={month}
        reclose={closed}
      />
      {details && (
        <PayDetailsDialog
          userId={userId}
          month={month}
          live={live && canAll}
          component={details}
          canDelete={canManage && !closed && !live}
          onClose={() => setDetails(null)}
        />
      )}
    </Section>
  );
}

function Line({
  n,
  name,
  hint,
  value,
  minus,
  extra,
}: {
  n: number;
  name: string;
  hint?: ReactNode;
  value: string;
  minus?: boolean;
  extra?: ReactNode;
}) {
  const f = useStaffFormat();
  const zero = Number(value) === 0;
  return (
    <li className="st-line">
      <span className="st-line__n" aria-hidden="true">
        {n}
      </span>
      <span className="st-line__main">
        <span className="st-line__name">{name}</span>
        {(hint || extra) && (
          <span className="st-line__hint">
            {hint}
            {extra}
          </span>
        )}
      </span>
      <span className={`st-line__value${minus && !zero ? ' st-neg' : ''}`}>
        {f.usd(value, { minus: minus ?? false })}
      </span>
    </li>
  );
}

function PayLines({
  c,
  onDetails,
  onFine,
}: {
  c: PayrollCardResponse;
  onDetails: (component: PayrollDetailComponent) => void;
  onFine: (() => void) | null;
}) {
  const { t } = useTranslation('payroll');
  const f = useStaffFormat();
  const cmp = c.components;
  const more = (component: PayrollDetailComponent, count: number) =>
    count > 0 ? (
      <Button size="sm" variant="ghost" onClick={() => onDetails(component)}>
        {t('card.more')}
      </Button>
    ) : null;
  let n = 0;
  return (
    <>
      <ol className="st-lines">
        <Line
          n={++n}
          name={t('card.salary')}
          value={cmp.salary.usd}
          hint={cmp.salary.configured ? f.som(cmp.salary.uzs) : t('card.salaryMissing')}
        />
        {cmp.salesShare && (
          <Line
            n={++n}
            name={t('card.sales')}
            value={cmp.salesShare.usd}
            hint={t('card.orders', { n: cmp.salesShare.orders })}
          />
        )}
        {cmp.profitShare && (
          <Line
            n={++n}
            name={t('card.profit')}
            value={cmp.profitShare.usd}
            hint={`${f.usd(cmp.profitShare.profitUsd)} × ${cmp.profitShare.percent}%`}
          />
        )}
        {cmp.undertime && (
          <Line
            n={++n}
            name={t('card.undertime')}
            value={cmp.undertime.usd}
            minus
            hint={t('card.undertimeHint', {
              time: f.duration(cmp.undertime.minutes),
              rate: f.num(cmp.undertime.uzsPerMinute),
            })}
          />
        )}
        {cmp.responsePenalty && (
          <Line
            n={++n}
            name={t('card.response')}
            value={cmp.responsePenalty.usd}
            minus
            hint={t('card.clients', { n: cmp.responsePenalty.cases })}
            extra={more('RESPONSE', cmp.responsePenalty.cases)}
          />
        )}
        {cmp.taskPenalty && (
          <Line
            n={++n}
            name={t('card.task')}
            value={cmp.taskPenalty.usd}
            minus
            hint={t('card.tasks', { n: cmp.taskPenalty.tasks })}
            extra={more('TASK', cmp.taskPenalty.tasks)}
          />
        )}
        <Line
          n={n + 1}
          name={t('card.fines')}
          value={cmp.manualFines.usd}
          minus
          hint={t('card.count', { n: cmp.manualFines.count })}
          extra={
            <>
              {more('FINES', cmp.manualFines.count)}
              {onFine && (
                <Button size="sm" variant="ghost" onClick={onFine}>
                  <Ico name="plus" />
                  {t('card.addFine')}
                </Button>
              )}
            </>
          }
        />
      </ol>
      <div className="st-pay__total">
        <span>{t('card.total')}</span>
        <span className="st-pay__sum">
          <b className={c.isNegative ? 'st-neg' : undefined}>{f.usd(c.totalUsd)}</b>
          <span className="st-muted">{f.som(c.totalUzs)}</span>
        </span>
      </div>
      {c.isNegative && <p className="st-warn">{t('card.negative')}</p>}
      <p className="st-muted st-pay__rate">
        {t('card.rate', { rate: f.num(c.rate.value), source: t(`rateSource.${c.rate.source}`) })}
      </p>
    </>
  );
}

/** «Ulush qaysi buyurtmalardan» (manba 5.6): qator bosilsa buyurtma ochiladi. */
function SalesOrders({ userId, month, live }: { userId: string; month: string; live: boolean }) {
  const { t } = useTranslation('payroll');
  const f = useStaffFormat();
  const navigate = useNavigate();
  const canOrders = usePermission('orders.create');
  const q = usePayrollDetails(userId, month, 'SALES', live);
  const rows = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <div className="st-orders">
      <h4>{t('orders.title')}</h4>
      {q.isPending ? null : !rows.length ? (
        <p className="st-muted">{t('orders.empty')}</p>
      ) : (
        <div className="ui-table-scroll">
          <table className="ui-table" data-density="compact">
            <thead>
              <tr>
                <th scope="col">{t('orders.order')}</th>
                <th scope="col" data-align="end">
                  {t('orders.paid')}
                </th>
                <th scope="col">{t('orders.brands')}</th>
                <th scope="col" data-align="end">
                  {t('orders.share')}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.orderId}
                  data-clickable={canOrders || undefined}
                  onClick={
                    canOrders
                      ? () => void navigate('/orders', { state: { open: r.orderId } })
                      : undefined
                  }
                >
                  <td>
                    №{r.number} <span className="st-muted">{f.date(r.createdAt)}</span>
                  </td>
                  <td data-align="end">{f.som(r.paidUzs)}</td>
                  <td>{r.brands.map((b) => `${b.brandName ?? '—'} ${b.percent}%`).join(', ')}</td>
                  <td data-align="end">{f.usd(r.shareUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {q.hasNextPage && (
        <Button size="sm" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
          {t('card.loadMore')}
        </Button>
      )}
    </div>
  );
}
