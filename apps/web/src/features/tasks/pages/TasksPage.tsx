import { settingDefault, TASK_COLUMNS, type TaskColumn as ColumnId } from '@azauto/shared';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Navigate, useSearchParams } from 'react-router';
import { errorMessage, isApiError } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';
import { useIsMobile } from '@/lib/useIsMobile';
import { Button, EmptyState, ErrorState, PageHeader, Refreshing, Reveal } from '@/ui';
import { CompleteTaskDialog } from '../components/CompleteTaskDialog';
import { FilteredEmpty } from '../components/DoneList';
import { IconPlus, IconRepeat, IconRobot } from '../components/icons';
import { TaskColumn } from '../components/TaskColumn';
import { TaskDialog } from '../components/TaskDialog';
import { TaskBoardSkeleton } from '../components/TasksSkeletons';
import { TasksTabs } from '../components/TasksTabs';
import { TasksToolbar } from '../components/TasksToolbar';
import { presetDueAt, type DuePreset } from '../due';
import { useMoveTask, useTaskBoard, useTaskCounts, useTaskOwners } from '../queries';
import { filterSearch, useTasksPageState } from './useTasksPageState';
import type { TaskBoard, TaskCardData } from '../types';
import '../tasks.css';

/** Bajarilgan vazifaning ✓ belgisi qator so'nib chiqquncha turadi (chiqish 2 × EXIT_MS). */
const CHECK_HOLD_MS = 600;

type Dialogs =
  | { kind: 'none' }
  | { kind: 'create' }
  | { kind: 'edit'; taskId: string }
  | { kind: 'complete'; task: TaskCardData };

/** «Muddati o'tgan» ga qo'lda ko'chirib bo'lmaydi: muddat o'tmishda bo'lib qoladi. */
const DROP_TARGETS: Record<ColumnId, boolean> = { overdue: false, today: true, upcoming: true };

/**
 * F.8.2 `/tasks` — Vazifalar doskasi (3.6): uch ustun, filtrlar URL'da. «Bajarilganlar» va
 * «Xodimlar bo'yicha» — alohida ichki sahifalar (`/tasks/done`, `/tasks/team`). Eski havola
 * `?view=done` — `/tasks/done` ga yo'naltiriladi.
 */
export default function TasksPage() {
  const [searchParams] = useSearchParams();
  if (searchParams.get('view') === 'done') {
    const rest = new URLSearchParams(searchParams);
    rest.delete('view');
    rest.delete('only');
    const s = rest.toString();
    return <Navigate to={`/tasks/done${s ? `?${s}` : ''}`} replace />;
  }
  return <TasksBoardPage />;
}

/** Oyna yopiq paytdagi bo'sh qiymat (chizilmaydi: `useDialogPresence` oxirgi vazifani saqlaydi). */
const NO_TASK = { id: '', version: 0 };

