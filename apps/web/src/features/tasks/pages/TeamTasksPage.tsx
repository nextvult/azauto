import { useTranslation } from 'react-i18next';
import { usePermission } from '@/auth/usePermission';
import { EmptyState, PageHeader, Reveal } from '@/ui';
import { IconList } from '../components/icons';
import { OverdueByOwner } from '../components/OverdueByOwner';
import { TaskTeamSkeleton } from '../components/TasksSkeletons';
import { TasksTabs } from '../components/TasksTabs';
import { useTaskCounts, useTaskOwners } from '../queries';
import '../tasks.css';

/**
 * `/tasks/team` — «Xodimlar bo'yicha muddati o'tganlar» ichki sahifasi (avval doskaning o'ng
 * paneli). Faqat `tasks.readAll` (marshrut ruxsati) va xodimlar ro'yxati (`users.readBasic`) bilan.
 */
export default function TeamTasksPage() {
  const { t } = useTranslation('tasks');
  const readsAll = usePermission('tasks.readAll');
  const owners = useTaskOwners();
  const counts = useTaskCounts({});
  const list = owners.query.data ?? [];

  let content;
  if (!owners.canPick) content = <EmptyState title={t('team.noAccess')} />;
  else if (owners.query.isPending) content = <TaskTeamSkeleton />;
  else if (list.length === 0) content = <EmptyState title={t('team.empty')} />;
  else
    content = (
      <Reveal>
        <OverdueByOwner owners={list} />
      </Reveal>
    );

  return (
    <section className="tasks-page" aria-label={t('pages.team')}>
      <PageHeader icon={<IconList />} title={t('title')} description={t('team.hint')} />
      <TasksTabs counts={counts.data} showTeam={readsAll && owners.canPick} />
      <div className="tasks-team">{content}</div>
    </section>
  );
}
