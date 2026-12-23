import { settingDefault } from '@azauto/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { useLocale } from '@/app/preferences';
import { Button } from '@/ui';
import { dueLabel } from '../due';
import { useClientTasks } from '../queries';
import type { DealPrimaryTask } from '../types';
import { dueText } from './format';
import { IconClock, IconWarning } from './icons';
import { TaskDialog } from './TaskDialog';
import '../tasks.css';

export type DealMainTaskProps = {
  /**
   * Murojaatning «asosiy vazifasi» (3.11): savdo doskasi kartochkasida `{ dueAt, isOverdue }`,
   * murojaat DTO'sida `id` ham bor. `null` — vazifa yo'q («Vazifa yo'q»).
   */
  primaryTask: DealPrimaryTask | null;
  clientId: string;
  dealId?: string | undefined;
  /**
   * Doska kartochkasi ichida (maket `.sv-vazifa` chipi): bugungi vazifa — faqat vaqt («14:20»),
   * boshqa kunlar — sana bilan; vazifa yo'q — faqat kichik sariq ⚠ (nomi `aria-label`/`title` da).
   */
  compact?: boolean;
};

/**
 * Doska kartochkasidagi asosiy vazifa: soat belgisi bilan «bugun 14:00» yoki ogohlantirish belgisi bilan «Vazifa yo'q». Bosilsa vazifa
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
  // Ko'rinadigan qisqa matn (nom ichida bor — label-in-name buzilmaydi).
  let shown: string;
  if (!primaryTask) {
    label = t('main.none');
    shown = label;
  } else {
    const l = dueLabel(primaryTask.dueAt, { now: new Date(), timeZone, locale });
    label = dueText(l, t);
    shown = compact && l.kind === 'today' ? l.time : label;
  }

  return (
    <>
      <span
        className="deal-main-task"
        data-overdue={primaryTask?.isOverdue || undefined}
        data-empty={!primaryTask || undefined}
        data-compact={compact || undefined}
      >
        <Button
          variant="ghost"
          // A11y (label-in-name): ko'rinadigan matn nomning boshida bo'lsin (ovozli boshqaruv).
          // Ogohlantirish belgisi faqat ko'rinish uchun (`aria-hidden` span), nomga kirmaydi.
          aria-label={
            primaryTask ? t('main.open', { due: label }) : `${label} — ${t('main.create')}`
          }
          // Doska kartochkasida «Vazifa yo'q» — faqat kichik ⚠ ikonka; matn sichqoncha ostida (title).
          title={compact && !primaryTask ? label : undefined}
          onClick={() => setOpen(true)}
        >
          {primaryTask ? (
            <IconClock />
          ) : (
            <span className="deal-main-task__warn" aria-hidden="true">
              <IconWarning />
            </span>
          )}
          {!(compact && !primaryTask) && <span>{shown}</span>}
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
