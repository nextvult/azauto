import type { Segment } from '@azauto/shared';
import { createElement, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { errorMessage, isApiError } from '@/api/errors';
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
  // Telefonda ✕ o'rniga chapdagi «orqaga» ishlatiladi.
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

  // Maket 03 `sh-chat-bosh`: avatar, ism (kartaga havola) va bitta izoh qatori; o'ngda bosqich
  // (deals sloti) va «⋮» — karta, mas'ul, o'qilmagan, yopish shu menyuda.
  const menuItems: MenuItem[] = [];
  if (!embedded) {
    menuItems.push({
      key: 'card',
      label: t('cardOpen'),
      icon: <Icon name="user" />,
      onSelect: () => void navigate(`/clients/${client.id}`),
    });
  }
  if (canAssign) {
    menuItems.push({
      key: 'assign',
      label: t('assign.button'),
      icon: <Icon name="pencil" />,
      onSelect: () => setAssignOpen(true),
    });
  }
  menuItems.push({
    key: 'unread',
    label: t('unread'),
    icon: <Icon name="chat" />,
    onSelect: onUnread,
  });
  if (!embedded && !isMobile) {
    menuItems.push({
      key: 'close',
      label: t('close'),
      icon: <Icon name="close" />,
      separatorBefore: true,
      onSelect: onClose,
    });
  }
  const starred = !!detail.conversation?.starred;

  return (
    <header className="chat-header" data-embedded={embedded || undefined}>
      {embedded ? (
        // Mijoz kartasida (maket `.mk-ustun-bosh`): ism, yulduz va mas'ul kartaning o'zida — bu yerda
        // ustun nomi va izohi.
        <>
          <span className="chat-header-icon" aria-hidden>
            <Icon name="chat" />
          </span>
          <div className="chat-header-main">
            <h3 className="chat-title">{t('embedded.title')}</h3>
            <p className="chat-owner">
              <span>{t('embedded.hint')}</span>
            </p>
          </div>
        </>
      ) : (
        <>
          <span className="chat-avatar" aria-hidden>
            {initials(name)}
          </span>
          <div className="chat-header-main">
            <h2 className="chat-title">
              <Link className="chat-name" to={`/clients/${client.id}`} title={t('cardOpen')}>
                {name}
              </Link>
              {starred && (
                <span className="chat-star" title={t('starred')}>
                  <Icon name="star" filled />
                  <span className="ui-visually-hidden">{t('starred')}</span>
                </span>
              )}
            </h2>
            <p className="chat-owner">
              {activeDeal && (
                <>
                  <span className="chat-deal-no">
                    {t('dealNumber', { number: activeDeal.number })}
                  </span>
                  <i aria-hidden />
                </>
              )}
              <span>{owner ? t('owner.is', { name: owner.name ?? '' }) : t('owner.none')}</span>
            </p>
          </div>
        </>
      )}
      <div className="chat-header-actions">
        {activeDeal?.status === 'UNSORTED' && !owner && (
          <Button variant="primary" size="sm" loading={accept.isPending} onClick={onAccept}>
            {t('accept.button')}
          </Button>
        )}
        {actions}
        <Menu trigger={<Icon name="more" />} label={t('more')} items={menuItems} />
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
