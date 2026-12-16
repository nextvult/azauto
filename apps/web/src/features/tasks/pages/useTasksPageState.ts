import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { usePermission } from '@/auth/usePermission';
import { useSearchTerm } from '@/lib/useSearchQuery';
import {
  parseState,
  serializeState,
  toFilters,
  type TaskPageState,
  type TaskView,
} from '../filters';
import type { TaskFilters } from '../types';

/**
 * «Vazifalar» ichki sahifalarining umumiy filtr holati (URL query'da, F.8.5): qidiruv `q` va
 * mas'ul `owner`. Ko'rinish (`view`) endi marshrut: `/tasks` — doska, `/tasks/done` — bajarilganlar.
 */
export function useTasksPageState(view: TaskView) {
  const [searchParams, setSearchParams] = useSearchParams();
  const parsed = useMemo(() => parseState(searchParams), [searchParams]);
  const state: TaskPageState = useMemo(() => ({ ...parsed, view }), [parsed, view]);
  const readsAll = usePermission('tasks.readAll');

  const update = useCallback(
    (patch: Partial<TaskPageState>) =>
      setSearchParams((prev) => serializeState({ ...parseState(prev), ...patch, view: 'board' }), {
        replace: true,
      }),
    [setSearchParams],
  );

  // `q` kamida 2 belgi va debounce bilan yuboriladi (F.5.3); matn maydoni URL bilan sinxron.
  const [rawQ, setRawQ] = useState(state.q);
  const { term, enabled: termReady } = useSearchTerm(rawQ);
  const filters: TaskFilters = useMemo(
    () => toFilters(state, { term: termReady ? term : undefined, canPickOwner: readsAll }),
    [state, term, termReady, readsAll],
  );
  return { state, update, rawQ, setRawQ, filters, filterKey: JSON.stringify(filters), readsAll };
}

/** Ichki sahifalar orasida o'tganda filtr (`q`, `owner`) saqlanadi; `only` faqat doskada. */
export function filterSearch(state: TaskPageState): string {
  const sp = serializeState({
    view: 'board',
    q: state.q,
    ...(state.owner ? { owner: state.owner } : {}),
  });
  const s = sp.toString();
  return s ? `?${s}` : '';
}
