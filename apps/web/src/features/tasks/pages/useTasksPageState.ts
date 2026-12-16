import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { usePermission } from '@/auth/usePermission';
import { useSearchTerm } from '@/lib/useSearchQuery';
import {
  MAX_Q,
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

  // D-12: mas'ul, ko'rinish chipi va «filtrni tozalash» brauzer tarixiga yoziladi («Orqaga» oldingi
  // filtrni qaytaradi); qidiruv matni esa har harfda yangi yozuv qo'shmasin — o'rnini almashtiradi.
  const update = useCallback(
    (patch: Partial<TaskPageState>) =>
      setSearchParams((prev) => serializeState({ ...parseState(prev), ...patch, view: 'board' }), {
        replace: Object.keys(patch).every((k) => k === 'q'),
      }),
    [setSearchParams],
  );

  // `q` kamida 2 belgi va debounce bilan yuboriladi (F.5.3); matn maydoni URL bilan sinxron.
  const [rawQ, setRawQState] = useState(state.q);
  // URL tashqaridan o'zgarsa («Orqaga», «filtrni tozalash») maydon ham shunga keladi. Yozish paytidagi
  // oraliq URL qiymatlari (navigatsiya transition'da kechikib keladi) e'tiborsiz: aks holda harf yo'qolardi.
  const typed = useRef(new Set<string>());
  const setRawQ = useCallback((v: string) => {
    typed.current.add(v.slice(0, MAX_Q));
    setRawQState(v);
  }, []);
  const urlQ = state.q;
  useEffect(() => {
    if (typed.current.has(urlQ)) {
      if (urlQ === rawQ) typed.current.clear();
      return;
    }
    typed.current.clear();
    setRawQState(urlQ);
    // Faqat URL'dagi `q` o'zgarganda; `rawQ` ataylab kuzatilmaydi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlQ]);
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
