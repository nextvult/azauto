import { memo, useMemo, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { useLocale } from '@/app/preferences';
import { formatDate, formatMoney } from '@/lib/format';
import { Badge, Menu, VisuallyHidden, type MenuItem } from '@/ui';
import {
  ChannelIcon,
  CheckIcon,
  DotsIcon,
  ExpandIcon,
  MoneyIcon,
  ShieldIcon,
  WarningIcon,
  XIcon,
} from '../icons';
import type { DealCard } from '../types';
import { useBoardActions } from './BoardContext';
import { MoneyText } from './MoneyText';
import { useBoardSlots } from './slots';

export type DealCardViewProps = {
  card: DealCard;
  /** Kartochka turgan ustun: bosqich `id` si yoki `WON`/`LOST`. */
  column: string;
  /** Ustunga hozirgina jonli kelgan: yuqoridan paydo bo'lib, qisqa urg'u foni bilan «yonadi». */
  fresh?: boolean;
};

/** Standart «asosiy vazifa» ko'rinishi (F.8.5: `primaryTask` `null` bo'lishi mumkin). */
function DefaultPrimaryTask({ card }: { card: DealCard }) {
  const { t } = useTranslation('deals');
  const { locale } = useLocale();
  const { timeZone } = useBoardActions();
  const task = card.primaryTask;
  if (!task)
    return (
      <span className="deal-card-notask" title={t('card.noTask')}>
        <WarningIcon />
        <VisuallyHidden>{t('card.noTask')}</VisuallyHidden>
      </span>
    );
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
export const DealCardView = memo(function DealCardView({ card, column, fresh }: DealCardViewProps) {
  const { t } = useTranslation('deals');
  const { locale } = useLocale();
  const actions = useBoardActions();
  const { PrimaryTask = DefaultPrimaryTask, ChainStep } = useBoardSlots();
  const closed = column === 'WON' || column === 'LOST';
  const navigate = useNavigate();

  const items = useMemo<MenuItem[]>(() => {
    // Maket `#dd-savdo-karta`: birinchi band — mijoz kartasi.
    const openClient: MenuItem = {
      key: 'client',
      label: t('actions.openClient'),
      icon: <ExpandIcon />,
      onSelect: () => void navigate(`/clients/${card.clientId}`),
    };
    if (closed) {
      return [
        openClient,
        {
          key: 'reopen',
          label: t('actions.reopen'),
          separatorBefore: true,
          onSelect: () => actions.openAction('reopen', card),
        },
      ];
    }
    // Maket: «Bosqichga o'tkazish» guruhi — ko'rinishda faqat bosqich nomi, ekran o'quvchiga to'liq amal.
    const moveGroup = t('actions.moveGroup');
    const move: MenuItem[] = actions.stages
      .filter((s) => s.id !== column)
      .map((s, i) => {
        const stage = actions.stageName(s);
        return {
          key: `move-${s.id}`,
          group: moveGroup,
          separatorBefore: i === 0,
          icon: (
            <span className="deal-menu-dot" style={{ '--stage-color': s.color } as CSSProperties} />
          ),
          label: (
            <>
              <VisuallyHidden>{t('actions.moveTo', { stage })}</VisuallyHidden>
              <span aria-hidden="true">{stage}</span>
            </>
          ),
          onSelect: () => actions.moveTo(card, column, s.id),
        };
      });
    return [
      openClient,
      ...move,
      {
        key: 'win',
        label: t('actions.win'),
        icon: <CheckIcon />,
        separatorBefore: true,
        onSelect: () => actions.openAction('win', card),
      },
      {
        key: 'lose',
        label: t('actions.lose'),
        icon: <XIcon />,
        tone: 'danger',
        onSelect: () => actions.openAction('lose', card),
      },
      {
        key: 'spam',
        label: t('actions.spam'),
        icon: <ShieldIcon />,
        onSelect: () => actions.openAction('spam', card),
      },
      {
        key: 'amount',
        label: t('actions.amount'),
        icon: <MoneyIcon />,
        onSelect: () => actions.openAction('amount', card),
      },
      ...(card.needsReply
        ? []
        : [
            {
              key: 'unread',
              label: t('actions.markUnread'),
              icon: <span className="deal-card-reply" />,
              onSelect: () => actions.markUnread(card),
            },
          ]),
    ];
  }, [actions, card, closed, column, navigate, t]);

  const lastAt = card.lastInboundAt
    ? formatDate(card.lastInboundAt, { locale, timeZone: actions.timeZone, style: 'datetime' })
    : null;
  // Kartochkada ixcham vaqt (maket): bugun — soat, boshqa kun — sana; to'liq vaqt `title` da.
  const lastAtShort =
    card.lastInboundAt && lastAt
      ? isToday(card.lastInboundAt, locale, actions.timeZone)
        ? formatDate(card.lastInboundAt, { locale, timeZone: actions.timeZone, style: 'time' })
        : formatDate(card.lastInboundAt, { locale, timeZone: actions.timeZone, style: 'date' })
      : null;
  const channelName = card.channel
    ? t(`channels.${card.channel}`, { defaultValue: card.channel })
    : null;

  return (
    <article
      className="deal-card"
      aria-label={card.clientName}
      data-dragging={actions.draggingId === card.dealId || undefined}
      data-closed={closed || undefined}
      data-enter={actions.droppedId === card.dealId ? 'drop' : fresh ? 'fresh' : undefined}
      {...actions.cardDragProps({ dealId: card.dealId, fromColumn: column }, !closed)}
    >
      {/* 1-qator: «Javob kerak» nuqtasi · ism · summa · menyu (hover'da). */}
      <div className="deal-card-head">
        {card.needsReply && (
          <span className="deal-card-reply" title={t('card.needsReply')}>
            <VisuallyHidden>{t('card.needsReply')}</VisuallyHidden>
          </span>
        )}
        <Link to={`/clients/${card.clientId}`} className="deal-card-name">
          {card.clientName}
        </Link>
        {card.amount !== null && (
          <span className="deal-card-amount">
            <MoneyText value={formatMoney(card.amount, { locale, currency: actions.currency })} />
          </span>
        )}
        <Menu
          trigger={<DotsIcon />}
          label={t('card.actionsFor', { name: card.clientName })}
          items={items}
        />
      </div>
      {/* 2-qator: oxirgi kiruvchi xabar (bo'lmasa qator yo'q). */}
      {card.lastInboundText && <p className="deal-card-text">{card.lastInboundText}</p>}
      {/* 3-qator: kanal · vaqt · raqam … o'ngda bitta holat belgisi (vazifa). */}
      <div className="deal-card-meta">
        {(channelName || lastAtShort) && (
          <span className="deal-card-channel" title={channelName ?? undefined}>
            <ChannelIcon channel={card.channel} />
            {channelName && <VisuallyHidden>{channelName}</VisuallyHidden>}
          </span>
        )}
        {lastAtShort && card.lastInboundAt && (
          <time
            className="deal-card-time"
            dateTime={card.lastInboundAt}
            title={lastAt ?? undefined}
          >
            {lastAtShort}
          </time>
        )}
        <span className="deal-card-number">{t('card.number', { number: card.number })}</span>
        <span className="deal-card-status">
          <PrimaryTask card={card} />
          {ChainStep && <ChainStep card={card} />}
        </span>
      </div>
    </article>
  );
});

function isToday(iso: string, locale: string, timeZone: string): boolean {
  const day = (d: string) => formatDate(d, { locale, timeZone, style: 'date' });
  return day(iso) === day(new Date().toISOString());
}
