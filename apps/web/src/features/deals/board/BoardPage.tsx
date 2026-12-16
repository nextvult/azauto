import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { hashKey } from '@tanstack/react-query';
import { toSearchText } from '@azauto/shared';
import {
  usePipelineStagesQuery,
  usePublicSettingsQuery,
  type PipelineStage,
} from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';
import { useSegment } from '@/app/segmentStore';
import { errorMessage } from '@/api/errors';
import { usePermissions } from '@/auth/usePermission';
import { useIsMobile } from '@/lib/useIsMobile';
import {
  Button,
  EmptyState,
  ErrorState,
  PageHeader,
  Refreshing,
  toast,
  usePresence,
  usePresenceValue,
} from '@/ui';
import {
  AmountDialog,
  LoseDialog,
  ReopenDialog,
  SpamDialog,
  WinDialog,
} from '../actions/DealDialogs';
import { useMarkUnread } from '../actions/mutations';
import { QuickAddClientDialog } from '../actions/QuickAddClientDialog';
import { BoardIcon, InfoIcon, UserPlusIcon } from '../icons';
import { DealsViewSwitch } from '../unsorted/components/DealsViewSwitch';
import type { BoardColumnBlock, DealCard } from '../types';
import { BoardActionsProvider, type BoardActions, type DealActionKind } from './BoardContext';
import { BoardColumn } from './BoardColumn';
import { BoardSkeleton } from './BoardSkeleton';
import { BoardToolbar } from './BoardToolbar';
import { filtersFromSearch, URL_PARAMS } from './filters';
import { useBoardQuery, useStageMove } from './queries';
import { useBoardDnd } from './useBoardDnd';
import { useBoardSlots } from './slots';
import './board.css';

const DIALOGS: Record<DealActionKind, typeof WinDialog> = {
  win: WinDialog,
  lose: LoseDialog,
  spam: SpamDialog,
  reopen: ReopenDialog,
  amount: AmountDialog,
};

const DEFAULT_TIME_ZONE = 'UTC';

