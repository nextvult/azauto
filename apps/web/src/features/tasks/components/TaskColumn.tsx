import type { TaskColumn as ColumnId } from '@azauto/shared';
import {
  useInfiniteQuery,
  useQueryClient,
  type InfiniteData,
  type QueryKey,
} from '@tanstack/react-query';
import { memo, useMemo, useState, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, type ApiError } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { Button, VisuallyHidden } from '@/ui';
import { NEXT_PAGE_ONCE } from '@/lib/infinite';
import { tasksApi } from '../api';
import type { DueContext, DuePreset } from '../due';
import { taskKeys } from '../keys';
import type { TaskBoardColumn, TaskCardData, TaskColumnPage, TaskFilters } from '../types';
import { TASK_DRAG_TYPE, TaskCard } from './TaskCard';
import { useLeavingItems } from './useLeavingItems';

export type TaskColumnProps = {
  column: ColumnId;
  data: TaskBoardColumn;
  filters: TaskFilters;
  due: DueContext;
  /** Kompyuterda sudrash yoqilgan. */
  dnd: boolean;
  /** Ustunga tashlash mumkinmi («Muddati o'tgan» ga qo'lda ko'chirib bo'lmaydi). */
  droppable: boolean;
  /** Bo'sh guruhni ham chizish (sudrash paytida tashlash nishoni). Standart — bo'sh guruh yo'q. */
  showEmpty?: boolean;
  onComplete: (task: TaskCardData) => void;
  /** «Bajarildi» belgilangan vazifa (natija oynasi ochiq yoki hozirgina bajarildi). */
  checkedId?: string | undefined;
  onEdit: (task: TaskCardData) => void;
  onMove: (task: TaskCardData, preset: DuePreset | 'custom') => void;
  onDropTask: (taskId: string, column: ColumnId) => void;
};

const flatten = (data: InfiniteData<TaskColumnPage>): TaskCardData[] => {
  const seen = new Set<string>();
  const out: TaskCardData[] = [];
  for (const page of data.pages) {
    for (const item of page.items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
  }
  return out;
};

const COLUMN_STALE_MS = 30_000;

/**
 * Doska ustuni (F.5.4): birinchi sahifa `board` javobidan; «Yana ko'rsatish» bosilganda shu
 * ustun uchun kursorli query yoqiladi va boshlang'ich ma'lumot sifatida `board` dagi sahifa olinadi.
 */
export const TaskColumn = memo(function TaskColumn({
  column,
  data,
  filters,
  due,
  dnd,
  droppable,
  showEmpty = false,
  onComplete,
  checkedId,
  onEdit,
  onMove,
  onDropTask,
}: TaskColumnProps) {
  const { t } = useTranslation('tasks');
  const qc = useQueryClient();
  const segment = useSegment();
  const key = taskKeys.column(segment, column, filters);
  const [expanded, setExpanded] = useState(false);
  const [over, setOver] = useState(false);

  const query = useInfiniteQuery<
    TaskColumnPage,
    ApiError,
    InfiniteData<TaskColumnPage>,
    QueryKey,
    string | undefined
  >({
    queryKey: key,
    queryFn: ({ pageParam, signal }) => tasksApi.column(column, filters, pageParam, signal),
    initialPageParam: undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: expanded,
    staleTime: COLUMN_STALE_MS,
  });

  const items = useMemo(
    () => (expanded && query.data ? flatten(query.data) : data.items),
    [expanded, query.data, data.items],
  );
  // Bajarilgan/ko'chirilgan vazifa qatori yumshoq so'nib chiqadi (darhol yo'qolmaydi).
  const rows = useLeavingItems(items);
  const hasMore = expanded && query.data ? query.hasNextPage : data.nextCursor !== null;
  const remaining = Math.max(0, data.count - items.length);

  const showMore = async () => {
    if (!expanded) {
      qc.setQueryData<InfiniteData<TaskColumnPage, string | undefined>>(key, {
        pages: [{ items: data.items, nextCursor: data.nextCursor }],
        pageParams: [undefined],
      });
      setExpanded(true);
    }
    await query.fetchNextPage(NEXT_PAGE_ONCE);
  };

  const onDragOver = (e: DragEvent) => {
    if (!droppable || !e.dataTransfer.types.includes(TASK_DRAG_TYPE)) return;
    e.preventDefault();
    setOver(true);
  };
  const onDrop = (e: DragEvent) => {
    setOver(false);
    const id = e.dataTransfer.getData(TASK_DRAG_TYPE);
    if (!droppable || !id) return;
    e.preventDefault();
    onDropTask(id, column);
  };

  // Bo'sh guruh chizilmaydi (sarlavha ham): ro'yxat — faqat bor vazifalar guruhlari.
  if (rows.length === 0 && !hasMore && !showEmpty) return null;
  return (
    <section
      className="tasks-column"
      data-column={column}
      aria-label={t(`columns.${column}`)}
      data-drop={over || undefined}
      onDragOver={onDragOver}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <header className="tasks-column__head">
        <h2>{t(`columns.${column}`)}</h2>
        <span
          className="tasks-column__count"
          data-tone={column === 'overdue' ? 'danger' : undefined}
          aria-hidden="true"
        >
          {data.count}
        </span>
        <VisuallyHidden>{t('columns.count', { n: data.count })}</VisuallyHidden>
      </header>
      {rows.length === 0 && <div className="tasks-column__drop" aria-hidden="true" />}
      <ul className="tasks-column__list">
        {rows.map(({ item: task, leaving }) => (
          <li
            key={task.id}
            data-state={leaving ? 'closed' : undefined}
            aria-hidden={leaving || undefined}
            inert={leaving}
          >
            <TaskCard
              task={task}
              due={due}
              draggable={dnd}
              onComplete={onComplete}
              checked={task.id === checkedId}
              onEdit={onEdit}
              onMove={onMove}
            />
          </li>
        ))}
      </ul>
      {query.isError && expanded && (
        <p className="tasks-column__error" role="alert">
          {errorMessage(query.error)}
        </p>
      )}
      {hasMore && (
        <div className="tasks-column__more">
          <Button
            variant="ghost"
            loading={query.isFetchingNextPage}
            onClick={() => void showMore()}
          >
            {t('columns.more', { n: remaining })}
          </Button>
        </div>
      )}
    </section>
  );
});
