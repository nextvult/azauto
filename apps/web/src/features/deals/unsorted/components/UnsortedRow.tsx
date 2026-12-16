import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { CHANNELS } from '@azauto/shared';
import { useLocale } from '@/app/preferences';
import { formatDate } from '@/lib/format';
import { Badge, Button, Checkbox } from '@/ui';
import { ChannelIcon } from '../../icons';
import { waitParts } from '../wait';
import type { DealCard } from '../types';

export type UnsortedRowProps = {
  card: DealCard;
  now: number;
  timeZone: string;
  /** `clients.assign` bo'lsa tanlash katagi chiziladi. */
  selectable: boolean;
  selected: boolean;
  onToggle: (dealId: string) => void;
  accepting: boolean;
  onAccept: (dealId: string) => void;
};

function isKnownChannel(c: string): boolean {
  return (CHANNELS as readonly string[]).includes(c);
}

/** Navbat qatori (F.8.6): mijoz, kanal, oxirgi xabar vaqti va matni, kutish vaqti, «Qabul qilish». */
export const UnsortedRow = memo(function UnsortedRow({
  card,
  now,
  timeZone,
  selectable,
  selected,
  onToggle,
  accepting,
  onAccept,
}: UnsortedRowProps) {
  const { t } = useTranslation('dealsUnsorted');
  const { locale } = useLocale();
  const wait = waitParts(card.lastActivityAt, now);
  const waitText = wait.unit === 'now' ? t('wait.now') : t(`wait.${wait.unit}`, { n: wait.n });
  const message = card.lastInboundText?.trim();

  return (
    <div className="unsorted-row">
      {selectable && (
        <Checkbox
          aria-label={t('row.select', { name: card.clientName })}
          checked={selected}
          onChange={() => onToggle(card.dealId)}
        />
      )}
      <ChannelIcon channel={card.channel} large />
      <div className="unsorted-row__main">
        <div className="unsorted-row__head">
          <strong className="unsorted-row__client">{card.clientName}</strong>
          <span className="unsorted-row__number">{t('row.number', { number: card.number })}</span>
          {card.channel && (
            <span className="unsorted-row__channel">
              {isKnownChannel(card.channel) ? t(`channels.${card.channel}`) : card.channel}
            </span>
          )}
          {card.needsReply && <Badge tone="warning">{t('row.needsReply')}</Badge>}
        </div>
        <p className="unsorted-row__message">{message ? message : t('row.noMessage')}</p>
        <div className="unsorted-row__meta">
          {card.lastInboundAt && (
            <time dateTime={card.lastInboundAt}>
              {t('row.lastMessageAt', {
                time: formatDate(card.lastInboundAt, { locale, timeZone, style: 'datetime' }),
              })}
            </time>
          )}
          <span>{t('row.waiting', { wait: waitText })}</span>
        </div>
      </div>
      <Button
        variant="primary"
        className="unsorted-row__accept"
        loading={accepting}
        aria-label={t('row.acceptFor', { name: card.clientName })}
        onClick={() => onAccept(card.dealId)}
      >
        {t('row.accept')}
      </Button>
    </div>
  );
});
