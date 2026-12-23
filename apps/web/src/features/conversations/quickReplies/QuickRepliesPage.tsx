import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { Can } from '@/auth/Can';
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  SkeletonList,
  toast,
  usePresenceValue,
} from '@/ui';
import { Icon } from '../icons';
import type { QuickReply } from '../types';
import './quickReplies.css';
import { QuickReplyFormDialog } from './QuickReplyFormDialog';
import { useDeleteQuickReply, useQuickRepliesQuery, useReorderQuickReplies } from './queries';

type Dialogs = { kind: 'form'; id: string | null } | { kind: 'delete'; id: string } | null;

/** F.8.2 `/settings/templates` — «Tayyor javoblar» (2.12, `templates.manage`). */
export default function QuickRepliesPage() {
  const { t } = useTranslation(['conversations', 'common']);
  const list = useQuickRepliesQuery();
  const remove = useDeleteQuickReply();
  const reorder = useReorderQuickReplies();
  const [dialog, setDialog] = useState<Dialogs>(null);

  const items = list.data ?? [];
  const byId = (id: string | null) => items.find((r) => r.id === id) ?? null;

  // C-04: ko'chirish paytida tugma `loading` (disabled) bo'lib fokus BODY ga tushardi. Ro'yxat
  // yangilangach fokus o'sha shablonning o'sha yo'nalishdagi tugmasiga qaytadi (chetga yetgan
  // bo'lsa — qarama-qarshisiga), shunda klaviatura bilan ketma-ket ko'chirish mumkin.
  const listRef = useRef<HTMLUListElement>(null);
  const refocus = useRef<{ id: string; dir: 'up' | 'down' } | null>(null);
  const busy = reorder.isPending || list.isFetching;
  useEffect(() => {
    const want = refocus.current;
    if (!want || busy) return;
    refocus.current = null;
    const li = [...(listRef.current?.children ?? [])].find(
      (el) => el instanceof HTMLElement && el.dataset.replyId === want.id,
    );
    const btn =
      li?.querySelector<HTMLButtonElement>(`[data-move="${want.dir}"]:not(:disabled)`) ??
      li?.querySelector<HTMLButtonElement>('[data-move]:not(:disabled)');
    btn?.focus();
  }, [busy, list.data]);

  async function move(index: number, delta: -1 | 1) {
    const ids = items.map((r) => r.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    refocus.current = { id: ids[index]!, dir: delta < 0 ? 'up' : 'down' };
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    try {
      await reorder.mutateAsync(ids);
      toast.success(t('quickReplies.toast.moved'));
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function confirmDelete(reply: QuickReply) {
    try {
      await remove.mutateAsync(reply.id);
      toast.success(t('quickReplies.toast.deleted'));
      setDialog(null);
    } catch (e) {
      toast.error(errorMessage(e));
      setDialog(null);
    }
  }

  const formLive = dialog?.kind === 'form' ? byId(dialog.id) : null;
  const formKey = dialog?.kind === 'form' ? (dialog.id ?? 'new') : null;
  // Yopilgan oynalar chiqish animatsiyasi davomida oxirgi holat bilan chiziladi (`open={false}`).
  const formShown = usePresenceValue(formKey);
  const formReply = formShown.open ? formLive : (byId(formShown.value) ?? null);
  const deleteShown = usePresenceValue(dialog?.kind === 'delete' ? byId(dialog.id) : null);
  const deleteReply = deleteShown.value;

  const row = (r: QuickReply, index: number) => {
    const text = r.textUz.trim() ? r.textUz : r.textRu;
    return (
      <li key={r.id} className="quick-reply" data-reply-id={r.id}>
        <code className="quick-reply-command">/{r.command}</code>
        <div className="quick-reply-main">
          <p className="quick-reply-name">
            <span>{r.name}</span>
            {r.segment && <Badge>{t(`quickReplies.segments.${r.segment}`)}</Badge>}
            {r.channels.map((c) => (
              <Badge key={c}>{t(`channels.${c}`)}</Badge>
            ))}
          </p>
          <p className="quick-reply-text" title={text}>
            {text}
          </p>
        </div>
        <Can permission="templates.manage">
          <div className="quick-reply-actions">
            <Button
              variant="ghost"
              size="sm"
              data-icon-only
              aria-label={t('quickReplies.actions.moveUpOf', { command: r.command })}
              title={t('quickReplies.actions.moveUp')}
              data-move="up"
              disabled={index === 0}
              loading={reorder.isPending}
              onClick={() => void move(index, -1)}
            >
              {!reorder.isPending && <Icon name="up" />}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              data-icon-only
              aria-label={t('quickReplies.actions.moveDownOf', { command: r.command })}
              title={t('quickReplies.actions.moveDown')}
              data-move="down"
              disabled={index === items.length - 1}
              loading={reorder.isPending}
              onClick={() => void move(index, 1)}
            >
              {!reorder.isPending && <Icon name="chevronDown" />}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="quick-reply-edit"
              aria-label={t('quickReplies.actions.editOf', { command: r.command })}
              onClick={() => setDialog({ kind: 'form', id: r.id })}
            >
              <Icon name="pencil" />
              <span aria-hidden>{t('quickReplies.actions.edit')}</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              data-icon-only
              aria-label={t('quickReplies.actions.deleteOf', { command: r.command })}
              title={t('quickReplies.actions.delete')}
              onClick={() => setDialog({ kind: 'delete', id: r.id })}
            >
              <Icon name="close" />
            </Button>
          </div>
        </Can>
      </li>
    );
  };

  // Maket 20-sozlamalar «Tayyor javoblar (/)»: bo'lim sarlavhasi + «Shablonlar» kartasi ro'yxat bilan.
  return (
    <section className="quick-replies" aria-labelledby="quick-replies-title">
      <header className="quick-replies__head">
        <span className="quick-replies__icon" aria-hidden>
          <Icon name="reply" />
        </span>
        <div className="quick-replies__intro">
          <h2 id="quick-replies-title">{t('quickReplies.heading')}</h2>
          <p className="quick-replies__description">{t('quickReplies.description')}</p>
        </div>
        <Can permission="templates.manage">
          <Button variant="primary" onClick={() => setDialog({ kind: 'form', id: null })}>
            <Icon name="plus" />
            {t('quickReplies.add')}
          </Button>
        </Can>
      </header>

      {list.isPending ? (
        <div className="quick-replies__card">
          <SkeletonList rows={4} avatar={false} rowHeight={64} label={t('quickReplies.loading')} />
        </div>
      ) : list.isError ? (
        <ErrorState
          message={errorMessage(list.error)}
          requestId={list.error.requestId}
          onRetry={() => void list.refetch()}
        />
      ) : (
        <div className="quick-replies__card ui-reveal">
          <div className="quick-replies__card-head">
            <h3>
              <Icon name="reply" />
              {t('quickReplies.listTitle')}
              <Badge>{items.length}</Badge>
            </h3>
            <p>{t('quickReplies.listHint')}</p>
          </div>
          {items.length === 0 ? (
            <EmptyState title={t('quickReplies.empty')} description={t('quickReplies.emptyHint')} />
          ) : (
            <ul ref={listRef} className="quick-replies__list" aria-label={t('quickReplies.title')}>
              {items.map(row)}
            </ul>
          )}
        </div>
      )}

      {formShown.value && (
        <QuickReplyFormDialog
          key={formShown.value}
          open={formShown.open}
          reply={formReply}
          onClose={() => setDialog(null)}
          onDone={(r) => {
            toast.success(
              t(r === 'created' ? 'quickReplies.toast.created' : 'quickReplies.toast.updated'),
            );
            setDialog(null);
          }}
        />
      )}
      {deleteReply && (
        <Dialog
          open={deleteShown.open}
          onClose={() => setDialog(null)}
          title={t('quickReplies.delete.title')}
          footer={
            <>
              <Button onClick={() => setDialog(null)}>{t('common:cancel')}</Button>
              <Button
                variant="danger"
                loading={remove.isPending}
                onClick={() => void confirmDelete(deleteReply)}
              >
                {t('quickReplies.delete.confirmAction')}
              </Button>
            </>
          }
        >
          <p>{t('quickReplies.delete.confirm', { command: deleteReply.command })}</p>
        </Dialog>
      )}
    </section>
  );
}
