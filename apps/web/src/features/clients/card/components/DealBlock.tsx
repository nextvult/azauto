import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { usePipelineStagesQuery, usePublicSettingsQuery } from '@/app/bootQueries';
import { usePermission } from '@/auth/usePermission';
import { Badge, Button, Field, Select, toast, usePresenceValue, type BadgeProps } from '@/ui';
import { ClientsIcon } from '../../icons';
import type { ClientCard, ClientCardDeal } from '../../types';
import { cardApi, type DealLose, type DealReopen, type DealSpam, type DealWin } from '../api';
import { useCardFormat } from '../format';
import { useDealAction } from '../queries';
import { LoseDialog, ReopenDialog, SpamDialog, WinDialog } from './DealDialogs';

type DialogKind = 'win' | 'lose' | 'spam' | 'reopen';
const WON = '__won__';
const LOST = '__lost__';

const TONE: Record<ClientCardDeal['status'], NonNullable<BadgeProps['tone']>> = {
  UNSORTED: 'info',
  OPEN: 'info',
  WON: 'success',
  LOST: 'danger',
  SPAM: 'warning',
};

function useDealActions(clientId: string) {
  const { t } = useTranslation('clientCard');
  const onError = (e: unknown) => toast.error(errorMessage(e));
  return {
    t,
    onError,
    win: useDealAction(clientId, (v: { id: string; body: DealWin }) => cardApi.win(v.id, v.body)),
    lose: useDealAction(clientId, (v: { id: string; body: DealLose }) =>
      cardApi.lose(v.id, v.body),
    ),
    spam: useDealAction(clientId, (v: { id: string; body: DealSpam }) =>
      cardApi.spam(v.id, v.body),
    ),
    reopen: useDealAction(clientId, (v: { id: string; body: DealReopen }) =>
      cardApi.reopen(v.id, v.body),
    ),
    stage: useDealAction(clientId, (v: { id: string; stageId: string; version: number }) =>
      cardApi.changeStage(v.id, { stageId: v.stageId, version: v.version }),
    ),
    accept: useDealAction(clientId, (id: string) => cardApi.accept(id)),
    unread: useDealAction(clientId, (id: string) => cardApi.markUnread(id)),
  };
}

/**
 * Manba 6.3 / 1.7: faol murojaat bloki — bosqich (doska bilan bir xil ro'yxat), «Sotildi»/
 * «Sotilmadi», «Spam», «Qabul qilish» (taqsimlanmagan), «O'qilmagan»; yopilganlar ro'yxati va
 * qayta ochish (1.9.2). Hech biri optimistic emas: tugma band, natija serverdan (F.5.5).
 */
