import type { Segment } from '@azauto/shared';
import { createElement, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { errorMessage, isApiError } from '@/api/errors';
import { Can } from '@/auth/Can';
import { usePermission } from '@/auth/usePermission';
import { useIsMobile } from '@/lib/useIsMobile';
import { Button, Menu, toast, type MenuItem } from '@/ui';
import { initials } from '../../iconNames';
import { Icon } from '../../icons';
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
  // Telefonda sarlavha bitta qatorda qoladi: «Karta» va «Mas'ulni o'zgartirish» «⋯» menyusiga o'tadi,
  // ✕ o'rniga chapdagi «orqaga» ishlatiladi.
  const isMobile = useIsMobile();
  const canAssign = usePermission('clients.assign');
  const navigate = useNavigate();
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

  const menuItems: MenuItem[] = [];
  if (isMobile && !embedded) {
    menuItems.push({
      key: 'card',
      label: t('card'),
      onSelect: () => void navigate(`/clients/${client.id}`),
    });
  }
  if (isMobile && canAssign) {
    menuItems.push({
      key: 'assign',
      label: t('assign.button'),
      onSelect: () => setAssignOpen(true),
    });
  }
  menuItems.push({ key: 'unread', label: t('unread'), onSelect: onUnread });

  // Maket 03 `sh-chat-bosh`: avatar, ism va mas'ul; o'ngda ixcham amallar.
  return (
    <header className="chat-header">
      <span className="chat-avatar" aria-hidden>
        {initials(name)}
      </span>
      <div className="chat-header-main">
        <h2 className="chat-title">{name}</h2>
        <p className="chat-owner">
          {owner ? t('owner.is', { name: owner.name ?? '' }) : t('owner.none')}
        </p>
      </div>
      <div className="chat-header-actions">
        {activeDeal?.status === 'UNSORTED' && !owner && (
          <Button variant="primary" data-size="sm" loading={accept.isPending} onClick={onAccept}>
            {t('accept.button')}
          </Button>
        )}
        {actions}
        {!embedded && !isMobile && (
          <Link
            className="ui-button"
            data-variant="ghost"
            data-size="sm"
            to={`/clients/${client.id}`}
          >
            <Icon name="user" />
            {t('card')}
          </Link>
        )}
        {!isMobile && (
          <Can permission="clients.assign">
            <Button variant="ghost" data-size="sm" onClick={() => setAssignOpen(true)}>
              {t('assign.button')}
            </Button>
          </Can>
        )}
        <Menu trigger={<Icon name="more" />} label={t('more')} items={menuItems} />
        {!embedded && !isMobile && (
          <Button
            variant="ghost"
            data-size="sm"
            data-icon-only
            aria-label={t('close')}
            onClick={onClose}
          >
            <Icon name="close" />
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