function TasksBoardPage() {
  const { t } = useTranslation('tasks');
  const { locale } = useLocale();
  const isMobile = useIsMobile();
  const { state, update, rawQ, setRawQ, filters, filterKey, readsAll } = useTasksPageState('board');

  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');
  const defaultTime =
    settings.data?.['tasks.defaultDueTime'] ?? settingDefault('tasks.defaultDueTime');

  const board = useTaskBoard(filters);
  const counts = useTaskCounts({ ownerId: filters.ownerId, q: filters.q });
  const owners = useTaskOwners();
  const move = useMoveTask();
  const [dialog, setDialog] = useState<Dialogs>({ kind: 'none' });
  const [dragging, setDragging] = useState(false);

  const close = () => setDialog({ kind: 'none' });
  // «Bajarildi» doirasi bosilgan vazifa: oyna ochiq turganda ✓ chizilgan, qator xira. Bekor qilinsa
  // qaytadi; bajarilsa qator ro'yxatdan so'nib chiqquncha ✓ qoladi (keyin belgi tozalanadi).
  const [checking, setChecking] = useState<{ id: string; done: boolean } | null>(null);
  useEffect(() => {
    if (!checking?.done) return;
    const timer = setTimeout(() => setChecking(null), CHECK_HOLD_MS);
    return () => clearTimeout(timer);
  }, [checking]);

  const due = useMemo(
    () => ({ now: board.data ? new Date(board.data.now) : new Date(), timeZone, locale }),
    [board.data, timeZone, locale],
  );

  // Kartochka va ustunlarga barqaror (memo'langan) funksiyalar: oyna ochilganda yoki filtr
  // panelida yozilganda butun doska qayta chizilmasin (jonli o'lchov: CPU 6× da ~300 ms).
  const { mutate: moveMutate } = move;
  const moveTo = useCallback(
    (task: TaskCardData, dueAt: string) => {
      moveMutate({ id: task.id, version: task.version, dueAt });
    },
    [moveMutate],
  );

  const onMove = useCallback(
    (task: TaskCardData, preset: DuePreset | 'custom') => {
      if (preset === 'custom') {
        setDialog({ kind: 'edit', taskId: task.id });
        return;
      }
      moveTo(task, presetDueAt(preset, { now: new Date(), timeZone, defaultTime }));
    },
    [moveTo, timeZone, defaultTime],
  );

  /** Ustunga tashlash: «bugun» → bugun, «keyingi kunlar» → ertaga (standart vaqtda). */
  const boardData: TaskBoard | undefined = board.data;
  const onDropTask = useCallback(
    (taskId: string, column: ColumnId) => {
      const b = boardData;
      const task =
        b && TASK_COLUMNS.flatMap((c) => b.columns[c].items).find((x) => x.id === taskId);
      if (!task || !DROP_TARGETS[column]) return;
      const preset: DuePreset = column === 'today' ? 'today' : 'tomorrow';
      moveTo(task, presetDueAt(preset, { now: new Date(), timeZone, defaultTime }));
    },
    [boardData, moveTo, timeZone, defaultTime],
  );

  const onComplete = useCallback((task: TaskCardData) => {
    setChecking({ id: task.id, done: false });
    setDialog({ kind: 'complete', task });
  }, []);
  const onEdit = useCallback(
    (task: TaskCardData) => setDialog({ kind: 'edit', taskId: task.id }),
    [],
  );

  // «Xodimlar bo'yicha» ichki sahifasi: faqat hammaning vazifasini ko'radigan va xodimlar ro'yxati bor rol.
  const showTeam = readsAll && owners.canPick && (owners.query.data?.length ?? 0) > 0;
  const c = counts.data;

  /** Ko'rinish chipi (`ui/Chip` uslubi): faol holat `aria-pressed`; 0 bo'lsa (tanlanmagan) chizilmaydi. */
  const chip = (
    key: string,
    pressed: boolean,
    onClick: () => void,
    icon: ReactNode,
    text: string,
    n?: number,
  ) =>
    !pressed && !n ? null : (
      <button
        key={key}
        type="button"
        className="tasks-chip"
        aria-pressed={pressed}
        onClick={onClick}
      >
        {icon}
        {text}
        {/* Bo'shliq — nom «Avtomatik 3» bo'lsin («Avtomatik3» emas); flex ichida ko'rinmaydi. */}
        {n !== undefined && ' '}
        {n !== undefined && <span className="tasks-chip__count">{n}</span>}
      </button>
    );

  const viewChips = [
    chip(
      'auto',
      state.only === 'AUTO',
      () => update({ only: state.only === 'AUTO' ? undefined : 'AUTO' }),
      <IconRobot />,
      t('filters.auto'),
      c?.auto ?? 0,
    ),
    chip(
      'recontact',
      state.only === 'RECONTACT',
      () => update({ only: state.only === 'RECONTACT' ? undefined : 'RECONTACT' }),
      <IconRepeat />,
      t('filters.recontact'),
      c?.recontact ?? 0,
    ),
  ];

  const filtersBar = (
    <TasksToolbar
      state={state}
      update={update}
      rawQ={rawQ}
      setRawQ={setRawQ}
      owners={readsAll && owners.canPick ? (owners.query.data ?? []) : null}
    >
      {viewChips.some(Boolean) && (
        <div className="tasks-toolbar__chips" role="group" aria-label={t('filters.view')}>
          {viewChips}
        </div>
      )}
    </TasksToolbar>
  );

  let content;
  if (board.isPending) {
    content = <TaskBoardSkeleton />;
  } else if (board.isError && !board.data) {
    content = (
      <ErrorState
        message={errorMessage(board.error)}
        requestId={isApiError(board.error) ? board.error.requestId : undefined}
        onRetry={() => void board.refetch()}
      />
    );
  } else if (
    board.data &&
    !board.isPlaceholderData &&
    (filters.q || filters.ownerId || filters.only) &&
    TASK_COLUMNS.every((col) => board.data.columns[col].count === 0)
  ) {
    // D-10: filtr/qidiruv bo'yicha hech narsa yo'q — uchta bo'sh ustun o'rniga aniq xabar va tozalash.
    content = (
      <Reveal>
        <FilteredEmpty
          scope="board"
          q={filters.q}
          onClear={() => {
            setRawQ('');
            update({ q: '', owner: undefined, only: undefined });
          }}
        />
      </Reveal>
    );
  } else if (
    board.data &&
    !board.isPlaceholderData &&
    TASK_COLUMNS.every((col) => board.data.columns[col].count === 0)
  ) {
    // Bo'sh guruhlar chizilmaydi; hammasi bo'sh bo'lsa — bitta qisqa satr.
    content = <EmptyState title={t('columns.empty')} />;
  } else if (board.data) {
    const b = board.data;
    content = (
      // Filtr/qidiruv almashganda eski doska qoladi (`keepPreviousData`), ustida yengil belgi.
      <Refreshing busy={board.isPlaceholderData}>
        {/* Sudrash paytida bo'sh (tashlab bo'ladigan) guruhlar ham chiziladi — nishon bo'lsin. */}
        <div
          className="tasks-board-dnd"
          onDragStart={() => setDragging(true)}
          onDragEnd={() => setDragging(false)}
          onDrop={() => setDragging(false)}
        >
          <Reveal className="tasks-board">
            {TASK_COLUMNS.map((col) => (
              <TaskColumn
                key={`${col}:${filterKey}`}
                column={col}
                data={b.columns[col]}
                filters={filters}
                due={due}
                dnd={!isMobile}
                droppable={DROP_TARGETS[col]}
                showEmpty={dragging && DROP_TARGETS[col]}
                onComplete={onComplete}
                checkedId={checking?.id}
                onEdit={onEdit}
                onMove={onMove}
                onDropTask={onDropTask}
              />
            ))}
          </Reveal>
        </div>
      </Refreshing>
    );
  }

  return (
    // Sahifa nomi Shell'ning yuqori panelida (`handle.title`); bu yerda faqat amal va tablar.
    <section className="tasks-page" aria-label={t('title')}>
      <PageHeader
        actions={
          <Button variant="primary" onClick={() => setDialog({ kind: 'create' })}>
            <IconPlus />
            {t('page.new')}
          </Button>
        }
      >
        <TasksTabs counts={c} showTeam={showTeam} search={filterSearch(state)} />
      </PageHeader>
      {filtersBar}
      {content}
      <TaskDialog
        open={dialog.kind === 'create' || dialog.kind === 'edit'}
        onClose={close}
        taskId={dialog.kind === 'edit' ? dialog.taskId : undefined}
      />
      {/* Doim chiziladi (yopiq — hech narsa): yopilganda chiqish animatsiyasi oxirgi vazifa bilan. */}
      <CompleteTaskDialog
        open={dialog.kind === 'complete'}
        onDone={() => setChecking((c) => c && { ...c, done: true })}
        onClose={() => {
          setChecking((c) => (c?.done ? c : null));
          close();
        }}
        task={
          dialog.kind === 'complete'
            ? { id: dialog.task.id, version: dialog.task.version }
            : NO_TASK
        }
      />
    </section>
  );
}
