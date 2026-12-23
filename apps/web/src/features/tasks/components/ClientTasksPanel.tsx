import { settingDefault } from '@azauto/shared';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';
import { Button, ErrorState, Skeleton, SkeletonGroup } from '@/ui';
import { useClientTasks } from '../queries';
import type { TaskCardData } from '../types';
import { CompleteTaskDialog } from './CompleteTaskDialog';
import { DealMainTask } from './DealMainTask';
import { taskText } from './format';
import { IconPlus } from './icons';
import { TaskCard } from './TaskCard';
import { TaskDialog } from './TaskDialog';
import '../tasks.css';

/** Yopiq oyna uchun to'ldiruvchi (oyna doim chiziladi — chiqish animatsiyasi uchun). */
const NO_TASK = { id: '', version: 0 };

export type ClientTasksPanelProps = {
  clientId: string;
  /** Faol murojaat: yangi vazifa unga bog'lanadi (3.7). */
  dealId?: string | null | undefined;
};

/**
 * Mijoz kartasidagi «Keyingi qadam» qatori (manba 6.8, 3.11): asosiy vazifa (muddat + matn yoki
 * «Vazifa yo'q»), «+» (yangi vazifa) va qolgan ochiq vazifalar (`GET /clients/:id/tasks`). Yaratishda mijoz va murojaat
 * oldindan beriladi (`TaskDialog.defaults`).
 */
export function ClientTasksPanel({ clientId, dealId }: ClientTasksPanelProps) {
  const { t } = useTranslation('tasks');
  const { locale } = useLocale();
  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');
  const tasks = useClientTasks(clientId);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [completing, setCompleting] = useState<TaskCardData | null>(null);
  const due = useMemo(() => ({ now: new Date(), timeZone, locale }), [timeZone, locale]);
  const deal = dealId ?? undefined;

  if (tasks.isPending) {
    // Panel qatori shaklida (asosiy vazifa + tugma): karta ochilganda siljish bo'lmasin.
    return (
      <SkeletonGroup label={t('clientPanel.loading')} className="client-tasks">
        <div className="client-tasks__row">
          <Skeleton shape="block" width="60%" height={36} />
          <Skeleton shape="block" width={120} height={36} />
        </div>
      </SkeletonGroup>
    );
  }
  if (tasks.isError) {
    return (
      <ErrorState
        message={errorMessage(tasks.error)}
        requestId={tasks.error.requestId}
        onRetry={() => void tasks.refetch()}
      />
    );
  }

  const primary = tasks.data.primaryTask;
  const others = tasks.data.open.filter((task) => task.id !== primary?.id);

  return (
    <section className="client-tasks" aria-label={t('clientPanel.label')}>
      <div className="client-tasks__row">
        <span className="client-tasks__label">{t('clientPanel.next')}</span>
        <DealMainTask
          primaryTask={
            primary ? { id: primary.id, dueAt: primary.dueAt, isOverdue: primary.isOverdue } : null
          }
          clientId={clientId}
          dealId={deal}
        />
        {primary && <span className="client-tasks__text">{taskText(primary, t)}</span>}
        {primary && (
          <Button
            variant="ghost"
            size="sm"
            data-icon-only=""
            className="client-tasks__new"
            aria-label={t('page.new')}
            title={t('page.new')}
            onClick={() => setCreating(true)}
          >
            <IconPlus />
          </Button>
        )}
      </div>
      {others.length > 0 && (
        <ul className="client-tasks__list">
          {others.map((task) => (
            <li key={task.id}>
              <TaskCard
                task={task}
                due={due}
                onEdit={(x) => setEditing(x.id)}
                onComplete={(x) => setCompleting(x)}
              />
            </li>
          ))}
        </ul>
      )}
      <TaskDialog
        open={creating}
        onClose={() => setCreating(false)}
        defaults={{ clientId, dealId: deal }}
      />
      <TaskDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        taskId={editing ?? undefined}
      />
      {/* Doim chiziladi (yopiq — hech narsa): yopilganda chiqish animatsiyasi oxirgi vazifa bilan. */}
      <CompleteTaskDialog
        open={completing !== null}
        task={completing ?? NO_TASK}
        onClose={() => setCompleting(null)}
      />
    </section>
  );
}
