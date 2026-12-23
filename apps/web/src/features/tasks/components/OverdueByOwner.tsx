import { useQueries } from '@tanstack/react-query';
import { memo, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useSegment } from '@/app/segmentStore';
import { tasksApi } from '../api';
import { taskKeys } from '../keys';
import type { TaskOwnerOption } from '../types';
import { initials } from './format';
import { IconWarning } from './icons';
import { canOwnTasks } from './ownerOptions';

/**
 * «Xodimlar bo'yicha muddati o'tganlar» (maket `.vz-yon` ikkinchi kartasi): har xodim uchun
 * `GET /tasks/counts?ownerId=` dagi `overdue`. Sanoqlar «Vazifalar» doskasining o'z kalitlarida
 * keshlanadi (filtr paneli xodim tanlaganda ham qayta ishlatiladi), realtime'da birga yangilanadi.
 */
export const OverdueByOwner = memo(function OverdueByOwner({
  owners,
}: {
  owners: TaskOwnerOption[];
}) {
  const { t } = useTranslation('tasks');
  const segment = useSegment();
  const list = useMemo(() => owners.filter((o) => canOwnTasks(o, segment)), [owners, segment]);
  const counts = useQueries({
    queries: list.map((o) => ({
      queryKey: taskKeys.counts(segment, { ownerId: o.id }),
      queryFn: ({ signal }: { signal: AbortSignal }) => tasksApi.counts({ ownerId: o.id }, signal),
      staleTime: 30_000,
    })),
  });
  const rows = list.map((o, i) => ({ owner: o, n: counts[i]?.data?.overdue }));
  const max = Math.max(1, ...rows.map((r) => r.n ?? 0));
  if (list.length === 0) return null;

  return (
    <section className="tasks-side-card" aria-labelledby="tasks-overdue-owners">
      <header className="tasks-side-card__head">
        <IconWarning />
        <h2 id="tasks-overdue-owners">{t('side.overdueByOwner')}</h2>
      </header>
      <ul className="tasks-side-card__body tasks-owner-list">
        {rows.map(({ owner, n }) => (
          <li key={owner.id} className="tasks-owner">
            <span className="task-card__avatar" aria-hidden="true">
              {initials(owner.name)}
            </span>
            <div className="tasks-owner__main">
              <div className="tasks-owner__name">{owner.name}</div>
              <span className="tasks-owner__bar" aria-hidden="true">
                <span style={{ width: `${((n ?? 0) / max) * 100}%` }} />
              </span>
            </div>
            <span className="tasks-owner__count" data-hot={(n ?? 0) > 0 || undefined}>
              {n ?? '–'}
            </span>
          </li>
        ))}
      </ul>
      <p className="tasks-side-card__foot">{t('side.overdueHint')}</p>
    </section>
  );
});
