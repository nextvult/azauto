import { settingDefault, TASK_COLUMNS, type TaskColumn as ColumnId } from '@azauto/shared';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { errorMessage, isApiError } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';
import { usePermission } from '@/auth/usePermission';
import { useIsMobile } from '@/lib/useIsMobile';
import { useSearchTerm } from '@/lib/useSearchQuery';
import { Button, ErrorState, Field, Input, Select, Spinner, Tabs } from '@/ui';
import { CompleteTaskDialog } from '../components/CompleteTaskDialog';
import { DoneList } from '../components/DoneList';
import { TaskColumn } from '../components/TaskColumn';
import { TaskDialog } from '../components/TaskDialog';
import { presetDueAt, type DuePreset } from '../due';
import { parseState, serializeState, toFilters, type TaskPageState } from '../filters';
import { useMoveTask, useTaskBoard, useTaskCounts, useTaskOwners } from '../queries';
import type { TaskBoard, TaskCardData } from '../types';
import '../tasks.css';

type Dialogs =
  | { kind: 'none' }
  | { kind: 'create' }
  | { kind: 'edit'; taskId: string }
  | { kind: 'complete'; task: TaskCardData };

/** «Muddati o'tgan» ga qo'lda ko'chirib bo'lmaydi: muddat o'tmishda bo'lib qoladi. */
const DROP_TARGETS: Record<ColumnId, boolean> = { overdue: false, today: true, upcoming: true };