/** `/deals` — Savdo doskasi (kanban), F.8.1 / F.8.5. */
export default function BoardPage() {
  // Namespace'lar lazy (F.12.1): `deals` yuklanguncha xom kalit ko'rinmasin.
  const { t, ready } = useTranslation('deals');
  const { locale } = useLocale();
  const segment = useSegment();
  const isMobile = useIsMobile();
  const [sp] = useSearchParams();
  const canFilterOwner = usePermissions(['clients.readAll', 'users.readBasic']);
  const filters = useMemo(() => filtersFromSearch(sp, canFilterOwner), [sp, canFilterOwner]);
  // Faqat belgilardan iborat qidiruv (`<b>`, `%%`): backend normallashtirgach 2 harfdan qisqa
  // bo'lib filtrsiz javob beradi — butun doska o'rniga «topilmadi» ko'rsatiladi.
  const rawQ = useMemo(() => sp.get(URL_PARAMS.q)?.trim() ?? '', [sp]);
  const searchNoMatch = useMemo(() => rawQ.length >= 2 && toSearchText(rawQ).length < 2, [rawQ]);

  const stagesQuery = usePipelineStagesQuery(segment);
  const settings = usePublicSettingsQuery();
  const board = useBoardQuery(filters);
  const { Legend } = useBoardSlots();
  // `mutate` barqaror (TanStack): kontekst har renderda yangilanmasin, kartochkalar memo'si saqlansin.
  const { mutate: moveMutate } = useStageMove();
  const { mutate: markUnreadMutate } = useMarkUnread();

  const [liveDialog, setDialog] = useState<{ kind: DealActionKind; card: DealCard } | null>(null);
  const [quickAdd, setQuickAdd] = useState(false);
  // Yopilgan oyna chiqish animatsiyasi davomida oxirgi holat bilan chiziladi (`open={false}`).
  const { value: dialog, open: dialogOpen } = usePresenceValue(liveDialog);
  const quickAddPresence = usePresence(quickAdd);

  const stageName = useCallback(
    (s: PipelineStage) => (locale === 'ru' && s.nameRu ? s.nameRu : s.nameUz),
    [locale],
  );

  const onDrop = useCallback(
    (card: { dealId: string }, toColumn: string) =>
      moveMutate({ dealId: card.dealId, toStageId: toColumn }),
    [moveMutate],
  );
  // F.14.4: telefonda sudrash yo'q — kartochka menyusi.
  const dnd = useBoardDnd({ enabled: !isMobile, onDrop });

  const stages = useMemo(() => stagesQuery.data ?? [], [stagesQuery.data]);
  const actions = useMemo<BoardActions>(
    () => ({
      stages,
      stageName,
      moveTo: (card, from, to) => {
        if (from !== to) moveMutate({ dealId: card.dealId, toStageId: to });
      },
      openAction: (kind, card) => setDialog({ kind, card }),
      markUnread: (card) =>
        markUnreadMutate({ dealId: card.dealId }, { onError: (e) => toast.error(errorMessage(e)) }),
      cardDragProps: dnd.cardProps,
      draggingId: dnd.draggingId,
      currency: settings.data?.['company.currency']?.base,
      timeZone: settings.data?.['company.timezone'] ?? DEFAULT_TIME_ZONE,
    }),
    [stages, stageName, moveMutate, markUnreadMutate, dnd.cardProps, dnd.draggingId, settings.data],
  );

  const data = board.data;
  const blockOf = useMemo(() => {
    const m = new Map<string, BoardColumnBlock>();
    for (const s of data?.stages ?? []) m.set(s.stageId, s);
    return m;
  }, [data]);
  // Filtr o'zgarsa ustunlar holati (ochilgan sahifalar, «Eskilar») boshidan boshlanadi.
  const filtersHash = hashKey([filters]);

  const ActionDialog = dialog ? DIALOGS[dialog.kind] : null;

  let body;
  if (board.isPending || stagesQuery.isPending) {
    body = <BoardSkeleton stages={stagesQuery.data} stageName={stageName} />;
  } else if (board.isError || stagesQuery.isError) {
    const err = board.error ?? stagesQuery.error;
    body = (
      <ErrorState
        message={errorMessage(err)}
        requestId={err?.requestId}
        onRetry={() => {
          void board.refetch();
          void stagesQuery.refetch();
        }}
      />
    );
  } else if (stages.length === 0) {
    body = <EmptyState title={t('noStages')} />;
  } else if (searchNoMatch) {
    body = (
      <EmptyState
        title={t('board.searchNoMatch', { q: rawQ.slice(0, 100) })}
        description={t('board.searchNoMatchHint')}
      />
    );
  } else {
    const closed: Array<[string, BoardColumnBlock | undefined, string]> = filters.includeClosed
      ? [
          ['WON', data?.won, t('column.won')],
          ['LOST', data?.lost, t('column.lost')],
        ]
      : [];
    body = (
      // Birinchi chizilishda yumshoq paydo bo'ladi; filtr almashganda eski doska joyida, ustida chiziq.
      <Refreshing busy={board.isPlaceholderData} className="deal-board ui-reveal">
        {stages.map((s) => {
          const block = blockOf.get(s.id);
          if (!block) return null;
          return (
            <BoardColumn
              key={`${s.id}|${filtersHash}`}
              column={s.id}
              title={stageName(s)}
              color={s.color}
              filters={filters}
              block={block}
              boardUpdatedAt={board.dataUpdatedAt}
              dropProps={dnd.columnProps(s.id, true)}
              isOver={dnd.overColumn === s.id}
              stale={board.isPlaceholderData}
            />
          );
        })}
        {closed.map(([id, block, title]) =>
          block ? (
            <BoardColumn
              key={`${id}|${filtersHash}`}
              column={id}
              title={title}
              filters={filters}
              block={block}
              boardUpdatedAt={board.dataUpdatedAt}
              dropProps={{}}
              isOver={false}
              stale={board.isPlaceholderData}
            />
          ) : null,
        )}
      </Refreshing>
    );
  }

  if (!ready) return <BoardSkeleton />;

  return (
    <BoardActionsProvider value={actions}>
      <div className="deal-page">
        <PageHeader
          icon={<BoardIcon />}
          title={t('title')}
          description={t('description')}
          actions={
            <Button variant="primary" onClick={() => setQuickAdd(true)}>
              <UserPlusIcon />
              {t('quickAdd.open')}
            </Button>
          }
        />
        <div className="deal-page-head">
          <DealsViewSwitch
            current="board"
            unsortedCount={data?.unsortedCount}
            unsortedLabel={data ? t('unsortedLink', { count: data.unsortedCount }) : undefined}
          />
        </div>
        <BoardToolbar
          canFilterOwner={canFilterOwner}
          noTaskCount={data?.noTaskCount}
          closed={data?.closed}
        />
        {body}
        {!board.isError && !stagesQuery.isError && (stagesQuery.isPending || stages.length > 0) && (
          <div className="deal-legend">
            <p className="deal-legend__items" aria-hidden="true">
              <span className="deal-legend__item">
                <span className="deal-card-reply" />
                {t('card.needsReply')}
              </span>
              {Legend && <Legend />}
            </p>
            <p className="deal-legend__hint">
              <InfoIcon />
              <span>
                {t('legend.hintPre')} <b>{t('legend.hintTarget')}</b> {t('legend.hintPost')}
              </span>
            </p>
          </div>
        )}
      </div>
      {ActionDialog && dialog && (
        <ActionDialog open={dialogOpen} card={dialog.card} onClose={() => setDialog(null)} />
      )}
      {quickAddPresence.mounted && (
        <QuickAddClientDialog open={quickAdd} onClose={() => setQuickAdd(false)} />
      )}
    </BoardActionsProvider>
  );
}
