import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { useLocale } from '@/app/preferences';
import { formatDate, formatMoney } from '@/lib/format';
import { Badge, Menu, type MenuItem } from '@/ui';
import type { DealCard } from '../types';
import { useBoardActions } from './BoardContext';
import { useBoardSlots } from './slots';

export type DealCardViewProps = {
  card: DealCard;
  /** Kartochka turgan ustun: bosqich `id` si yoki `WON`/`LOST`. */
  column: string;
};

/** Standart «asosiy vazifa» ko'rinishi (F.8.5: `primaryTask` `null` bo'lishi mumkin). */
function DefaultPrimaryTask({ card }: { card: DealCard }) {
  const { t } = useTranslation('deals');
  const { locale } = useLocale();
  const { timeZone } = useBoardActions();
  const task = card.primaryTask;
  if (!task) return null;
  const due = task.dueAt ? formatDate(task.dueAt, { locale, timeZone, style: 'datetime' }) : null;
  return (
    <p className="deal-card-task">
      {task.isOverdue ? (
        <Badge tone="danger">{t('card.taskOverdue', { due: due ?? '' })}</Badge>
      ) : (
        <span>{due ? t('card.taskDue', { due }) : t('card.taskNoDue')}</span>
      )}
    </p>
  );
}

/** F.14.3: `React.memo`, `key = dealId` — socket yangilanishi faqat o'zgargan kartochkani chizadi. */
export const DealCardView = memo(function DealCardView({ card, column }: DealCardViewProps) {
  const { t } = useTranslation('deals');
  const { locale } = useLocale();
  const actions = useBoardActions();
  const { PrimaryTask = DefaultPrimaryTask } = useBoardSlots();
  const closed = column === 'WON' || column === 'LOST';

  const items = useMemo<MenuItem[]>(() => {
    if (closed) {
      return [
        {
          key: 'reopen',
          label: t('actions.reopen'),
          onSelect: () => actions.openAction('reopen', card),
        },
      ];
    }
    const move: MenuItem[] = actions.stages
      .filter((s) => s.id !== column)
      .map((s) => ({
        key: `move-${s.id}`,
        label: t('actions.moveTo', { stage: actions.stageName(s) }),
        onSelect: () => actions.moveTo(card, column, s.id),
      }));
    return [
      ...move,
      { key: 'win', label: t('actions.win'), onSelect: () => actions.openAction('win', card) },
      { key: 'lose', label: t('actions.lose'), onSelect: () => actions.openAction('lose', card) },
      { key: 'spam', label: t('actions.spam'), onSelect: () => actions.openAction('spam', card) },
      {
        key: 'amount',
        label: t('actions.amount'),
        onSelect: () => actions.openAction('amount', card),
      },
      ...(card.needsReply
        ? []
        : [
            {
              key: 'unread',
              label: t('actions.markUnread'),
              onSelect: () => actions.markUnread(card),
            },
          ]),
    ];
  }, [actions, card, closed, column, t]);

  const lastAt = card.lastInboundAt
    ? formatDate(card.lastInboundAt, { locale, timeZone: actions.timeZone, style: 'datetime' })
    : null;

  return (
    <article
      className="deal-card"
      aria-label={card.clientName}
      data-dragging={actions.draggingId === card.dealId || undefined}
      {...actions.cardDragProps({ dealId: card.dealId, fromColumn: column }, !closed)}
    >
      <header className="deal-card-head">
        <Link to={`/clients/${card.clientId}`} className="deal-card-name">
          {card.clientName}
        </Link>
        <Menu trigger="⋯" label={t('card.actionsFor', { name: card.clientName })} items={items} />
      </header>
      <p className="deal-card-meta">
        <span>{t('card.number', { number: card.number })}</span>
        {card.channel && (
          <span>{t(`channels.${card.channel}`, { defaultValue: card.channel })}</span>
        )}
        {card.needsReply && <Badge tone="warning">{t('card.needsReply')}</Badge>}
      </p>
      {card.amount !== null && (
        <p className="deal-card-amount">
          {formatMoney(card.amount, { locale, currency: actions.currency })}
        </p>
      )}
      {card.lastInboundText && <p className="deal-card-text">{card.lastInboundText}</p>}
      {lastAt && <p className="deal-card-time">{lastAt}</p>}
      <PrimaryTask card={card} />
    </article>
  );
});