/** F.8.2 `/tasks` — Vazifalar doskasi (3.6): uch ustun, filtrlar URL'da, «Bajarilganlar». */
export default function TasksPage() {
  const { t } = useTranslation('tasks');
  const { locale } = useLocale();
  const isMobile = useIsMobile();
  const [searchParams, setSearchParams] = useSearchParams();
  const state = useMemo(() => parseState(searchParams), [searchParams]);
  const readsAll = usePermission('tasks.readAll');

  const update = useCallback(
    (patch: Partial<TaskPageState>) =>
      setSearchParams((prev) => serializeState({ ...parseState(prev), ...patch }), {
        replace: true,
      }),
    [setSearchParams],
  );

  // `q` kamida 2 belgi va debounce bilan yuboriladi (F.5.3); matn maydoni URL bilan sinxron.
  const [rawQ, setRawQ] = useState(state.q);
  const { term, enabled: termReady } = useSearchTerm(rawQ);
  const filters = useMemo(
    () => toFilters(state, { term: termReady ? term : undefined, canPickOwner: readsAll }),
    [state, term, termReady, readsAll],
  );
  const filterKey = JSON.stringify(filters);

  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');
  const defaultTime =
    settings.data?.['tasks.defaultDueTime'] ?? settingDefault('tasks.defaultDueTime');

  const board = useTaskBoard(filters);
  const counts = useTaskCounts({ ownerId: filters.ownerId, q: filters.q });
  const owners = useTaskOwners();
  const move = useMoveTask();
  const [dialog, setDialog] = useState<Dialogs>({ kind: 'none' });
  const [mobileColumn, setMobileColumn] = useState<ColumnId>('today');

  const close = () => setDialog({ kind: 'none' });

  const due = useMemo(
    () => ({ now: board.data ? new Date(board.data.now) : new Date(), timeZone, locale }),
    [board.data, timeZone, locale],
  );

  const moveTo = (task: TaskCardData, dueAt: string) => {
    move.mutate({ id: task.id, version: task.version, dueAt });
  };

  const onMove = (task: TaskCardData, preset: DuePreset | 'custom') => {
    if (preset === 'custom') {
      setDialog({ kind: 'edit', taskId: task.id });
      return;
    }
    moveTo(task, presetDueAt(preset, { now: new Date(), timeZone, defaultTime }));
  };

  /** Ustunga tashlash: «bugun» → bugun, «keyingi kunlar» → ertaga (standart vaqtda). */
  const onDropTask = (taskId: string, column: ColumnId) => {
    const b: TaskBoard | undefined = board.data;
    const task = b && TASK_COLUMNS.flatMap((c) => b.columns[c].items).find((x) => x.id === taskId);
    if (!task || !DROP_TARGETS[column]) return;
    const preset: DuePreset = column === 'today' ? 'today' : 'tomorrow';
    moveTo(task, presetDueAt(preset, { now: new Date(), timeZone, defaultTime }));
  };

  const ownerOptions = (owners.query.data ?? []).map((o) => ({ value: o.id, label: o.name }));
  const c = counts.data;

  const filtersBar = (
    <form
      role="search"
      aria-label={t('filters.title')}
      className="tasks-toolbar"
      onSubmit={(e) => e.preventDefault()}
    >
      <Field label={t('filters.search')}>
        <Input
          type="search"
          value={rawQ}
          onChange={(e) => {
            setRawQ(e.target.value);
            update({ q: e.target.value });
          }}
        />
      </Field>
      {readsAll && owners.canPick && (
        <Field label={t('filters.owner')}>
          <Select
            options={ownerOptions}
            placeholder={t('filters.allOwners')}
            value={state.owner ?? ''}
            onChange={(e) => update({ owner: e.target.value || undefined })}
          />
        </Field>
      )}
      <div className="tasks-toolbar__chips" role="group" aria-label={t('filters.view')}>
        <Button
          variant={state.view === 'board' && !state.only ? 'primary' : 'secondary'}
          aria-pressed={state.view === 'board' && !state.only}
          onClick={() => update({ view: 'board', only: undefined })}
        >
          {t('filters.all')}
        </Button>
        <Button
          variant={state.view === 'board' && state.only === 'AUTO' ? 'primary' : 'secondary'}
          aria-pressed={state.view === 'board' && state.only === 'AUTO'}
          onClick={() => update({ view: 'board', only: 'AUTO' })}
        >
          {t('filters.auto', { n: c?.auto ?? 0 })}
        </Button>
        <Button
          variant={state.view === 'board' && state.only === 'RECONTACT' ? 'primary' : 'secondary'}
          aria-pressed={state.view === 'board' && state.only === 'RECONTACT'}
          onClick={() => update({ view: 'board', only: 'RECONTACT' })}
        >
          {t('filters.recontact', { n: c?.recontact ?? 0 })}
        </Button>
        <Button
          variant={state.view === 'done' ? 'primary' : 'secondary'}
          aria-pressed={state.view === 'done'}
          onClick={() => update({ view: 'done', only: undefined })}
        >
          {t('filters.doneCount', { n: c?.done ?? 0 })}
        </Button>
      </div>
      <Button variant="primary" onClick={() => setDialog({ kind: 'create' })}>
        {t('page.new')}
      </Button>
    </form>
  );

  let content;
  if (state.view === 'done') {
    content = (
      <DoneList
        key={filterKey}
        filters={filters}
        due={due}
        onEdit={(task) => setDialog({ kind: 'edit', taskId: task.id })}
      />
    );
  } else if (board.isPending) {
    content = <Spinner label={t('common:loading')} />;
  } else if (board.isError && !board.data) {
    content = (
      <ErrorState
        message={errorMessage(board.error)}
        requestId={isApiError(board.error) ? board.error.requestId : undefined}
        onRetry={() => void board.refetch()}
      />
    );
  } else if (board.data) {
    const b = board.data;
    const columns = isMobile ? [mobileColumn] : TASK_COLUMNS;
    content = (
      <>
        {isMobile && (
          <Tabs
            label={t('columns.tabs')}
            value={mobileColumn}
            onChange={setMobileColumn}
            items={TASK_COLUMNS.map((col) => ({
              value: col,
              label: t(`columns.${col}`),
              badge: b.columns[col].count,
            }))}
          />
        )}
        <div className="tasks-board">
          {columns.map((col) => (
            <TaskColumn
              key={`${col}:${filterKey}`}
              column={col}
              data={b.columns[col]}
              filters={filters}
              due={due}
              dnd={!isMobile}
              droppable={DROP_TARGETS[col]}
              onComplete={(task) => setDialog({ kind: 'complete', task })}
              onEdit={(task) => setDialog({ kind: 'edit', taskId: task.id })}
              onMove={onMove}
              onDropTask={onDropTask}
            />
          ))}
        </div>
      </>
    );
  }

  return (
    // Sahifa sarlavhasi (h1) Shell'ning yuqori panelida (`handle.title`), bu yerda takrorlanmaydi.
    <section aria-label={t('title')}>
      {filtersBar}
      {content}
      <TaskDialog
        open={dialog.kind === 'create' || dialog.kind === 'edit'}
        onClose={close}
        taskId={dialog.kind === 'edit' ? dialog.taskId : undefined}
      />
      {dialog.kind === 'complete' && (
        <CompleteTaskDialog
          open
          onClose={close}
          task={{ id: dialog.task.id, version: dialog.task.version }}
        />
      )}
    </section>
  );
}
