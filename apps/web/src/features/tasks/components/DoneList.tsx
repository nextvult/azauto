import { useTranslation } from 'react-i18next';
import { errorMessage, isApiError } from '@/api/errors';
import { useSegment } from '@/app/segmentStore';
import { NEXT_PAGE_ONCE, useFlatItems, useInfiniteList, useInfiniteScroll } from '@/lib/infinite';
import { Button, EmptyState, ErrorState, Refreshing, Reveal } from '@/ui';
import type { DueContext } from '../due';
import { taskKeys } from '../keys';
import { DONE_PAGE_SIZE } from '../queries';
import { DONE_PATH } from '../api';
import type { TaskCardData, TaskFilters } from '../types';
import { TaskCard } from './TaskCard';
import { TaskDoneSkeleton } from './TasksSkeletons';

/** «✓ Bajarilganlar» (3.6.5): yangisi tepada, pastga yetganda keyingi sahifa (F.5.4). */
export function DoneList({
  filters,
  due,
  onEdit,
  onClearFilters,
}: {
  filters: TaskFilters;
  due: DueContext;
  onEdit: (task: TaskCardData) => void;
  /** Filtrlangan bo'sh natijada «Filtrni tozalash» (D-10). */
  onClearFilters?: () => void;
}) {
  const { t } = useTranslation('tasks');
  const segment = useSegment();
  const query = useInfiniteList<TaskCardData>({
    queryKey: taskKeys.done(segment, filters),
    path: DONE_PATH,
    filters,
    limit: DONE_PAGE_SIZE,
  });
  const items = useFlatItems(query.data);
  const sentinel = useInfiniteScroll({
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: query.fetchNextPage,
  });

  if (query.isPending) return <TaskDoneSkeleton />;
  if (query.isError && !query.data) {
    return (
      <ErrorState
        message={errorMessage(query.error)}
        requestId={isApiError(query.error) ? query.error.requestId : undefined}
        onRetry={() => void query.refetch()}
      />
    );
  }
  if (items.length === 0) {
    if (filters.q || filters.ownerId)
      return <FilteredEmpty q={filters.q} onClear={onClearFilters} />;
    return <EmptyState title={t('done.empty')} />;
  }
  return (
    // Qidiruv/mas'ul almashganda eski ro'yxat qoladi (`keepPreviousData`), ustida yengil belgi.
    <Refreshing busy={query.isPlaceholderData}>
      <Reveal className="tasks-column tasks-done">
        <ul className="tasks-column__list" aria-label={t('filters.done')}>
          {items.map((task) => (
            <li key={task.id}>
              <TaskCard task={task} due={due} variant="done" onEdit={onEdit} />
            </li>
          ))}
        </ul>
        {query.isError && (
          <p className="tasks-column__error" role="alert">
            {errorMessage(query.error)}
          </p>
        )}
        {query.hasNextPage && (
          <div ref={sentinel} className="tasks-column__more">
            <Button
              variant="ghost"
              loading={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage(NEXT_PAGE_ONCE)}
            >
              {t('done.more')}
            </Button>
          </div>
        )}
      </Reveal>
    </Refreshing>
  );
}

/** Qidiruv/filtr bo'yicha hech narsa topilmadi (D-10): oddiy «bo'sh» dan farqli, tozalash tugmasi bilan. */
export function FilteredEmpty({
  q,
  onClear,
  scope = 'done',
}: {
  q?: string | undefined;
  onClear?: (() => void) | undefined;
  scope?: 'done' | 'board';
}) {
  const { t } = useTranslation('tasks');
  return (
    <EmptyState
      title={
        q
          ? t('done.emptySearch', { q })
          : t(scope === 'board' ? 'page.emptyFiltered' : 'done.emptyFiltered')
      }
      description={t('done.emptySearchHint')}
      action={
        onClear && (
          <Button variant="ghost" onClick={onClear}>
            {t('filters.clear')}
          </Button>
        )
      }
    />
  );
}
