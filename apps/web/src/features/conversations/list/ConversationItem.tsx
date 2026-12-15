import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Badge } from '@/ui';
import { PresenceBadge } from '../presence/PresenceBadge';
import { useActivePresence } from '../presence/usePresence';
import { truncatePreview } from './preview';
import type { Conversation } from '../types';

export type ConversationItemProps = {
  row: Conversation;
  /** Chatga havola (filtr query'i saqlangan). */
  to: string;
  /** Vaqt matni (kompaniya zonasida, chaqiruvchi formatlaydi). */
  time: string;
  selected: boolean;
  /** `aria-posinset` / `aria-setsize`. */
  position: number;
  total: number;
};

/** Inbox qatori (F.8.2): mijoz, kanal, oxirgi xabar, vaqt, o'qilmaganlar, mas'ul, «kim ochgan». */
export const ConversationItem = memo(function ConversationItem({
  row,
  to,
  time,
  selected,
  position,
  total,
}: ConversationItemProps) {
  const { t } = useTranslation('conversations');
  const presence = useActivePresence(row.clientId, row.presence);

  const name =
    row.name?.trim() ||
    (row.clientNumber !== null
      ? t('item.unnamed', { number: row.clientNumber })
      : t('item.unnamedNoNumber'));
  const last = row.lastMessage;
  const text = last.preview
    ? truncatePreview(last.preview)
    : last.type
      ? t(`messageTypes.${last.type}`)
      : t('item.noMessages');
  const preview = last.direction === 'OUT' ? `${t('item.you')} ${text}` : text;

  return (
    <div
      role="listitem"
      className="conv-item"
      data-selected={selected || undefined}
      data-unread={row.unreadCount > 0 || undefined}
      aria-posinset={position}
      aria-setsize={total}
    >
      <Link to={to} className="conv-item__link" aria-current={selected ? 'page' : undefined}>
        <span className="conv-item__avatar" aria-hidden>
          {row.avatarUrl ? (
            <img src={row.avatarUrl} alt="" width={40} height={40} loading="lazy" />
          ) : (
            [...name][0]?.toUpperCase()
          )}
        </span>
        <span className="conv-item__main">
          <span className="conv-item__top">
            <span className="conv-item__name">{name}</span>
            {row.starred && <span className="conv-item__star">{t('item.starred')}</span>}
            {row.channel && (
              <Badge tone="info" label={t(`channels.${row.channel}`)}>
                {t(`channels.${row.channel}`)}
              </Badge>
            )}
            <time className="conv-item__time" dateTime={last.at}>
              {time}
            </time>
          </span>
          <span className="conv-item__preview">{preview}</span>
          <span className="conv-item__meta">
            {row.needsReply && <Badge tone="warning">{t('item.needsReply')}</Badge>}
            {row.unreadCount > 0 && (
              <Badge tone="danger" label={t('item.unread', { count: row.unreadCount })}>
                {row.unreadCount}
              </Badge>
            )}
            <span className="conv-item__owner">
              {row.ownerName ? t('item.owner', { name: row.ownerName }) : t('item.unassigned')}
            </span>
            <PresenceBadge viewers={presence.viewers} typers={presence.typers} />
          </span>
        </span>
      </Link>
    </div>
  );
});
