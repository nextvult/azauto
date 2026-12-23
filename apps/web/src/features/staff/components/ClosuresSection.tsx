import type { PayrollClosure } from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePermission } from '@/auth/usePermission';
import { Badge, Button, Chip, Dialog, ErrorState, SkeletonList, Table, toast } from '@/ui';
import { staffApi } from '../api';
import { staffErrorMessage } from '../errors';
import { useStaffFormat } from '../format';
import { Ico } from '../icons';
import { useClosure, useClosures, useDeleteClosure } from '../queries';
import { Block, TwoStepButton } from './parts';

/**
 * «Yopilgan oylar» (tz/07 5.14.3, manba 5.9): oy, versiya, jami $ va so'm, yopilgan sana, kim
 * yopgan. «Ochish» — saqlangan sana, $, so'm, kurs, CSV; admin — ikki bosqichli «O'chirish».
 * Admin «Hammasi» bilan almashtirilgan va o'chirilganlarini ham ko'radi (`?all=true`).
 */
export function ClosuresSection({ userId }: { userId: string }) {
  const { t } = useTranslation('payroll');
  const f = useStaffFormat();
  const canAll = usePermission('payroll.readAll');
  const [all, setAll] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const q = useClosures(userId, all && canAll);

  return (
    <Block
      title={t('closures.title')}
      titleId="st-closures"
      actions={
        canAll ? (
          <Chip pressed={all} onClick={() => setAll((v) => !v)}>
            {t('closures.all')}
          </Chip>
        ) : undefined
      }
    >
      {q.isPending ? (
        <SkeletonList rows={2} label={t('loading')} />
      ) : q.isError ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : !q.data.items.length ? (
        <p className="st-muted st-empty-line">{t('closures.empty')}</p>
      ) : (
        <Table<PayrollClosure>
          aria-label={t('closures.title')}
          rows={q.data.items}
          rowKey={(r) => r.id}
          density="compact"
          mobile="cards"
          columns={[
            {
              key: 'month',
              header: t('closures.month'),
              primary: true,
              cell: (r) => f.month(r.month),
            },
            { key: 'v', header: t('closures.version'), cell: (r) => `v${r.version}` },
            {
              key: 'sum',
              header: t('closures.total'),
              align: 'end',
              cell: (r) => (
                <span className="st-total">
                  <b>{f.usd(r.totalUsd)}</b>
                  <span className="st-muted">{f.som(r.totalUzs)}</span>
                </span>
              ),
            },
            {
              key: 'at',
              header: t('closures.closedAt'),
              hideOnMobile: true,
              cell: (r) => (
                <span className="st-total">
                  {f.dateTime(r.closedAt)}
                  {r.closedByName && <span className="st-muted">{r.closedByName}</span>}
                </span>
              ),
            },
            {
              key: 'state',
              header: t('closures.state'),
              cell: (r) =>
                r.deletedAt ? (
                  <Badge tone="danger">{t('closures.deleted')}</Badge>
                ) : r.supersededAt ? (
                  <Badge>{t('closures.superseded')}</Badge>
                ) : (
                  <Badge tone="success">{t('closures.active')}</Badge>
                ),
            },
            {
              key: 'open',
              header: <span className="st-sr">{t('closures.open')}</span>,
              align: 'end',
              cell: (r) => (
                <Button size="sm" onClick={() => setOpenId(r.id)}>
                  {t('closures.open')}
                </Button>
              ),
            },
          ]}
        />
      )}
      {openId && <ClosureDialog id={openId} onClose={() => setOpenId(null)} />}
    </Block>
  );
}

async function downloadCsv(id: string, filename: string): Promise<void> {
  const blob = await staffApi.closureCsv(id);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ClosureDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation('payroll');
  const f = useStaffFormat();
  const canManage = usePermission('payroll.manage');
  const q = useClosure(id);
  const del = useDeleteClosure();
  const [busy, setBusy] = useState(false);
  const c = q.data;
  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title={c ? t('closures.dialogTitle', { month: f.month(c.month), v: c.version }) : ''}
      footer={
        <>
          {c && canManage && !c.deletedAt && (
            <TwoStepButton
              variant="danger-ghost"
              label={t('closures.delete')}
              confirmLabel={t('closures.confirmDelete')}
              disabled={del.isPending}
              onConfirm={() =>
                del.mutate(id, {
                  onSuccess: () => {
                    toast.success(t('closures.deletedToast'));
                    onClose();
                  },
                })
              }
            />
          )}
          {c && (
            <Button
              disabled={busy}
              onClick={() => {
                setBusy(true);
                downloadCsv(id, `payroll-${c.month}-v${c.version}.csv`)
                  .catch((e: unknown) => toast.error(staffErrorMessage(e)))
                  .finally(() => setBusy(false));
              }}
            >
              <Ico name="yuklab-olish" />
              {t('closures.csv')}
            </Button>
          )}
          <Button onClick={onClose}>{t('form.close')}</Button>
        </>
      }
    >
      {q.isPending ? (
        <SkeletonList rows={4} label={t('loading')} />
      ) : q.isError || !c ? (
        <ErrorState onRetry={() => void q.refetch()} />
      ) : (
        <dl className="st-dl">
          {c.name && (
            <>
              <dt>{t('closures.employee')}</dt>
              <dd>{c.name}</dd>
            </>
          )}
          <dt>{t('closures.closedAt')}</dt>
          <dd>{f.dateTime(c.closedAt)}</dd>
          <dt>{t('closures.usd')}</dt>
          <dd>{f.usd(c.totalUsd)}</dd>
          <dt>{t('closures.uzs')}</dt>
          <dd>{f.som(c.totalUzs)}</dd>
          <dt>{t('closures.rate')}</dt>
          <dd>
            {f.num(c.rate)}{' '}
            <span className="st-muted">
              {t(`rateSource.${c.rateSource}`, { defaultValue: c.rateSource })}
            </span>
          </dd>
          {c.deletedAt && (
            <>
              <dt>{t('closures.deleted')}</dt>
              <dd>
                {f.dateTime(c.deletedAt)}
                {c.deleteReason ? ` · ${c.deleteReason}` : ''}
              </dd>
            </>
          )}
        </dl>
      )}
    </Dialog>
  );
}
