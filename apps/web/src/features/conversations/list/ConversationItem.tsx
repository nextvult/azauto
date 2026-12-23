import { memo, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { safeImageUrl } from '@/lib/safeUrl';
import { channelIcon, initials } from '../iconNames';
import { Icon } from '../icons';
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
  /** Vaqt maslahati (javob kutayotganda — «14:05 dan beri kutyapti»). */
  timeTitle?: string | undefined;
  /** Javob kutish darajasi (15 daq+ — `warn`, 1 soat+ — `danger`): vaqt rangi. */
  wait?: 'warn' | 'danger' | undefined;
  selected: boolean;
  /** `aria-posinset` / `aria-setsize`. */
  position: number;
  total: number;
};

/** Yangi kiruvchi xabar kelgan qator urg'u foni bilan «yonib» turadigan vaqt (conversations.css). */
const BUMP_MS = 1200;

/**
 * Qatorga yangi kiruvchi xabar keldi (`lastMessage.at` o'zgardi): qisqa vaqt `true`. Birinchi
 * chizilishda (ro'yxat yuklanganda, virtual qator qayta ulanganda) — `false`.
 */
function useBump(at: string, inbound: boolean): boolean {
  const [seenAt, setSeenAt] = useState(at);
  const [bump, setBump] = useState(false);
  if (seenAt !== at) {
    setSeenAt(at);
    if (inbound) setBump(true);
  }
  useEffect(() => {
    if (!bump) return;
    const timer = setTimeout(() => setBump(false), BUMP_MS);
    return () => clearTimeout(timer);
  }, [bump, seenAt]);
  return bump;
}

/**
 * Inbox qatori (F.8.2, maket 03 `sh-qator`): avatar + kanal belgisi, ism, «Muhim», vaqt; oxirgi
 * xabar, «kim ochgan», o'qilmaganlar soni va mas'ul. «Javob kerak» — chapdagi urg'u chizig'i
 * (matni ekran o'qish moslamasi uchun yashirin), mas'ul — bosh harflari (to'liq ismi `title`da).
 */
export const ConversationItem = memo(function ConversationItem({
  row,
  to,
  time,
  timeTitle,
  wait,
  selected,
  position,
  total,
}: ConversationItemProps) {
  const { t } = useTranslation('conversations');
  const presence = useActivePresence(row.clientId, row.presence);

  const avatar = safeImageUrl(row.avatarUrl);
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
  const channelName = row.channel ? t(`channels.${row.channel}`) : null;
  const owner = row.ownerName ? t('item.owner', { name: row.ownerName }) : t('item.unassigned');
  const unread = row.unreadCount > 0 ? t('item.unread', { count: row.unreadCount }) : null;
  const bump = useBump(last.at, last.direction === 'IN');

  return (
    <div
      role="listitem"
      className="conv-item"
      data-selected={selected || undefined}
      data-unread={row.unreadCount > 0 || undefined}
      data-waiting={row.needsReply || undefined}
      data-wait={wait}
      data-bump={bump || undefined}
      aria-posinset={position}
      aria-setsize={total}
    >
      <Link to={to} className="conv-item__link" aria-current={selected ? 'page' : undefined}>
        <span className="conv-item__pic">
          <span className="conv-item__avatar" aria-hidden>
            {avatar ? (
              <img src={avatar} alt="" width={36} height={36} loading="lazy" />
            ) : (
              initials(name)
            )}
          </span>
          {channelName && (
            <span className="conv-item__channel" title={channelName}>
              <Icon name={channelIcon(row.channel)} />
              <span className="ui-visually-hidden">{channelName}</span>
            </span>
          )}
        </span>
        <span className="conv-item__main">
          <span className="conv-item__top">
            <span className="conv-item__name">{name}</span>
            {row.starred && (
              <span className="conv-item__star" title={t('item.starred')}>
                <Icon name="star" filled />
                <span className="ui-visually-hidden">{t('item.starred')}</span>
              </span>
            )}
            <time
              className="conv-item__time"
              dateTime={row.needsReply && row.lastInboundAt ? row.lastInboundAt : last.at}
              title={timeTitle}
            >
              {time}
            </time>
          </span>
          <span className="conv-item__meta">
            <span className="conv-item__preview">{preview}</span>
            {row.needsReply && <span className="ui-visually-hidden">{t('item.needsReply')}</span>}
            <PresenceBadge viewers={presence.viewers} typers={presence.typers} />
            {unread && (
              <span className="conv-item__unread" title={unread}>
                <span aria-hidden>{row.unreadCount}</span>
                <span className="ui-visually-hidden">{unread}</span>
              </span>
            )}
            <span
              className="conv-item__owner"
              data-empty={row.ownerName ? undefined : true}
              title={owner}
            >
              <span className="conv-item__owner-av" aria-hidden>
                {row.ownerName ? initials(row.ownerName) : <Icon name="user" />}
              </span>
              <span className="ui-visually-hidden">{owner}</span>
            </span>
          </span>
        </span>
      </Link>
    </div>
  );
});
