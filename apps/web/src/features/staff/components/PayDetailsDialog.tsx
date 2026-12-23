import type {
  PayrollDetailComponent,
  PayrollFineRow,
  PayrollResponseRow,
  PayrollTaskRow,
} from '@azauto/shared';
import { useTranslation } from 'react-i18next';
import { Badge, Button, Dialog, ErrorState, SkeletonList } from '@/ui';
import { useStaffFormat } from '../format';
import { useDeleteFine, usePayrollDetails } from '../queries';
import { TwoStepButton } from './parts';

/**
 * «batafsil» oynasi (tz/07 5.12.6–5.12.8, manba 5.2–5.4): javob kechikishi (sana-vaqt, mijoz,
 * necha daqiqada javob berildi yoki «javob berilmagan»), vazifa kechikishi (muddat, mijoz, kunlar,
 * «ochiq», summa), qo'lda jarimalar (vaqt, sabab, summa; admin — o'chirish).
 */
export function PayDetailsDialog({
  userId,
  month,
  live,
  component,
  canDelete,
  onClose,
}: {
  userId: string;
  month: string;
  live: boolean;
  component: Exclude<PayrollDetailComponent, 'SALES'> | PayrollDetailComponent;
  canDelete: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation('payroll');
  const f = useStaffFormat();
  const q = usePayrollDetails(userId, month, component, live);
  const del = useDeleteFine();
  const rows = q.data?.pages.flatMap((p) => p.items) ?? [];

  const head: string[] =
    component === 'RESPONSE'
      ? [t('details.time'), t('details.client'), t('details.reply')]
      : component === 'TASK'
        ? [t('details.due'), t('details.client'), t('details.days'), t('details.amount')]
        : [t('details.time'), t('details.reason'), t('details.amount')];

  const body = rows.map((raw) => {
    if (component === 'RESPONSE') {
      const r = raw as PayrollResponseRow;
      return (
        <tr key={r.messageId}>
          <td>{f.dateTime(r.receivedAt)}</td>
          <td>{r.clientName ?? '—'}</td>
          <td>
            {r.noReply ? (
              <Badge tone="danger">{t('details.noReply')}</Badge>
            ) : (
              t('details.replyMin', { n: r.replyMinutes ?? 0 })
            )}
          </td>
        </tr>
      );
    }
    if (component === 'TASK') {
      const r = raw as PayrollTaskRow;
      return (
        <tr key={r.taskId}>
          <td>
            {f.dateTime(r.dueAt)} {r.open && <Badge tone="warning">{t('details.open')}</Badge>}
          </td>
          <td>{r.clientName ?? '—'}</td>
          <td>{r.daysLate}</td>
          <td className="st-num st-neg">{f.usd(r.amountUsd, { minus: true })}</td>
        </tr>
      );
    }
    const r = raw as PayrollFineRow;
    return (
      <tr key={r.id}>
        <td>{f.dateTime(r.createdAt)}</td>
        <td>{r.reason ?? '—'}</td>
        <td className="st-num">
          <span className="st-neg">{f.usd(r.amountUsd, { minus: true })}</span>
          {canDelete && (
            <TwoStepButton
              size="sm"
              variant="ghost"
              aria-label={t('details.deleteFine')}
              label="✕"
              confirmLabel={t('details.confirmDelete')}
              disabled={del.isPending}
              onConfirm={() => del.mutate(r.id, { onSuccess: () => void q.refetch() })}
            />
          )}
        </td>
      </tr>
    );
  });

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={t(`details.title.${component}`)}
      footer={<Button onClick={onClose}>{t('form.close')}</Button>}
    >
      {q.isPending ? (
        <SkeletonList rows={4} label={t('loading')} />
      ) : q.isError ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : !rows.length ? (
        <p className="st-muted">{t('details.empty')}</p>
      ) : (
        <table className="st-mini">
          <thead>
            <tr>
              {head.map((h, i) => (
                <th key={h} scope="col" className={i === head.length - 1 ? 'st-num' : undefined}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{body}</tbody>
        </table>
      )}
      {q.hasNextPage && (
        <Button size="sm" disabled={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>
          {t('card.loadMore')}
        </Button>
      )}
    </Dialog>
  );
}
