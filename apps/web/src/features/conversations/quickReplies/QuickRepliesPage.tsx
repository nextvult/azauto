import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { Can } from '@/auth/Can';
import {
  Badge,
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  Spinner,
  Table,
  toast,
  type TableColumn,
} from '@/ui';
import type { QuickReply } from '../types';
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

  async function move(index: number, delta: -1 | 1) {
    const ids = items.map((r) => r.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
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

  const columns: TableColumn<QuickReply>[] = [
    {
      key: 'command',
      header: t('quickReplies.columns.command'),
      cell: (r) => <code>/{r.command}</code>,
    },
    { key: 'name', header: t('quickReplies.columns.name'), cell: (r) => r.name },
    {
      key: 'text',
      header: t('quickReplies.columns.text'),
      cell: (r) => (
        <span className="quick-reply-text">
          {(r.textUz.trim() ? r.textUz : r.textRu).slice(0, 120)}
        </span>
      ),
    },
    {
      key: 'segment',
      header: t('quickReplies.columns.segment'),
      cell: (r) =>
        r.segment ? t(`quickReplies.segments.${r.segment}`) : t('quickReplies.segmentAll'),
    },
    {
      key: 'channels',
      header: t('quickReplies.columns.channels'),
      cell: (r) =>
        r.channels.length === 0 ? (
          t('quickReplies.channelsAll')
        ) : (
          <>
            {r.channels.map((c) => (
              <Badge key={c}>{t(`channels.${c}`)}</Badge>
            ))}
          </>
        ),
    },
    {
      key: 'actions',
      header: t('quickReplies.columns.actions'),
      cell: (r) => {
        const index = items.findIndex((x) => x.id === r.id);
        return (
          <>
            <Button
              variant="ghost"
              aria-label={t('quickReplies.actions.moveUpOf', { command: r.command })}
              disabled={index === 0}
              loading={reorder.isPending}
              onClick={() => void move(index, -1)}
            >
              {t('quickReplies.actions.moveUp')}
            </Button>
            <Button
              variant="ghost"
              aria-label={t('quickReplies.actions.moveDownOf', { command: r.command })}
              disabled={index === items.length - 1}
              loading={reorder.isPending}
              onClick={() => void move(index, 1)}
            >
              {t('quickReplies.actions.moveDown')}
            </Button>
            <Button
              variant="ghost"
              aria-label={t('quickReplies.actions.editOf', { command: r.command })}
              onClick={() => setDialog({ kind: 'form', id: r.id })}
            >
              {t('quickReplies.actions.edit')}
            </Button>
            <Button
              variant="ghost"
              aria-label={t('quickReplies.actions.deleteOf', { command: r.command })}
              onClick={() => setDialog({ kind: 'delete', id: r.id })}
            >
              {t('quickReplies.actions.delete')}
            </Button>
          </>
        );
      },
    },
  ];

  const formReply = dialog?.kind === 'form' ? byId(dialog.id) : null;
  const deleteReply = dialog?.kind === 'delete' ? byId(dialog.id) : null;

  return (
    <section aria-label={t('quickReplies.title')}>
      <header>
        <p>{t('quickReplies.description')}</p>
        <Can permission="templates.manage">
          <Button variant="primary" onClick={() => setDialog({ kind: 'form', id: null })}>
            {t('quickReplies.add')}
          </Button>
        </Can>
      </header>

      {list.isPending ? (
        <Spinner label={t('quickReplies.loading')} />
      ) : list.isError ? (
        <ErrorState
          message={errorMessage(list.error)}
          requestId={list.error.requestId}
          onRetry={() => void list.refetch()}
        />
      ) : (
        <Table
          columns={columns}
          rows={items}
          rowKey={(r) => r.id}
          caption={t('quickReplies.title')}
          empty={
            <EmptyState title={t('quickReplies.empty')} description={t('quickReplies.emptyHint')} />
          }
        />
      )}

      {dialog?.kind === 'form' && (
        <QuickReplyFormDialog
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
          open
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
