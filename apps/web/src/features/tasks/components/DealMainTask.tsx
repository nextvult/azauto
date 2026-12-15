import { settingDefault } from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';
import { Button } from '@/ui';
import { dueLabel } from '../due';
import { useClientTasks } from '../queries';
import type { DealPrimaryTask } from '../types';
import { TaskDialog } from './TaskDialog';
import '../tasks.css';

export type DealMainTaskProps = {
  /**
   * Murojaatning «asosiy vazifasi» (3.11): savdo doskasi kartochkasida `{ dueAt, isOverdue }`,
   * murojaat DTO'sida `id` ham bor. `null` — vazifa yo'q («⚠ Vazifa yo'q»).
   */
  primaryTask: DealPrimaryTask | null;
  clientId: string;
  dealId?: string | undefined;
  /** Kartochka ichida joylashuv: `compact` — faqat belgi va vaqt. */
  compact?: boolean;
};

/**
 * Doska kartochkasidagi asosiy vazifa: «⏰ bugun 14:00» yoki «⚠ Vazifa yo'q». Bosilsa vazifa
 * oynasi ochiladi (bor bo'lsa tahrir, yo'q bo'lsa yaratish; `dealId` oldindan beriladi).
 * `id` kartochkada yo'q bo'lsa, bosilganda mijozning vazifalaridan (`/clients/:id/tasks`) topiladi.
 */
export function DealMainTask({ primaryTask, clientId, dealId, compact }: DealMainTaskProps) {
  const { t } = useTranslation('tasks');
  const { locale } = useLocale();
  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');
  const [open, setOpen] = useState(false);
  const needLookup = open && !!primaryTask && !primaryTask.id;
  const lookup = useClientTasks(clientId, needLookup);
  const taskId = primaryTask?.id ?? lookup.data?.primaryTask?.id;
  const ready = !needLookup || lookup.isSuccess || lookup.isError;

  let label: string;
  if (!primaryTask) {
    label = t('main.none');
  } else {
    const l = dueLabel(primaryTask.dueAt, { now: new Date(), timeZone, locale });
    const text =
      l.kind === 'date'
        ? t('due.date', { date: l.date, time: l.time })
        : t(`due.${l.kind}`, { time: l.time });
    label = `⏰ ${text}`;
  }

  return (
    <>
      <span
        className="deal-main-task"
        data-overdue={primaryTask?.isOverdue || undefined}
        data-empty={!primaryTask || undefined}
      >
        <Button
          variant="ghost"
          aria-label={primaryTask ? t('main.open', { due: label }) : t('main.create')}
          onClick={() => setOpen(true)}
        >
          {compact && !primaryTask ? '⚠' : label}
        </Button>
      </span>
      <TaskDialog
        open={open && ready}
        onClose={() => setOpen(false)}
        taskId={taskId}
        defaults={{ clientId, dealId }}
      />
    </>
  );
}
