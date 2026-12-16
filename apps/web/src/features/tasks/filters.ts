import type { TaskFilters } from './types';

/** URL query'dagi holat (F.8.5: havolani ulashsa bo'ladi): `?view=done&only=AUTO&owner=<uuid>&q=…`. */
export type TaskView = 'board' | 'done';
export type TaskPageState = {
  view: TaskView;
  only?: 'AUTO' | 'RECONTACT';
  owner?: string;
  q: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_Q = 100;

/** Noto'g'ri qiymatlar (uuid emas, noma'lum `only`) tashlanadi: backend 400 qaytarmasin. */
export function parseState(sp: URLSearchParams): TaskPageState {
  const only = sp.get('only');
  const owner = sp.get('owner');
  const out: TaskPageState = {
    view: sp.get('view') === 'done' ? 'done' : 'board',
    q: (sp.get('q') ?? '').slice(0, MAX_Q),
  };
  if (only === 'AUTO' || only === 'RECONTACT') out.only = only;
  if (owner && UUID.test(owner)) out.owner = owner;
  return out;
}

export function serializeState(s: TaskPageState): URLSearchParams {
  const sp = new URLSearchParams();
  if (s.view === 'done') sp.set('view', 'done');
  if (s.only) sp.set('only', s.only);
  if (s.owner) sp.set('owner', s.owner);
  if (s.q) sp.set('q', s.q);
  return sp;
}

/** Backend filtrlari. `q` faqat tayyor (≥ 2 belgi, debounce) bo'lsa; `owner` faqat `tasks.readAll` da. */
export function toFilters(
  s: TaskPageState,
  o: { term: string | undefined; canPickOwner: boolean },
): TaskFilters {
  const f: TaskFilters = {};
  if (o.canPickOwner && s.owner) f.ownerId = s.owner;
  if (o.term) f.q = o.term;
  // «Bajarilganlar» ro'yxatida `only` yo'q (3.6.5).
  if (s.view === 'board' && s.only) f.only = s.only;
  return f;
}
