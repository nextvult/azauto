import type { Segment } from '@azauto/shared';
import { createElement, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage, isApiError } from '@/api/errors';
import { Can } from '@/auth/Can';
import { Button, Menu, toast } from '@/ui';
import { useAcceptDeal, useMarkUnread } from '../queries';
import { useChatDealActions } from '../slots';
import type { ConversationDetail } from '../types';
import { AssignDialog } from './AssignDialog';

// Chat tepasi (manba 2.1, 2.13; TZ 2.5.7): mijoz, «Karta» (`/clients/:id`), mas'ul, «Qabul qilish»,
// mas'ulni o'zgartirish, «O'qilmagan deb belgilash» (suhbatni yopadi) va yopish.

type Props = {
  detail: ConversationDetail;
  segment: Segment;
  onClose: () => void;
  /** Murojaat bosqichi / «Sotildi» / «Olmadi» — deals feature'idan (app qatlamida ulanadi). */
  dealActions?: ReactNode;
  /** Mijoz kartasi ichida: «Karta» havolasi va ✕ ko'rsatilmaydi. */
  embedded?: boolean;
};

export function ChatHeader({ detail, segment, onClose, dealActions, embedded = false }: Props) {
  const { t } = useTranslation('chat');
  const { client, owner, activeDeal } = detail;
  const accept = useAcceptDeal(client.id, segment);
  const unread = useMarkUnread(client.id, segment);
  const [assignOpen, setAssignOpen] = useState(false);
  const name = client.name ?? (client.number !== null ? `#${client.number}` : '');
  // Ulangan slot (deals) — faqat ochiq murojaatda; `dealActions` berilsa o'sha.
  const DealActions = useChatDealActions();
  const actions =
    dealActions ??
    (DealActions && activeDeal?.status === 'OPEN'
      ? createElement(DealActions, { dealId: activeDeal.id, clientId: client.id, clientName: name })
      : null);

  const onAccept = () => {
    if (!activeDeal) return;
    accept.mutate(activeDeal.id, {
      onSuccess: () => toast.success(t('accept.done')),
      onError: (e) => {
        if (isApiError(e) && e.code === 'DEAL_ALREADY_TAKEN') {
          const d = e.details as { ownerName?: string | null } | undefined;
          toast.error(t('accept.taken', { name: d?.ownerName ?? '' }));
        } else toast.error(errorMessage(e));
      },
    });
  };

  const onUnread = () => {
    unread.mutate(undefined, {
      onSuccess: onClose,
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  return (
    <header className="chat-header">
      <div className="chat-header-main">
        <h2 className="chat-title">{name}</h2>
        <p className="chat-owner">
          {owner ? t('owner.is', { name: owner.name ?? '' }) : t('owner.none')}
        </p>
      </div>
      <div className="chat-header-actions">
        {activeDeal?.status === 'UNSORTED' && !owner && (
          <Button variant="primary" loading={accept.isPending} onClick={onAccept}>
            {t('accept.button')}
          </Button>
        )}
        {actions}
        {!embedded && (
          <Link className="ui-button" to={`/clients/${client.id}`}>
            {t('card')}
          </Link>
        )}
        <Can permission="clients.assign">
          <Button onClick={() => setAssignOpen(true)}>{t('assign.button')}</Button>
        </Can>
        <Menu
          trigger="⋯"
          label={t('more')}
          items={[{ key: 'unread', label: t('unread'), onSelect: onUnread }]}
        />
        {!embedded && (
          <Button variant="ghost" aria-label={t('close')} onClick={onClose}>
            ✕
          </Button>
        )}
      </div>
      <AssignDialog
        open={assignOpen}
        clientId={client.id}
        segment={segment}
        currentOwnerId={owner?.id ?? null}
        onClose={() => setAssignOpen(false)}
      />
    </header>
  );
}
