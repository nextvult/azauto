import { useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { errorMessage } from '@/api/errors';
import { Button, Checkbox, ErrorState, Reveal, SkeletonList, Tabs, toast } from '@/ui';
import { dayIndex, hhmm, initials, zonedParts } from '../format';
import { DashIcon, type DashIconName } from '../icons';
import { useCompleteTask } from '../queries';
import type { DashTask, DashTaskBoard } from '../types';

type TabKey = 'overdue' | 'today' | 'upcoming';

/** Ro'yxatda ko'rinadigan qatorlar (maket: 5 ta); qolgani «Yana N ta» havolasi bilan. */
const VISIBLE = 5;

function taskTitle(task: Pick<DashTask, 'text' | 'autoKind' | 'type'>, t: TFunction) {
  if (task.text) return task.text;
  if (task.autoKind) {
    const v = t(`tasks.autoKinds.${task.autoKind}`, { defaultValue: '' });
    if (v) return v;
  }
  return t(`tasks.types.${task.type}`);
}

function taskIcon(task: DashTask): DashIconName {
  if (
    task.closeOnlyByCall ||
    task.autoKind === 'CALL_MISSED' ||
    task.autoKind === 'PHONE_GIVEN' ||
    task.autoKind === 'FORM_SIGNAL'
  )
    return 'phone';
  if (task.type === 'COMPLAINT') return 'warning';
  if (task.type === 'PRODUCT_ARRIVED' || task.type === 'FIND_PRODUCT') return 'box';
  return 'chat';
}

type Clock = { timeZone: string; now: number };

function dueLabel(iso: string, c: Clock, t: TFunction, short: boolean): string {
  const due = zonedParts(new Date(iso), c.timeZone);
  const time = hhmm(due);
  if (short) return time;
  const d = dayIndex(due);
  if (d === dayIndex(zonedParts(new Date(c.now), c.timeZone))) return t('tasks.todayAt', { time });
  if (d === dayIndex(zonedParts(new Date(c.now - 86_400_000), c.timeZone)))
    return t('tasks.yesterday', { time });
  const months = t('monthsShort', { returnObjects: true }) as string[];
  return t('tasks.dayMonth', {
    day: String(due.day).padStart(2, '0'),
    month: months[due.month - 1] ?? '',
    time,
  });
}

function TaskRow({
  task,
  tab,
  clock,
  fallbackOwner,
  checked,
  busy,
  onCheck,
}: {
  task: DashTask;
  tab: TabKey;
  clock: Clock;
  fallbackOwner: string | undefined;
  checked: boolean;
  busy: boolean;
  onCheck: (task: DashTask) => void;
}) {
  const { t } = useTranslation('dashboard');
  const done = task.status === 'DONE' || checked;
  const title = taskTitle(task, t);
  const owner = task.owner?.name ?? fallbackOwner;
  const client = task.client.name ?? t('tasks.client');
  return (
    <div className="db-row db-task" data-done={done || undefined}>
      <Checkbox
        aria-label={`${t('tasks.complete')}: ${title}`}
        checked={done}
        disabled={done || busy}
        onChange={() => onCheck(task)}
      />
      <div className="db-row__main">
        <div className="db-row__name">{title}</div>
        <div className="db-row__note">
          {task.status === 'DONE' && task.completedAt ? (
            <>
              {client} ·{' '}
              {t('tasks.doneAt', {
                time: hhmm(zonedParts(new Date(task.completedAt), clock.timeZone)),
              })}
            </>
          ) : (
            <>
              <span className="db-channel">
                <DashIcon name={taskIcon(task)} />
              </span>
              <Link to={`/clients/${task.client.id}`} className="db-row__client">
                {client}
              </Link>
              <span aria-hidden="true">·</span>
              <span className={task.type === 'COMPLAINT' ? 'db-text-attention' : undefined}>
                {t(`tasks.types.${task.type}`)}
              </span>
            </>
          )}
        </div>
      </div>
      {task.status === 'DONE' ? (
        <span className="db-badge db-badge--success">
          <DashIcon name="check" />
          {t('tasks.done')}
        </span>
      ) : (
        <span className={tab === 'overdue' ? 'db-badge db-badge--danger' : 'db-badge'}>
          <DashIcon name="clock" />
          {dueLabel(task.dueAt, clock, t, tab === 'today')}
        </span>
      )}
      {owner && (
        <span
          className="db-avatar db-avatar--sm db-task__owner"
          title={t('tasks.owner', { name: owner })}
        >
          {initials(owner)}
        </span>
      )}
    </div>
  );
}

export type MyTasksProps = {
  board: {
    data: DashTaskBoard | undefined;
    isPending: boolean;
    error: unknown;
    refetch: () => unknown;
  };
  doneToday: DashTask[];
  clock: Clock;
  meName: string | undefined;
  onNewTask: () => void;
};

/** «Mening vazifalarim» (maket `.is-vazifalar`): tablar, katakcha bilan yopish, oyoq qatori. */
export function MyTasks({ board, doneToday, clock, meName, onNewTask }: MyTasksProps) {
  const { t } = useTranslation('dashboard');
  const complete = useCompleteTask();
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const cols = board.data?.columns;
  const [picked, setPicked] = useState<TabKey | null>(null);
  const tab: TabKey = picked ?? (cols && cols.overdue.count === 0 ? 'today' : 'overdue');

  const onCheck = (task: DashTask) => {
    const title = taskTitle(task, t);
    setChecked((s) => new Set(s).add(task.id));
    complete.mutate(task, {
      onSuccess: () => toast.success(t('tasks.completedToast', { text: title })),
      onError: (e) => {
        setChecked((s) => {
          const n = new Set(s);
          n.delete(task.id);
          return n;
        });
        toast.error(errorMessage(e));
      },
    });
  };

  const items = [
    {
      value: 'overdue' as const,
      label: (
        <>
          {t('tasks.overdue')}
          {cols && (
            <span className="db-tab-count" data-accent>
              {cols?.overdue.count ?? 0}
            </span>
          )}
        </>
      ),
    },
    {
      value: 'today' as const,
      label: (
        <>
          {t('tasks.today')}
          {cols && (
            <span className="db-tab-count">{(cols?.today.count ?? 0) + doneToday.length}</span>
          )}
        </>
      ),
    },
    {
      value: 'upcoming' as const,
      label: (
        <>
          {t('tasks.upcoming')}
          {cols && <span className="db-tab-count">{cols?.upcoming.count ?? 0}</span>}
        </>
      ),
    },
  ];

  let body;
  if (board.isPending) {
    // Vazifa qatori tuzilishida (67 px) — ro'yxat kelganda siljish yo'q.
    body = <SkeletonList rows={3} rowHeight={67} label={t('tasks.title')} />;
  } else if (board.error || !cols) {
    body = <ErrorState message={errorMessage(board.error)} onRetry={() => void board.refetch()} />;
  } else if (tab === 'upcoming') {
    body = (
      <div className="db-empty">
        <span className="db-empty__icon">
          <DashIcon name="calendar" />
        </span>
        <h3>{t('tasks.upcomingTitle', { count: cols.upcoming.count })}</h3>
        <p>{t('tasks.upcomingText')}</p>
        <Link
          className="ui-button db-empty__btn"
          data-size="sm"
          data-variant="secondary"
          to="/tasks"
        >
          {t('tasks.upcomingOpen')}
        </Link>
      </div>
    );
  } else {
    const col = cols[tab];
    const open = col.items.slice(0, VISIBLE);
    const extraDone = tab === 'today' ? doneToday.slice(0, Math.max(0, VISIBLE - open.length)) : [];
    const shown = open.length + extraDone.length;
    const more = col.count + (tab === 'today' ? doneToday.length : 0) - shown;
    body =
      shown === 0 ? (
        <div className="db-empty">
          <span className="db-empty__icon">
            <DashIcon name="tasks" />
          </span>
          <h3>{t(tab === 'overdue' ? 'tasks.emptyOverdue' : 'tasks.emptyToday')}</h3>
          <p>{t('tasks.emptyText')}</p>
        </div>
      ) : (
        <div className="db-list">
          {open.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              tab={tab}
              clock={clock}
              fallbackOwner={meName}
              checked={checked.has(task.id)}
              busy={complete.isPending && complete.variables?.id === task.id}
              onCheck={onCheck}
            />
          ))}
          {extraDone.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              tab={tab}
              clock={clock}
              fallbackOwner={meName}
              checked
              busy={false}
              onCheck={onCheck}
            />
          ))}
          {more > 0 && (
            <Link className="db-row db-more" to="/tasks">
              <DashIcon name="tasks" className="db-more__icon" />
              {t('tasks.more', { count: more })}
              <DashIcon name="chevronRight" className="db-more__arrow" />
            </Link>
          )}
        </div>
      );
  }

  return (
    <section className="db-card db-tasks db-span-8" aria-labelledby="db-tasks-title">
      <div className="db-card__head">
        <span className="db-card__icon">
          <DashIcon name="tasks" />
        </span>
        <div className="db-card__title">
          <h3 id="db-tasks-title">{t('tasks.title')}</h3>
          <div className="db-card__hint">{t('tasks.hint')}</div>
        </div>
        <div className="db-card__actions">
          <Tabs
            variant="pills"
            label={t('tasks.tabsLabel')}
            items={items}
            value={tab}
            onChange={setPicked}
          />
          <Button size="sm" onClick={onNewTask}>
            <DashIcon name="plus" className="ui-icon" />
            {t('tasks.add')}
          </Button>
        </div>
      </div>
      <div className="db-tasks__body">
        <Reveal key={board.isPending ? 'pending' : tab}>{body}</Reveal>
      </div>
      <div className="db-card__foot">
        <span className="db-faint">{t('tasks.doneToday', { count: doneToday.length })}</span>
        <Link className="db-link" to="/tasks">
          {t('tasks.all')}
          <DashIcon name="chevronRight" />
        </Link>
      </div>
    </section>
  );
}