export function DealBlock({ card }: { card: ClientCard }) {
  const { i18n } = useTranslation();
  const fmt = useCardFormat();
  const a = useDealActions(card.id);
  const { t } = a;
  const { data: stages = [] } = usePipelineStagesQuery(card.segment);
  const { data: settings } = usePublicSettingsQuery();
  const canReopenSpam = usePermission('deals.reopenSpam');
  const [liveDialog, setDialog] = useState<{ kind: DialogKind; deal: ClientCardDeal } | null>(null);
  // Yopilgan oyna chiqish animatsiyasi davomida oxirgi holat bilan chiziladi (`open={false}`).
  const { value: dialog, open: dialogOpen } = usePresenceValue(liveDialog);

  const deal = card.activeDeal;
  const ru = i18n.resolvedLanguage === 'ru';
  const stageName = (s: { nameUz: string; nameRu: string | null }) =>
    ru && s.nameRu ? s.nameRu : s.nameUz;
  const reasonName = (code: string | null) => {
    if (!code) return '';
    const r = settings?.['deals.lostReasons']?.find((x) => x.code === code);
    return r ? (ru && r.nameRu ? r.nameRu : r.nameUz) : code;
  };
  const canReopen = (d: ClientCardDeal) => d.status !== 'SPAM' || canReopenSpam;

  const close = () => {
    setDialog(null);
    for (const m of [a.win, a.lose, a.spam, a.reopen]) m.reset();
  };
  const done = (message: string) => () => {
    toast.success(message);
    close();
  };

  const onStage = (value: string) => {
    if (!deal) return;
    if (value === WON) return setDialog({ kind: 'win', deal });
    if (value === LOST) return setDialog({ kind: 'lose', deal });
    a.stage.mutate({ id: deal.id, stageId: value, version: deal.version }, { onError: a.onError });
  };

  const isOpen = deal && (deal.status === 'OPEN' || deal.status === 'UNSORTED');
  // Maket `.mk-chiziq`: bosqich chizig'i — doska bosqichlari ro'yxatidan (yangi so'rov yo'q).
  const stageIndex = deal?.stageId ? stages.findIndex((s) => s.id === deal.stageId) : -1;
  const progress = deal?.status === 'WON' ? 'won' : deal?.status === 'LOST' ? 'lost' : undefined;
  const firstStage = stages[0];
  const lastStage = stages.at(-1);

  return (
    <section className="client-card__deal" aria-label={t('deal.title')}>
      {deal ? (
        <>
          <header className="client-card__deal-head">
            <ClientsIcon name="deal" />
            <strong>{t('deal.number', { number: deal.number })}</strong>
            <span className="client-card__deal-badges">
              <Badge tone={TONE[deal.status]}>{t(`deal.status.${deal.status}`)}</Badge>
              {deal.needsReply && <Badge tone="danger">{t('deal.needsReply')}</Badge>}
            </span>
          </header>
          {isOpen && (
            <div className="client-card__deal-stage">
              <Field label={t('deal.stage')}>
                <Select
                  value={deal.status === 'UNSORTED' ? '' : (deal.stageId ?? '')}
                  placeholder={deal.status === 'UNSORTED' ? t('deal.status.UNSORTED') : undefined}
                  disabled={a.stage.isPending}
                  options={[
                    ...stages.map((s) => ({ value: s.id, label: stageName(s) })),
                    { value: WON, label: t('deal.status.WON') },
                    { value: LOST, label: t('deal.status.LOST') },
                  ]}
                  onChange={(e) => onStage(e.target.value)}
                />
              </Field>
              <div className="client-card__deal-date">
                {t('deal.openedAt')}
                <time dateTime={deal.createdAt}>{fmt.date(deal.createdAt, 'date')}</time>
              </div>
            </div>
          )}
          {stages.length > 1 && (isOpen || progress) && (
            <div className="client-card__progress" aria-hidden="true">
              <div className="client-card__progress-bar" data-result={progress}>
                {stages.map((s, i) => (
                  <span key={s.id} data-done={progress || i <= stageIndex ? '' : undefined} />
                ))}
              </div>
              {firstStage && lastStage && (
                <div className="client-card__progress-legend">
                  <span>{stageName(firstStage)}</span>
                  <span>
                    {Math.max(stageIndex + 1, 0)} / {stages.length}
                  </span>
                  <span>{stageName(lastStage)}</span>
                </div>
              )}
            </div>
          )}
          <div className="client-card__actions">
            {deal.status === 'UNSORTED' && (
              <Button
                variant="primary"
                size="sm"
                loading={a.accept.isPending}
                onClick={() =>
                  a.accept.mutate(deal.id, {
                    onSuccess: () => toast.success(t('deal.accepted')),
                    onError: a.onError,
                  })
                }
              >
                {t('deal.accept')}
              </Button>
            )}
            {isOpen && (
              <Button
                variant="danger-soft"
                size="sm"
                onClick={() => setDialog({ kind: 'spam', deal })}
              >
                {t('deal.spam')}
              </Button>
            )}
            {deal.status === 'SPAM' && canReopen(deal) && (
              <Button size="sm" onClick={() => setDialog({ kind: 'reopen', deal })}>
                {t('deal.reopen')}
              </Button>
            )}
            {!deal.needsReply && (
              <Button
                variant="ghost"
                size="sm"
                loading={a.unread.isPending}
                onClick={() => a.unread.mutate(deal.id, { onError: a.onError })}
              >
                {t('deal.markUnread')}
              </Button>
            )}
          </div>
        </>
      ) : (
        <p className="client-card__muted">{t('deal.none')}</p>
      )}

      {card.closedDeals.length > 0 && (
        <details className="client-card__closed">
          <summary>{t('deal.closed', { count: card.closedDeals.length })}</summary>
          <ul>
            {card.closedDeals.map((d) => (
              <li key={d.id}>
                {t('deal.number', { number: d.number })}{' '}
                <Badge tone={TONE[d.status]}>{t(`deal.status.${d.status}`)}</Badge>{' '}
                {d.closedAt && <time dateTime={d.closedAt}>{fmt.date(d.closedAt, 'date')}</time>}{' '}
                {d.status === 'WON' && fmt.money(d.wonAmount ?? d.amount)}
                {d.status === 'LOST' && reasonName(d.lostReasonCode)}
                {d.status === 'SPAM' && d.spamReason && t(`deal.spamReasons.${d.spamReason}`)}
                {!deal && canReopen(d) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setDialog({ kind: 'reopen', deal: d })}
                  >
                    {t('deal.reopen')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}

      {dialog?.kind === 'win' && (
        <WinDialog
          open={dialogOpen}
          version={dialog.deal.version}
          pending={a.win.isPending}
          error={a.win.error}
          onClose={close}
          onSubmit={(body) =>
            a.win.mutate({ id: dialog.deal.id, body }, { onSuccess: done(t('deal.won')) })
          }
        />
      )}
      {dialog?.kind === 'lose' && (
        <LoseDialog
          open={dialogOpen}
          version={dialog.deal.version}
          pending={a.lose.isPending}
          error={a.lose.error}
          onClose={close}
          onSubmit={(body) =>
            a.lose.mutate({ id: dialog.deal.id, body }, { onSuccess: done(t('deal.lost')) })
          }
        />
      )}
      {dialog?.kind === 'spam' && (
        <SpamDialog
          open={dialogOpen}
          version={dialog.deal.version}
          pending={a.spam.isPending}
          error={a.spam.error}
          onClose={close}
          onSubmit={(body) =>
            a.spam.mutate({ id: dialog.deal.id, body }, { onSuccess: done(t('deal.spammed')) })
          }
        />
      )}
      {dialog?.kind === 'reopen' && (
        <ReopenDialog
          open={dialogOpen}
          version={dialog.deal.version}
          pending={a.reopen.isPending}
          error={a.reopen.error}
          onClose={close}
          onSubmit={(body) =>
            a.reopen.mutate({ id: dialog.deal.id, body }, { onSuccess: done(t('deal.reopened')) })
          }
        />
      )}
    </section>
  );
}
