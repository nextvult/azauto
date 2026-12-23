import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { CHANNELS } from '@azauto/shared';
import { useLocale } from '@/app/preferences';
import { formatDate } from '@/lib/format';
import { Button, Checkbox, VisuallyHidden } from '@/ui';
import { ChannelIcon } from '../../icons';
import { waitParts } from '../wait';
import type { DealCard } from '../types';

export type UnsortedRowProps = {
  card: DealCard;
  now: number;
  timeZone: string;
  /** `clients.assign` bo'lsa tanlash katagi va «Xodimga berish…» tugmasi chiziladi. */
  selectable: boolean;
  selected: boolean;
  onToggle: (dealId: string) => void;
  accepting: boolean;
  onAccept: (dealId: string) => void;
  /** Bitta qatorni xodimga berish (faqat `selectable`). */
  onAssign: (card: DealCard) => void;
  onSpam: (card: DealCard) => void;
};

function isKnownChannel(c: string): boolean {
  return (CHANNELS as readonly string[]).includes(c);
}

/**
 * Navbat qatori (F.8.6; maket `.sv-yk-qator`): kanal belgisi | ism · vaqt · kutish, matn bir qatorda |
 * «Xodimga berish…», «Spam», «Qabul qilish».
 */
export const UnsortedRow = memo(function UnsortedRow({
  card,
  now,
  timeZone,
  selectable,
  selected,
  onToggle,
  accepting,
  onAccept,
  onAssign,
  onSpam,
}: UnsortedRowProps) {
  const { t } = useTranslation('dealsUnsorted');
  const { locale } = useLocale();
  const wait = waitParts(card.lastActivityAt, now);
  const waitText = wait.unit === 'now' ? t('wait.now') : t(`wait.${wait.unit}`, { n: wait.n });
  const message = card.lastInboundText?.trim();
  const channel = card.channel
    ? isKnownChannel(card.channel)
      ? t(`channels.${card.channel}`)
      : card.channel
    : null;
  // Bugun — soat, boshqa kun — sana (doska kartochkasi bilan bir xil); to'liq vaqt `title` da.
  const time = card.lastInboundAt
    ? {
        full: formatDate(card.lastInboundAt, { locale, timeZone, style: 'datetime' }),
        short: formatDate(card.lastInboundAt, {
          locale,
          timeZone,
          style:
            formatDate(card.lastInboundAt, { locale, timeZone, style: 'date' }) ===
            formatDate(new Date(now).toISOString(), { locale, timeZone, style: 'date' })
              ? 'time'
              : 'date',
        }),
      }
    : null;

  return (
    <div className="unsorted-row">
      {selectable && (
        <Checkbox
          aria-label={t('row.select', { name: card.clientName })}
          checked={selected}
          onChange={() => onToggle(card.dealId)}
        />
      )}
      <span className="unsorted-row__channel" title={channel ?? undefined}>
        <ChannelIcon channel={card.channel} large />
        {channel && <VisuallyHidden>{channel}</VisuallyHidden>}
      </span>
      <div className="unsorted-row__main">
        <div className="unsorted-row__head">
          {card.needsReply && (
            <span className="deal-card-reply" title={t('row.needsReply')}>
              <VisuallyHidden>{t('row.needsReply')}</VisuallyHidden>
            </span>
          )}
          <strong className="unsorted-row__client">{card.clientName}</strong>
          {time && (
            <time
              className="unsorted-row__meta"
              dateTime={card.lastInboundAt ?? undefined}
              title={t('row.lastMessageAt', { time: time.full })}
            >
              · {time.short}
            </time>
          )}
          <span className="unsorted-row__meta" title={t('row.waiting', { wait: waitText })}>
            · {waitText}
          </span>
        </div>
        <p className="unsorted-row__message">{message ? message : t('row.noMessage')}</p>
      </div>
      <div className="unsorted-row__actions">
        {selectable && (
          <Button
            size="sm"
            aria-label={t('row.assignFor', { name: card.clientName })}
            onClick={() => onAssign(card)}
          >
            {t('select.assign')}
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          aria-label={t('row.spamFor', { name: card.clientName })}
          onClick={() => onSpam(card)}
        >
          {t('row.spam')}
        </Button>
        <Button
          variant="primary"
          size="sm"
          loading={accepting}
          aria-label={t('row.acceptFor', { name: card.clientName })}
          onClick={() => onAccept(card.dealId)}
        >
          {t('row.accept')}
        </Button>
      </div>
    </div>
  );
});
