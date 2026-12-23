import { memo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Button, Menu, VisuallyHidden, type MenuItem } from '@/ui';
import { DUE_PRESETS, dueLabel, dueRelative, type DueContext, type DuePreset } from '../due';
import { renderTaskCardActions } from '../slots';
import type { TaskCardData } from '../types';
import { dueRelativeText, dueText, initials, taskText } from './format';
import {
  IconCheck,
  IconClock,
  IconMessage,
  IconPencil,
  IconPhone,
  IconRepeat,
  IconRobot,
} from './icons';
import '../tasks.css';

/** Vazifa belgisi: 14 px xira ikonka, nomi `title` (sichqoncha) va ekran o'quvchi uchun matn. */
function Flag({ icon, label, tone }: { icon: ReactNode; label: string; tone?: 'warning' }) {
  return (
    <span className="task-card__flag" data-tone={tone} title={label}>
      {icon}
      <VisuallyHidden>{label}</VisuallyHidden>
    </span>
  );
}

/** Kartochkani ustunlar orasida sudrash uchun `dataTransfer` turi. */
export const TASK_DRAG_TYPE = 'application/x-azauto-task';

export type TaskCardProps = {
  task: TaskCardData;
  due: DueContext;
  /** «Bajarilganlar» ro'yxatida: natija ko'rsatiladi, «bajarildi» va «ko'chirish» yo'q. */
  variant?: 'open' | 'done';
  onComplete?: (task: TaskCardData) => void;
  /** «Bajarildi» bosilgan: ✓ chiziladi, qator xiralashadi (natija oynasi ochiq yoki bajarildi). */
  checked?: boolean;
  onEdit: (task: TaskCardData) => void;
  onMove?: (task: TaskCardData, preset: DuePreset | 'custom') => void;
  /** HTML5 sudrash (faqat kompyuter, ochiq vazifa). */
  draggable?: boolean;
};

/**
 * Vazifa qatori (~44 px, kartasiz): chapda «bajarildi» doirasi, o'rtada matn · mijoz · tur · belgilar
 * (bir qatorda), o'ngda muddat (muddati o'tgan — qizil), mas'ul va amallar (kompyuterda hover'da).
 */
export const TaskCard = memo(function TaskCard({
  task,
  due,
  variant = 'open',
  onComplete,
  checked,
  onEdit,
  onMove,
  draggable = false,
}: TaskCardProps) {
  const { t } = useTranslation('tasks');
  const isDone = variant === 'done';
  const dueMain = dueText(dueLabel(task.dueAt, due), t);
  let dueSub = '';
  if (isDone && task.completedAt) {
    const doneAt = dueLabel(task.completedAt, due);
    dueSub = t('card.doneAt', { when: doneAt.kind === 'today' ? doneAt.time : dueText(doneAt, t) });
  } else if (!isDone) {
    dueSub = dueRelativeText(dueRelative(task.dueAt, due), t);
  }
  const text = taskText(task, t);
  const clientName = task.client.name
    ? `${task.client.number ? `#${task.client.number} ` : ''}${task.client.name}`
    : t('card.client');

  const moveItems: MenuItem[] = [
    ...DUE_PRESETS.map((p) => ({
      key: p,
      label: t(`move.${p}`),
      onSelect: () => onMove?.(task, p),
    })),
    { key: 'custom', label: t('move.custom'), onSelect: () => onMove?.(task, 'custom') },
  ];

  return (
    <article
      className="task-card"
      data-overdue={(!isDone && task.isOverdue) || undefined}
      data-done={isDone || undefined}
      data-checked={(!isDone && checked) || undefined}
      aria-label={text}
      draggable={draggable && !isDone}
      onDragStart={(e) => {
        e.dataTransfer.setData(TASK_DRAG_TYPE, task.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
    >
      <div className="task-card__check">
        {isDone ? (
          <span className="task-card__box" data-checked="true" aria-hidden="true">
            <IconCheck />
          </span>
        ) : (
          onComplete && (
            <button
              type="button"
              className="task-card__complete"
              aria-label={t('card.complete')}
              title={t('card.complete')}
              onClick={() => onComplete(task)}
            >
              <span className="task-card__box" aria-hidden="true">
                <IconCheck />
              </span>
            </button>
          )
        )}
      </div>

      <div className="task-card__main">
        <p className="task-card__text">{text}</p>
        <div className="task-card__meta">
          <Link className="task-card__client" to={`/clients/${task.client.id}`}>
            {clientName}
          </Link>
          <span className="task-card__type">{t(`types.${task.type}`)}</span>
          {/* Belgilar — kichik xira ikonka (nomi `title` va ekran o'quvchida), chip emas. */}
          {task.origin === 'AUTO' && <Flag icon={<IconRobot />} label={t('card.auto')} />}
          {task.isRecontact && (
            <Flag icon={<IconRepeat />} label={t('card.recontact')} tone="warning" />
          )}
          {task.closeOnlyByCall && <Flag icon={<IconPhone />} label={t('card.callOnly')} />}
          {task.hasPreparedMessage && <Flag icon={<IconMessage />} label={t('card.prepared')} />}
          {isDone && (
            <span className="task-card__result">
              {task.result ? t(`results.${task.result}`) : t('card.doneNoResult')}
            </span>
          )}
        </div>
        {isDone && task.resultComment && <p className="task-card__comment">{task.resultComment}</p>}
      </div>

      <div
        className="task-card__due"
        data-overdue={(!isDone && task.isOverdue) || undefined}
        title={dueSub || undefined}
      >
        <b>{dueMain}</b>
        {dueSub && <span>{dueSub}</span>}
      </div>

      {task.owner && (
        <span className="task-card__owner">
          <span className="task-card__avatar" aria-hidden="true" title={task.owner.name}>
            {initials(task.owner.name)}
          </span>
          <VisuallyHidden>{task.owner.name}</VisuallyHidden>
        </span>
      )}

      <div className="task-card__actions">
        {!isDone && renderTaskCardActions(task)}
        {!isDone && onMove && (
          <Menu
            trigger={
              <span className="task-card__icon-btn" title={t('card.move')}>
                <IconClock />
              </span>
            }
            label={t('card.moveLabel', { name: clientName })}
            items={moveItems}
          />
        )}
        {isDone ? (
          <Button variant="ghost" className="task-card__open" onClick={() => onEdit(task)}>
            {t('card.open')}
          </Button>
        ) : (
          <Button
            variant="ghost"
            className="task-card__edit"
            aria-label={t('card.edit')}
            title={t('card.edit')}
            onClick={() => onEdit(task)}
          >
            <IconPencil />
          </Button>
        )}
      </div>
    </article>
  );
});
