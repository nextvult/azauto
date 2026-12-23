import { settingDefault } from '@azauto/shared';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';
import { Button, PageHeader } from '@/ui';
import { DoneList } from '../components/DoneList';
import { IconList, IconPlus } from '../components/icons';
import { TaskDialog } from '../components/TaskDialog';
import { TasksTabs } from '../components/TasksTabs';
import { TasksToolbar } from '../components/TasksToolbar';
import { useTaskCounts, useTaskOwners } from '../queries';
import type { TaskCardData } from '../types';
import { filterSearch, useTasksPageState } from './useTasksPageState';
import '../tasks.css';

type Dialog = { kind: 'none' } | { kind: 'create' } | { kind: 'edit'; taskId: string };

/** `/tasks/done` — «Bajarilganlar» ichki sahifasi (3.6.5): yangisi tepada, qidiruv va mas'ul filtri. */
export default function DoneTasksPage() {
  const { t } = useTranslation('tasks');
  const { locale } = useLocale();
  const { state, update, rawQ, setRawQ, filters, filterKey, readsAll } = useTasksPageState('done');
  const counts = useTaskCounts({ ownerId: filters.ownerId, q: filters.q });
  const owners = useTaskOwners();
  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');
  const due = useMemo(() => ({ now: new Date(), timeZone, locale }), [timeZone, locale]);
  const [dialog, setDialog] = useState<Dialog>({ kind: 'none' });
  const onEdit = useCallback(
    (task: TaskCardData) => setDialog({ kind: 'edit', taskId: task.id }),
    [],
  );
  const showTeam = readsAll && owners.canPick && (owners.query.data?.length ?? 0) > 0;

  return (
    <section className="tasks-page" aria-label={t('pages.done')}>
      <PageHeader
        icon={<IconList />}
        title={t('title')}
        description={t('page.hint')}
        actions={
          <Button variant="primary" onClick={() => setDialog({ kind: 'create' })}>
            <IconPlus />
            {t('page.new')}
          </Button>
        }
      />
      <TasksTabs counts={counts.data} showTeam={showTeam} search={filterSearch(state)} />
      <TasksToolbar
        state={state}
        update={update}
        rawQ={rawQ}
        setRawQ={setRawQ}
        owners={readsAll && owners.canPick ? (owners.query.data ?? []) : null}
      />
      <DoneList
        key={filterKey}
        filters={filters}
        due={due}
        onEdit={onEdit}
        onClearFilters={() => {
          setRawQ('');
          update({ q: '', owner: undefined });
        }}
      />
      <TaskDialog
        open={dialog.kind !== 'none'}
        onClose={() => setDialog({ kind: 'none' })}
        taskId={dialog.kind === 'edit' ? dialog.taskId : undefined}
      />
    </section>
  );
}
